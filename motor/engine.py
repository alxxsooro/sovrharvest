"""
Motor de reglas de SovrHarvest — Persona B.

Recibe parcela + suelo + clima (ya calculados por Persona A)
y devuelve rotacion_actual, ranking, descartadas, calendario y avisos.

Orden de prioridad del motor (de mayor a menor):
  1. Suelo (pH, cal, drenaje)              → descarta o penaliza
  2. Lluvia (otoño y primavera)            → riesgo (años buenos)
  3. Temperatura (calor, heladas)          → riesgo (años buenos)
  4. Economía                              → ordena el ranking
No pregunta al agricultor por comprador, ganado ni maquinaria: da el ranking
completo y él decide.
     (prioridad "suelo": pesa la materia orgánica de la parcela)

Datos que usa de Persona A:
  suelo: ph, calizo, arcilla_pct, textura, carbono_organico_g_kg, nitrogeno_g_kg
  clima: anios, lluvia_otono_mm, lluvia_primavera_mm, dias_calor_mayo_30,
         heladas_invierno_menos8, heladas_tardias, umbral_primavera_seca_mm
  (clima.resumen lo usa solo la interfaz)

Fuentes agronómicas:
  - Univ. León / Vida Rural 2009
  - ITACyL / Vida Rural 2007
  - AgroNews (lenteja, PAC)
  - Terre-net (precio urea)
Los umbrales marcados como "estimación" no tienen fuente todavía.
"""

from __future__ import annotations

# ---------------------------------------------------------------------------
# 1. PARÁMETROS
# ---------------------------------------------------------------------------

# PAC ecorrégimen rotación secano, importes 2025 (AgroNews)
_PAC_HASTA_70_HA = 44.32
_PAC_MAS_70_HA   = 31.02

# Peso de los últimos 15 años frente a la serie completa en la penalización
# económica (0.5 = mitad y mitad). Así el valor refleja el clima reciente
# igual que el contador de años buenos. Estimación.
_PESO_RECIENTE = 0.5
_N_RECIENTES   = 15

# Suelo (estimación)
_ARCILLA_DRENAJE_MALO   = 40   # % arcilla: drenaje malo → penaliza
_ARCILLA_ENCHARCAMIENTO = 55   # % arcilla: se encharca → descarta si requiere drenaje
_TEXTURAS_DRENAJE_MALO  = {"arcillosa", "arcillo-limosa", "arcillo-arenosa"}
_PEN_DRENAJE_MALO       = 0.10
_PEN_CALIZA             = 0.05
_CO_BAJO_G_KG           = 10   # carbono orgánico bajo → la leguminosa vale más para el suelo
_CO_ALTO_G_KG           = 20
_N_BAJO_G_KG            = 1.0

# _HELADAS_TARDIAS: el indicador es el de Persona A (contrato/DATOS_FUENTES.md):
# días de marzo y abril con Tmin <= 0 °C. Con NASA POWER en Tierra de Campos
# (1982-2025) sale entre 3 y 25 días, mediana 11 y percentil 90 de 20.
# Los umbrales "heladas_tardias_max" son estimaciones ajustadas a esa escala.

# Series de clima del contrato
S_OTONO     = "lluvia_otono_mm"
S_PRIMAVERA = "lluvia_primavera_mm"
S_CALOR     = "dias_calor_mayo_30"
S_HEL_INV   = "heladas_invierno_menos8"
S_HEL_TARD  = "heladas_tardias"
_SERIES = (S_OTONO, S_PRIMAVERA, S_CALOR, S_HEL_INV, S_HEL_TARD)

# Factor de la tabla comparativa (contrato v2) al que pertenece cada riesgo.
# La primavera muy húmeda (rabia del garbanzo) no tiene fila propia: va en motivos.
_FACTOR_DE_SERIE = {
    (S_PRIMAVERA, "min"): "sequia",
    (S_OTONO, "min"):     "sequia",
    (S_CALOR, "max"):     "calor",
    (S_HEL_TARD, "max"):  "heladas",
    (S_HEL_INV, "max"):   "heladas",
}

# Niveles de los factores: fracción de años malos en los últimos 15
_FRAC_BIEN      = 0.2   # hasta 3 de 15 → bien
_FRAC_REGULAR   = 0.4   # hasta 6 de 15 → regular; más → mal
_DINERO_REGULAR = 0.10  # hasta un 10 % menos que la rotación actual → regular

# Precio del N si la API no lo pasa (urea 46 %, Plataforma Tierra, oct. 2026)
_PRECIO_N_DEFECTO_EUR_KG = 1.14

# Rotación de cereal de referencia (trigo-cebada-trigo).
# valor_ref: valor en 3 campañas en un año sin incidencias (media provincial
# CyL, ESYRCE). No cobra el ecorrégimen de rotación con mejorantes.
# El umbral de sequía lo da Persona A en clima.umbral_primavera_seca_mm.
CEREAL: dict = {
    "valor_ref": 180,
    "lluvia_prim_min_mm": 100,     # estimación; con 120 la mitad de los años reales serían secos
    "lluvia_prim_max_mm": None,
    "calor_mayo_dias_max": 5,      # estimación
    "heladas_tardias_max": 20,     # ver nota _HELADAS_TARDIAS
    "lluvia_otono_min_mm": None,
    "heladas_invierno_max": None,
    "pen_sequia":  0.30,
    "pen_calor":   0.10,
    "pen_helada":  0.05,
    "pen_humedad": 0.00,
    "pen_nascencia": 0.00,
    "pen_helada_invierno": 0.00,
}

LEGUMINOSAS: dict[str, dict] = {
    "guisante": {
        "nombre": "Guisante",
        "siembra_tipo": "otoño",
        # suelo
        "ph_min": 5.5,
        "ph_max": 8.5,               # clorosis a partir de 7.5, pero no descarta hasta 8.5
        "descarta_si_calizo": False,
        "penaliza_caliza": True,
        "requiere_drenaje": True,
        # clima — umbrales de riesgo (un año es "bueno" si no supera ninguno)
        "lluvia_prim_min_mm": 100,     # < 100 mm → sequía en floración (mayo)
        "lluvia_prim_max_mm": None,
        "calor_mayo_dias_max": 3,      # > 3 días >30 °C → calor en floración
        "heladas_tardias_max": 16,     # ver nota _HELADAS_TARDIAS
        "lluvia_otono_min_mm": 60,     # < 60 mm → mala nascencia (estimación)
        "heladas_invierno_max": 7,     # > 7 días < −8 °C (estimación)
        # penalizaciones sobre valor base (fracción de años malos × peso)
        "pen_sequia":  0.30,
        "pen_calor":   0.15,
        "pen_helada":  0.20,
        "pen_humedad": 0.00,
        "pen_nascencia": 0.10,
        "pen_helada_invierno": 0.15,
        # economía
        "valor_base_ref": 120,         # €/ha en 3 campañas, sin crédito N ni PAC
        "credito_n_kg_ha": 40,         # kg N/ha que fija para el cereal siguiente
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
        "heladas_tardias_max": 18,
        "lluvia_otono_min_mm": None,   # se puede sembrar a fin de invierno
        "heladas_invierno_max": None,
        "pen_sequia":  0.10,
        "pen_calor":   0.10,
        "pen_helada":  0.15,
        "pen_humedad": 0.00,
        "pen_nascencia": 0.00,
        "pen_helada_invierno": 0.00,
        "valor_base_ref": 150,
        "credito_n_kg_ha": 35,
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
        "heladas_tardias_max": 10,     # nace en abril: las heladas de primavera lo matan
        "lluvia_otono_min_mm": None,   # siembra de primavera
        "heladas_invierno_max": None,
        "pen_sequia":  0.10,
        "pen_calor":   0.15,
        "pen_helada":  0.25,
        "pen_humedad": 0.30,
        "pen_nascencia": 0.00,
        "pen_helada_invierno": 0.00,
        "valor_base_ref": 95,
        "credito_n_kg_ha": 30,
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
        "heladas_tardias_max": 18,
        "lluvia_otono_min_mm": 50,     # estimación
        "heladas_invierno_max": 10,    # muy rústico (estimación)
        "pen_sequia":  0.20,
        "pen_calor":   0.10,
        "pen_helada":  0.10,
        "pen_humedad": 0.00,
        "pen_nascencia": 0.10,
        "pen_helada_invierno": 0.05,
        "valor_base_ref": 80,
        "credito_n_kg_ha": 25,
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
        "heladas_tardias_max": 16,
        "lluvia_otono_min_mm": 60,     # estimación
        "heladas_invierno_max": 6,     # sensible al frío fuerte (estimación)
        "pen_sequia":  0.25,
        "pen_calor":   0.20,
        "pen_helada":  0.15,
        "pen_humedad": 0.00,
        "pen_nascencia": 0.10,
        "pen_helada_invierno": 0.20,
        "valor_base_ref": 110,
        "credito_n_kg_ha": 50,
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
        "heladas_tardias_max": 20,
        "lluvia_otono_min_mm": 50,     # estimación
        "heladas_invierno_max": 10,    # estimación
        "pen_sequia":  0.20,
        "pen_calor":   0.05,
        "pen_helada":  0.10,
        "pen_humedad": 0.00,
        "pen_nascencia": 0.10,
        "pen_helada_invierno": 0.05,
        "valor_base_ref": 90,
        "credito_n_kg_ha": 30,
        "rotacion": ["veza_avena", "trigo", "cebada"],
        "mejora_suelo_bonus": 30,
        "revisar_con_tecnico": "Acuerdo de precio con ganadero o cooperativa forrajera",
    },
}

# ---------------------------------------------------------------------------
# 2. PREPARAR DATOS DE PERSONA A
# ---------------------------------------------------------------------------

def _preparar_clima(clima: dict) -> tuple[dict, list[int], list[str]]:
    """
    Devuelve (series, anios, avisos). Ordena todas las series por año y las
    recorta a la misma longitud. Una serie que falta queda como None y su
    riesgo no se evalúa. Dentro de una serie, un valor null (contrato v4: calor
    y heladas antes de 2000) significa "sin dato ese año" y no cuenta.
    """
    avisos: list[str] = []
    anios = [int(a) for a in (clima.get("anios") or [])]

    series: dict[str, list[float] | None] = {}
    for clave in _SERIES:
        valores = clima.get(clave)
        if valores is None:
            series[clave] = None
            avisos.append(f"Falta el indicador de clima '{clave}': ese riesgo no se ha evaluado.")
        elif all(x is None for x in valores):
            series[clave] = None
            avisos.append(f"El indicador de clima '{clave}' no tiene ningún dato: ese riesgo no se ha evaluado.")
        else:
            series[clave] = [None if x is None else float(x) for x in valores]

    presentes = [s for s in series.values() if s is not None]
    longitudes = [len(s) for s in presentes] + ([len(anios)] if anios else [])
    n = min(longitudes) if longitudes else 0

    if n == 0:
        avisos.append("No hay datos de clima: los riesgos climáticos no se han evaluado.")
        return {k: None for k in _SERIES}, [], avisos

    if any(l != n for l in longitudes):
        avisos.append(
            "Las series de clima no tienen la misma longitud: se han usado solo los primeros "
            f"{n} años de cada una."
        )

    orden = sorted(range(n), key=lambda i: anios[i]) if anios else list(range(n))
    series = {k: (None if s is None else [s[i] for i in orden]) for k, s in series.items()}
    anios = [anios[i] for i in orden] if anios else []
    return series, anios, avisos


def _drenaje(suelo: dict) -> str:
    """'bueno' | 'malo' | 'encharcable' | 'desconocido' a partir de arcilla y textura."""
    arcilla = suelo.get("arcilla_pct")
    textura = (suelo.get("textura") or "").strip().lower()
    if arcilla is not None and arcilla >= _ARCILLA_ENCHARCAMIENTO:
        return "encharcable"
    if (arcilla is not None and arcilla >= _ARCILLA_DRENAJE_MALO) or textura in _TEXTURAS_DRENAJE_MALO:
        return "malo"
    if arcilla is None and not textura:
        return "desconocido"
    return "bueno"


def _factor_materia_organica(co: float | None) -> float:
    """Multiplica el bonus de suelo: cuanto más pobre el suelo, más aporta la leguminosa."""
    if co is None:
        return 1.0
    if co < _CO_BAJO_G_KG:
        return 1.5
    if co > _CO_ALTO_G_KG:
        return 0.5
    return 1.0


# ---------------------------------------------------------------------------
# 3. RIESGOS CLIMÁTICOS
# ---------------------------------------------------------------------------

def _riesgos(p: dict, secano: bool, umbral_sequia: float | None = None) -> list[dict]:
    """
    Lista de riesgos que aplican a un cultivo. Cada riesgo dice qué serie mira,
    si el año es malo por debajo ('min') o por encima ('max') del umbral, su
    peso económico y sus textos.
    """
    r: list[dict] = []

    def add(serie, tipo, umbral, pen, etiqueta, frase, sufijo="con riesgo"):
        if umbral is not None:
            r.append({"serie": serie, "tipo": tipo, "umbral": umbral, "pen": pen,
                      "etiqueta": etiqueta, "frase": frase, "sufijo": sufijo,
                      "factor": _FACTOR_DE_SERIE.get((serie, tipo))})

    if secano:
        add(S_PRIMAVERA, "min", umbral_sequia if umbral_sequia is not None else p["lluvia_prim_min_mm"],
            p["pen_sequia"], "Sequía en floración", "Primavera seca (< {u} mm)",
            "con lluvia insuficiente")
        add(S_OTONO, "min", p.get("lluvia_otono_min_mm"), p.get("pen_nascencia", 0.0),
            "Otoño seco (mala nascencia)", "Otoño seco (< {u} mm, nascencia irregular)")
    add(S_PRIMAVERA, "max", p["lluvia_prim_max_mm"], p["pen_humedad"],
        "Primavera húmeda (rabia)", "Primavera muy húmeda (> {u} mm, riesgo de rabia)")
    add(S_CALOR, "max", p["calor_mayo_dias_max"], p["pen_calor"],
        "Calor en floración (mayo)", "Más de {u} días >30 °C en mayo")
    add(S_HEL_TARD, "max", p["heladas_tardias_max"], p["pen_helada"],
        "Heladas tardías", "Más de {u} heladas tardías")
    add(S_HEL_INV, "max", p.get("heladas_invierno_max"), p.get("pen_helada_invierno", 0.0),
        "Heladas fuertes de invierno", "Más de {u} días por debajo de −8 °C en invierno")
    return r


def _es_malo(valor: float | None, riesgo: dict) -> bool:
    if valor is None:          # sin dato ese año: no cuenta como malo
        return False
    if riesgo["tipo"] == "min":
        return valor < riesgo["umbral"]
    return valor > riesgo["umbral"]


def _contar_malos(riesgo: dict, series: dict, idx: list[int]) -> int:
    s = series.get(riesgo["serie"])
    if s is None:
        return 0
    return sum(1 for i in idx if _es_malo(s[i], riesgo))


def _contar_buenos_anios(riesgos: list[dict], series: dict, idx: list[int]) -> int:
    """Un año es 'bueno' si no supera ningún umbral de riesgo."""
    buenos = 0
    for i in idx:
        malo = any(
            series.get(r["serie"]) is not None and _es_malo(series[r["serie"]][i], r)
            for r in riesgos
        )
        if not malo:
            buenos += 1
    return buenos


def _con_dato(riesgo: dict, series: dict, idx: list[int]) -> list[int]:
    """Años de idx en los que la serie del riesgo tiene dato (no null)."""
    s = series.get(riesgo["serie"])
    if s is None:
        return []
    return [i for i in idx if s[i] is not None]


def _penalizacion_clima(riesgos: list[dict], series: dict, idx: list[int], idx_rec: list[int]) -> float:
    """
    Fracción de años malos × peso, mezclando serie completa y últimos 15 años.
    La fracción se calcula sobre los años con dato de cada serie.
    """
    pen = 0.0
    for r in riesgos:
        todos, rec = _con_dato(r, series, idx), _con_dato(r, series, idx_rec)
        if not todos:
            continue
        f_todos = _contar_malos(r, series, todos) / len(todos)
        f_rec   = _contar_malos(r, series, rec) / len(rec) if rec else f_todos
        pen += r["pen"] * ((1 - _PESO_RECIENTE) * f_todos + _PESO_RECIENTE * f_rec)
    return pen


def _fmt(u: float) -> str:
    return f"{u:g}"


# ---------------------------------------------------------------------------
# 4. MOTOR PRINCIPAL
# ---------------------------------------------------------------------------

def run_motor(parcela: dict, suelo: dict | None, clima: dict | None,
              precio_n_eur_kg: float | None = None) -> dict:
    """
    Entrada : parcela, suelo, clima  (formato contrato SovrHarvest).
              suelo o clima pueden ser None si su fuente ha fallado.
              precio_n_eur_kg: precio de mercado del N (economia.precio_n), para el factor dinero.
    Salida  : dict con rotacion_actual, ranking, descartadas, calendario, avisos
    """
    clima = clima or {}
    precio_n = _PRECIO_N_DEFECTO_EUR_KG if precio_n_eur_kg is None else float(precio_n_eur_kg)
    prioridad     = parcela.get("prioridad", "ganar")
    secano        = parcela.get("riego", "secano") != "regadio"

    series, _anios, avisos_clima = _preparar_clima(clima)
    n_total = len(_anios) if _anios else max(
        (len(s) for s in series.values() if s is not None), default=0
    )
    idx     = list(range(n_total))
    idx_rec = idx[-_N_RECIENTES:]
    n_rec   = len(idx_rec)

    avisos_suelo: list[str] = []
    if not suelo:
        suelo = {}
        avisos_suelo.append("No hay datos de suelo: no se ha comprobado pH, cal ni drenaje.")
    ph       = None if suelo.get("ph") is None else float(suelo["ph"])
    ph_txt   = f" (pH {ph:.1f})" if ph is not None else ""
    calizo   = bool(suelo.get("calizo"))
    drenaje  = _drenaje(suelo)
    arcilla  = suelo.get("arcilla_pct")
    co       = suelo.get("carbono_organico_g_kg")
    n_suelo  = suelo.get("nitrogeno_g_kg")
    factor_mo = _factor_materia_organica(co)

    # ---- Rotación actual: mismo método que las leguminosas --------------------
    riesgos_cereal = _riesgos(CEREAL, secano, clima.get("umbral_primavera_seca_mm", CEREAL["lluvia_prim_min_mm"]))
    pen_cereal = min(_penalizacion_clima(riesgos_cereal, series, idx, idx_rec), 0.9)
    rotacion_actual = {
        "cultivos":        parcela.get("rotacion_actual", ["trigo", "cebada", "trigo"]),
        "valor_eur_ha_3c": round(CEREAL["valor_ref"] * (1.0 - pen_cereal), 1),
        "anios_buenos_40": _contar_buenos_anios(riesgos_cereal, series, idx),
        "anios_buenos_15": _contar_buenos_anios(riesgos_cereal, series, idx_rec),
    }

    ranking:     list[dict] = []
    descartadas: list[dict] = []

    for clave, leg in LEGUMINOSAS.items():

        # ---- FILTRO 1: suelo (cal, pH, encharcamiento) -------------------------
        # No se usan restricciones del agricultor (comprador, ganado, maquinaria):
        # se da el ranking completo y el agricultor decide.
        motivo_descarte = None
        if leg["descarta_si_calizo"] and calizo:
            motivo_descarte = (
                f"Tu suelo es calizo{ph_txt}; "
                f"{leg['nombre']} necesita suelos sin cal (pH < {leg['ph_max']})"
            )
        elif ph is not None and leg["ph_max"] is not None and ph > leg["ph_max"]:
            motivo_descarte = (
                f"Tu suelo tiene pH {ph:.1f}, demasiado alcalino; "
                f"{leg['nombre']} necesita pH inferior a {leg['ph_max']}"
            )
        elif ph is not None and leg["ph_min"] is not None and ph < leg["ph_min"]:
            motivo_descarte = (
                f"Tu suelo tiene pH {ph:.1f}, demasiado ácido; "
                f"{leg['nombre']} necesita pH superior a {leg['ph_min']}"
            )
        elif leg["requiere_drenaje"] and drenaje == "encharcable":
            motivo_descarte = (
                f"Tu suelo tiene {arcilla:.0f} % de arcilla y se encharca; "
                f"{leg['nombre']} necesita buen drenaje"
            )

        if motivo_descarte:
            descartadas.append({"cultivo": clave, "nombre": leg["nombre"],
                                "motivo": motivo_descarte, "factor": "suelo"})
            continue

        # ---- FILTROS 2 y 3: riesgo climático ----------------------------------
        riesgos = _riesgos(leg, secano)
        anios_buenos_40 = _contar_buenos_anios(riesgos, series, idx)
        anios_buenos_15 = _contar_buenos_anios(riesgos, series, idx_rec)

        # ---- FILTRO 4: economía -----------------------------------------------
        penalizacion = _penalizacion_clima(riesgos, series, idx, idx_rec)
        if calizo and leg["penaliza_caliza"]:
            penalizacion += _PEN_CALIZA                 # clorosis
        if leg["requiere_drenaje"] and drenaje == "malo":
            penalizacion += _PEN_DRENAJE_MALO           # encharcamiento en años lluviosos
        penalizacion = min(penalizacion, 0.9)
        valor_base = round(leg["valor_base_ref"] * (1.0 - penalizacion) + _PAC_HASTA_70_HA, 1)

        ranking.append({
            "cultivo":              clave,
            "nombre":               leg["nombre"],
            "rotacion":             leg["rotacion"],
            "valor_base_eur_ha_3c": valor_base,
            "credito_n_kg_ha":      leg["credito_n_kg_ha"],
            "anios_buenos_40":      anios_buenos_40,
            "anios_buenos_15":      anios_buenos_15,
            "riesgo_principal":     _riesgo_principal(riesgos, series, idx_rec),
            "motivos":              _generar_motivos(leg, riesgos, series, idx_rec, secano,
                                                     ph, calizo, drenaje, arcilla, co, n_suelo),
            "datos_que_faltan":     _datos_que_faltan(clave, leg, suelo, drenaje, secano),
            "revisar_con_tecnico":  leg.get("revisar_con_tecnico", ""),
            "factores":             _factores(
                leg, riesgos, series, idx_rec, secano, ph, calizo, drenaje,
                suelo.get("textura"),
                valor_base + leg["credito_n_kg_ha"] * precio_n,
                rotacion_actual["valor_eur_ha_3c"],
            ),
            "_score_val":           _score(valor_base, anios_buenos_15, n_rec, prioridad,
                                           leg["mejora_suelo_bonus"] * factor_mo),
        })

    ranking.sort(key=lambda x: x["_score_val"], reverse=True)
    for i, item in enumerate(ranking):
        item["puesto"] = i + 1
        del item["_score_val"]

    avisos = _avisos() + avisos_suelo + avisos_clima
    if not secano:
        avisos.append(
            "Has indicado regadío: no se cuenta el riesgo de sequía, pero los valores en € "
            "son de referencia de secano."
        )

    return {
        "rotacion_actual": rotacion_actual,
        "ranking":         ranking,
        "descartadas":     descartadas,
        "calendario":      _calendario(),
        "avisos":          avisos,
    }


def _score(valor_base: float, buenos_15: int, n_rec: int, prioridad: str, bonus_suelo: float) -> float:
    """
    Orden del ranking según la prioridad del agricultor.
    ganar → €  |  riesgo → años buenos recientes  |  suelo → € + bonus según materia orgánica
    """
    if prioridad == "riesgo":
        return valor_base * 0.4 + (buenos_15 / max(n_rec, 1)) * 300
    if prioridad == "suelo":
        return valor_base + bonus_suelo
    return valor_base


# ---------------------------------------------------------------------------
# 5. FACTORES (tabla comparativa de la interfaz)
# ---------------------------------------------------------------------------

def _num(x: float, decimales: int = 1) -> str:
    """Número con coma decimal, como se escribe en España."""
    return f"{x:.{decimales}f}".replace(".", ",")


def _mayuscula(texto: str) -> str:
    if texto.startswith("pH"):
        return texto
    return texto[:1].upper() + texto[1:]


def _nivel(malos: int, n: int) -> str:
    frac = malos / n
    if frac <= _FRAC_BIEN:
        return "bien"
    if frac <= _FRAC_REGULAR:
        return "regular"
    return "mal"


def _anios_malos(riesgos: list[dict], series: dict, idx: list[int]) -> int:
    """Años en los que falla al menos uno de los riesgos dados."""
    return sum(
        1 for i in idx
        if any(series.get(r["serie"]) is not None and _es_malo(series[r["serie"]][i], r) for r in riesgos)
    )


def _factores(
    leg: dict,
    riesgos: list[dict],
    series: dict,
    idx_rec: list[int],
    secano: bool,
    ph: float | None,
    calizo: bool,
    drenaje: str,
    textura: str | None,
    valor_total: float,
    valor_actual: float,
) -> dict:
    """
    Una nota por factor: {"nivel": "bien" | "regular" | "mal", "texto": "..."}.
    Si no hay datos para juzgar un factor, no se incluye (la interfaz pinta "Sin dato").
    """
    f: dict[str, dict] = {}
    n = len(idx_rec)

    def evaluables(factor: str, serie: str | None = None) -> list[dict]:
        return [r for r in riesgos
                if r["factor"] == factor and series.get(r["serie"]) is not None
                and (serie is None or r["serie"] == serie)]

    # ---- Sequía (primavera seca y, en siembras de otoño, otoño seco) ----------
    if not secano:
        f["sequia"] = {"nivel": "bien", "texto": "Con riego no depende de la lluvia"}
    elif n and evaluables("sequia"):
        k = _anios_malos(evaluables("sequia"), series, idx_rec)
        k_prim = _anios_malos(evaluables("sequia", S_PRIMAVERA), series, idx_rec)
        k_oto = _anios_malos(evaluables("sequia", S_OTONO), series, idx_rec)
        nivel = _nivel(k, n)
        partes = []
        if k == 0:
            partes.append(f"Ninguna primavera seca le afectó en los últimos {n} años")
        elif k_prim and nivel == "bien":
            partes.append(f"Solo le faltó lluvia en {k_prim} de las últimas {n} primaveras")
        elif k_prim:
            partes.append(f"Le faltó lluvia en {k_prim} de las últimas {n} primaveras")
        if k_oto:
            partes.append(f"otoño demasiado seco para nacer en {k_oto} de {n} años")
        f["sequia"] = {"nivel": nivel, "texto": _mayuscula("; ".join(partes))}

    # ---- Calor en floración ------------------------------------------------------
    if n and evaluables("calor"):
        k = _anios_malos(evaluables("calor"), series, idx_rec)
        nivel = _nivel(k, n)
        if k == 0:
            texto = f"Ningún mayo con calor dañino en los últimos {n} años"
        elif nivel == "bien":
            texto = f"Solo {k} de los últimos {n} mayos con calor fuerte al florecer"
        else:
            texto = f"Calor fuerte al florecer en {k} de los últimos {n} años"
        f["calor"] = {"nivel": nivel, "texto": texto}

    # ---- Heladas (tardías y de invierno) ------------------------------------------
    if n and evaluables("heladas"):
        k = _anios_malos(evaluables("heladas"), series, idx_rec)
        if k == 0:
            texto = f"Ninguna helada dañina en los últimos {n} años"
        else:
            tipos = []
            if _anios_malos(evaluables("heladas", S_HEL_TARD), series, idx_rec):
                tipos.append("de primavera")
            if _anios_malos(evaluables("heladas", S_HEL_INV), series, idx_rec):
                tipos.append("de invierno")
            nivel = _nivel(k, n)
            solo = "Solo " if nivel == "bien" else ""
            texto = f"{solo}{k} de los últimos {n} años con heladas dañinas ({' y '.join(tipos)})"
        f["heladas"] = {"nivel": _nivel(k, n), "texto": texto}

    # ---- Suelo -------------------------------------------------------------------
    problemas = []
    if calizo and leg["penaliza_caliza"]:
        problemas.append("suelo calizo: riesgo de hojas amarillas (clorosis)")
    if leg["requiere_drenaje"] and drenaje == "malo":
        problemas.append("suelo pesado: se encharca en años lluviosos")
    if problemas:
        f["suelo"] = {"nivel": "regular" if len(problemas) == 1 else "mal",
                      "texto": _mayuscula("; ".join(problemas))}
    elif ph is not None or drenaje != "desconocido":
        partes = []
        if ph is not None:
            partes.append(f"pH {_num(ph)} dentro de su rango")
        if drenaje == "bueno" and textura:
            partes.append(f"tierra {textura}, drena bien")
        elif not leg["requiere_drenaje"] and drenaje == "malo":
            partes.append("aguanta el suelo pesado")
        f["suelo"] = {"nivel": "bien", "texto": _mayuscula("; ".join(partes) or "sin problemas de suelo")}

    # ---- Dinero (con el ahorro de nitrógeno, como lo ve el agricultor) -------------
    dif = valor_total - valor_actual
    if dif > 0:
        f["dinero"] = {"nivel": "bien",
                       "texto": f"Unos {dif:.0f} € más por hectárea que tu rotación, en 3 campañas"}
    elif valor_actual and -dif <= _DINERO_REGULAR * valor_actual:
        f["dinero"] = {"nivel": "regular",
                       "texto": f"Parecido a tu rotación: unos {-dif:.0f} € menos por hectárea en 3 campañas"}
    else:
        f["dinero"] = {"nivel": "mal",
                       "texto": f"Unos {-dif:.0f} € menos por hectárea que tu rotación, en 3 campañas"}

    return f


# ---------------------------------------------------------------------------
# 6. FRASES Y TEXTOS
# ---------------------------------------------------------------------------

def _generar_motivos(
    leg: dict,
    riesgos: list[dict],
    series: dict,
    idx_rec: list[int],
    secano: bool,
    ph: float | None,
    calizo: bool,
    drenaje: str,
    arcilla: float | None,
    co: float | None,
    n_suelo: float | None,
) -> list[str]:
    motivos: list[str] = []
    n = len(idx_rec)

    if not secano:
        motivos.append("En regadío la sequía de primavera no limita")

    for r in riesgos:
        if series.get(r["serie"]) is None or n == 0:
            continue
        k = _contar_malos(r, series, idx_rec)
        frase = r["frase"].format(u=_fmt(r["umbral"])) + f" en {k} de {n} años"
        if r["serie"] == S_PRIMAVERA and r["tipo"] == "min":
            # La sequía se explica siempre, aunque no haya años malos
            if k > n // 3:
                frase += ": riesgo moderado"
            elif leg["pen_sequia"] <= 0.15:
                frase += ": la tolera bien"
            else:
                frase += ": puede reducir el rendimiento"
            motivos.append(frase)
        elif k > 0:
            motivos.append(frase)

    if calizo and leg["penaliza_caliza"]:
        motivos.append("Suelo calizo" + (f" (pH {ph:.1f})" if ph is not None else "") + ": vigilar clorosis")
    elif ph is not None and not calizo and not leg["penaliza_caliza"]:
        motivos.append(f"Suelo con pH {ph:.1f}: dentro de su rango")

    if leg["requiere_drenaje"] and drenaje == "malo":
        detalle = f"{arcilla:.0f} % de arcilla" if arcilla is not None else "textura arcillosa"
        motivos.append(f"Suelo pesado ({detalle}): se encharca en años lluviosos, elige parcelas bien drenadas")

    if co is not None and co < _CO_BAJO_G_KG:
        motivos.append(
            f"Materia orgánica baja ({co:g} g/kg de carbono): la leguminosa ayuda a recuperar el suelo"
        )

    frase_n = (
        f"Fija {leg['credito_n_kg_ha']} kg N/ha: el cereal siguiente necesita "
        f"menos abono y rinde mejor (ITACyL)"
    )
    if n_suelo is not None and n_suelo < _N_BAJO_G_KG:
        frase_n += f"; tu suelo tiene poco nitrógeno ({n_suelo:g} g/kg)"
    motivos.append(frase_n)
    return motivos


def _riesgo_principal(riesgos: list[dict], series: dict, idx_rec: list[int]) -> str:
    n = len(idx_rec)
    evaluables = [r for r in riesgos if series.get(r["serie"]) is not None]
    if n == 0 or not evaluables:
        return "Sin datos de clima para evaluar el riesgo"
    conteos = [(_contar_malos(r, series, idx_rec), r) for r in evaluables]
    k, r = max(conteos, key=lambda x: x[0])
    if k == 0:
        return f"Sin riesgo climático destacado en los últimos {n} años"
    return f"{r['etiqueta']}: {k} de {n} años {r['sufijo']}"


def _datos_que_faltan(cultivo: str, leg: dict, suelo: dict, drenaje: str, secano: bool) -> list[str]:
    base = ["Rendimiento real de la zona (pide a tu cooperativa o a ITACyL)"]
    if cultivo in ("guisante", "lenteja", "garbanzo", "altramuz"):
        base.append("Precio de compra en tu cooperativa")
    if cultivo == "garbanzo" and suelo.get("calizo"):
        base.append("Contenido de cal activa (análisis de suelo)")
    if cultivo == "yeros":
        base.append("Mercado de grano de yeros en tu zona")
    if suelo.get("ph") is None:
        base.append("pH del suelo (análisis de suelo)")
    if leg["requiere_drenaje"] and drenaje == "desconocido":
        base.append("Textura del suelo (para saber si se encharca)")
    if not secano:
        base.append("Rendimiento y costes en regadío")
    return base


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
