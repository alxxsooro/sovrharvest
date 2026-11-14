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
        "rotacion": "trigo,cebada,trigo", "riego": "secano", "prioridad": "riesgo",
    })
    d = r.json()
    assert d["parcela"]["prioridad"] == "riesgo"
    assert d["parcela"]["rotacion_actual"] == ["trigo", "cebada", "trigo"]
    assert "restricciones" not in d["parcela"]


def test_analyze_no_descarta_por_mercado():
    # Con el suelo del ejemplo (calizo) solo se descarta el altramuz, nunca por comprador o ganado
    d = client.get("/analyze", params={"lat": 41.88, "lon": -5.04}).json()
    assert [x["cultivo"] for x in d["descartadas"]] == ["altramuz"]
    assert "veza_avena" in {x["cultivo"] for x in d["ranking"]}


def test_analyze_sin_coordenadas_da_error():
    assert client.get("/analyze").status_code == 422


def test_analyze_devuelve_factores():
    d = client.get("/analyze", params={"lat": 41.88, "lon": -5.04}).json()
    for item in d["ranking"]:
        assert {"sequia", "calor", "heladas", "suelo", "dinero"} == set(item["factores"])
    assert all(x["factor"] == "suelo" for x in d["descartadas"])


def test_sirve_la_web():
    r = client.get("/", follow_redirects=True)
    assert r.status_code == 200
    assert "SovrHarvest" in r.text
    assert client.get("/frontend/config.js").status_code == 200
    assert client.get("/contrato/ejemplo.json").json()["parcela"]


def test_analyze_con_rotacion_de_girasol_y_barbecho():
    d = client.get("/analyze", params={"lat": 41.88, "lon": -5.04, "rotacion": "girasol,trigo,barbecho"}).json()
    assert d["rotacion_actual"]["cultivos"] == ["girasol", "trigo", "barbecho"]
    assert [x["cultivo"] for x in d["rotacion_actual"]["valor_por_campana"]] == ["girasol", "trigo", "barbecho"]
