"""
Tests del motor de reglas (motor/engine.py).

Cada test parte de una parcela "neutra" (suelo sin
problemas, clima sin ningún año malo) y cambia solo lo que quiere probar.
Ejecutar: pytest
"""

import copy

import pytest

from motor.engine import LEGUMINOSAS, _PAC_HASTA_70_HA, run_motor

N_ANIOS = 20
TODAS = set(LEGUMINOSAS)
REQUIEREN_DRENAJE = {k for k, v in LEGUMINOSAS.items() if v["requiere_drenaje"]}


# ---------------------------------------------------------------------------
# Datos base
# ---------------------------------------------------------------------------

def parcela(**cambios) -> dict:
    p = {
        "lat": 41.88,
        "lon": -5.04,
        "nombre": "Parcela de test",
        "rotacion_actual": ["trigo", "cebada", "trigo"],
        "riego": "secano",
        "prioridad": "ganar",
    }
    p.update(cambios)
    return p


def suelo(**cambios) -> dict:
    # pH 6,5 y sin cal: ninguna leguminosa se descarta por suelo
    s = {
        "ph": 6.5,
        "arcilla_pct": 20,
        "arena_pct": 40,
        "limo_pct": 40,
        "carbono_organico_g_kg": 15,
        "nitrogeno_g_kg": 1.5,
        "calizo": False,
        "textura": "franca",
    }
    s.update(cambios)
    return s


def clima(n: int = N_ANIOS, **series) -> dict:
    """Clima sin ningún año malo para ningún cultivo. `series` sustituye listas enteras."""
    c = {
        "anios": list(range(2025 - n + 1, 2026)),
        "lluvia_otono_mm":         [150.0] * n,
        "lluvia_primavera_mm":     [130.0] * n,   # > mínimos y < 150 (rabia del garbanzo)
        "dias_calor_mayo_30":      [0] * n,
        "heladas_invierno_menos8": [0] * n,
        "heladas_tardias":         [0] * n,
        "umbral_primavera_seca_mm": 120,
    }
    c.update(series)
    return c


def con_anios_malos(clave: str, valor_malo: float, k: int, n: int = N_ANIOS, normal: float | None = None) -> list:
    """Serie con los k últimos años malos."""
    base = clima(n)[clave][0] if normal is None else normal
    return [base] * (n - k) + [valor_malo] * k


def motor(p=None, s=None, c=None) -> dict:
    return run_motor(
        parcela() if p is None else p,
        suelo() if s is None else s,
        clima() if c is None else c,
    )


def por_cultivo(resultado: dict) -> dict:
    return {item["cultivo"]: item for item in resultado["ranking"]}


def descartadas(resultado: dict) -> set:
    return {d["cultivo"] for d in resultado["descartadas"]}


def en_ranking(resultado: dict) -> set:
    return {item["cultivo"] for item in resultado["ranking"]}


# ---------------------------------------------------------------------------
# 1. Forma de la respuesta (contrato)
# ---------------------------------------------------------------------------

CAMPOS_RANKING = {
    "cultivo", "nombre", "puesto", "rotacion", "valor_base_eur_ha_3c",
    "credito_n_kg_ha", "anios_buenos_40", "anios_buenos_15", "riesgo_principal",
    "motivos", "datos_que_faltan", "revisar_con_tecnico",
}


def test_devuelve_todos_los_bloques():
    r = motor()
    assert set(r) >= {"rotacion_actual", "ranking", "descartadas", "calendario", "avisos"}
    assert set(r["rotacion_actual"]) >= {"cultivos", "valor_eur_ha_3c", "anios_buenos_40", "anios_buenos_15"}
    assert r["avisos"], "siempre debe haber avisos"


def test_campos_del_ranking_y_puestos_seguidos():
    r = motor()
    for item in r["ranking"]:
        assert set(item) >= CAMPOS_RANKING
        assert not any(k.startswith("_") for k in item), "no deben salir campos internos"
        assert isinstance(item["motivos"], list) and item["motivos"]
    assert [i["puesto"] for i in r["ranking"]] == list(range(1, len(r["ranking"]) + 1))


def test_cada_leguminosa_aparece_una_sola_vez():
    for s in (suelo(), suelo(calizo=True, ph=8.1), suelo(arcilla_pct=58)):
        r = motor(s=s)
        cultivos = [i["cultivo"] for i in r["ranking"]] + [d["cultivo"] for d in r["descartadas"]]
        assert sorted(cultivos) == sorted(TODAS)


def test_valor_base_no_incluye_credito_de_nitrogeno():
    # El precio del N no cambia valor_base (la web suma credito_n × precio_n aparte)
    sin_n = por_cultivo(run_motor(parcela(), suelo(), clima(), precio_n_eur_kg=0.0))
    caro = por_cultivo(run_motor(parcela(), suelo(), clima(), precio_n_eur_kg=5.0))
    for clave in sin_n:
        assert sin_n[clave]["valor_base_eur_ha_3c"] == caro[clave]["valor_base_eur_ha_3c"]
        assert sin_n[clave]["credito_n_kg_ha"] == LEGUMINOSAS[clave]["credito_n_kg_ha"]
    # valor_base = margen de la leguminosa + trigo + cebada + PAC: lo que no es la
    # leguminosa es igual para todas
    resto = [i["valor_base_eur_ha_3c"] - i["margen_campana_eur_ha"] for i in sin_n.values()]
    assert max(resto) - min(resto) < 0.2                       # solo redondeo


# ---------------------------------------------------------------------------
# 2. Sin restricciones del agricultor
# ---------------------------------------------------------------------------

def test_sin_problemas_de_suelo_entran_todas():
    r = motor()
    assert en_ranking(r) == TODAS
    assert r["descartadas"] == []


def test_ignora_restricciones_aunque_lleguen():
    # Formato antiguo del contrato: el motor ya no descarta por comprador, ganado ni maquinaria
    p = parcela(restricciones={
        "comprador_legumbre": False, "ganado_cerca": False, "maquinaria_leguminosa": False,
    })
    assert en_ranking(motor(p=p)) == TODAS


# ---------------------------------------------------------------------------
# 3. Suelo
# ---------------------------------------------------------------------------

def test_suelo_calizo_descarta_altramuz():
    r = motor(s=suelo(calizo=True))
    assert "altramuz" in descartadas(r)
    motivo = next(d["motivo"] for d in r["descartadas"] if d["cultivo"] == "altramuz")
    assert "calizo" in motivo


def test_ph_muy_alcalino_descarta_las_que_no_lo_toleran():
    r = motor(s=suelo(ph=8.8, calizo=True))
    assert descartadas(r) == {"guisante", "yeros", "altramuz", "veza_avena"}
    assert en_ranking(r) == {"lenteja", "garbanzo"}


def test_ph_acido_descarta_garbanzo():
    r = motor(s=suelo(ph=5.8))
    assert "garbanzo" in descartadas(r)
    assert "lenteja" in en_ranking(r)


def test_suelo_encharcable_descarta_las_que_necesitan_drenaje():
    r = motor(s=suelo(arcilla_pct=58))
    assert descartadas(r) == REQUIEREN_DRENAJE
    assert en_ranking(r) == TODAS - REQUIEREN_DRENAJE


def test_suelo_pesado_penaliza_y_lo_explica():
    normal = por_cultivo(motor())
    pesado = por_cultivo(motor(s=suelo(arcilla_pct=45)))
    assert pesado["guisante"]["valor_base_eur_ha_3c"] < normal["guisante"]["valor_base_eur_ha_3c"]
    assert any("Suelo pesado" in m for m in pesado["guisante"]["motivos"])
    # Los yeros no necesitan drenaje: no cambian
    assert pesado["yeros"]["valor_base_eur_ha_3c"] == normal["yeros"]["valor_base_eur_ha_3c"]


def test_textura_arcillosa_sin_porcentaje_cuenta_como_drenaje_malo():
    r = por_cultivo(motor(s=suelo(arcilla_pct=None, textura="arcillosa")))
    assert any("Suelo pesado" in m for m in r["guisante"]["motivos"])


def test_cal_penaliza_al_guisante_pero_no_a_la_lenteja():
    sin_cal = por_cultivo(motor())
    con_cal = por_cultivo(motor(s=suelo(calizo=True)))
    assert con_cal["guisante"]["valor_base_eur_ha_3c"] < sin_cal["guisante"]["valor_base_eur_ha_3c"]
    assert con_cal["lenteja"]["valor_base_eur_ha_3c"] == sin_cal["lenteja"]["valor_base_eur_ha_3c"]


# ---------------------------------------------------------------------------
# 4. Clima
# ---------------------------------------------------------------------------

def test_sin_anios_malos_todos_son_buenos():
    r = motor()
    for item in r["ranking"]:
        assert item["anios_buenos_40"] == N_ANIOS
        assert item["anios_buenos_15"] == 15
        assert item["riesgo_principal"].startswith("Sin riesgo")


def test_primavera_seca_cuenta_como_anio_malo():
    c = clima(lluvia_primavera_mm=con_anios_malos("lluvia_primavera_mm", 40.0, k=3))
    g = por_cultivo(motor(c=c))["guisante"]
    assert g["anios_buenos_40"] == N_ANIOS - 3
    assert g["anios_buenos_15"] == 15 - 3
    assert g["riesgo_principal"].startswith("Sequía")


def test_mas_sequia_menos_valor():
    valores = []
    for k in (0, 3, 6, 10):
        c = clima(lluvia_primavera_mm=con_anios_malos("lluvia_primavera_mm", 40.0, k=k))
        valores.append(por_cultivo(motor(c=c))["guisante"]["valor_base_eur_ha_3c"])
    assert valores == sorted(valores, reverse=True)
    assert len(set(valores)) == len(valores)


def test_primavera_muy_humeda_sube_al_guisante_y_baja_al_garbanzo():
    normal = por_cultivo(motor())
    c = clima(lluvia_primavera_mm=con_anios_malos("lluvia_primavera_mm", 200.0, k=5))
    humeda = por_cultivo(motor(c=c))
    # Margen del propio garbanzo (el trigo y la cebada de detrás sí rinden más con lluvia)
    assert humeda["garbanzo"]["margen_campana_eur_ha"] < normal["garbanzo"]["margen_campana_eur_ha"]
    assert "rabia" in humeda["garbanzo"]["riesgo_principal"]
    # El guisante y la veza-avena rinden más en primaveras húmedas
    assert humeda["guisante"]["rendimiento_esperado_kg_ha"] > normal["guisante"]["rendimiento_esperado_kg_ha"]
    assert humeda["veza_avena"]["rendimiento_esperado_kg_ha"] > normal["veza_avena"]["rendimiento_esperado_kg_ha"]


def test_heladas_de_invierno_afectan_a_siembras_de_otono_no_a_la_lenteja():
    normal = por_cultivo(motor())
    c = clima(heladas_invierno_menos8=con_anios_malos("heladas_invierno_menos8", 12, k=5))
    frio = por_cultivo(motor(c=c))
    assert frio["guisante"]["valor_base_eur_ha_3c"] < normal["guisante"]["valor_base_eur_ha_3c"]
    assert frio["lenteja"]["valor_base_eur_ha_3c"] == normal["lenteja"]["valor_base_eur_ha_3c"]
    assert frio["garbanzo"]["valor_base_eur_ha_3c"] == normal["garbanzo"]["valor_base_eur_ha_3c"]


def test_otono_seco_afecta_a_siembras_de_otono():
    normal = por_cultivo(motor())
    c = clima(lluvia_otono_mm=con_anios_malos("lluvia_otono_mm", 20.0, k=5))
    seco = por_cultivo(motor(c=c))
    assert seco["guisante"]["anios_buenos_15"] == 15 - 5
    assert seco["guisante"]["valor_base_eur_ha_3c"] < normal["guisante"]["valor_base_eur_ha_3c"]
    assert seco["lenteja"]["anios_buenos_15"] == 15


def test_rotacion_actual_pierde_valor_con_sequia():
    normal = motor()["rotacion_actual"]
    c = clima(lluvia_primavera_mm=con_anios_malos("lluvia_primavera_mm", 40.0, k=8))
    seca = motor(c=c)["rotacion_actual"]
    assert seca["valor_eur_ha_3c"] < normal["valor_eur_ha_3c"]
    assert seca["anios_buenos_15"] == 15 - 8


def test_umbral_de_sequia_del_cereal_viene_del_clima():
    # 110 mm: malo con umbral 120, bueno con umbral 100
    lluvia = [110.0] * N_ANIOS
    con_120 = motor(c=clima(lluvia_primavera_mm=lluvia, umbral_primavera_seca_mm=120))
    con_100 = motor(c=clima(lluvia_primavera_mm=lluvia, umbral_primavera_seca_mm=100))
    assert con_120["rotacion_actual"]["anios_buenos_40"] == 0
    assert con_100["rotacion_actual"]["anios_buenos_40"] == N_ANIOS


# ---------------------------------------------------------------------------
# 5. Prioridad del agricultor
# ---------------------------------------------------------------------------

def test_prioridad_ganar_ordena_por_valor():
    r = motor(p=parcela(prioridad="ganar"), s=suelo(calizo=True, ph=8.1))
    valores = [i["valor_base_eur_ha_3c"] for i in r["ranking"]]
    assert valores == sorted(valores, reverse=True)


def test_prioridad_riesgo_sube_la_mas_segura():
    # Primavera de 55 mm todos los años: mala para la lenteja (mín. 60), buena para el garbanzo (mín. 50)
    c = clima(lluvia_primavera_mm=[55.0] * N_ANIOS)
    riesgo = [i["cultivo"] for i in motor(p=parcela(prioridad="riesgo"), c=c)["ranking"]]
    assert riesgo.index("garbanzo") < riesgo.index("lenteja")
    assert riesgo[0] == "garbanzo"


def test_prioridad_suelo_premia_mas_si_hay_poca_materia_organica():
    from motor.engine import _factor_materia_organica, _score
    assert _factor_materia_organica(5) > _factor_materia_organica(15) > _factor_materia_organica(25)
    assert _score(100, 10, 15, "suelo", 30) == 130
    assert _score(100, 10, 15, "ganar", 30) == 100


# ---------------------------------------------------------------------------
# 6. Robustez
# ---------------------------------------------------------------------------

def test_anios_desordenados_dan_el_mismo_resultado():
    c = clima(
        lluvia_primavera_mm=con_anios_malos("lluvia_primavera_mm", 40.0, k=4),
        dias_calor_mayo_30=con_anios_malos("dias_calor_mayo_30", 8, k=2),
    )
    al_reves = copy.deepcopy(c)
    for clave, valor in al_reves.items():
        if isinstance(valor, list):
            al_reves[clave] = valor[::-1]
    assert motor(c=al_reves)["ranking"] == motor(c=c)["ranking"]


def test_serie_que_falta_avisa_y_no_falla():
    c = clima()
    del c["heladas_invierno_menos8"]
    r = motor(c=c)
    assert r["ranking"]
    assert any("heladas_invierno_menos8" in a for a in r["avisos"])


def test_series_de_distinta_longitud_avisan():
    c = clima(lluvia_otono_mm=[150.0] * (N_ANIOS - 5))
    r = motor(c=c)
    assert any("misma longitud" in a for a in r["avisos"])


def test_sin_clima_no_falla_ni_inventa_riesgo():
    r = motor(c={})
    assert r["ranking"]
    for item in r["ranking"]:
        assert item["riesgo_principal"] == "Sin datos de clima para evaluar el riesgo"
        assert item["anios_buenos_40"] == 0
    assert any("No hay datos de clima" in a for a in r["avisos"])


def test_suelo_vacio_no_falla_y_pide_la_textura():
    r = motor(s={})
    assert r["ranking"]
    g = por_cultivo(r)["guisante"]
    assert any("Textura" in d for d in g["datos_que_faltan"])


def test_bloque_de_suelo_ausente_no_inventa_ph():
    # SoilGrids con estado "error": el adaptador manda suelo=None
    r = run_motor(parcela(), None, clima())
    assert en_ranking(r) == TODAS, "sin pH no se puede descartar nada por suelo"
    assert any("No hay datos de suelo" in a for a in r["avisos"])
    g = por_cultivo(r)["guisante"]
    assert any("pH del suelo" in d for d in g["datos_que_faltan"])
    assert not any("pH" in m for m in g["motivos"])


def test_regadio_no_cuenta_la_sequia():
    c = clima(lluvia_primavera_mm=[40.0] * N_ANIOS)
    secano = por_cultivo(motor(p=parcela(riego="secano"), c=c))
    regadio = motor(p=parcela(riego="regadio"), c=c)
    assert secano["guisante"]["anios_buenos_40"] == 0
    assert por_cultivo(regadio)["guisante"]["anios_buenos_40"] == N_ANIOS
    assert any("regadío" in a for a in regadio["avisos"])


# ---------------------------------------------------------------------------
# 7. Factores (tabla comparativa de la interfaz, contrato v2)
# ---------------------------------------------------------------------------

FACTORES = {"sequia", "calor", "heladas", "suelo", "dinero"}
NIVELES = {"bien", "regular", "mal"}


def factores(resultado, cultivo):
    return por_cultivo(resultado)[cultivo]["factores"]


def test_cada_leguminosa_trae_sus_cinco_factores():
    r = motor()
    for item in r["ranking"]:
        assert set(item["factores"]) == FACTORES
        for f in item["factores"].values():
            assert f["nivel"] in NIVELES
            assert f["texto"] and f["texto"][0].isupper() or f["texto"].startswith("pH")


def test_sin_anios_malos_el_clima_sale_bien():
    f = factores(motor(), "guisante")
    for clave in ("sequia", "calor", "heladas"):
        assert f[clave]["nivel"] == "bien"
        assert f[clave]["texto"].startswith("Ning")


@pytest.mark.parametrize("k, nivel", [(3, "bien"), (5, "regular"), (6, "regular"), (8, "mal")])
def test_nivel_de_sequia_segun_anios_malos(k, nivel):
    c = clima(lluvia_primavera_mm=con_anios_malos("lluvia_primavera_mm", 40.0, k=k))
    f = factores(motor(c=c), "guisante")["sequia"]
    assert f["nivel"] == nivel
    assert f" {k} de las últimas 15" in f["texto"]


def test_heladas_juntan_las_de_primavera_y_las_de_invierno():
    c = clima(
        heladas_tardias=con_anios_malos("heladas_tardias", 30, k=3),
        heladas_invierno_menos8=[0] * (N_ANIOS - 6) + [12] * 3 + [0] * 3,
    )
    f = factores(motor(c=c), "guisante")["heladas"]
    assert f["nivel"] == "regular"          # 6 de 15 años con alguna helada dañina
    assert "de primavera" in f["texto"] and "de invierno" in f["texto"]


def test_en_regadio_la_sequia_sale_bien():
    c = clima(lluvia_primavera_mm=[40.0] * N_ANIOS)
    f = factores(motor(p=parcela(riego="regadio"), c=c), "guisante")["sequia"]
    assert f["nivel"] == "bien"
    assert "riego" in f["texto"]


def test_sin_clima_no_se_juzga_el_clima():
    f = factores(motor(c={}), "guisante")
    assert set(f) == {"suelo", "dinero"}


def test_factor_suelo():
    assert factores(motor(), "guisante")["suelo"]["nivel"] == "bien"
    assert factores(motor(), "guisante")["suelo"]["texto"].startswith("pH 6,5")
    calizo = motor(s=suelo(calizo=True))
    assert factores(calizo, "guisante")["suelo"]["nivel"] == "regular"
    assert "clorosis" in factores(calizo, "guisante")["suelo"]["texto"]
    assert factores(calizo, "lenteja")["suelo"]["nivel"] == "bien"
    calizo_y_pesado = motor(s=suelo(calizo=True, arcilla_pct=45))
    assert factores(calizo_y_pesado, "guisante")["suelo"]["nivel"] == "mal"
    assert "suelo" not in factores(run_motor(parcela(), None, clima()), "guisante")


def test_factor_dinero_cuenta_el_ahorro_de_nitrogeno():
    # Yeros frente a la rotación actual: se busca el precio del N que deja cada nivel
    base = run_motor(parcela(), suelo(), clima(), precio_n_eur_kg=0.0)
    yeros, actual = por_cultivo(base)["yeros"], base["rotacion_actual"]["valor_eur_ha_3c"]
    n = yeros["credito_n_kg_ha"]
    falta = actual - yeros["valor_base_eur_ha_3c"]            # lo que le falta para igualar
    assert falta > 0.1 * actual                                # con N gratis, sale "mal"
    for precio, nivel in ((0.0, "mal"), ((falta - 0.05 * actual) / n, "regular"), ((falta + 20) / n, "bien")):
        r = run_motor(parcela(), suelo(), clima(), precio_n_eur_kg=precio)
        assert factores(r, "yeros")["dinero"]["nivel"] == nivel, (precio, nivel)


def test_descartadas_dicen_su_factor():
    r = motor(s=suelo(calizo=True, arcilla_pct=58))
    assert r["descartadas"]
    assert all(d["factor"] == "suelo" for d in r["descartadas"])


def test_nulls_del_contrato_v4_no_cuentan():
    # Calor y heladas solo desde 2000 (null antes): un null no es año malo ni bueno para ese riesgo
    n_null = 8
    calor = [None] * n_null + [0] * (N_ANIOS - n_null)
    con_nulls = motor(c=clima(dias_calor_mayo_30=calor, heladas_tardias=calor))
    sin_nulls = motor()
    assert con_nulls["ranking"] == sin_nulls["ranking"]
    # Si todos los años con dato son malos, la penalización es la misma que sin nulls
    calor_malo = [None] * n_null + [10] * (N_ANIOS - n_null)
    a = por_cultivo(motor(c=clima(dias_calor_mayo_30=calor_malo)))["guisante"]
    b = por_cultivo(motor(c=clima(dias_calor_mayo_30=[10] * N_ANIOS)))["guisante"]
    assert a["valor_base_eur_ha_3c"] == b["valor_base_eur_ha_3c"]


def test_serie_entera_null_avisa():
    r = motor(c=clima(heladas_invierno_menos8=[None] * N_ANIOS))
    assert any("ningún dato" in a for a in r["avisos"])


# ---------------------------------------------------------------------------
# 8. Agua útil, pendiente y confianza (MODIS)
# ---------------------------------------------------------------------------

def test_suelo_que_guarda_agua_aguanta_mejor_la_sequia():
    # 90 mm todos los años: seco para el guisante (100 mm) en un suelo medio,
    # pero no en uno que guarda mucha agua (umbral 100 × 0,86 = 86 mm)
    c = clima(lluvia_primavera_mm=[90.0] * N_ANIOS)
    medio = por_cultivo(motor(s=suelo(agua_util_pct=15), c=c))["guisante"]
    mucha = por_cultivo(motor(s=suelo(agua_util_pct=22), c=c))["guisante"]
    poca  = por_cultivo(motor(s=suelo(agua_util_pct=8), c=clima(lluvia_primavera_mm=[105.0] * N_ANIOS)))["guisante"]
    assert medio["anios_buenos_40"] == 0
    assert mucha["anios_buenos_40"] == N_ANIOS
    assert mucha["valor_base_eur_ha_3c"] > medio["valor_base_eur_ha_3c"]
    assert any("guarda bastante agua" in m for m in mucha["motivos"])
    assert poca["anios_buenos_40"] == 0          # 105 mm < 100 × 1,14 = 114 mm
    assert any("guarda poca agua" in m for m in poca["motivos"])


def test_agua_util_tiene_limites():
    c = clima(lluvia_primavera_mm=[79.0] * N_ANIOS)
    # aunque guarde muchísima agua, el umbral no baja de 100 × 0,8 = 80 mm
    g = por_cultivo(motor(s=suelo(agua_util_pct=60), c=c))["guisante"]
    assert g["anios_buenos_40"] == 0


def test_agua_util_tambien_cuenta_para_el_cereal():
    c = clima(lluvia_primavera_mm=[90.0] * N_ANIOS, umbral_primavera_seca_mm=100)
    assert motor(s=suelo(agua_util_pct=15), c=c)["rotacion_actual"]["anios_buenos_40"] == 0
    assert motor(s=suelo(agua_util_pct=22), c=c)["rotacion_actual"]["anios_buenos_40"] == N_ANIOS


@pytest.mark.parametrize("pendiente, nivel", [(None, "bien"), (8, "bien"), (12, "regular"), (18, "mal")])
def test_pendiente_afecta_a_lo_que_se_siega_a_ras(pendiente, nivel):
    r = motor(p=parcela(pendiente_media_pct=pendiente))
    assert factores(r, "lenteja")["suelo"]["nivel"] == nivel
    assert factores(r, "garbanzo")["suelo"]["nivel"] == nivel
    assert factores(r, "guisante")["suelo"]["nivel"] == "bien"     # no se siega a ras
    llano = por_cultivo(motor())["lenteja"]["valor_base_eur_ha_3c"]
    if nivel == "bien":
        assert por_cultivo(r)["lenteja"]["valor_base_eur_ha_3c"] == llano
    else:
        assert por_cultivo(r)["lenteja"]["valor_base_eur_ha_3c"] < llano
        assert any("Pendiente" in m for m in por_cultivo(r)["lenteja"]["motivos"])


def _vegetacion(ndvi_por_anio):
    return {"campanas": [{"campana": a, "max_ndvi_mar_may": v} for a, v in ndvi_por_anio.items()]}


def test_confianza_alta_si_el_ndvi_sigue_a_la_lluvia():
    lluvia = [60.0 + 10 * i for i in range(N_ANIOS)]
    c = clima(lluvia_primavera_mm=lluvia)
    veg = _vegetacion({a: 0.3 + ll / 1000 for a, ll in zip(c["anios"][-10:], lluvia[-10:])})
    conf = run_motor(parcela(), suelo(), c, vegetacion=veg)["confianza"]
    assert conf["nivel"] == "alta"
    assert conf["campanas"] == 10 and conf["correlacion"] > 0.9
    assert "MODIS" in conf["texto"]


def test_confianza_baja_si_el_ndvi_no_sigue_a_la_lluvia():
    lluvia = [60.0 + 10 * i for i in range(N_ANIOS)]
    c = clima(lluvia_primavera_mm=lluvia)
    veg = _vegetacion({a: 0.9 - ll / 1000 for a, ll in zip(c["anios"][-10:], lluvia[-10:])})
    assert run_motor(parcela(), suelo(), c, vegetacion=veg)["confianza"]["nivel"] == "baja"


def test_confianza_sin_dato():
    assert motor()["confianza"]["nivel"] == "sin_dato"                        # sin MODIS
    c = clima()
    pocos = _vegetacion({a: 0.5 for a in c["anios"][-3:]})
    assert run_motor(parcela(), suelo(), c, vegetacion=pocos)["confianza"]["nivel"] == "sin_dato"
    constante = _vegetacion({a: 0.5 for a in c["anios"][-10:]})              # sin variación
    assert run_motor(parcela(), suelo(), c, vegetacion=constante)["confianza"]["nivel"] == "sin_dato"


def test_ph_con_coma_en_todos_los_textos():
    r = motor(s=suelo(calizo=True, ph=8.1))
    textos = [m for i in r["ranking"] for m in i["motivos"]] + [d["motivo"] for d in r["descartadas"]]
    assert any("8,1" in t for t in textos)
    assert not any("8.1" in t for t in textos)


def test_confianza_usa_el_ndvi_de_mayo_antes_que_el_maximo():
    lluvia = [60.0 + 10 * i for i in range(N_ANIOS)]
    c = clima(lluvia_primavera_mm=lluvia)
    # El máximo de marzo a mayo va al revés que la lluvia, pero la media de mayo la sigue
    veg = {"campanas": [{"campana": a, "max_ndvi_mar_may": 0.9 - ll / 1000, "media_ndvi_mayo": 0.3 + ll / 1000}
                        for a, ll in zip(c["anios"][-10:], lluvia[-10:])]}
    conf = run_motor(parcela(), suelo(), c, vegetacion=veg)["confianza"]
    assert conf["nivel"] == "alta"
    assert "mayo" in conf["fuente"]


# ---------------------------------------------------------------------------
# 9. Rotación actual con otros cultivos
# ---------------------------------------------------------------------------

from motor.engine import CULTIVOS_ROTACION  # noqa: E402

CULTIVOS_WEB = ["trigo", "trigo_duro", "cebada", "avena", "centeno", "triticale", "girasol", "barbecho"]


def actual(cultivos, c=None):
    return motor(p=parcela(rotacion_actual=cultivos), c=c)["rotacion_actual"]


def test_rotacion_actual_en_un_anio_normal():
    # Lluvia de primavera = la de referencia y sin años malos: rinde lo de un año normal
    c = clima(lluvia_primavera_mm=[120.0] * N_ANIOS)
    r = actual(["trigo", "cebada", "trigo"], c)
    t, cb = CULTIVOS_ROTACION["trigo"], CULTIVOS_ROTACION["cebada"]
    margen = lambda x: x["rendimiento_kg_ha"] / 1000 * x["precio_eur_t"] - x["coste_directo_eur_ha"]
    assert r["valor_eur_ha_3c"] == pytest.approx(2 * margen(t) + margen(cb), abs=0.2)
    assert [d["cultivo"] for d in r["valor_por_campana"]] == ["trigo", "cebada", "trigo"]


def test_cada_cultivo_vale_distinto():
    valores = {k: actual([k, k, k])["valor_eur_ha_3c"] for k in CULTIVOS_WEB}
    assert valores["trigo"] > valores["cebada"] > valores["girasol"] > valores["barbecho"]
    assert valores["barbecho"] < 0                    # labores sin cosecha
    assert actual(["trigo", "barbecho", "trigo"])["valor_eur_ha_3c"] < actual(["trigo", "cebada", "trigo"])["valor_eur_ha_3c"]


def test_el_clima_penaliza_a_los_cereales_y_no_al_girasol_ni_al_barbecho():
    seco = clima(lluvia_primavera_mm=[40.0] * N_ANIOS)
    assert actual(["trigo", "trigo", "trigo"], seco)["valor_eur_ha_3c"] < actual(["trigo", "trigo", "trigo"])["valor_eur_ha_3c"]
    assert actual(["girasol", "barbecho", "girasol"], seco)["valor_eur_ha_3c"] == \
        actual(["girasol", "barbecho", "girasol"])["valor_eur_ha_3c"]


def test_girasol_avisa_de_que_su_riesgo_no_se_calcula():
    r = motor(p=parcela(rotacion_actual=["girasol", "trigo", "cebada"]))
    assert any("girasol" in a for a in r["avisos"])


def test_cultivo_desconocido_se_valora_como_trigo_y_avisa():
    r = motor(p=parcela(rotacion_actual=["quinoa", "cebada", "trigo"]))
    assert r["rotacion_actual"]["valor_eur_ha_3c"] == actual(["trigo", "cebada", "trigo"])["valor_eur_ha_3c"]
    assert any("quinoa" in a for a in r["avisos"])


def test_las_leguminosas_se_comparan_con_la_rotacion_elegida():
    # Con barbecho la rotación actual vale menos, así que la leguminosa sale mejor parada
    con_trigo = motor(p=parcela(rotacion_actual=["trigo", "cebada", "trigo"]))
    con_barbecho = motor(p=parcela(rotacion_actual=["trigo", "barbecho", "trigo"]))
    assert con_barbecho["rotacion_actual"]["valor_eur_ha_3c"] < con_trigo["rotacion_actual"]["valor_eur_ha_3c"]
    orden = ["mal", "regular", "bien"]
    for cultivo in ("guisante", "yeros"):
        a, b = factores(con_trigo, cultivo)["dinero"], factores(con_barbecho, cultivo)["dinero"]
        assert orden.index(b["nivel"]) >= orden.index(a["nivel"])
        assert a["texto"] != b["texto"]


def test_calendario_tiene_todos_los_cultivos_de_la_web():
    cal = motor()["calendario"]
    for k in CULTIVOS_WEB + list(LEGUMINOSAS):
        assert k in cal, k
    assert cal["barbecho"] == {"siembra": [], "floracion": [], "cosecha": []}


def test_cada_cultivo_dice_su_fuente():
    for k, c in CULTIVOS_ROTACION.items():
        assert c["fuente"], k



# ---------------------------------------------------------------------------
# 10. El ranking depende del clima y del suelo de la parcela
# ---------------------------------------------------------------------------

def test_ranking_ordenado_por_lo_que_ve_el_agricultor():
    # Orden por valor_base + crédito de N × precio del N, que es lo que pinta la web
    r = run_motor(parcela(), suelo(), clima(), precio_n_eur_kg=1.14)
    totales = [i["valor_base_eur_ha_3c"] + i["credito_n_kg_ha"] * 1.14 for i in r["ranking"]]
    assert totales == sorted(totales, reverse=True)


def test_con_primaveras_humedas_gana_guisante_o_veza():
    c = clima(lluvia_primavera_mm=[216.0] * N_ANIOS)            # 1,8 × la de referencia
    assert motor(c=c)["ranking"][0]["cultivo"] in ("guisante", "veza_avena")


def test_con_primaveras_secas_y_suelo_calizo_gana_lenteja_o_garbanzo():
    c = clima(lluvia_primavera_mm=[60.0] * N_ANIOS)             # la mitad de la de referencia
    r = motor(s=suelo(ph=8.1, calizo=True), c=c)
    assert r["ranking"][0]["cultivo"] in ("lenteja", "garbanzo")


def test_el_primer_puesto_cambia_con_el_clima():
    primeros = {motor(c=clima(lluvia_primavera_mm=[ll] * N_ANIOS))["ranking"][0]["cultivo"]
                for ll in (50.0, 80.0, 120.0, 160.0, 220.0)}
    assert len(primeros) >= 2


def test_un_anio_bueno_suma():
    # Antes el clima solo restaba: ahora una primavera más lluviosa da más rendimiento
    seca = por_cultivo(motor(c=clima(lluvia_primavera_mm=[90.0] * N_ANIOS)))["guisante"]
    humeda = por_cultivo(motor(c=clima(lluvia_primavera_mm=[160.0] * N_ANIOS)))["guisante"]
    assert humeda["rendimiento_esperado_kg_ha"] > LEGUMINOSAS["guisante"]["rendimiento_kg_ha"] > seca["rendimiento_esperado_kg_ha"]
    assert humeda["valor_base_eur_ha_3c"] > seca["valor_base_eur_ha_3c"]


def test_la_lenteja_aguanta_la_sequia_mejor_que_el_guisante():
    def caida(cultivo):
        normal = por_cultivo(motor(c=clima(lluvia_primavera_mm=[120.0] * N_ANIOS)))[cultivo]
        seca = por_cultivo(motor(c=clima(lluvia_primavera_mm=[60.0] * N_ANIOS)))[cultivo]
        return seca["rendimiento_esperado_kg_ha"] / normal["rendimiento_esperado_kg_ha"]
    assert caida("lenteja") > caida("guisante")


def test_motivo_con_el_rendimiento_esperado():
    g = por_cultivo(motor())["guisante"]
    assert g["motivos"][0].startswith("Rendimiento esperado en tu parcela")
    assert "kg/ha" in g["motivos"][0]


def test_cada_leguminosa_dice_de_donde_salen_sus_numeros():
    for clave, leg in LEGUMINOSAS.items():
        assert leg["fuente_economia"], clave
        assert leg["rendimiento_kg_ha"] > 0 and leg["precio_eur_t"] > 0 and leg["coste_directo_eur_ha"] > 0


# ---------------------------------------------------------------------------
# 11. Provincia (Anuario MAPA) e IGP Lenteja de La Armuña
# ---------------------------------------------------------------------------

from motor.engine import _factor_provincia  # noqa: E402


def test_factor_provincia():
    assert _factor_provincia("lenteja", None) == 1.0                  # sin provincia
    assert _factor_provincia("lenteja", 37) > 1.3                     # Salamanca: mucha lenteja y buena
    assert _factor_provincia("veza_avena", 42) == 1.5                 # Soria, limitado a 1,5
    assert _factor_provincia("lenteja", 5) == 1.0                     # Ávila: 10 ha, dato no fiable
    for cultivo in ("guisante", "lenteja", "garbanzo", "yeros", "veza_avena"):
        for prov in (5, 9, 24, 34, 37, 40, 42, 47, 49):
            assert 0.6 <= _factor_provincia(cultivo, prov) <= 1.5


def test_la_provincia_cambia_el_rendimiento_y_lo_explica():
    sin = por_cultivo(motor())["veza_avena"]
    soria = por_cultivo(motor(p=parcela(provincia=42)))["veza_avena"]
    assert soria["rendimiento_esperado_kg_ha"] > sin["rendimiento_esperado_kg_ha"]
    assert any("Soria" in m and "Anuario MAPA" in m for m in soria["motivos"])


def test_igp_la_armuna_sube_el_precio_de_la_lenteja():
    fuera = por_cultivo(motor(p=parcela(provincia=37, lat=40.70, lon=-5.60)))["lenteja"]
    dentro = por_cultivo(motor(p=parcela(provincia=37, lat=41.10, lon=-5.60)))["lenteja"]
    assert dentro["margen_campana_eur_ha"] > fuera["margen_campana_eur_ha"]
    assert any("IGP Lenteja de La Armuña" in m for m in dentro["motivos"])
    assert not any("IGP" in m for m in fuera["motivos"])
    # Solo la lenteja
    g_fuera = por_cultivo(motor(p=parcela(provincia=37, lat=40.70, lon=-5.60)))["guisante"]
    g_dentro = por_cultivo(motor(p=parcela(provincia=37, lat=41.10, lon=-5.60)))["guisante"]
    assert g_fuera["margen_campana_eur_ha"] == g_dentro["margen_campana_eur_ha"]


def test_igp_no_aplica_fuera_de_salamanca():
    # Mismas coordenadas pero otra provincia (no puede ser, pero el código no debe aplicar la IGP)
    r = por_cultivo(motor(p=parcela(provincia=47, lat=41.10, lon=-5.60)))["lenteja"]
    assert not any("IGP" in m for m in r["motivos"])


def test_el_primer_puesto_cambia_segun_la_zona():
    # Mismo clima y suelo, distinta provincia o zona IGP → no siempre gana lo mismo
    primeros = {
        motor(p=parcela(provincia=prov, lat=lat, lon=lon))["ranking"][0]["cultivo"]
        for prov, lat, lon in ((47, 41.88, -5.04), (42, 41.62, -2.25), (37, 41.10, -5.60))
    }
    assert len(primeros) >= 2
