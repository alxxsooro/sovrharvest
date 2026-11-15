"""
API de SovrHarvest — punto de entrada (un solo servidor para la web).

Usa por dentro la recogida de Persona A (datos/servidor.py y datos/recogida.py):
  GET /sigpac?provincia=47&municipio=136&poligono=2&parcela=12&recinto=2
      → busca el recinto en SIGPAC y lanza ya la recogida de datos en segundo plano.
  GET /analyze?referencia=47-136-0-0-2-12-2&rotacion=trigo,cebada,trigo&riego=secano
      → recogida (A) → adaptador → motor (B). POWER y SoilGrids se esperan hasta
        `espera` segundos; IMERG y MODIS siguen en segundo plano y salen en
        "pendientes" hasta que terminan (la web puede volver a llamar).
  GET /analyze?lat=..&lon=..
      → sin referencia: datos de ejemplo del contrato (inventados).

Arrancar (desde la raíz del repo):
    pip install -r requirements.txt
    uvicorn main:app --reload
    → abrir http://localhost:8000/ (la web y la API van en el mismo servidor)
IMERG necesita EARTHDATA_TOKEN: copiad .env.example a .env y poned vuestro token
(https://urs.earthdata.nasa.gov → Generate Token). Sin él, IMERG sale como error y
el resto funciona.
"""

import json
import os
import pathlib
import sys
from concurrent.futures import wait

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from motor.adaptador import desde_recogida
from motor.engine import run_motor

_RAIZ = pathlib.Path(__file__).parent

# Variables de entorno desde .env (EARTHDATA_TOKEN para IMERG). El .env no se sube
# a GitHub (está en .gitignore); copiad .env.example a .env y poned vuestro token.
try:
    from dotenv import load_dotenv
    load_dotenv(_RAIZ / ".env")
except ImportError:
    pass

_CONTRATO_DIR = _RAIZ / "contrato"
_EJEMPLO = json.loads((_CONTRATO_DIR / "ejemplo.json").read_text(encoding="utf-8"))
_AVISO_EJEMPLO = "DATOS DE EJEMPLO inventados para desarrollar. No son datos reales de NASA ni SoilGrids."

# ---------------------------------------------------------------------------
# Recogida de Persona A (datos/servidor.py). Si no está o le faltan
# dependencias, la API sigue funcionando con los datos de ejemplo.
# ---------------------------------------------------------------------------
os.environ.setdefault("SOVR_SALIDA", str(_RAIZ / "datos" / "salida"))
sys.path.insert(0, str(_RAIZ / "datos"))
try:
    import servidor as _servidor  # type: ignore[import-not-found]
except ImportError:
    _servidor = None

PROVINCIAS = {
    5: "Ávila", 9: "Burgos", 24: "León", 34: "Palencia", 37: "Salamanca",
    40: "Segovia", 42: "Soria", 47: "Valladolid", 49: "Zamora",
}
USOS_SIGPAC = {
    "TA": "Tierra arable", "TH": "Huerta", "PS": "Pastizal", "PR": "Pasto arbustivo",
    "PA": "Pasto con arbolado", "FO": "Forestal", "VI": "Viñedo", "OV": "Olivar",
    "FY": "Frutales", "FS": "Frutos secos", "IM": "Improductivo", "ZU": "Zona urbana",
    "CA": "Viales", "AG": "Corrientes y superficies de agua", "ED": "Edificaciones",
    "IV": "Invernaderos",
}

app = FastAPI(title="SovrHarvest API", version="0.2.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET"], allow_headers=["*"])


def _recoger(referencia: str, espera: float) -> dict:
    """
    Lanza (o reutiliza) la recogida de A para el recinto y espera hasta `espera`
    segundos a las fuentes rápidas. Devuelve {"descartado", "avisos", "sigpac", "fuentes"},
    con las fuentes no terminadas como {"estado": "pendiente"}.
    """
    t = _servidor._obtener(referencia)
    if not t.get("descartado") and hasattr(_servidor, "reintentar_fallidas"):
        _servidor.reintentar_fallidas(t)   # p. ej. SoilGrids, que a veces no responde a la primera
    if t.get("descartado"):
        return {"descartado": True, "avisos": t["avisos"], "sigpac": t["sigpac"], "fuentes": {}}
    if espera > 0:
        wait([t["futuros"][n] for n in _servidor.RAPIDAS], timeout=espera)
        # Si alguna ha fallado mientras esperábamos, se relanza ya y sale como pendiente:
        # así la web sabe que tiene que volver a preguntar en vez de dar el suelo por perdido.
        if hasattr(_servidor, "reintentar_fallidas"):
            _servidor.reintentar_fallidas(t)
    with _servidor.cerrojo:
        fuentes = {n: t["fuentes"].get(n, {"estado": "pendiente"})
                   for n in (*_servidor.RAPIDAS, *_servidor.LENTAS)}
    fuentes["sigpac"] = t["sigpac"]
    return {"descartado": False, "avisos": t["avisos"], "sigpac": t["sigpac"], "fuentes": fuentes}


def _sin_recogida() -> JSONResponse:
    return JSONResponse(status_code=503, content={
        "error": "La recogida de datos (datos/servidor.py) no está disponible en este servidor."})


# ---------------------------------------------------------------------------
# /sigpac
# ---------------------------------------------------------------------------

@app.get("/sigpac")
def sigpac(
    provincia: int = Query(...),
    municipio: int = Query(...),
    poligono:  int = Query(...),
    parcela:   int = Query(...),
    agregado:  int = Query(0),
    zona:      int = Query(0),
    recinto:   int = Query(1),
):
    if _servidor is None:
        return _sin_recogida()
    partes = [provincia, municipio, agregado, zona, poligono, parcela, recinto]
    referencia = "-".join(map(str, partes))
    try:
        r = _recoger(referencia, espera=0)     # también deja lanzada la recogida
    except HTTPException as e:
        if e.status_code == 502:
            return JSONResponse(status_code=404, content={
                "error": "No existe esa parcela en el SIGPAC (o el SIGPAC no responde).",
                "detalle": str(e.detail)})
        raise

    rec = r["sigpac"].get("bruto", {})
    prov = PROVINCIAS.get(provincia, f"provincia {provincia}")
    uso = rec.get("uso_sigpac")
    return {
        "origen": "api",
        "referencia": dict(zip(
            ("provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto"), partes)),
        "referencia_texto": referencia,
        "lugar": f"Municipio {municipio}, {prov}",
        "provincia_nombre": prov,
        "centro": r["sigpac"].get("centroide"),
        "superficie_ha": rec.get("superficie"),
        "pendiente_media_pct": rec.get("pendiente_media"),
        "uso_sigpac": uso,
        "uso_texto": USOS_SIGPAC.get(uso, uso),
        "regadio": bool(rec.get("coef_regadio")),
        "geometria": r["sigpac"].get("geojson"),
        "descartado": r["descartado"],
        "avisos": r["avisos"],
    }


@app.get("/sigpac/punto")
def sigpac_punto(lat: float = Query(...), lon: float = Query(...)):
    """Recinto SIGPAC que hay en un punto (para buscar por dirección). Devuelve lo mismo que /sigpac."""
    if _servidor is None:
        return _sin_recogida()
    try:
        d = _recinto_en_punto(lat, lon)
        claves = ("provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto")
        ref = {k: int(d[k]) for k in claves}
    except Exception:  # noqa: BLE001
        return JSONResponse(status_code=404, content={
            "error": "No hay ningún recinto SIGPAC en ese punto (o el SIGPAC no responde)."})
    return sigpac(**ref)


# Puntos de tierra de cereal de secano en Castilla y León para la parcela de ejemplo.
# Se usa el primero cuyo recinto sea tierra arable (TA) y de secano.
_PUNTOS_EJEMPLO = [
    (41.6, -4.9),       # comprobado por A: devuelve un recinto real
    (42.10, -4.95),     # Villalón de Campos (Tierra de Campos)
    (41.93, -5.08),     # Medina de Rioseco
    (42.15, -4.70),     # Paredes de Nava
    (41.87, -4.70),     # Montes Torozos
    (42.30, -4.60),     # Osorno
    (41.45, -5.55),     # La Armuña
]
_ejemplo_real: dict | None = None


def _recinto_en_punto(lat: float, lon: float) -> dict:
    import recogida as _rc  # type: ignore[import-not-found]
    r = _rc.http_get(
        f"https://sigpac-hubcloud.es/servicioconsultassigpac/query/recinfobypoint/4258/{lon}/{lat}.json",
        timeout=30, reintentos=2, headers={"Accept-Encoding": "gzip"})
    d = r.json()
    return d[0] if isinstance(d, list) and d else d


@app.get("/sigpac/ejemplo")
def sigpac_ejemplo():
    """Una parcela real de tierra arable de secano, para el botón de ejemplo de la web."""
    global _ejemplo_real
    if _servidor is None:
        return _sin_recogida()
    if _ejemplo_real is None:
        claves = ("provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto")
        for lat, lon in _PUNTOS_EJEMPLO:
            try:
                d = _recinto_en_punto(lat, lon)
                if d.get("uso_sigpac") == "TA" and not d.get("coef_regadio"):
                    _ejemplo_real = {k: int(d[k]) for k in claves}
                    break
            except Exception:  # noqa: BLE001
                continue
    if _ejemplo_real is None:
        return JSONResponse(status_code=404, content={"error": "El SIGPAC no responde ahora mismo."})
    return sigpac(**_ejemplo_real)


# ---------------------------------------------------------------------------
# /zonas — mejor leguminosa en ~35 puntos de cereal de secano de CyL
# ---------------------------------------------------------------------------

@app.get("/zonas")
def zonas(recalcular: bool = Query(False)):
    """Devuelve el mapa precalculado. Si no existe, lo calcula en segundo plano
    (unos minutos) y mientras tanto responde con el progreso."""
    try:
        from datos import zonas as _zonas
    except ImportError as e:
        return JSONResponse(status_code=503, content={"error": f"No se puede calcular el mapa: {e}"})
    res = None if recalcular else _zonas.leer()
    if res is not None:
        return res
    if not _zonas.estado["calculando"]:
        import threading
        threading.Thread(target=_zonas.calcular, daemon=True).start()
    e = _zonas.estado
    return JSONResponse(status_code=202, content={
        "estado": "calculando", "hechos": e["hechos"], "total": e["total"], "error": e["error"]})


# ---------------------------------------------------------------------------
# /riesgo — riesgo de enfermedades por el tiempo de las últimas dos semanas (NASA POWER)
# ---------------------------------------------------------------------------

@app.get("/riesgo")
def riesgo(lat: float = Query(...), lon: float = Query(...)):
    try:
        from datos import riesgo as _r
        return _r.riesgo_punto(lat, lon)
    except Exception as e:  # noqa: BLE001
        return JSONResponse(status_code=503, content={"error": f"No se pudo calcular el riesgo: {e}"})


@app.get("/riesgo/zonas")
def riesgo_zonas():
    """Riesgo en los puntos de /zonas. Se calcula una vez al día en segundo plano."""
    try:
        from datos import riesgo as _r
        from datos import zonas as _z
    except ImportError as e:
        return JSONResponse(status_code=503, content={"error": str(e)})
    res = _r.leer_zonas()
    if res is not None:
        return res
    if not _r.estado["calculando"]:
        import threading
        threading.Thread(target=_r.calcular_zonas, args=(_z.PUNTOS,), daemon=True).start()
    e = _r.estado
    return JSONResponse(status_code=202, content={
        "estado": "calculando", "hechos": e["hechos"], "total": e["total"] or len(_z.PUNTOS)})


# ---------------------------------------------------------------------------
# /cultivos — qué hay sembrado: parcelas (PAC, FEGA) y superficie por provincia (MAPA)
# ---------------------------------------------------------------------------

@app.get("/cultivos/tesela/{z}/{x}/{y}")
def cultivos_tesela(z: int, x: int, y: int):
    if z < 13 or z > 16:
        return JSONResponse(status_code=400, content={"error": "Solo de zoom 13 a 16"})
    try:
        from datos import cultivos as _c
        return _c.tesela(z, x, y)
    except Exception as e:  # noqa: BLE001
        return JSONResponse(status_code=502, content={"error": f"El SIGPAC no responde: {e}"})


@app.get("/cultivos/provincias")
def cultivos_provincias():
    from motor.engine import _REND_PROVINCIA, PROVINCIAS as _P
    ha = {c: {str(p): v[1] for p, v in t.items() if p != "CyL"} for c, t in _REND_PROVINCIA.items()}
    return {"fuente": "Anuario de Estadística del MAPA 2023 (campaña 2022; garbanzo, 2021): superficie de secano",
            "provincias": {str(k): v for k, v in _P.items()}, "hectareas": ha}


# ---------------------------------------------------------------------------
# /analyze
# ---------------------------------------------------------------------------

@app.get("/analyze")
def analyze(
    referencia: str | None   = Query(None, description="Referencia SIGPAC, p. ej. 47-136-0-0-2-12-2"),
    lat:        float | None = Query(None, description="Latitud (sin referencia: datos de ejemplo)"),
    lon:        float | None = Query(None, description="Longitud (sin referencia: datos de ejemplo)"),
    rotacion:   str   = Query("trigo,cebada,trigo", description="Cultivos actuales separados por comas"),
    riego:      str   = Query("secano", description="secano o regadio"),
    prioridad:  str   = Query("ganar",  description="ganar | riesgo | suelo"),
    espera:     float = Query(25, ge=0, le=60, description="Segundos máximos esperando a POWER y SoilGrids"),
):
    if referencia is None and (lat is None or lon is None):
        raise HTTPException(422, "Hace falta 'referencia' (SIGPAC) o 'lat' y 'lon'.")

    parcela = {
        "rotacion_actual": [c.strip() for c in rotacion.split(",") if c.strip()],
        "riego": riego,
        "prioridad": prioridad,
    }
    precio_n = _EJEMPLO["economia"]["precio_n"]["valor_eur_kg_n"]
    extra: dict = {}
    vegetacion = None

    if referencia is not None and _servidor is not None:
        r = _recoger(referencia, espera)
        if r["descartado"]:
            return JSONResponse(status_code=422, content={
                "error": "Recinto no apto para el análisis", "avisos": r["avisos"]})
        datos = desde_recogida(r["fuentes"])
        sig = datos["sigpac"] or {}
        centro = sig.get("centro") or {}
        prov = PROVINCIAS.get(int(referencia.split("-")[0]), "") if referencia[:1].isdigit() else ""
        parcela.update({
            "referencia": sig.get("referencia_sigpac", referencia),
            "lat": centro.get("lat"),
            "lon": centro.get("lon"),
            "nombre": f"Recinto SIGPAC {sig.get('referencia_sigpac', referencia)}",
            "lugar": prov,
            "pendiente_media_pct": sig.get("pendiente_media_pct"),
            "provincia": int(referencia.split("-")[0]) if referencia[:1].isdigit() else None,
        })
        vegetacion = datos["vegetacion"]
        suelo, clima = datos["suelo"], datos["clima"]
        origen, aviso = "api", None
        extra = {
            "sigpac":     sig,
            "vegetacion": datos["vegetacion"],
            "vigilancia": datos["vigilancia"],
            "lluvia_imerg_mensual_mm": datos["lluvia_imerg_mensual_mm"],
            "pendientes": datos["pendientes"],
            "completo":   not datos["pendientes"],
        }
        avisos_datos = datos["avisos"]
    else:
        # Sin referencia (o sin la recogida de A): datos de ejemplo del contrato
        parcela.update({"lat": lat, "lon": lon, "nombre": "Parcela de ejemplo"})
        suelo, clima = _EJEMPLO["suelo"], _EJEMPLO["clima"]
        origen, aviso = "ejemplo", _AVISO_EJEMPLO
        avisos_datos = []
        if referencia is not None:
            avisos_datos.append("La recogida de datos no está disponible: se muestran datos de ejemplo.")

    resultado = run_motor(parcela, suelo, clima, precio_n_eur_kg=precio_n, vegetacion=vegetacion)
    resultado["avisos"] = resultado["avisos"] + avisos_datos

    return {
        "origen":       origen,
        "aviso_origen": aviso,
        "parcela":      parcela,
        "suelo":        suelo,
        "clima":        clima,
        "economia":     _EJEMPLO["economia"],
        **extra,
        **resultado,
    }


@app.get("/health")
def health():
    return {"status": "ok", "recogida_disponible": _servidor is not None}


# ---------------------------------------------------------------------------
# Web (parte C): el mismo servidor la sirve en http://localhost:8000/
# La web lee los ejemplos con rutas ../contrato/, por eso se sirven las dos carpetas.
# ---------------------------------------------------------------------------

@app.get("/", include_in_schema=False)
def inicio():
    return RedirectResponse("/frontend/")


@app.middleware("http")
async def _sin_cache_web(request, call_next):
    """La web se sirve siempre recién: así el navegador no mezcla versiones viejas y nuevas."""
    resp = await call_next(request)
    if request.url.path.startswith("/frontend") or request.url.path.startswith("/contrato"):
        resp.headers["Cache-Control"] = "no-store, max-age=0"
    return resp


app.mount("/frontend", StaticFiles(directory=_RAIZ / "frontend", html=True), name="frontend")
app.mount("/contrato", StaticFiles(directory=_CONTRATO_DIR), name="contrato")
