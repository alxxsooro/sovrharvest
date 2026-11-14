"""Tests de la API (main.py)."""

from fastapi.testclient import TestClient

import main

client = TestClient(main.app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_analyze_devuelve_el_formato_del_contrato():
    r = client.get("/analyze", params={"lat": 41.88, "lon": -5.04})
    assert r.status_code == 200
    d = r.json()
    for bloque in ("origen", "parcela", "suelo", "clima", "economia",
                   "rotacion_actual", "ranking", "descartadas", "calendario", "avisos"):
        assert bloque in d
    assert d["economia"]["precio_n"]["valor_eur_kg_n"] > 0


def test_analyze_pasa_los_parametros_al_motor():
    r = client.get("/analyze", params={
        "lat": 41.88, "lon": -5.04,
        "rotacion": "trigo,cebada,trigo",
        "comprador": 0, "ganado": 0, "maquinaria": 1, "prioridad": "riesgo",
    })
    d = r.json()
    assert d["parcela"]["prioridad"] == "riesgo"
    assert d["parcela"]["restricciones"]["comprador_legumbre"] is False
    descartadas = {x["cultivo"] for x in d["descartadas"]}
    assert {"guisante", "lenteja", "garbanzo", "veza_avena"} <= descartadas


def test_analyze_sin_coordenadas_da_error():
    assert client.get("/analyze").status_code == 422
