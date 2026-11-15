"""SovrHarvest · riesgo actual de enfermedades por el tiempo (NASA POWER).

Los satélites no ven las plagas, pero sí el tiempo que las provoca. Con los datos diarios de
NASA POWER (temperatura media y humedad relativa a 2 m, lluvia) se cuentan los días de las
últimas dos semanas con el tiempo que favorece cada enfermedad, y se comparan con lo normal en
esas mismas fechas en los diez años anteriores.

Condiciones (fichas de apoyo del ITACyL, Observatorio de Plagas y Enfermedades de CyL):
  rabia (ascoquitosis) de leguminosas: humedad > 85 %, óptimo 15-25 °C          (LE-E-02)
  mildiu de leguminosas:                12-20 °C y humedad > 80 %
  roya amarilla (trigo, triticale):     óptimo 10-15 °C y hoja mojada         (CE-E-01)
  septoria (trigo):                     óptimo 18-25 °C y humedad 90-100 %
  rincosporiosis (cebada):              6-24 °C y lluvia
  helmintosporiosis (cebada, avena):    15-25 °C y humedad > 85 %
Con datos diarios, «humedad alta» se aproxima con la humedad relativa media del día.
"""
from __future__ import annotations

import json
import os
import sys
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta

_AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _AQUI)
import recogida as rc  # noqa: E402

SALIDA = os.environ.get("SOVR_SALIDA", os.path.join(_AQUI, "salida"))
ARCHIVO = os.path.join(SALIDA, "riesgo_zonas.json")
POWER = "https://power.larc.nasa.gov/api/temporal/daily/point"
VENTANA = 14          # días recientes que se miran
ANIOS_NORMAL = 10     # años anteriores para «lo normal»

ENFERMEDADES = {
    "rabia":   {"nombre": "Rabia (ascoquitosis)", "grupo": "legumbre",
                "cultivos": ["garbanzo", "guisante", "lenteja", "veza_avena", "yeros"],
                "dia": lambda t, h, p: h > 85 and 15 <= t <= 25},
    "mildiu":  {"nombre": "Mildiu", "grupo": "legumbre",
                "cultivos": ["guisante", "lenteja", "veza_avena", "yeros"],
                "dia": lambda t, h, p: h > 80 and 12 <= t <= 20},
    "roya":    {"nombre": "Roya amarilla", "grupo": "cereal", "cultivos": ["trigo", "triticale"],
                "dia": lambda t, h, p: h > 85 and 10 <= t <= 15},
    "septoria": {"nombre": "Septoria", "grupo": "cereal", "cultivos": ["trigo"],
                 "dia": lambda t, h, p: h >= 90 and 18 <= t <= 25},
    "rinco":   {"nombre": "Rincosporiosis", "grupo": "cereal", "cultivos": ["cebada"],
                "dia": lambda t, h, p: p >= 1 and 6 <= t <= 24},
    "helminto": {"nombre": "Helmintosporiosis", "grupo": "cereal", "cultivos": ["cebada", "avena"],
                 "dia": lambda t, h, p: h > 85 and 15 <= t <= 25},
}

estado = {"calculando": False, "hechos": 0, "total": 0, "error": None}
_cerrojo = threading.Lock()


def _serie(lat: float, lon: float) -> dict[date, tuple[float, float, float]]:
    hoy = date.today()
    ini = date(hoy.year - ANIOS_NORMAL - 1, 1, 1)
    r = rc.http_get(POWER, params=dict(parameters="T2M,RH2M,PRECTOTCORR", community="AG",
                                      latitude=lat, longitude=lon, start=ini.strftime("%Y%m%d"),
                                      end=hoy.strftime("%Y%m%d"), format="JSON"), timeout=120)
    p = r.json()["properties"]["parameter"]
    out = {}
    for k, t in p["T2M"].items():
        h, ll = p["RH2M"].get(k, -999), p["PRECTOTCORR"].get(k, -999)
        if -999 in (t, h, ll):
            continue
        out[date(int(k[:4]), int(k[4:6]), int(k[6:]))] = (t, h, ll)
    return out


def riesgo_punto(lat: float, lon: float) -> dict:
    datos = _serie(lat, lon)
    if not datos:
        raise RuntimeError("NASA POWER no ha devuelto datos")
    fin = max(datos)                       # último día con dato (POWER va unos días por detrás)
    def contar(f_fin: date, regla) -> int | None:
        dias = [datos.get(f_fin - timedelta(days=i)) for i in range(VENTANA)]
        dias = [d for d in dias if d is not None]
        if len(dias) < VENTANA * 0.7:
            return None
        return sum(1 for t, h, p in dias if regla(t, h, p))
    res = {}
    for clave, e in ENFERMEDADES.items():
        ahora = contar(fin, e["dia"])
        antes = [contar(date(fin.year - k, fin.month, min(fin.day, 28)), e["dia"]) for k in range(1, ANIOS_NORMAL + 1)]
        antes = [a for a in antes if a is not None]
        normal = round(sum(antes) / len(antes), 1) if antes else None
        nivel = "bajo"
        if ahora is not None:
            if ahora >= 6 or (ahora >= 4 and normal is not None and ahora >= 2 * max(normal, 1)):
                nivel = "alto"
            elif ahora >= 3:
                nivel = "medio"
        res[clave] = {"dias": ahora, "normal": normal, "nivel": nivel}
    ult = [datos[fin - timedelta(days=i)] for i in range(VENTANA) if (fin - timedelta(days=i)) in datos]
    return {"hasta": fin.isoformat(), "ventana_dias": VENTANA, "enfermedades": res,
            "tiempo": {"t_media": round(sum(x[0] for x in ult) / len(ult), 1),
                       "hr_media": round(sum(x[1] for x in ult) / len(ult)),
                       "lluvia_mm": round(sum(x[2] for x in ult), 1)}}


def calcular_zonas(puntos) -> dict:
    with _cerrojo:
        if estado["calculando"]:
            return estado
        estado.update(calculando=True, hechos=0, total=len(puntos), error=None)
    try:
        salida, fallos = [], []
        with ThreadPoolExecutor(6) as pool:
            fut = {pool.submit(riesgo_punto, p[2], p[3]): p for p in puntos}
            for f in as_completed(fut):
                nombre, prov, lat, lon = fut[f]
                try:
                    salida.append({"nombre": nombre, "provincia": prov, "lat": lat, "lon": lon, **f.result()})
                except Exception as e:  # noqa: BLE001
                    fallos.append(f"{nombre}: {e}")
                estado["hechos"] += 1
        res = {"generado": datetime.now().isoformat(timespec="minutes"), "dia": date.today().isoformat(),
               "fuente": "NASA POWER (diario): temperatura, humedad relativa y lluvia; umbrales de las fichas del ITACyL",
               "enfermedades": {k: {"nombre": v["nombre"], "grupo": v["grupo"], "cultivos": v["cultivos"]}
                                for k, v in ENFERMEDADES.items()},
               "puntos": salida, "fallos": fallos}
        if not salida:
            raise RuntimeError("Ningún punto ha devuelto datos: " + "; ".join(fallos[:3]))
        os.makedirs(SALIDA, exist_ok=True)
        with open(ARCHIVO, "w", encoding="utf-8") as fh:
            json.dump(res, fh, ensure_ascii=False)
        return res
    finally:
        estado["calculando"] = False


def leer_zonas() -> dict | None:
    """El cálculo de las zonas vale para el día en que se hizo."""
    if not os.path.exists(ARCHIVO):
        return None
    with open(ARCHIVO, encoding="utf-8") as fh:
        r = json.load(fh)
    return r if r.get("dia") == date.today().isoformat() else None
