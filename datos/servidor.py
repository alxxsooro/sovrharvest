#!/usr/bin/env python3
"""SovrHarvest · API sobre recogida.py: devuelve lo rápido ya y sigue recogiendo lo lento en segundo plano.

Arrancar:
    pip install fastapi uvicorn requests h5py
    uvicorn servidor:app --port 8000        (desde la carpeta datos/)

Uso:
    GET /recinto/47-136-0-0-2-12-2           -> SIGPAC + lo que esté listo (espera hasta ?espera=25 s por POWER y SoilGrids)
    GET /recinto/47-136-0-0-2-12-2           -> repetir: IMERG y MODIS aparecen cuando terminan
    GET /recinto/47-136-0-0-2-12-2/estado    -> solo el estado de cada fuente (ligero, para sondear)
    GET /recinto/47-136-0-0-2-12-2?refrescar=true  -> volver a lanzar la recogida

Cada fuente en "fuentes" lleva estado: "pendiente" | "ok" | "error". Las series pesadas (bruto) no se devuelven;
quedan en salida/{referencia}/{fuente}_bruto.json.
"""
import os
import threading
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import date

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

import recogida as rc

SALIDA = os.environ.get("SOVR_SALIDA", "salida")
RAPIDAS = ("power", "soilgrids")
LENTAS = ("imerg", "modis")
DESDE, HASTA = 2015, date.today().year - 1
DESDE_MODIS = HASTA - 4   # MODIS es muy lento (~50 s por fecha): solo las 5 últimas campañas
# ...más la campaña en curso (desde octubre ya es la siguiente), para vigilar el vigor de ahora
HASTA_MODIS = date.today().year + (1 if date.today().month >= 10 else 0)
HILOS_MODIS = 8

app = FastAPI(title="SovrHarvest · recogida")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
pool = ThreadPoolExecutor(8)
trabajos = {}          # clave -> {"sigpac", "centroide", "fuentes", "futuros"}
cerrojo = threading.Lock()


CSV_MODIS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "demo")


def _modis(clave, lat, lon):
    """Si hay un CSV de AppEEARS para el recinto (demo/{referencia}.csv) se lee al instante;
    si no, se pide al ORNL (lento)."""
    ruta = os.path.join(CSV_MODIS, f"{clave}.csv")
    if os.path.exists(ruta):
        return rc.f_modis_csv(ruta)
    return rc.f_modis(lat, lon, DESDE_MODIS, HASTA_MODIS, HILOS_MODIS)


def _lanzar(clave, ref):
    """Consulta SIGPAC (síncrona, rápida) y lanza las 4 fuentes en segundo plano."""
    sig = rc.ejecutar("sigpac", lambda: rc.f_sigpac(ref))
    if sig["estado"] != "ok":
        raise HTTPException(502, f"SIGPAC falló: {sig['error']}")
    rec = sig["bruto"]
    avisos = []
    if rec.get("uso_sigpac") != "TA":
        avisos.append(f"Uso {rec.get('uso_sigpac')}: solo se admite tierra arable (TA)")
    if rec.get("coef_regadio") not in (0, 0.0):
        avisos.append(f"Coeficiente de regadío {rec.get('coef_regadio')} distinto de cero: es regadío")
    lat, lon = rc.centroide_wkt(rec["wkt"])
    sig.update(centroide={"lat": lat, "lon": lon}, geojson=rc.wkt_a_geojson(rec["wkt"]), avisos=avisos)
    t = {"referencia": clave, "sigpac": sig, "centroide": sig["centroide"], "avisos": avisos,
         "fuentes": {}, "futuros": {}}
    carpeta = os.path.join(SALIDA, clave)
    os.makedirs(carpeta, exist_ok=True)
    if avisos:
        rc.guardar(carpeta, {"referencia": clave, "descartado": True, "avisos": avisos, "sigpac": sig})
        t["descartado"] = True
        return t
    tareas = {
        "power": lambda: rc.f_power(lat, lon, HASTA),
        "soilgrids": lambda: rc.f_soilgrids(lat, lon),
        "imerg": lambda: rc.f_imerg(lat, lon, DESDE, HASTA),
        "modis": lambda: _modis(clave, lat, lon),
    }

    def correr(n):
        res = rc.ejecutar(n, tareas[n])
        with cerrojo:
            t["fuentes"][n] = res
            rc.guardar(carpeta, {"referencia": clave, "centroide": t["centroide"],
                                 "fuentes": {"sigpac": sig, **t["fuentes"]}})
        return res

    for n in (*RAPIDAS, *LENTAS):
        t["futuros"][n] = pool.submit(correr, n)
    t["correr"] = correr
    t["reintentos"] = {}
    return t


MAX_REINTENTOS = 3


def reintentar_fallidas(t):
    """Vuelve a lanzar las fuentes que acabaron en error (hasta MAX_REINTENTOS veces cada una).
    Sin esto, un fallo puntual (SoilGrids devuelve 502 o tarda demasiado) se quedaba
    guardado en memoria y la parcela salía sin suelo hasta reiniciar el servidor."""
    if t.get("descartado") or "correr" not in t:
        return
    with cerrojo:
        for n in (*RAPIDAS, *LENTAS):
            f = t["fuentes"].get(n)
            if f and f.get("estado") == "error" and t["reintentos"].get(n, 0) < MAX_REINTENTOS:
                t["reintentos"][n] = t["reintentos"].get(n, 0) + 1
                del t["fuentes"][n]
                t["futuros"][n] = pool.submit(t["correr"], n)


def _vista(t):
    """Respuesta ligera: sin 'bruto'; fuentes no terminadas aparecen como pendientes."""
    if t.get("descartado"):
        return {"referencia": t["referencia"], "descartado": True, "avisos": t["avisos"],
                "centroide": t["centroide"]}
    fuentes = {}
    for n in (*RAPIDAS, *LENTAS):
        r = t["fuentes"].get(n)
        fuentes[n] = {"estado": "pendiente"} if r is None else {k: v for k, v in r.items() if k != "bruto"}
    sig = {k: v for k, v in t["sigpac"].items() if k != "bruto"}
    sig["recinto"] = {k: v for k, v in t["sigpac"]["bruto"].items() if k != "wkt"}
    return {"referencia": t["referencia"], "centroide": t["centroide"], "sigpac": sig,
            "completo": all(f["estado"] != "pendiente" for f in fuentes.values()), "fuentes": fuentes}


def _obtener(referencia, refrescar=False):
    try:
        ref = rc.parsear_referencia(referencia)
    except ValueError as e:
        raise HTTPException(400, str(e))
    clave = "-".join(map(str, ref))
    with cerrojo:
        t = trabajos.get(clave)
    if t is None or refrescar:
        t = _lanzar(clave, ref)
        with cerrojo:
            trabajos[clave] = t
    return t


@app.get("/recinto/{referencia}")
def recinto(referencia: str, espera: float = 25, refrescar: bool = False):
    t = _obtener(referencia, refrescar)
    if not t.get("descartado"):
        wait([t["futuros"][n] for n in RAPIDAS], timeout=espera)
    return _vista(t)


@app.get("/recinto/{referencia}/estado")
def estado(referencia: str):
    t = _obtener(referencia)
    if t.get("descartado"):
        return {"referencia": t["referencia"], "descartado": True, "avisos": t["avisos"]}
    return {"referencia": t["referencia"],
            "fuentes": {n: (t["fuentes"][n]["estado"] if n in t["fuentes"] else "pendiente")
                        for n in (*RAPIDAS, *LENTAS)}}
