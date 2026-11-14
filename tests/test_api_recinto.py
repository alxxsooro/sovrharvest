"""
Tests de /sigpac y /analyze?referencia=..., con la recogida de A simulada (sin red).
"""

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

import main
from tests.test_adaptador import error, power, sigpac, soilgrids

client = TestClient(main.app)
REF = "47-136-0-0-2-12-2"


def recogida_falsa(fuentes=None, descartado=False, avisos=None, falla_sigpac=False):
    sig = sigpac()

    def _recoger(referencia, espera):
        if falla_sigpac:
            raise HTTPException(502, "SIGPAC falló")
        if descartado:
            return {"descartado": True, "avisos": avisos or [], "sigpac": sig, "fuentes": {}}
        f = {"power": power(), "soilgrids": soilgrids(),
             "imerg": {"estado": "pendiente"}, "modis": {"estado": "pendiente"}}
        f.update(fuentes or {})
        f["sigpac"] = sig
        return {"descartado": False, "avisos": [], "sigpac": sig, "fuentes": f}
    return _recoger


@pytest.fixture
def con_recogida(monkeypatch):
    def poner(**kw):
        monkeypatch.setattr(main, "_servidor", object())
        monkeypatch.setattr(main, "_recoger", recogida_falsa(**kw))
    return poner


# ---------------------------------------------------------------------------
# /analyze con referencia
# ---------------------------------------------------------------------------

def test_analyze_con_referencia_usa_datos_reales(con_recogida):
    con_recogida()
    d = client.get("/analyze", params={"referencia": REF}).json()
    assert d["origen"] == "api"
    assert d["parcela"]["referencia"] == REF
    assert d["parcela"]["lat"] == 41.6
    assert d["suelo"]["ph"] == 8.0
    assert d["clima"]["anios"] == [2011, 2012, 2013, 2014]
    assert d["ranking"] and all("factores" in i for i in d["ranking"])
    assert d["sigpac"]["pendiente_media_pct"] == 3.1


def test_fuentes_lentas_salen_como_pendientes(con_recogida):
    con_recogida()
    d = client.get("/analyze", params={"referencia": REF}).json()
    assert set(d["pendientes"]) == {"imerg", "modis"}
    assert d["completo"] is False
    assert any("todavía se está descargando" in a for a in d["avisos"])


def test_cuando_todo_termina_esta_completo(con_recogida):
    con_recogida(fuentes={"imerg": error("imerg"), "modis": {"estado": "ok", "campanas": []}})
    d = client.get("/analyze", params={"referencia": REF}).json()
    assert d["pendientes"] == [] and d["completo"] is True
    assert d["vegetacion"]["campanas"] == []


def test_power_sin_terminar_da_ranking_sin_clima(con_recogida):
    con_recogida(fuentes={"power": {"estado": "pendiente"}})
    d = client.get("/analyze", params={"referencia": REF}).json()
    assert "power" in d["pendientes"]
    assert d["clima"] is None
    assert d["ranking"]
    assert all(i["riesgo_principal"].startswith("Sin datos de clima") for i in d["ranking"])


def test_soilgrids_con_error_no_tumba_el_analisis(con_recogida):
    con_recogida(fuentes={"soilgrids": error("soilgrids")})
    d = client.get("/analyze", params={"referencia": REF}).json()
    assert d["suelo"] is None
    assert len(d["ranking"]) == 6
    assert any("SoilGrids no ha respondido" in a for a in d["avisos"])


def test_recinto_descartado_da_422(con_recogida):
    con_recogida(descartado=True, avisos=["Uso PS: solo se admite tierra arable (TA)"])
    r = client.get("/analyze", params={"referencia": REF})
    assert r.status_code == 422
    assert "PS" in r.json()["avisos"][0]


def test_sin_referencia_ni_coordenadas_da_422():
    assert client.get("/analyze").status_code == 422


def test_sin_recogida_disponible_usa_el_ejemplo(monkeypatch):
    monkeypatch.setattr(main, "_servidor", None)
    d = client.get("/analyze", params={"referencia": REF}).json()
    assert d["origen"] == "ejemplo"
    assert any("no está disponible" in a for a in d["avisos"])


# ---------------------------------------------------------------------------
# /sigpac
# ---------------------------------------------------------------------------

PARAMS = {"provincia": 47, "municipio": 136, "poligono": 2, "parcela": 12, "recinto": 2}


def test_sigpac_devuelve_el_recinto(con_recogida):
    con_recogida()
    d = client.get("/sigpac", params=PARAMS).json()
    assert d["referencia"] == {"provincia": 47, "municipio": 136, "agregado": 0, "zona": 0,
                               "poligono": 2, "parcela": 12, "recinto": 2}
    assert d["centro"] == {"lat": 41.6, "lon": -4.9}
    assert d["provincia_nombre"] == "Valladolid"
    assert d["uso_texto"] == "Tierra arable"
    assert d["regadio"] is False
    assert d["superficie_ha"] == 12.4
    assert d["descartado"] is False


def test_sigpac_que_no_existe_da_404(con_recogida):
    con_recogida(falla_sigpac=True)
    r = client.get("/sigpac", params=PARAMS)
    assert r.status_code == 404
    assert "No existe" in r.json()["error"]


def test_sigpac_sin_recogida_da_503(monkeypatch):
    monkeypatch.setattr(main, "_servidor", None)
    assert client.get("/sigpac", params=PARAMS).status_code == 503


def test_analyze_pasa_pendiente_y_vegetacion_al_motor(con_recogida):
    modis = {"estado": "ok", "campanas": [{"campana": a, "max_ndvi_mar_may": 0.3 + 0.01 * a % 7}
                                          for a in range(2011, 2015)]}
    con_recogida(fuentes={"modis": modis})
    d = client.get("/analyze", params={"referencia": REF}).json()
    assert d["parcela"]["pendiente_media_pct"] == 3.1
    assert d["confianza"]["nivel"] == "sin_dato"      # solo 4 campañas: pocas
    assert "satélite" in d["confianza"]["texto"]


def test_analyze_pasa_la_provincia_al_motor(con_recogida):
    con_recogida()
    d = client.get("/analyze", params={"referencia": REF}).json()
    assert d["parcela"]["provincia"] == 47
