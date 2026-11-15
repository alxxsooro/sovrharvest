"""
Tests del adaptador (motor/adaptador.py): salida de datos/recogida.py → contrato.

Los datos imitan el formato de recogida.py:
  power:     {"estado": "ok", "series": {"T2M_MAX": {"unidad": "°C", "datos": [["2020-01-01", 7.5], ...]}}}
  soilgrids: {"estado": "ok", "series": {"phh2o": {"media_0_30cm": 7.95}, ...}}
"""

from datetime import date, timedelta

import pytest

from motor.adaptador import desde_recogida, textura_usda
from motor.engine import run_motor

INI, FIN = date(2010, 1, 1), date(2014, 12, 31)


def _dias(ini=INI, fin=FIN):
    d = ini
    while d <= fin:
        yield d
        d += timedelta(days=1)


def power(quitar: set[date] = frozenset(), **especiales) -> dict:
    """
    Serie diaria neutra: 1 mm/día, Tmax 20 °C, Tmin 5 °C.
    especiales: {"T2M_MAX": {fecha: valor}, ...} para fijar días concretos.
    """
    base = {"T2M_MAX": 20.0, "T2M_MIN": 5.0, "PRECTOTCORR": 1.0}
    series = {}
    for p, v in base.items():
        cambios = especiales.get(p, {})
        datos = [[d.isoformat(), cambios.get(d, v)] for d in _dias() if d not in quitar]
        series[p] = {"unidad": "", "datos": datos}
    return {"estado": "ok", "fuente": "power", "series": series}


def soilgrids(**medias) -> dict:
    valores = {"phh2o": 7.95, "clay": 24.77, "sand": 40.9, "silt": 34.33, "soc": 15.43,
               "nitrogen": 1.9, "cec": 22.38, "bdod": 1.37, "wv0033": 33.9, "wv1500": 15.52}
    valores.update(medias)
    return {"estado": "ok", "fuente": "soilgrids",
            "series": {k: {"unidad": "", "media_0_30cm": v} for k, v in valores.items()}}


def sigpac(coef=0) -> dict:
    return {"estado": "ok", "fuente": "sigpac",
            "bruto": {"provincia": 47, "municipio": 136, "agregado": 0, "zona": 0, "poligono": 2,
                      "parcela": 12, "recinto": 2, "superficie": 12.4, "pendiente_media": 3.1,
                      "altitud": 760, "uso_sigpac": "TA", "coef_regadio": coef},
            "centroide": {"lat": 41.6, "lon": -4.9},
            "geojson": {"type": "Polygon", "coordinates": []},
            "avisos": []}


def error(nombre) -> dict:
    return {"estado": "error", "fuente": nombre, "error": "timeout"}


# ---------------------------------------------------------------------------
# Clima: definiciones de Persona A y campañas oct(Y-1) - jul(Y)
# ---------------------------------------------------------------------------

def test_campanas_completas_y_series_alineadas():
    c = desde_recogida({"power": power()})["clima"]
    # 2010 no tiene el otoño de 2009: la primera campaña completa es 2011
    assert c["anios"] == [2011, 2012, 2013, 2014]
    for clave in ("lluvia_otono_mm", "lluvia_primavera_mm", "dias_calor_mayo_30",
                  "heladas_invierno_menos8", "heladas_tardias"):
        assert len(c[clave]) == len(c["anios"])


def test_lluvia_de_otono_es_la_del_anio_anterior():
    # Llueve mucho solo en octubre de 2012 → cuenta para la campaña 2013
    lluvia = {d: 10.0 for d in _dias(date(2012, 10, 1), date(2012, 10, 31))}
    c = desde_recogida({"power": power(PRECTOTCORR=lluvia)})["clima"]
    otono = dict(zip(c["anios"], c["lluvia_otono_mm"]))
    assert otono[2013] == 91 + 31 * 9          # 91 días de sep-nov, 31 de ellos con 10 mm
    assert otono[2012] == otono[2014] == 91
    assert c["lluvia_primavera_mm"] == [92.0] * 4   # 1 mar - 31 may


def test_dias_de_calor_y_heladas():
    tmax = {date(2012, 5, d): 30.0 for d in (1, 2, 3)} | {date(2012, 6, 1): 35.0}
    tmin = (
        {date(2012, 12, d): -8.0 for d in (10, 11)}      # invierno de la campaña 2013
        | {date(2013, 2, 28): -9.0}
        | {date(2013, 3, d): 0.0 for d in range(1, 6)}    # heladas tardías 2013
        | {date(2013, 5, 2): -2.0}                        # mayo: no cuenta como tardía
    )
    c = desde_recogida({"power": power(T2M_MAX=tmax, T2M_MIN=tmin)})["clima"]
    por_anio = lambda k: dict(zip(c["anios"], c[k]))
    assert por_anio("dias_calor_mayo_30") == {2011: 0, 2012: 3, 2013: 0, 2014: 0}
    assert por_anio("heladas_invierno_menos8")[2013] == 3
    assert por_anio("heladas_tardias") == {2011: 0, 2012: 0, 2013: 5, 2014: 0}


def test_campana_con_huecos_se_descarta_y_avisa():
    huecos = {date(2012, 4, d) for d in range(1, 11)}   # 10 días sin dato en primavera
    r = desde_recogida({"power": power(quitar=huecos)})
    assert r["clima"]["anios"] == [2011, 2013, 2014]
    assert any("2012" in a for a in r["avisos"])


def test_resumen_y_umbrales():
    c = desde_recogida({"power": power()})["clima"]
    assert c["resumen"]["lluvia_primavera_media_40"] == 92.0
    assert c["umbral_primavera_seca_mm"] > 0
    assert c["umbral_primavera_humeda_mm"] > c["umbral_primavera_seca_mm"]


# ---------------------------------------------------------------------------
# Suelo
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("arcilla, arena, limo, esperada", [
    (5, 90, 5, "arenosa"),
    (14, 62, 24, "franco-arenosa"),
    (20, 40, 40, "franca"),
    (10, 20, 70, "franco-limosa"),
    (5, 5, 90, "limosa"),
    (25, 55, 20, "franco-arcillo-arenosa"),
    (28, 34, 38, "franco-arcillosa"),
    (32, 10, 58, "franco-arcillo-limosa"),
    (38, 50, 12, "arcillo-arenosa"),
    (45, 10, 45, "arcillo-limosa"),
    (55, 20, 25, "arcillosa"),
])
def test_textura_usda(arcilla, arena, limo, esperada):
    assert textura_usda(arcilla, arena, limo) == esperada


def test_suelo_con_nombres_y_unidades_del_contrato():
    s = desde_recogida({"soilgrids": soilgrids()})["suelo"]
    assert s["ph"] == 8.0
    assert s["calizo"] is True
    assert s["arcilla_pct"] == 24.77
    assert s["textura"] == "franca"
    assert s["agua_util_pct"] == pytest.approx(33.9 - 15.52, abs=0.01)


def test_suelo_acido_no_es_calizo():
    s = desde_recogida({"soilgrids": soilgrids(phh2o=6.3)})["suelo"]
    assert s["calizo"] is False


def test_suelo_sin_ph_no_se_evalua():
    r = desde_recogida({"soilgrids": soilgrids(phh2o=None)})
    assert r["suelo"] is None
    assert any("pH" in a for a in r["avisos"])


# ---------------------------------------------------------------------------
# SIGPAC, errores de fuentes y conexión con el motor
# ---------------------------------------------------------------------------

def test_sigpac():
    s = desde_recogida({"sigpac": sigpac()})["sigpac"]
    assert s["referencia_sigpac"] == "47-136-0-0-2-12-2"
    assert s["riego"] == "secano"
    assert s["pendiente_media_pct"] == 3.1
    assert desde_recogida({"sigpac": sigpac(coef=1)})["sigpac"]["riego"] == "regadio"


def test_fuente_con_error_sale_como_none_y_avisa():
    r = desde_recogida({"power": error("power"), "soilgrids": error("soilgrids"),
                        "modis": error("modis"), "imerg": error("imerg")})
    assert r["clima"] is None and r["suelo"] is None
    assert r["vegetacion"] is None and r["lluvia_imerg_mensual_mm"] is None
    assert len(r["avisos"]) == 4


def test_de_recogida_al_motor():
    datos = desde_recogida({"power": power(), "soilgrids": soilgrids(), "sigpac": sigpac()})
    parcela = {"rotacion_actual": ["trigo", "cebada", "trigo"],
               "riego": datos["sigpac"]["riego"], "prioridad": "ganar"}
    r = run_motor(parcela, datos["suelo"], datos["clima"])
    assert r["ranking"]
    assert {d["cultivo"] for d in r["descartadas"]} == {"altramuz"}   # pH 8 y calizo
    assert all(i["anios_buenos_40"] <= 4 for i in r["ranking"])


def test_motor_aguanta_todas_las_fuentes_caidas():
    datos = desde_recogida({"power": error("power"), "soilgrids": error("soilgrids")})
    r = run_motor({"prioridad": "ganar"}, datos["suelo"], datos["clima"] or {})
    assert len(r["ranking"]) == 6


def test_sigpac_desde_la_vista_del_servidor():
    # datos/servidor.py devuelve el recinto en "recinto" (sin "bruto")
    vista = sigpac()
    vista["recinto"] = vista.pop("bruto")
    assert desde_recogida({"sigpac": vista})["sigpac"]["pendiente_media_pct"] == 3.1


# ---------------------------------------------------------------------------
# Vegetación (MODIS): NDVI medio de mayo y nubes
# ---------------------------------------------------------------------------

from motor.adaptador import media_ndvi_mayo, ndvi_desde_appeears  # noqa: E402


def test_vegetacion_calcula_el_ndvi_medio_de_mayo():
    modis = {"estado": "ok", "campanas": [{"campana": 2020, "max_ndvi_mar_may": 0.85}],
             "series": {"ndvi": {"datos": [["2020-04-22", 0.9], ["2020-05-08", 0.7], ["2020-05-24", 0.5],
                                           ["2021-05-09", 0.4]]}}}
    v = desde_recogida({"modis": modis})["vegetacion"]
    por_anio = {c["campana"]: c for c in v["campanas"]}
    assert por_anio[2020]["media_ndvi_mayo"] == 0.6           # (0,7 + 0,5) / 2; abril no cuenta
    assert por_anio[2020]["max_ndvi_mar_may"] == 0.85          # lo de A se conserva
    assert por_anio[2021] == {"campana": 2021, "media_ndvi_mayo": 0.4}


def test_mayo_sin_las_imagenes_nubladas():
    from datetime import date
    puntos = [(date(2020, 5, 8), 0.7, False), (date(2020, 5, 24), 0.2, True), (date(2021, 5, 8), 0.3, True)]
    assert media_ndvi_mayo(puntos) == {2020: 0.7}               # 2021 solo tenía una nublada


CSV_APPEEARS = (
    "Category,ID,Date,MOD13Q1_061__250m_16_days_NDVI,"
    "MOD13Q1_061__250m_16_days_VI_Quality_MODLAND_Description,"
    "MOD13Q1_061__250m_16_days_VI_Quality_Mixed_Clouds_Description\n"
    "parcela,p1,2020-05-08,0.7,VI produced with good quality,No\n"
    "parcela,p1,2020-05-24,0.2,\"Pixel produced, but most probably cloudy\",No\n"
    "parcela,p1,2020-06-09,0.6,VI produced with good quality,Yes\n"
    "parcela,p1,2020-06-25,-0.3,VI produced with good quality,No\n"
)


def test_ndvi_desde_appeears():
    serie = ndvi_desde_appeears(CSV_APPEEARS)
    assert serie == [["2020-05-08", 0.7, False], ["2020-05-24", 0.2, True], ["2020-06-09", 0.6, True]]
    modis = {"estado": "ok", "series": {"ndvi": {"datos": serie}}}
    v = desde_recogida({"modis": modis})["vegetacion"]
    assert v["campanas"] == [{"campana": 2020, "media_ndvi_mayo": 0.7}]
    assert v["compuestos_nublados"] == 2


# ---------------------------------------------------------------------------
# Vigilancia del vigor (NDVI frente a los años anteriores en la misma época)
# ---------------------------------------------------------------------------

from motor.adaptador import vigilancia_ndvi  # noqa: E402


def _serie_ndvi(ultimo_valor, anios=range(2018, 2024), fecha=(4, 15)):
    """Un compuesto por año en la misma fecha; el último año con `ultimo_valor`."""
    pts = [(date(a, *fecha), 0.70 + 0.02 * (a % 2), False) for a in anios]
    pts.append((date(max(anios) + 1, *fecha), ultimo_valor, False))
    return pts


def test_vigor_normal():
    v = vigilancia_ndvi(_serie_ndvi(0.69), hoy=date(2024, 4, 20))
    assert v["ultima"]["estado"] == "normal"
    assert v["dias_desde_ultima"] == 5
    assert v["hace_un_anio"]["fecha"] == "2023-04-15"


def test_vigor_vigilar_y_alerta():
    assert vigilancia_ndvi(_serie_ndvi(0.58))["ultima"]["estado"] == "vigilar"
    assert vigilancia_ndvi(_serie_ndvi(0.40))["ultima"]["estado"] == "alerta"


def test_vigor_sin_cultivo_y_sin_referencia():
    pts = [(date(a, 8, 15), 0.20, False) for a in range(2018, 2025)]
    assert vigilancia_ndvi(pts)["ultima"]["estado"] == "sin_cultivo"
    pocos = _serie_ndvi(0.40, anios=range(2022, 2024))
    assert vigilancia_ndvi(pocos)["ultima"]["estado"] == "sin_referencia"


def test_vigor_sin_imagenes_nubladas():
    pts = _serie_ndvi(0.69) + [(date(2024, 4, 30), 0.10, True)]
    assert vigilancia_ndvi(pts)["ultima"]["fecha"] == "2024-04-15"
    assert vigilancia_ndvi([]) is None


def test_desde_recogida_trae_vigilancia():
    datos = [[f.isoformat(), v] for f, v, _ in _serie_ndvi(0.40)]
    out = desde_recogida({"modis": {"estado": "ok", "series": {"ndvi": {"datos": datos}}, "campanas": []}})
    assert out["vigilancia"]["ultima"]["estado"] == "alerta"
