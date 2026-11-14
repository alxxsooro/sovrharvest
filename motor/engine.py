"""
Motor de reglas de SovrHarvest — Persona B.

Recibe parcela + suelo + clima (ya calculados por Persona A)
y devuelve rotacion_actual, ranking, descartadas, calendario y avisos.

Orden de prioridad del motor (de mayor a menor):
  1. Restricciones del agricultor  → descarta
  2. Suelo (pH, cal, drenaje)      → descarta
  3. Lluvia de primavera           → riesgo (años buenos)
  4. Temperatura (heladas, calor)  → riesgo (años buenos)
  5. Economía                      → ordena el ranking

Fuentes agronómicas:
  - Univ. León / Vida Rural 2009
  - ITACyL / Vida Rural 2007
  - AgroNews (lenteja, PAC)
  - Terre-net (precio urea)
"""

from __future__ import annotations

# ---------------------------------------------------------------------------
# 1. DATOS AGRONÓMICOS
# ---------------------------------------------------------------------------

# PAC ecorrégimen rotación secano, importes 2025 (AgroNews)
_PAC_HASTA_70_HA = 44.32
_PAC_MAS_70_HA   = 31.02

LEGUMINOSAS: dict[str, dict] = {
    "guisante": {
        "nombre": "Guisante",
        "siembra_tipo": "otoño",
        # suelo
        "ph_min": 5.5,
        "ph_max": 8.5,               # clorosis a partir de 7.5, pero no descarta hasta 8.5
        "descarta_si_calizo": False,   # da clorosis pero no descarta
        "penaliza_caliza": True,
        "requiere_drenaje": True,
        # clima — umbrales de riesgo (un año es "bueno" si no supera ninguno)
        "lluvia_prim_min_mm": 100,     # < 100 mm → sequía en floración (mayo)
        "lluvia_prim_max_mm": None,
        "calor_mayo_dias_max": 3,      # > 3 días >30 °C → calor en floración
        "heladas_tardias_max": 3,      # > 3 días de helada tardía
        # penalizaciones sobre valor base (fracción de años malos × peso)
        "pen_sequia":  0.30,
        "pen_calor":   0.15,
        "pen_helada":  0.20,
        "pen_humedad": 0.00,
        # economía
        "valor_base_ref": 120,         # €/ha en 3 campañas, sin crédito N ni PAC
        "credito_n_kg_ha": 40,         # kg N/ha que fija para el cereal siguiente
        # restricciones del agricultor
        "requiere_ganado":            False,
        "requiere_comprador_legumbre": True,
        # rotación tipo
        "rotacion": ["guisante", "trigo", "cebada"],
        # bonus si prioridad = suelo (mejorar materia orgánica)
        "mejora_suelo_bonus": 15,
        "revisar_con_tecnico": "Variedad precoz para escapar del calor de mayo",
    },
    "lenteja": {
        "nombre": "Lenteja",
        "siembra_tipo": "otoño_o_fin_invierno",
        "ph_min": 5.5,
        "ph_max": 9.0,
        "descarta_si_calizo": False,
        "penaliza_caliza": False,
        "requiere_drenaje": True,
        "lluvia_prim_min_mm": 60,      # muy tolerante a la sequía
        "lluvia_prim_max_mm": None,
        "calor_mayo_dias_max": 6,
        "heladas_tardias_max": 4,
        "pen_sequia":  0.10,
        "pen_calor":   0.10,
        "pen_helada":  0.15,
        "pen_humedad": 0.00,
        "valor_base_ref": 150,
        "credito_n_kg_ha": 35,
        "requiere_ganado":            False,
        "requiere_comprador_legumbre": True,
        "rotacion": ["lenteja", "trigo", "cebada"],
        "mejora_suelo_bonus": 10,
        "revisar_con_tecnico": "Variedad y fecha de siembra (fin de invierno en Tierra de Campos)",
    },
    "garbanzo": {
        "nombre": "Garbanzo",
        "siembra_tipo": "primavera",
        "ph_min": 6.0,
        "ph_max": 9.0,
        "descarta_si_calizo": False,   # prefiere poca cal, penaliza pero no descarta
        "penaliza_caliza": True,
        "requiere_drenaje": True,
        "lluvia_prim_min_mm": 50,
        "lluvia_prim_max_mm": 150,     # > 150 mm → riesgo de rabia (Ascochyta)
        "calor_mayo_dias_max": 5,
        "heladas_tardias_max": 2,      # siembra primavera, heladas tardías lo matan
        "pen_sequia":  0.10,
        "pen_calor":   0.15,
        "pen_helada":  0.25,
        "pen_humedad": 0.30,
        "valor_base_ref": 95,
        "credito_n_kg_ha": 30,
        "requiere_ganado":            False,
        "requiere_comprador_legumbre": True,
        "rotacion": ["garbanzo", "trigo", "cebada"],
        "mejora_suelo_bonus": 8,
        "revisar_con_tecnico": "Contenido de cal activa del suelo (análisis)",
    },
    "yeros": {
        "nombre": "Yeros",
        "siembra_tipo": "otoño",
        "ph_min": 5.5,
        "ph_max": 8.5,
        "descarta_si_calizo": False,
        "penaliza_caliza": False,
        "requiere_drenaje": False,
        "lluvia_prim_min_mm": 70,
        "lluvia_prim_max_mm": None,
        "calor_mayo_dias_max": 5,
        "heladas_tardias_max": 4,
        "pen_sequia":  0.20,
        "pen_calor":   0.10,
        "pen_helada":  0.10,
        "pen_humedad": 0.00,
        "valor_base_ref": 80,
        "credito_n_kg_ha": 25,
        "requiere_ganado":            False,
        "requiere_comprador_legumbre": False,
        "rotacion": ["yeros", "trigo", "cebada"],
        "mejora_suelo_bonus": 20,
        "revisar_con_tecnico": "Mercado de grano de yeros en la zona (consulta cooperativa)",
    },
    "altramuz": {
        "nombre": "Altramuz",
        "siembra_tipo": "otoño",
        "ph_min": None,
        "ph_max": 6.8,               # SOLO suelos ácidos (Salamanca, Zamora oeste)
        "descarta_si_calizo": True,  # suelo calizo → descarta siempre
        "penaliza_caliza": False,
        "requiere_drenaje": True,
        "lluvia_prim_min_mm": 80,
        "lluvia_prim_max_mm": None,
        "calor_mayo_dias_max": 4,
        "heladas_tardias_max": 4,
        "pen_sequia":  0.25,
        "pen_calor":   0.20,
        "pen_helada":  0.15,
        "pen_humedad": 0.00,
        "valor_base_ref": 110,
        "credito_n_kg_ha": 50,
        "requiere_ganado":            False,
        "requiere_comprador_legumbre": True,
        "rotacion": ["altramuz", "trigo", "cebada"],
        "mejora_suelo_bonus": 25,
        "revisar_con_tecnico": "Variedad mejorada con baja mortalidad a −14 °C",
    },
    "veza_avena": {
        "nombre": "Veza-avena (forraje)",
        "siembra_tipo": "otoño",
        "ph_min": 5.5,
        "ph_max": 8.5,
        "descarta_si_calizo": False,
        "penaliza_caliza": False,
        "requiere_drenaje": False,
        "lluvia_prim_min_mm": 80,
        "lluvia_prim_max_mm": None,
        "calor_mayo_dias_max": 6,
        "heladas_tardias_max": 5,
        "pen_sequia":  0.20,
        "pen_calor":   0.05,
        "pen_helada":  0.10,
        "pen_humedad": 0.00,
        "valor_base_ref": 90,
        "credito_n_kg_ha": 30,
        "requiere_ganado":            True,   # SOLO con ganadero o comprador de forraje
        "requiere_comprador_legumbre": False,
        "rotacion": ["veza_avena", "trigo", "cebada"],
        "mejora_suelo_bonus": 30,
        "revisar_con_tecnico": "Acuerdo de precio con ganadero o cooperativa forrajera",
    },
}

# ---------------------------------------------------------------------------
# 2. FUNCIONES AUXILIARES
# ---------------------------------------------------------------------------

def _series(clima: dict, clave: str) -> list[float]:
    return [float(x) for x in clima.get(clave, [])]


def _ultimos_n(lista: list, n: int) -> list:
    return lista[-n:] if len(lista) >= n else lista


def _contar_buenos_anios(
    lluvia_prim: list[float],
    dias_calor: list[float],
    heladas_tardias: list[float],
    leg: dict,
) -> int:
    """
    Un año es 'bueno' si no supera ningún umbral de riesgo.
    """
    buenos = 0
    for ll, dc, ht in zip(lluvia_prim, dias_calor, heladas_tardias):
        ok = True
        if ll < leg["lluvia_prim_min_mm"]:
            ok = False
        if leg["lluvia_prim_max_mm"] is not None and ll > leg["lluvia_prim_max_mm"]:
            ok = False
        if dc > leg["calor_mayo_dias_max"]:
            ok = False
        if ht > leg["heladas_tardias_max"]:
            ok = False
        if ok:
            buenos += 1
    return buenos


def _calcular_valor_base(
    leg: dict,
    lluvia_prim: list[float],
    dias_calor: list[float],
    heladas_tardias: list[float],
    suelo: dict,
) -> float:
    """
    valor_base_eur_ha_3c = valor_ref × (1 − penalización_climática) + PAC.
    NO incluye crédito N (el slider de la interfaz lo añade: valor = base + credito_n × precio_N).
    """
    n = len(lluvia_prim)
    if n == 0:
        return float(leg["valor_base_ref"]) + _PAC_HASTA_70_HA

    frac_sequia  = sum(1 for ll in lluvia_prim if ll < leg["lluvia_prim_min_mm"]) / n
    frac_calor   = sum(1 for dc in dias_calor if dc > leg["calor_mayo_dias_max"]) / n
    frac_helada  = sum(1 for ht in heladas_tardias if ht > leg["heladas_tardias_max"]) / n
    frac_humedad = 0.0
    if leg["lluvia_prim_max_mm"] is not None:
        frac_humedad = sum(1 for ll in lluvia_prim if ll > leg["lluvia_prim_max_mm"]) / n

    penalizacion = (
        frac_sequia  * leg["pen_sequia"]  +
        frac_calor   * leg["pen_calor"]   +
        frac_helada  * leg["pen_helada"]  +
        frac_humedad * leg["pen_humedad"]
    )
    if suelo.get("calizo") and leg["penaliza_caliza"]:
        penalizacion += 0.05  # pequeña penalización adicional por clorosis

    pac = _PAC_HASTA_70_HA  # por defecto; la interfaz puede ajustarlo con la superficie
    valor = leg["valor_base_ref"] * (1.0 - penalizacion) + pac
    return round(valor, 1)


def _score(item: dict, prioridad: str) -> float:
    """
    Función de orden del ranking según la prioridad del agricultor.
    ganar → prioriza €  |  riesgo → prioriza años buenos  |  suelo → suma bonus suelo
    """
    if prioridad == "riesgo":
        # Fracción de años buenos recientes vale más que el valor económico
        frac_buenos_15 = item["anios_buenos_15"] / max(item["_n15"], 1)
        return item["valor_base_eur_ha_3c"] * 0.4 + frac_buenos_15 * 300
    if prioridad == "suelo":
        return item["valor_base_eur_ha_3c"] + item["_mejora_suelo_bonus"]
    # "ganar" (default)
    return item["valor_base_eur_ha_3c"]


# ---------------------------------------------------------------------------
# 3. MOTOR PRINCIPAL
# ---------------------------------------------------------------------------

def run_motor(parcela: dict, suelo: dict, clima: dict) -> dict:
    """
    Entrada : parcela, suelo, clima  (formato contrato SovrHarvest)
    Salida  : dict con rotacion_actual, ranking, descartadas, calendario, avisos
    """
    restricciones = parcela.get("restricciones", {})
    prioridad     = parcela.get("prioridad", "ganar")

    lluvia_prim     = _series(clima, "lluvia_primavera_mm")
    dias_calor      = _series(clima, "dias_calor_mayo_30")
    heladas_tardias = _series(clima, "heladas_tardias")

    lluvia_prim_15     = _ultimos_n(lluvia_prim, 15)
    dias_calor_15      = _ultimos_n(dias_calor, 15)
    heladas_tardias_15 = _ultimos_n(heladas_tardias, 15)
    n15 = len(lluvia_prim_15)

    ranking:     list[dict] = []
    descartadas: list[dict] = []

    ph = float(suelo.get("ph", 7.0))

    for clave, leg in LEGUMINOSAS.items():

        # ---- FILTRO 1: restricciones del agricultor ---------------------------
        if leg["requiere_ganado"] and not restricciones.get("ganado_cerca", False):
            descartadas.append({
                "cultivo": clave,
                "nombre": leg["nombre"],
                "motivo": "Has indicado que no tienes ganadero ni comprador de forraje cerca",
            })
            continue

        if leg["requiere_comprador_legumbre"] and not restricciones.get("comprador_legumbre", True):
            descartadas.append({
                "cultivo": clave,
                "nombre": leg["nombre"],
                "motivo": "Has indicado que no tienes comprador de legumbre cerca",
            })
            continue

        if not restricciones.get("maquinaria_leguminosa", True):
            descartadas.append({
                "cultivo": clave,
                "nombre": leg["nombre"],
                "motivo": "Sin maquinaria para sembrar y cosechar leguminosa",
            })
            continue

        # ---- FILTRO 2: suelo (pH, cal) ----------------------------------------
        motivo_suelo = None

        if leg["descarta_si_calizo"] and suelo.get("calizo"):
            motivo_suelo = (
                f"Tu suelo es calizo (pH {ph:.1f}); "
                f"{leg['nombre']} necesita suelos sin cal (pH < {leg['ph_max']})"
            )
        elif leg["ph_max"] is not None and ph > leg["ph_max"]:
            motivo_suelo = (
                f"Tu suelo tiene pH {ph:.1f}, demasiado alcalino; "
                f"{leg['nombre']} necesita pH inferior a {leg['ph_max']}"
            )
        elif leg["ph_min"] is not None and ph < leg["ph_min"]:
            motivo_suelo = (
                f"Tu suelo tiene pH {ph:.1f}, demasiado ácido; "
                f"{leg['nombre']} necesita pH superior a {leg['ph_min']}"
            )

        if motivo_suelo:
            descartadas.append({
                "cultivo": clave,
                "nombre":  leg["nombre"],
                "motivo":  motivo_suelo,
            })
            continue

        # ---- PUNTUACIÓN climática (filtros 3 y 4) ----------------------------
        anios_buenos_40 = _contar_buenos_anios(lluvia_prim, dias_calor, heladas_tardias, leg)
        anios_buenos_15 = _contar_buenos_anios(lluvia_prim_15, dias_calor_15, heladas_tardias_15, leg)

        # ---- Economía (filtro 5) ---------------------------------------------
        valor_base = _calcular_valor_base(leg, lluvia_prim, dias_calor, heladas_tardias, suelo)

        # ---- Frases de motivo ------------------------------------------------
        motivos = _generar_motivos(leg, suelo, ph, lluvia_prim_15, dias_calor_15, n15)

        ranking.append({
            "cultivo":             clave,
            "nombre":              leg["nombre"],
            "rotacion":            leg["rotacion"],
            "valor_base_eur_ha_3c": valor_base,
            "credito_n_kg_ha":     leg["credito_n_kg_ha"],
            "anios_buenos_40":     anios_buenos_40,
            "anios_buenos_15":     anios_buenos_15,
            "riesgo_principal":    _riesgo_principal(leg, suelo, ph, lluvia_prim_15, dias_calor_15, heladas_tardias_15, n15),
            "motivos":             motivos,
            "datos_que_faltan":    _datos_que_faltan(clave, suelo),
            "revisar_con_tecnico": leg.get("revisar_con_tecnico", ""),
            # campos internos para ordenar (se eliminan antes de devolver)
            "_score_val":          0.0,
            "_n15":                n15,
            "_mejora_suelo_bonus": leg["mejora_suelo_bonus"],
        })

    # Calcular score y ordenar
    for item in ranking:
        item["_score_val"] = _score(item, prioridad)
    ranking.sort(key=lambda x: x["_score_val"], reverse=True)

    # Limpiar campos internos y asignar puesto
    for i, item in enumerate(ranking):
        item["puesto"] = i + 1
        del item["_score_val"], item["_n15"], item["_mejora_suelo_bonus"]

    # rotacion_actual
    rotacion_actual = {
        "cultivos":        parcela.get("rotacion_actual", ["trigo", "cebada", "trigo"]),
        "valor_eur_ha_3c": 180,   # media provincial CyL (ESYRCE)
        "anios_buenos_40": _buenos_anios_cereal(lluvia_prim),
        "anios_buenos_15": _buenos_anios_cereal(lluvia_prim_15),
    }

    return {
        "rotacion_actual": rotacion_actual,
        "ranking":         ranking,
        "descartadas":     descartadas,
        "calendario":      _calendario(),
        "avisos":          _avisos(),
    }


# ---------------------------------------------------------------------------
# 4. HELPERS DE FRASES Y TEXTOS
# ---------------------------------------------------------------------------

def _generar_motivos(
    leg: dict,
    suelo: dict,
    ph: float,
    lluvia_prim_15: list[float],
    dias_calor_15: list[float],
    n15: int,
) -> list[str]:
    motivos = []
    umbral_ll = leg["lluvia_prim_min_mm"]
    años_sequia_15 = sum(1 for ll in lluvia_prim_15 if ll < umbral_ll)
    años_calor_15  = sum(1 for dc in dias_calor_15 if dc > leg["calor_mayo_dias_max"])

    # Sequía
    tolerancia = "la tolera bien" if leg["pen_sequia"] <= 0.15 else "puede reducir el rendimiento"
    if años_sequia_15 <= n15 // 3:
        motivos.append(
            f"Primavera seca (< {umbral_ll} mm) en {años_sequia_15} de {n15} años: {tolerancia}"
        )
    else:
        motivos.append(
            f"Primavera seca (< {umbral_ll} mm) en {años_sequia_15} de {n15} años: riesgo moderado"
        )

    # Calor en mayo
    if años_calor_15 > 0:
        motivos.append(
            f"Más de {leg['calor_mayo_dias_max']} días >30 °C en mayo "
            f"en {años_calor_15} de {n15} años"
        )

    # Caliza
    if suelo.get("calizo") and leg["penaliza_caliza"]:
        motivos.append(f"Suelo calizo (pH {ph:.1f}): vigilar clorosis")
    elif not suelo.get("calizo") and not leg["penaliza_caliza"]:
        motivos.append(f"Suelo con pH {ph:.1f}: dentro de su rango")

    # Crédito N
    motivos.append(
        f"Fija {leg['credito_n_kg_ha']} kg N/ha: el cereal siguiente necesita "
        f"menos abono y rinde mejor (ITACyL)"
    )

    return motivos


def _riesgo_principal(
    leg: dict,
    suelo: dict,
    ph: float,
    lluvia_prim_15: list[float],
    dias_calor_15: list[float],
    heladas_tardias_15: list[float],
    n15: int,
) -> str:
    años_sequia  = sum(1 for ll in lluvia_prim_15 if ll < leg["lluvia_prim_min_mm"])
    años_calor   = sum(1 for dc in dias_calor_15 if dc > leg["calor_mayo_dias_max"])
    años_helada  = sum(1 for ht in heladas_tardias_15 if ht > leg["heladas_tardias_max"])
    años_humedad = 0
    if leg["lluvia_prim_max_mm"] is not None:
        años_humedad = sum(1 for ll in lluvia_prim_15 if ll > leg["lluvia_prim_max_mm"])

    riesgos = {
        f"Calor en floración (mayo): {años_calor} de {n15} años con riesgo": años_calor,
        f"Sequía en floración: {años_sequia} de {n15} años con lluvia insuficiente": años_sequia,
        f"Heladas tardías: {años_helada} de {n15} años con riesgo": años_helada,
        f"Primavera húmeda (rabia): {años_humedad} de {n15} años con riesgo": años_humedad,
    }
    principal = max(riesgos, key=lambda k: riesgos[k])
    if riesgos[principal] == 0:
        return "Sin riesgo climático destacado en los últimos 15 años"
    return principal


def _datos_que_faltan(cultivo: str, suelo: dict) -> list[str]:
    base = ["Rendimiento real de la zona (pide a tu cooperativa o a ITACyL)"]
    if cultivo in ("guisante", "lenteja", "garbanzo", "altramuz"):
        base.append("Precio de compra en tu cooperativa")
    if cultivo == "garbanzo" and suelo.get("calizo"):
        base.append("Contenido de cal activa (análisis de suelo)")
    if cultivo == "yeros":
        base.append("Mercado de grano de yeros en tu zona")
    return base


def _buenos_anios_cereal(lluvia_prim: list[float]) -> int:
    """Un año de cereal es 'bueno' si la lluvia de primavera >= 100 mm."""
    return sum(1 for ll in lluvia_prim if ll >= 100.0)


def _calendario() -> dict:
    return {
        "nota": "Meses orientativos para secano de Castilla y León (1 = enero)",
        "trigo":     {"siembra": [10, 11], "floracion": [5, 6],    "cosecha": [7]},
        "cebada":    {"siembra": [10, 11], "floracion": [4, 5],    "cosecha": [6]},
        "guisante":  {"siembra": [10, 11], "floracion": [5],       "cosecha": [7]},
        "lenteja":   {"siembra": [1, 2, 3],"floracion": [5],       "cosecha": [7]},
        "garbanzo":  {"siembra": [3],      "floracion": [5, 6],    "cosecha": [8]},
        "yeros":     {"siembra": [10, 11], "floracion": [4, 5],    "cosecha": [6, 7]},
        "altramuz":  {"siembra": [10, 11], "floracion": [4, 5],    "cosecha": [7]},
        "veza_avena":{"siembra": [10, 11], "floracion": [4, 5],    "cosecha": [5, 6]},
    }


def _avisos() -> list[str]:
    return [
        "Herramienta de apoyo a la decisión: no sustituye al agricultor ni al técnico.",
        "El clima es de la comarca (~50 km); el suelo es de la parcela (250 m).",
        "El fósforo y el potasio no se detectan por satélite: necesitas un análisis de suelo.",
    ]
