"""
API de SovrHarvest — punto de entrada.

Mientras Persona A no tenga su módulo listo, usa los datos de ejemplo del contrato.
Cuando A entregue datos/fetcher.py, el switch es automático (ver comentario abajo).

Arrancar:
    uvicorn main:app --reload
"""

import json
import pathlib

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

from motor.engine import run_motor

app = FastAPI(title="SovrHarvest API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET"],
    allow_headers=["*"],
)

_CONTRATO_DIR = pathlib.Path(__file__).parent / "contrato"
_EJEMPLO = json.loads((_CONTRATO_DIR / "ejemplo.json").read_text(encoding="utf-8"))

# ---------------------------------------------------------------------------
# Cuando Persona A entregue su módulo, cambiar esto:
#   from datos.fetcher import fetch_datos
# y poner _PERSONA_A_LISTO = True
# ---------------------------------------------------------------------------
try:
    from datos.fetcher import fetch_datos  # type: ignore[import]
    _PERSONA_A_LISTO = True
except ImportError:
    _PERSONA_A_LISTO = False


@app.get("/analyze")
def analyze(
    lat:        float = Query(...,       description="Latitud de la parcela (grados decimales)"),
    lon:        float = Query(...,       description="Longitud de la parcela (grados decimales)"),
    rotacion:   str   = Query("trigo,cebada,trigo", description="Cultivos actuales separados por comas"),
    riego:      str   = Query("secano",  description="secano o regadio"),
    comprador:  int   = Query(1,         description="1 si tiene comprador de legumbre"),
    ganado:     int   = Query(0,         description="1 si tiene ganadero o comprador de forraje"),
    maquinaria: int   = Query(1,         description="1 si puede sembrar y cosechar leguminosa"),
    prioridad:  str   = Query("ganar",   description="ganar | riesgo | suelo"),
):
    parcela = {
        "lat": lat,
        "lon": lon,
        "nombre": f"Parcela ({lat:.4f}, {lon:.4f})",
        "rotacion_actual": [c.strip() for c in rotacion.split(",")],
        "riego": riego,
        "restricciones": {
            "comprador_legumbre":    bool(comprador),
            "ganado_cerca":          bool(ganado),
            "maquinaria_leguminosa": bool(maquinaria),
        },
        "prioridad": prioridad,
    }

    if _PERSONA_A_LISTO:
        datos  = fetch_datos(lat, lon)
        suelo  = datos["suelo"]
        clima  = datos["clima"]
        origen = "api"
        aviso  = None
    else:
        # Stub: datos de ejemplo del contrato hasta que A entregue
        suelo  = _EJEMPLO["suelo"]
        clima  = _EJEMPLO["clima"]
        origen = "ejemplo"
        aviso  = "DATOS DE EJEMPLO inventados para desarrollar. No son datos reales de NASA ni SoilGrids."

    resultado = run_motor(parcela, suelo, clima)

    return {
        "origen":        origen,
        "aviso_origen":  aviso,
        "parcela":       parcela,
        "suelo":         suelo,
        "clima":         clima,
        "economia":      _EJEMPLO["economia"],
        **resultado,
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "persona_a_conectada": _PERSONA_A_LISTO,
    }
