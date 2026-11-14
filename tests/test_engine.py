"""
Tests del motor de reglas (motor/engine.py).

Cada test parte de una parcela "neutra" (sin restricciones, suelo sin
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
        "restricciones": {
            "comprador_legumbre": True,
            "ganado_cerca": True,
            "maquinaria_leguminosa": True,
        },
        "prioridad": "ganar",
    }
    restricciones = cambios.pop("restricciones", {})
    p.update(cambios)
    p["restricciones"].update(restricciones)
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
    for p in (parcela(), parcela(restricciones={"ganado_cerca": False})):
        r = motor(p=p, s=suelo(calizo=True, ph=8.1))
        cultivos = [i["cultivo"] for i in r["ranking"]] + [d["cultivo"] for d in r["descartadas"]]
        assert sorted(cultivos) == sorted(TODAS)


def test_valor_base_no_incluye_credito_de_nitrogeno():
    # Sin ningún año malo ni problema de suelo: valor_base = valor de referencia + PAC
    r = por_cultivo(motor())
    for clave, item in r.items():
        esperado = round(LEGUMINOSAS[clave]["valor_base_ref"] + _PAC_HASTA_70_HA, 1)
        assert item["valor_base_eur_ha_3c"] == esperado
        assert item["credito_n_kg_ha"] == LEGUMINOSAS[clave]["credito_n_kg_ha"]


# ---------------------------------------------------------------------------
# 2. Restricciones del agricultor
# ---------------------------------------------------------------------------

def test_sin_ganado_descarta_veza_avena():
    r = motor(p=parcela(restricciones={"ganado_cerca": False}))
    assert descartadas(r) == {"veza_avena"}


def test_sin_comprador_descarta_legumbres_de_grano():
    r = motor(p=parcela(restricciones={"comprador_legumbre": False}))
    assert descartadas(r) == {"guisante", "lenteja", "garbanzo", "altramuz"}


def test_sin_maquinaria_descarta_todas():
    r = motor(p=parcela(restricciones={"maquinaria_leguminosa": False}))
    assert r["ranking"] == []
    assert descartadas(r) == TODAS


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


def test_primavera_muy_humeda_solo_penaliza_al_garbanzo():
    normal = por_cultivo(motor())
    c = clima(lluvia_primavera_mm=con_anios_malos("lluvia_primavera_mm", 200.0, k=5))
    humeda = por_cultivo(motor(c=c))
    assert humeda["garbanzo"]["valor_base_eur_ha_3c"] < normal["garbanzo"]["valor_base_eur_ha_3c"]
    assert "rabia" in humeda["garbanzo"]["riesgo_principal"]
    for otro in TODAS - {"garbanzo"}:
        assert humeda[otro]["valor_base_eur_ha_3c"] == normal[otro]["valor_base_eur_ha_3c"]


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
    ganar = motor(p=parcela(prioridad="ganar"), c=c)["ranking"]
    riesgo = motor(p=parcela(prioridad="riesgo"), c=c)["ranking"]
    assert ganar[0]["cultivo"] == "lenteja"
    assert riesgo[0]["cultivo"] == "garbanzo"


def test_prioridad_suelo_premia_mas_si_hay_poca_materia_organica():
    # Altramuz mejora más el suelo que el guisante, pero vale menos en €
    def orden(prioridad, co):
        r = motor(p=parcela(prioridad=prioridad), s=suelo(carbono_organico_g_kg=co))
        return [i["cultivo"] for i in r["ranking"]]

    assert orden("ganar", 5).index("guisante") < orden("ganar", 5).index("altramuz")
    assert orden("suelo", 5).index("altramuz") < orden("suelo", 5).index("guisante")
    assert orden("suelo", 25).index("guisante") < orden("suelo", 25).index("altramuz")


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


@pytest.mark.xfail(strict=True, reason="Pendiente: el motor aún no acepta suelo=None (fuente con estado: error)")
def test_bloque_de_suelo_ausente():
    run_motor(parcela(), None, clima())


def test_regadio_no_cuenta_la_sequia():
    c = clima(lluvia_primavera_mm=[40.0] * N_ANIOS)
    secano = por_cultivo(motor(p=parcela(riego="secano"), c=c))
    regadio = motor(p=parcela(riego="regadio"), c=c)
    assert secano["guisante"]["anios_buenos_40"] == 0
    assert por_cultivo(regadio)["guisante"]["anios_buenos_40"] == N_ANIOS
    assert any("regadío" in a for a in regadio["avisos"])
