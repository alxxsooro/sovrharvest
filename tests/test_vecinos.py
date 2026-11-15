"""
Tests de datos/vecinos.py (filtro de rotación por vecindad).

Sin red: el WMS de MCSNCyL y SIGPAC se simulan. Un test en vivo se activa con RUN_LIVE=1.
"""
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "datos"))
import vecinos as v  # noqa: E402


# ---------------------------------------------------------------- cultivos y leyendas
@pytest.mark.parametrize("nombre,esperado", [
    ("Cebada", "cebada"), ("CEBADA", "cebada"), ("Cebada secano", "cebada"), ("TRIGO REGADIO", "trigo"),
    ("Trigo", "trigo"), ("Guisantes", "guisante"), ("GUISANTES", "guisante"), ("Guisante", "guisante"),
    ("Veza", "veza"), ("Garbanzos", "garbanzo"), ("Lentejas", "lenteja"), ("Yeros", "yeros"),
    ("Alubias-Habas", "habas"), ("OTRAS LEGUMINOSAS GRANO", "leguminosa_grano"),
    ("Otras Leguminosas", "leguminosa_grano"), ("OTROS CEREALES", "cereal_otro"),
    ("Colza", "colza"), ("Girasol", "girasol"), ("FORRAJERAS", "forraje"), ("Erial", "sin_cultivo"),
    ("Viñedo", "otro"), ("VIÑEDO", "otro"), ("Olivar", "otro"), (None, "otro"), ("", "otro"),
])
def test_grupo_cultivo(nombre, esperado):
    assert v.grupo_cultivo(nombre) == esperado


@pytest.mark.parametrize("anio,codigo,esperado", [
    (2011, 5, "cebada"), (2011, 1, "trigo"), (2017, 5, "cebada"), (2019, 32, "cebada"),
    (2019, 31, "trigo"), (2022, 31, "trigo"), (2024, 31, "trigo"), (2024, 32, "cebada"),
    (2025, 6, "colza"), (2025, 7, "guisante"), (2025, 54, "garbanzo"), (2025, 55, "lenteja"), (2025, 50, "girasol"),
])
def test_leyendas_reales_por_anio(anio, codigo, esperado):
    """Los códigos cambian entre años (cebada = 5 hasta 2018 y 32 después): la leyenda de cada año manda."""
    leyenda = v.leer_leyenda(anio)
    assert leyenda, f"falta datos/mcsncyl/leyenda_{anio}.csv"
    assert v.grupo_cultivo(leyenda[codigo]) == esperado


def test_leyenda_inexistente_vacia():
    assert v.leer_leyenda(1900) == {}


def test_hay_leyenda_de_cada_anio_2011_a_2025():
    for a in range(2011, 2026):
        assert v.leer_leyenda(a), a


def test_parsear_feature_info():
    xml = ('<?xml version="1.0"?><FeatureInfoResponse xmlns="http://www.esri.com/wms"> '
           '<FIELDS PixelValue="32" OID="18" Land_Cover="Barley" Count="66170470" COD="32" Cubierta="Cebada"></FIELDS>'
           '</FeatureInfoResponse>')
    assert v.parsear_feature_info(xml) == (32, "Cebada")
    xml2 = '<FIELDS PixelValue="31" OID="11" Count="306783634"></FIELDS>'
    assert v.parsear_feature_info(xml2) == (31, None)
    assert v.parsear_feature_info("<FeatureInfoResponse></FeatureInfoResponse>") == (None, None)


def test_es_hospedante_genericos():
    assert v.es_hospedante("trigo", ["trigo", "cebada"])
    assert not v.es_hospedante("colza", ["trigo", "cebada"])
    assert v.es_hospedante("cereal_otro", ["trigo"])               # clase genérica: conservador
    assert v.es_hospedante("leguminosa_grano", ["guisante"])
    assert not v.es_hospedante("leguminosa_grano", ["girasol", "colza"])


def test_cultivo_punto_usa_leyenda_y_cae_al_nombre(monkeypatch):
    class R:
        def __init__(self, t): self.content = t.encode()

    xml = lambda attrs: R(f'<FeatureInfoResponse><FIELDS {attrs}></FIELDS></FeatureInfoResponse>')
    capas = {2024: "_024-X", 2026: "_026-X"}
    leyendas = {2024: {31: "Trigo"}, 2026: {}}
    respuestas = {"2024": xml('PixelValue="31" Count="1"'), "2026": xml('PixelValue="32" Cubierta="Cebada" Count="1"')}
    monkeypatch.setattr(v, "http_get", lambda url, **k: respuestas["2024" if "_024" in url else "2026"])
    assert v.cultivo_punto(41.6, -4.9, 2024, capas, leyendas)["grupo"] == "trigo"       # por leyenda
    assert v.cultivo_punto(41.6, -4.9, 2026, capas, leyendas)["grupo"] == "cebada"      # por el nombre del WMS
    assert "error" in v.cultivo_punto(41.6, -4.9, 2010, capas, leyendas)                # año sin capa
    monkeypatch.setattr(v, "http_get", lambda url, **k: xml('PixelValue="100" Count="1"'))
    r = v.cultivo_punto(41.6, -4.9, 2024, capas, {2024: {}})
    assert r["grupo"] == "desconocido" and "error" not in r                             # código fuera de leyenda


def test_cultivo_punto_error_de_red_no_lanza(monkeypatch):
    def falla(url, **k): raise RuntimeError("timeout")
    monkeypatch.setattr(v, "http_get", falla)
    assert "timeout" in v.cultivo_punto(41.6, -4.9, 2024, {2024: "_024-X"}, {})["error"]


# ---------------------------------------------------------------- geometría y vecinos
def test_puntos_de_muestreo_dentro_del_radio_y_ordenados():
    pts = v.puntos_muestreo(41.6, -4.9, 1000, 400)
    assert pts and (41.6, -4.9) not in pts
    ds = [v.distancia_m(41.6, -4.9, la, lo) for la, lo in pts]
    assert max(ds) <= 1000 * 1.01
    assert all(b >= a - 1 for a, b in zip(ds, ds[1:]))      # no decrece (1 m de tolerancia por redondeo)


def test_distancia_aproximada():
    assert v.distancia_m(41.6, -4.9, 41.61, -4.9) == pytest.approx(1113, abs=5)


def _rec(pol, uso="TA", coef=0, lat=41.6, lon=-4.9, d=0.0003):
    wkt = (f"POLYGON(({lon - d} {lat - d},{lon + d} {lat - d},{lon + d} {lat + d},"
           f"{lon - d} {lat + d},{lon - d} {lat - d}))")
    return {"provincia": 47, "municipio": 136, "agregado": 0, "zona": 0, "poligono": pol, "parcela": 1, "recinto": 1,
            "uso_sigpac": uso, "coef_regadio": coef, "superficie": 1.5, "wkt": wkt}


def test_buscar_vecinos_filtra_uso_regadio_y_duplicados(monkeypatch):
    tabla = iter([_rec(1), _rec(1), _rec(2, uso="FO"), _rec(3, coef=50), None, _rec(4), _rec(99)])

    def falso(lat, lon):
        return next(tabla, None)

    monkeypatch.setattr(v, "recinto_en_punto", falso)
    vec, desc = v.buscar_vecinos(41.6, -4.9, "47-136-0-0-99-1-1", 800, 400, 10, workers=1)
    refs = {x["referencia"] for x in vec}
    assert refs == {"47-136-0-0-1-1-1", "47-136-0-0-4-1-1"}      # repetido contado una vez; el propio (99) excluido
    assert desc == {"uso_FO": 1, "regadio": 1}


def test_buscar_vecinos_respeta_maximo(monkeypatch):
    n = iter(range(1, 100))
    monkeypatch.setattr(v, "recinto_en_punto", lambda la, lo: _rec(next(n)))
    vec, _ = v.buscar_vecinos(41.6, -4.9, "x", 1500, 400, 5, workers=1)
    assert len(vec) == 5
    assert [x["distancia_m"] for x in vec] == sorted(x["distancia_m"] for x in vec)


# ---------------------------------------------------------------- reglas de enfermedad
def H(**por_anio):
    """H(a2024='trigo', ...) → historial {2024: {'grupo': 'trigo'}}"""
    return {int(k[1:]): {"grupo": g} for k, g in por_anio.items()}


def historial_constante(grupo, ini=2022, fin=2026):
    return {a: {"grupo": grupo} for a in range(ini, fin + 1)}


def vecinos_de(*historiales):
    return [{"referencia": f"v{i}", "historial": h} for i, h in enumerate(historiales)]


def test_cereal_sobre_cereal_se_evita_y_legumbres_sin_senal():
    propio = historial_constante("cebada")
    vec = vecinos_de(*[historial_constante("trigo") for _ in range(4)])
    _, dec = v.evaluar(propio, vec, 2026)
    assert dec["trigo"]["decision"] == "evitar"
    assert dec["cebada"]["decision"] == "evitar"
    # La rizoctonia comparte hospedantes entre cereales y leguminosas: frena también las legumbres
    assert dec["guisante"]["decision"] == "evitar"
    assert {m["enfermedad"].split(" (")[0] for m in dec["guisante"]["motivos"]} == {"Rizoctonia"}
    assert dec["colza"]["decision"] == "sin_senal"


def test_vecinos_con_girasol_repetido_frenan_colza_y_guisante():
    """Esclerotinia (girasol, colza, guisante): rotación de 4 años; vecinos con girasol 4 de 4 años."""
    propio = historial_constante("sin_cultivo")
    vec = vecinos_de(*[historial_constante("girasol") for _ in range(3)])
    _, dec = v.evaluar(propio, vec, 2026)
    assert dec["colza"]["decision"] == "evitar"
    assert dec["guisante"]["decision"] == "evitar"
    assert dec["girasol"]["decision"] == "evitar"
    assert dec["trigo"]["decision"] == "sin_senal"
    motivos = {m["enfermedad"] for m in dec["colza"]["motivos"]}
    assert any("Esclerotinia" in m for m in motivos)


def test_un_solo_vecino_con_hospedante_no_basta():
    propio = historial_constante("trigo")
    vec = vecinos_de(historial_constante("girasol"), *[historial_constante("cebada") for _ in range(9)])
    _, dec = v.evaluar(propio, vec, 2026)
    assert dec["colza"]["decision"] == "sin_senal"          # intensidad media 0,1 < 0,25 (umbral estimado)


def test_precaucion_en_nivel_intermedio():
    propio = historial_constante("trigo")
    # 3 de 10 vecinos con girasol todos los años de la ventana de 4 → intensidad 0,3
    vec = vecinos_de(*([historial_constante("girasol")] * 3 + [historial_constante("cebada")] * 7))
    _, dec = v.evaluar(propio, vec, 2026)
    assert dec["colza"]["decision"] == "precaucion"


def test_ventana_corta_enfermedad_aerea_solo_mira_el_ultimo_anio():
    propio = H(a2025="girasol", a2026="girasol")
    # los vecinos tuvieron cebada solo hasta 2025; en 2026 ya no (ventana de roya parda = 1 año)
    vec = vecinos_de(*[H(a2025="cebada", a2026="colza") for _ in range(4)])
    enf, _ = v.evaluar(propio, vec, 2026)
    assert "roya_parda" not in {e["id"] for e in enf}


def test_enfermedad_aerea_nunca_llega_a_evitar_por_si_sola():
    """Roya parda, oídio y fusariosis de espiga: la ficha no da rotación → tope 'precaución'."""
    cat = [e for e in v.cargar_catalogo() if e["id"] == "roya_parda"]
    propio = historial_constante("trigo")
    vec = vecinos_de(*[historial_constante("trigo") for _ in range(4)])
    _, dec = v.evaluar(propio, vec, 2026, catalogo=cat)
    assert dec["trigo"]["decision"] == "precaucion"
    assert dec["cebada"]["decision"] == "precaucion"


def test_enfermedad_de_semilla_no_se_deduce_del_vecindario():
    cat = [e for e in v.cargar_catalogo() if e["id"] == "bacteriosis_guisante"]
    vec = vecinos_de(*[historial_constante("guisante") for _ in range(5)])
    enf, dec = v.evaluar(historial_constante("trigo"), vec, 2026, catalogo=cat)
    assert dec["guisante"]["decision"] == "sin_senal" and enf == []
    # pero si el propio recinto tuvo guisante, sí cuenta
    _, dec2 = v.evaluar(historial_constante("guisante"), vec, 2026, catalogo=cat)
    assert dec2["guisante"]["decision"] == "evitar"


def test_clases_genericas_cuentan_como_hospedante():
    propio = historial_constante("trigo")
    vec = vecinos_de(*[historial_constante("leguminosa_grano") for _ in range(3)])
    _, dec = v.evaluar(propio, vec, 2026)
    assert dec["lenteja"]["decision"] != "sin_senal"


def test_sin_vecinos_solo_cuenta_el_propio():
    enf, dec = v.evaluar(historial_constante("girasol"), [], 2026)
    assert dec["colza"]["decision"] == "evitar"          # esclerotinia: girasol propio 4 de 4 años
    assert all(e["vecinos_total"] == 0 for e in enf)


def test_historial_con_huecos_y_errores_no_rompe():
    propio = {2025: {"error": "x"}, 2026: {"grupo": "trigo"}}
    vec = vecinos_de({2026: {"grupo": "desconocido"}}, {})
    enf, dec = v.evaluar(propio, vec, 2026)
    assert set(dec) == set(v.CANDIDATOS)


def test_catalogo_bien_formado():
    cat = v.cargar_catalogo()
    ids = [e["id"] for e in cat]
    assert len(ids) == len(set(ids)) >= 12
    for e in cat:
        assert e["fuente"].startswith("https://plagas.itacyl.es/")
        assert e["transmision"] in {"suelo", "aire", "semilla"}
        assert e["ventana_anios"] >= 1 and e["hospedantes"]
        assert e.get("max_nivel", "evitar") in {"precaucion", "evitar"}


def test_todo_candidato_es_hospedante_de_alguna_enfermedad():
    cat = v.cargar_catalogo()
    for c in v.CANDIDATOS:
        assert any(v.es_hospedante(c, e["hospedantes"]) for e in cat), c


# ---------------------------------------------------------------- en vivo
@pytest.mark.skipif(os.environ.get("RUN_LIVE") != "1", reason="usa red: RUN_LIVE=1 para ejecutarlo")
def test_en_vivo_punto_de_prueba_historial_conocido():
    capas = v.capas_wms()
    assert {2019, 2026} <= set(capas)
    leyendas = {a: v.leer_leyenda(a) for a in capas if a >= 2019}
    h = v.historial(41.6, -4.9, [2019, 2022, 2024, 2026], capas, leyendas)
    assert all("grupo" in r and "error" not in r for r in h.values()), h
    assert {r["grupo"] for r in h.values()} <= {"trigo", "cebada", "forraje", "otro", "desconocido", "sin_cultivo"}
