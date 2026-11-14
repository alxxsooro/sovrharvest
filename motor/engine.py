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
  parcela (SIGPAC): pendiente_media_pct
  suelo: ph, calizo, arcilla_pct, textura, carbono_organico_g_kg, nitrogeno_g_kg,
         agua_util_pct
  vegetacion (MODIS): campanas[].media_ndvi_mayo → "confianza" del resultado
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

# Agua útil del suelo (SoilGrids, % en volumen, 0-30 cm). Un suelo que guarda más
# agua aguanta mejor una primavera seca: se baja el umbral de sequía, y al revés.
# Estimación: cada punto por encima de 15 % baja el umbral un 2 % (entre -20 % y +20 %).
_AGUA_UTIL_REF    = 15.0
_AGUA_UTIL_PASO   = 0.02
_AGUA_UTIL_MIN, _AGUA_UTIL_MAX = 0.8, 1.2
_AGUA_UTIL_AVISO  = 2.0     # diferencia con la referencia a partir de la que se explica

# Pendiente media del recinto (SIGPAC). Lenteja y garbanzo se siegan a ras de suelo:
# con pendiente cuesta cosecharlos y se pierde grano. Estimación.
_PENDIENTE_MODERADA = 10.0  # %
_PENDIENTE_FUERTE   = 15.0  # %
_PEN_PENDIENTE = {"moderada": 0.05, "fuerte": 0.15}

# Confianza: ¿el NDVI de MODIS de la parcela sigue a la lluvia de primavera de POWER?
_NDVI_MIN_CAMPANAS = 5
_CONFIANZA_ALTA    = 0.5    # correlación
_CONFIANZA_MEDIA   = 0.2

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

# Riesgos del cereal de referencia (los usan todos los cereales de invierno).
# valor_ref ya no se usa: el valor sale de CULTIVOS_ROTACION (margen año a año).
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

# ---------------------------------------------------------------------------
# Cultivos de la rotación actual (los que deja elegir la web)
# ---------------------------------------------------------------------------
# Margen por campaña = rendimiento × precio − costes directos (sin arrendamiento ni
# coste de oportunidad, que no cambian con el cultivo). Es el mismo cálculo que el de
# las leguminosas, así que todo está en la misma escala (€/ha).
# Los rendimientos son los de un año normal (lluvia de primavera = _LLUVIA_REF_MM);
# cada año de la serie de clima se ajusta con _factor_lluvia y los riesgos del año.
#
# Fuentes:
#  [R] Rendimientos: Junta de Castilla y León, previsión de cosecha de julio de 2025
#      (trigo 4.550, cebada 4.770, avena 3.460, triticale 3.700, centeno 2.900 kg/ha),
#      × 0,84 para pasar de un año excepcional a uno normal (media de CyL ≈ 3,9 t/ha
#      frente a 4,63 t/ha en 2025).
#  [P] Precios: Lonja de Segovia, 5-nov-2026 (trigo 229, cebada 221, avena 198,
#      centeno 207, girasol 500 €/t) y Lonja de León, 4-nov-2026 (avena 200,
#      centeno 197, triticale 216 €/t). Si hay dos, la media.
#  [C] Costes: Universidad de Valladolid para la Junta de CyL, campaña 2024-25
#      (Díaz-Ambrona y Muñiz, 2025): coste total medio de trigo 894,86 y cebada
#      950,86 €/ha; sin arrendamiento (17,3 %) ni coste de oportunidad (2,5 %).
#  [G] Girasol de secano: 800-1.100 kg/ha (Oleokelsa, Diario de Valladolid 2026)
#      y costes de 400-450 €/ha (UPA-COAG, 2026).
# Sin fuente (estimación): costes de avena, centeno y triticale (proporción de los
# del trigo o la cebada), trigo duro (sin cotización en CyL: igual que el trigo
# blando) y barbecho (labores sin cosecha).
_FACTOR_ANIO_NORMAL = 0.84
_SIN_RENTA = 1 - 0.1734 - 0.0245      # costes directos = total sin arrendamiento ni oportunidad

CULTIVOS_ROTACION: dict[str, dict] = {
    "trigo":      {"nombre": "Trigo blando", "invierno": True,
                   "sens_lluvia": 0.6, "factor_max": 1.3,
                   "rendimiento_kg_ha": 4550 * _FACTOR_ANIO_NORMAL, "precio_eur_t": 229,
                   "coste_directo_eur_ha": 894.86 * _SIN_RENTA, "fuente": "[R] [P] [C]"},
    "trigo_duro": {"nombre": "Trigo duro", "invierno": True,
                   "sens_lluvia": 0.6, "factor_max": 1.3,
                   "rendimiento_kg_ha": 4550 * _FACTOR_ANIO_NORMAL, "precio_eur_t": 229,
                   "coste_directo_eur_ha": 894.86 * _SIN_RENTA,
                   "fuente": "estimación: sin cotización en CyL, como el trigo blando"},
    "cebada":     {"nombre": "Cebada", "invierno": True,
                   "sens_lluvia": 0.6, "factor_max": 1.3,
                   "rendimiento_kg_ha": 4770 * _FACTOR_ANIO_NORMAL, "precio_eur_t": 221,
                   "coste_directo_eur_ha": 950.86 * _SIN_RENTA, "fuente": "[R] [P] [C]"},
    "avena":      {"nombre": "Avena", "invierno": True,
                   "sens_lluvia": 0.6, "factor_max": 1.3,
                   "rendimiento_kg_ha": 3460 * _FACTOR_ANIO_NORMAL, "precio_eur_t": 199,
                   "coste_directo_eur_ha": 0.85 * 950.86 * _SIN_RENTA,
                   "fuente": "[R] [P]; coste estimado (85 % del de la cebada)"},
    "centeno":    {"nombre": "Centeno", "invierno": True,
                   "sens_lluvia": 0.5, "factor_max": 1.3,
                   "rendimiento_kg_ha": 2900 * _FACTOR_ANIO_NORMAL, "precio_eur_t": 202,
                   "coste_directo_eur_ha": 0.75 * 950.86 * _SIN_RENTA,
                   "fuente": "[R] [P]; coste estimado (75 % del de la cebada)"},
    "triticale":  {"nombre": "Triticale", "invierno": True,
                   "sens_lluvia": 0.6, "factor_max": 1.3,
                   "rendimiento_kg_ha": 3700 * _FACTOR_ANIO_NORMAL, "precio_eur_t": 216,
                   "coste_directo_eur_ha": 0.90 * 894.86 * _SIN_RENTA,
                   "fuente": "[R] [P]; coste estimado (90 % del del trigo)"},
    "girasol":    {"nombre": "Girasol", "invierno": False,
                   "rendimiento_kg_ha": 950, "precio_eur_t": 500,
                   "coste_directo_eur_ha": 425, "fuente": "[G] [P]"},
    "barbecho":   {"nombre": "Barbecho", "invierno": False,
                   "rendimiento_kg_ha": 0, "precio_eur_t": 0,
                   "coste_directo_eur_ha": 60,
                   "fuente": "estimación: labores y herbicida sin cosecha"},
}


def _margen(c: dict, rendimiento: float | None = None) -> float:
    """Margen por campaña (€/ha) con el rendimiento dado o el de un año normal."""
    r = c["rendimiento_kg_ha"] if rendimiento is None else rendimiento
    return r / 1000 * c["precio_eur_t"] - c["coste_directo_eur_ha"]


for _c in CULTIVOS_ROTACION.values():
    _c["valor_campana_eur_ha"] = round(_margen(_c), 1)   # año normal, solo informativo


# ---------------------------------------------------------------------------
# Economía de las leguminosas (margen por campaña, igual que los cereales)
# ---------------------------------------------------------------------------
#  [LR] Rendimientos de secano: ESYRCE (MAPA), media nacional de secano 2023-2024
#       (lenteja 626/663, garbanzo 835/865 kg/ha; yeros 589 kg/ha en 2024).
#       Guisante: 1.742 kg/ha en secano (TFM, Universidad Politécnica de Madrid).
#  [LP] Precios: Lonja de Salamanca, 3-nov-2026 (garbanzo pedrosillano 750 €/t);
#       Lonja de Albacete, 15-oct-2026 (lenteja pardina y castellana 480 €/t; la
#       lenteja de La Armuña IGP cotiza a 1.100 €/t en Salamanca, pero no es la de
#       toda CyL); Lonja de Toledo, 5-nov-2026 (guisante 260, yeros 187 €/t; sin
#       cotización en CyL); Lonja de León, 11-nov-2026 ("forraje" 135 €/t, para la
#       veza-avena).
#  [LC] Costes directos del garbanzo de secano: 557 €/ha (MAPA, costes de
#       producción del garbanzo 2021-22, Andalucía).
# Estimación (sin fuente): costes de guisante, lenteja, yeros, altramuz y
# veza-avena (semilla + herbicida + labores; la veza-avena con siega y empacado);
# rendimiento y precio del altramuz; rendimiento de la veza-avena en heno.
#
# Respuesta a la lluvia de primavera (sens_lluvia, factor_max): el guisante y la
# veza-avena suben mucho con una primavera húmeda y caen mucho con una seca; la
# lenteja y el garbanzo aguantan la sequía pero apenas suben. Estimación.
# Las "pen_" son la pérdida de rendimiento en un año malo de cada riesgo.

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
        "cosecha_a_ras": False,
        # clima — umbrales de riesgo (un año es "bueno" si no supera ninguno)
        "lluvia_prim_min_mm": 100,     # < 100 mm → sequía en floración (mayo)
        "lluvia_prim_max_mm": None,
        "calor_mayo_dias_max": 3,      # > 3 días >30 °C → calor en floración
        "heladas_tardias_max": 16,     # ver nota _HELADAS_TARDIAS
        "lluvia_otono_min_mm": 60,     # < 60 mm → mala nascencia (estimación)
        "heladas_invierno_max": 7,     # > 7 días < −8 °C (estimación)
        # pérdida de rendimiento en un año malo de cada riesgo
        "pen_sequia":  0.30,
        "pen_calor":   0.15,
        "pen_helada":  0.20,
        "pen_humedad": 0.00,
        "pen_nascencia": 0.10,
        "pen_helada_invierno": 0.15,
        # economía
        "rendimiento_kg_ha": 1742,      # año normal de secano
        "precio_eur_t": 260,
        "coste_directo_eur_ha": 300,
        "sens_lluvia": 1.0, "factor_max": 1.6,
        "fuente_economia": "[LR] [LP]; coste estimado",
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
        "cosecha_a_ras": True,       # se siega muy bajo: sufre con la pendiente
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
        "rendimiento_kg_ha": 645,      # año normal de secano
        "precio_eur_t": 480,
        "coste_directo_eur_ha": 330,
        "sens_lluvia": 0.35, "factor_max": 1.2,
        "fuente_economia": "[LR] [LP]; coste estimado",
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
        "cosecha_a_ras": True,       # se siega muy bajo: sufre con la pendiente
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
        "rendimiento_kg_ha": 850,      # año normal de secano
        "precio_eur_t": 750,
        "coste_directo_eur_ha": 557,
        "sens_lluvia": 0.35, "factor_max": 1.2,
        "fuente_economia": "[LR] [LP] [LC]",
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
        "cosecha_a_ras": False,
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
        "rendimiento_kg_ha": 589,      # año normal de secano
        "precio_eur_t": 187,
        "coste_directo_eur_ha": 220,
        "sens_lluvia": 0.6, "factor_max": 1.4,
        "fuente_economia": "[LR] [LP]; coste estimado",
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
        "cosecha_a_ras": False,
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
        "rendimiento_kg_ha": 800,      # año normal de secano
        "precio_eur_t": 300,
        "coste_directo_eur_ha": 300,
        "sens_lluvia": 0.7, "factor_max": 1.4,
        "fuente_economia": "estimación: sin datos de rendimiento, precio ni coste",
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
        "cosecha_a_ras": False,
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
        "rendimiento_kg_ha": 3500,      # año normal de secano
        "precio_eur_t": 135,
        "coste_directo_eur_ha": 380,     # semilla ~90 + labores ~120 + siega, hilerado y empacado ~170 (estimación)
        "sens_lluvia": 1.0, "factor_max": 1.6,
        "fuente_economia": "[LP]; rendimiento y coste estimados (heno)",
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


def _factor_agua_util(agua_util: float | None) -> float:
    """Multiplica el umbral de sequía de primavera según el agua que guarda el suelo."""
    if agua_util is None:
        return 1.0
    f = 1.0 - _AGUA_UTIL_PASO * (float(agua_util) - _AGUA_UTIL_REF)
    return max(_AGUA_UTIL_MIN, min(_AGUA_UTIL_MAX, f))


def _clase_pendiente(pendiente: float | None) -> str | None:
    if pendiente is None:
        return None
    if pendiente >= _PENDIENTE_FUERTE:
        return "fuerte"
    if pendiente >= _PENDIENTE_MODERADA:
        return "moderada"
    return None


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

def _riesgos(p: dict, secano: bool, umbral_sequia: float | None = None,
             factor_agua: float = 1.0) -> list[dict]:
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
        base = umbral_sequia if umbral_sequia is not None else p["lluvia_prim_min_mm"]
        add(S_PRIMAVERA, "min", round(base * factor_agua),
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


# ---------------------------------------------------------------------------
# Rendimiento por provincia (Anuario de Estadística del MAPA 2023, campaña 2022;
# garbanzo, 2021). Rendimiento de secano en kg/ha y superficie de secano en ha.
# Se usa la VENTAJA RELATIVA de cada leguminosa en la provincia frente al trigo:
#     (leguminosa provincia / leguminosa CyL) / (trigo provincia / trigo CyL)
# Así no se cuenta dos veces el clima (que ya entra año a año con NASA POWER): lo que
# añade la estadística es qué leguminosas se dan mejor en cada provincia (suelos,
# variedades, oficio). Si la leguminosa ocupa menos de 300 ha en la provincia, el dato
# no es fiable y no se usa. Se limita entre 0,6 y 1,5. Un solo año: es una orientación.
# ---------------------------------------------------------------------------
PROVINCIAS = {5: "Ávila", 9: "Burgos", 24: "León", 34: "Palencia", 37: "Salamanca",
              40: "Segovia", 42: "Soria", 47: "Valladolid", 49: "Zamora"}
_REND_PROVINCIA = {   # cultivo: {provincia: (kg/ha secano, ha secano)}, "CyL": total
    "trigo":    {5: (1855, 33122), 9: (3310, 204297), 24: (1950, 38142), 34: (3207, 112221),
                 37: (2670, 63722), 40: (2250, 64879), 42: (2171, 106461), 47: (2530, 103064),
                 49: (1602, 67169), "CyL": (2632, 793077)},
    "guisante": {5: (606, 542), 9: (1100, 3286), 24: (530, 663), 34: (800, 4711), 37: (900, 1535),
                 40: (600, 1621), 42: (700, 1301), 47: (1000, 21048), 49: (700, 6309),
                 "CyL": (897, 41016)},
    "lenteja":  {5: (157, 10), 9: (500, 801), 24: (320, 30), 34: (400, 1559), 37: (700, 814),
                 40: (700, 199), 42: (135, 353), 47: (500, 7707), 49: (300, 89), "CyL": (491, 11562)},
    "garbanzo": {5: (287, 172), 9: (500, 626), 24: (340, 352), 34: (500, 253), 37: (600, 1640),
                 40: (700, 457), 42: (301, 165), 47: (500, 2498), 49: (500, 1551), "CyL": (517, 7714)},
    "yeros":    {5: (539, 28), 9: (1200, 1395), 34: (400, 159), 37: (700, 72), 40: (600, 354),
                 42: (1000, 5043), 47: (600, 1398), 49: (400, 99), "CyL": (929, 8548)},
    # Veza en grano: orientación para la veza-avena forrajera
    "veza_avena": {5: (184, 78), 9: (1000, 5770), 24: (340, 1583), 34: (400, 10917), 37: (800, 1860),
                   40: (600, 4640), 42: (850, 693), 47: (500, 4583), 49: (400, 3720), "CyL": (571, 33844)},
    "altramuz": {24: (320, 18), 40: (600, 47), 49: (1000, 8), "CyL": (575, 73)},
}
_SUPERFICIE_MIN_HA = 300
_FACTOR_PROVINCIA_MIN, _FACTOR_PROVINCIA_MAX = 0.6, 1.5


def _factor_provincia(cultivo: str, provincia: int | None) -> float:
    """Ventaja relativa de la leguminosa en la provincia frente al trigo (1 = como en CyL)."""
    tabla = _REND_PROVINCIA.get(cultivo, {})
    if provincia not in tabla or provincia not in _REND_PROVINCIA["trigo"]:
        return 1.0
    rend, ha = tabla[provincia]
    if ha < _SUPERFICIE_MIN_HA:
        return 1.0
    relativo = (rend / tabla["CyL"][0]) / (_REND_PROVINCIA["trigo"][provincia][0] / _REND_PROVINCIA["trigo"]["CyL"][0])
    return max(_FACTOR_PROVINCIA_MIN, min(_FACTOR_PROVINCIA_MAX, relativo))


# IGP Lenteja de La Armuña (pliego de condiciones, MAPA 2023): 34 términos municipales
# del norte de Salamanca (Calzada de Valdunciel, Villamayor, Topas, Pedrosillo el Ralo,
# Villares de la Reina...). SIGPAC no da el nombre del municipio y sus códigos no son
# los del INE, así que la zona se aproxima con un rectángulo que la cubre (40,95-41,24 N,
# 5,86-5,40 O). Precio: Lonja de Salamanca, 3-nov-2026, lenteja de La Armuña 1.100 €/t.
_IGP_ARMUNA = {"lat": (40.95, 41.24), "lon": (-5.86, -5.40), "precio_eur_t": 1100}


def _en_igp_armuna(parcela: dict) -> bool:
    lat, lon = parcela.get("lat"), parcela.get("lon")
    if lat is None or lon is None or parcela.get("provincia") not in (None, 37):
        return False
    return (_IGP_ARMUNA["lat"][0] <= lat <= _IGP_ARMUNA["lat"][1]
            and _IGP_ARMUNA["lon"][0] <= lon <= _IGP_ARMUNA["lon"][1])


# Lluvia de primavera de un año "normal": mediana de NASA POWER en Tierra de Campos
# (Valladolid), 1982-2025 = 120 mm. Fija para toda CyL: así las zonas más lluviosas
# (norte de Burgos, León) rinden más que las secas, que es lo que tiene que salir.
_LLUVIA_REF_MM    = 120.0
_FACTOR_LLUVIA_MIN = 0.3


def _factor_lluvia(lluvia: float, c: dict, factor_agua: float) -> float:
    """
    Cuánto rinde el cultivo ese año respecto a un año normal según la lluvia de
    primavera. Un suelo que guarda más agua (factor_agua < 1) rinde como si
    hubiera llovido más.
    """
    relativa = (lluvia / factor_agua) / _LLUVIA_REF_MM
    f = 1.0 + c["sens_lluvia"] * (relativa - 1.0)
    return max(_FACTOR_LLUVIA_MIN, min(c["factor_max"], f))


def _rendimientos_anuales(c: dict, riesgos: list[dict], series: dict, idx: list[int],
                          secano: bool, factor_agua: float, factor_suelo: float) -> list[float | None]:
    """
    Rendimiento (kg/ha) de cada año de idx: rendimiento normal × lluvia de primavera ×
    pérdidas por los riesgos que se dieron ese año (calor, heladas, otoño seco,
    primavera muy húmeda) × suelo. None si ese año no hay lluvia (secano).
    """
    lluvia = series.get(S_PRIMAVERA)
    # La sequía de primavera ya está en el factor de lluvia: no se cuenta dos veces
    eventos = [r for r in riesgos if not (r["serie"] == S_PRIMAVERA and r["tipo"] == "min")]
    # Un año sin dato de un riesgo (null) no es ni bueno ni malo: se le aplica la
    # pérdida media de ese riesgo en los años que sí tienen dato
    frecuencia = {}
    for r in eventos:
        con = _con_dato(r, series, idx)
        frecuencia[id(r)] = _contar_malos(r, series, con) / len(con) if con else 0.0
    out: list[float | None] = []
    for i in idx:
        if secano:
            if lluvia is None or lluvia[i] is None:
                out.append(None)
                continue
            f = _factor_lluvia(lluvia[i], c, factor_agua)
        else:
            f = 1.0
        for r in eventos:
            s = series.get(r["serie"])
            if s is None:
                continue
            if s[i] is None:
                f *= (1.0 - r["pen"] * frecuencia[id(r)])
            elif _es_malo(s[i], r):
                f *= (1.0 - r["pen"])
        out.append(c["rendimiento_kg_ha"] * f * factor_suelo)
    return out



def _margenes_anuales(c: dict, precio_c: dict, riesgos: list[dict], series: dict, idx: list[int],
                      secano: bool, factor_agua: float, factor_suelo: float = 1.0) -> list[float | None]:
    """Margen (€/ha) de cada año de idx con el clima real de ese año. None si no hay dato."""
    rend = _rendimientos_anuales(c, riesgos, series, idx, secano, factor_agua, factor_suelo)
    return [None if r is None else round(_margen(precio_c, r), 1) for r in rend]


def _eventos_anuales(riesgos: list[dict], series: dict, idx: list[int]) -> list[list[str]]:
    """Qué riesgos se dieron cada año de idx (etiquetas), para explicar los años malos."""
    out = []
    for i in idx:
        ev = []
        for r in riesgos:
            s = series.get(r["serie"])
            if s is not None and s[i] is not None and _es_malo(s[i], r):
                ev.append(r["etiqueta"])
        out.append(ev)
    return out

def _rendimiento_esperado(c: dict, riesgos: list[dict], series: dict, idx: list[int],
                          idx_rec: list[int], secano: bool, factor_agua: float,
                          factor_suelo: float = 1.0) -> float:
    """
    Media de los rendimientos año a año: mitad serie completa, mitad últimos 15 años
    (_PESO_RECIENTE). Sin datos de clima, el de un año normal.
    """
    def media(ix):
        v = [r for r in _rendimientos_anuales(c, riesgos, series, ix, secano, factor_agua, factor_suelo)
             if r is not None]
        return sum(v) / len(v) if v else None

    todos, rec = media(idx), media(idx_rec)
    if todos is None:
        return c["rendimiento_kg_ha"] * factor_suelo
    if rec is None:
        rec = todos
    return (1 - _PESO_RECIENTE) * todos + _PESO_RECIENTE * rec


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
              precio_n_eur_kg: float | None = None, vegetacion: dict | None = None) -> dict:
    """
    Entrada : parcela, suelo, clima  (formato contrato SovrHarvest).
              suelo o clima pueden ser None si su fuente ha fallado.
              parcela.pendiente_media_pct (SIGPAC), opcional.
              precio_n_eur_kg: precio de mercado del N (economia.precio_n), para el factor dinero.
              vegetacion: bloque MODIS del adaptador, opcional (para la confianza).
    Salida  : dict con rotacion_actual, ranking, descartadas, calendario, avisos, confianza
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
    ph_txt   = f" (pH {_num(ph)})" if ph is not None else ""
    calizo   = bool(suelo.get("calizo"))
    drenaje  = _drenaje(suelo)
    arcilla  = suelo.get("arcilla_pct")
    co       = suelo.get("carbono_organico_g_kg")
    n_suelo  = suelo.get("nitrogeno_g_kg")
    factor_mo = _factor_materia_organica(co)
    agua_util = suelo.get("agua_util_pct")
    factor_agua = _factor_agua_util(agua_util)
    pendiente = parcela.get("pendiente_media_pct")
    clase_pendiente = _clase_pendiente(pendiente)
    provincia = parcela.get("provincia")
    igp_armuna = _en_igp_armuna(parcela)

    # ---- Rotación actual: mismo método que las leguminosas --------------------
    riesgos_cereal = _riesgos(CEREAL, secano, clima.get("umbral_primavera_seca_mm", CEREAL["lluvia_prim_min_mm"]),
                              factor_agua)
    def margen_cultivo(clave: str) -> float:
        c = CULTIVOS_ROTACION[clave]
        if not c["invierno"]:
            return _margen(c)            # girasol y barbecho: sin riesgo climático (todavía)
        return _margen(c, _rendimiento_esperado(c, riesgos_cereal, series, idx, idx_rec,
                                                secano, factor_agua))

    cultivos_actuales = parcela.get("rotacion_actual") or ["trigo", "cebada", "trigo"]
    avisos_rotacion, detalle_actual = [], []
    for clave in cultivos_actuales:
        if clave not in CULTIVOS_ROTACION:
            avisos_rotacion.append(f"No tenemos datos de '{clave}' en la rotación actual: se ha valorado como trigo.")
            clave = "trigo"
        detalle_actual.append({"cultivo": clave, "valor_eur_ha": margen_cultivo(clave)})
    if "girasol" in cultivos_actuales:
        avisos_rotacion.append("El riesgo del girasol (calor y sequía de verano) todavía no se calcula.")
    valor_actual = round(sum(d["valor_eur_ha"] for d in detalle_actual), 1)
    for d in detalle_actual:
        d["valor_eur_ha"] = round(d["valor_eur_ha"], 1)
    # Los cereales que van detrás de la leguminosa (trigo y cebada), con el clima de la parcela
    margen_trigo, margen_cebada = margen_cultivo("trigo"), margen_cultivo("cebada")
    # Histórico año a año (últimos 15 años) para el simulador de la web
    def historico_cultivo(clave: str) -> list[float | None]:
        c = CULTIVOS_ROTACION[clave]
        if not c["invierno"]:
            return [round(_margen(c), 1) for _ in idx_rec]
        return _margenes_anuales(c, c, riesgos_cereal, series, idx_rec, secano, factor_agua)
    historico = {
        "anios": [_anios[i] for i in idx_rec] if _anios else [],
        "cereales": {k: historico_cultivo(k) for k in dict.fromkeys(["trigo", "cebada", *cultivos_actuales])
                     if k in CULTIVOS_ROTACION},
        "eventos_cereal": _eventos_anuales(riesgos_cereal, series, idx_rec),
        "pac_eur_ha_por_rotacion": _PAC_HASTA_70_HA,   # ecorrégimen, una vez por rotación (como en valor_base)
    }
    rotacion_actual = {
        "cultivos":        cultivos_actuales,
        "valor_eur_ha_3c": valor_actual,
        "valor_por_campana": detalle_actual,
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
                f"Tu suelo tiene pH {_num(ph)}, demasiado alcalino; "
                f"{leg['nombre']} necesita pH inferior a {leg['ph_max']}"
            )
        elif ph is not None and leg["ph_min"] is not None and ph < leg["ph_min"]:
            motivo_descarte = (
                f"Tu suelo tiene pH {_num(ph)}, demasiado ácido; "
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
        riesgos = _riesgos(leg, secano, factor_agua=factor_agua)
        anios_buenos_40 = _contar_buenos_anios(riesgos, series, idx)
        anios_buenos_15 = _contar_buenos_anios(riesgos, series, idx_rec)

        # ---- FILTRO 4: economía (margen año a año) ------------------------------
        perdida_suelo = 0.0
        if calizo and leg["penaliza_caliza"]:
            perdida_suelo += _PEN_CALIZA                # clorosis
        if leg["requiere_drenaje"] and drenaje == "malo":
            perdida_suelo += _PEN_DRENAJE_MALO          # encharcamiento en años lluviosos
        if leg["cosecha_a_ras"] and clase_pendiente:
            perdida_suelo += _PEN_PENDIENTE[clase_pendiente]  # pérdidas al cosechar
        factor_suelo = max(0.1, 1.0 - perdida_suelo)
        factor_prov = _factor_provincia(clave, provincia)
        rendimiento = _rendimiento_esperado(leg, riesgos, series, idx, idx_rec, secano,
                                            factor_agua, factor_suelo * factor_prov)
        economia = dict(leg)
        if clave == "lenteja" and igp_armuna:
            economia["precio_eur_t"] = _IGP_ARMUNA["precio_eur_t"]
        margen_leg = _margen(economia, rendimiento)
        # Rotación leguminosa → trigo → cebada, más el ecorrégimen de rotación con mejorantes
        valor_base = round(margen_leg + margen_trigo + margen_cebada + _PAC_HASTA_70_HA, 1)
        valor_total = valor_base + leg["credito_n_kg_ha"] * precio_n

        ranking.append({
            "cultivo":              clave,
            "nombre":               leg["nombre"],
            "rotacion":             leg["rotacion"],
            "valor_base_eur_ha_3c": valor_base,
            "credito_n_kg_ha":      leg["credito_n_kg_ha"],
            "anios_buenos_40":      anios_buenos_40,
            "anios_buenos_15":      anios_buenos_15,
            "riesgo_principal":     _riesgo_principal(riesgos, series, idx_rec),
            "motivos":              [_motivo_rendimiento(leg, rendimiento, margen_leg)] +
                                    _motivos_zona(clave, leg, provincia, factor_prov,
                                                  clave == "lenteja" and igp_armuna) +
                                    _generar_motivos(leg, riesgos, series, idx_rec, secano,
                                                     ph, calizo, drenaje, arcilla, co, n_suelo,
                                                     agua_util, factor_agua, pendiente, clase_pendiente),
            "rendimiento_esperado_kg_ha": round(rendimiento),
            "margen_campana_eur_ha": round(margen_leg, 1),
            "historico_margen_eur_ha": _margenes_anuales(leg, economia, riesgos, series, idx_rec, secano,
                                                         factor_agua, factor_suelo * factor_prov),
            "historico_eventos":    _eventos_anuales(riesgos, series, idx_rec),
            "datos_que_faltan":     _datos_que_faltan(clave, leg, suelo, drenaje, secano),
            "revisar_con_tecnico":  leg.get("revisar_con_tecnico", ""),
            "factores":             _factores(
                leg, riesgos, series, idx_rec, secano, ph, calizo, drenaje,
                suelo.get("textura"), clase_pendiente, pendiente,
                valor_total,
                rotacion_actual["valor_eur_ha_3c"],
            ),
            # Se ordena por lo que ve el agricultor: con el ahorro de nitrógeno
            "_score_val":           _score(valor_total, anios_buenos_15, n_rec, prioridad,
                                           leg["mejora_suelo_bonus"] * factor_mo),
        })

    ranking.sort(key=lambda x: x["_score_val"], reverse=True)
    for i, item in enumerate(ranking):
        item["puesto"] = i + 1
        del item["_score_val"]

    avisos = _avisos() + avisos_suelo + avisos_clima + avisos_rotacion
    if not secano:
        avisos.append(
            "Has indicado regadío: no se cuenta el riesgo de sequía, pero los valores en € "
            "son de referencia de secano."
        )

    return {
        "rotacion_actual": rotacion_actual,
        "ranking":         ranking,
        "descartadas":     descartadas,
        "historico":       historico,
        "calendario":      _calendario(),
        "avisos":          avisos,
        "confianza":       _confianza(vegetacion, series, _anios),
    }


def _score(valor: float, buenos_15: int, n_rec: int, prioridad: str, bonus_suelo: float) -> float:
    """
    Orden del ranking según la prioridad del agricultor (la web manda siempre "ganar").
    ganar → € con el ahorro de N  |  riesgo → años buenos recientes  |  suelo → € + bonus
    """
    if prioridad == "riesgo":
        return valor * 0.4 + (buenos_15 / max(n_rec, 1)) * 300
    if prioridad == "suelo":
        return valor + bonus_suelo
    return valor


_ARTICULO = {"guisante": ("el", "rinde"), "lenteja": ("la", "rinde"), "garbanzo": ("el", "rinde"),
             "yeros": ("los", "rinden"), "altramuz": ("el", "rinde"), "veza_avena": ("la", "rinde")}


def _motivos_zona(clave: str, leg: dict, provincia: int | None, factor_prov: float, igp: bool) -> list[str]:
    motivos = []
    nombre = PROVINCIAS.get(provincia, "tu provincia")
    articulo, verbo = _ARTICULO.get(clave, ("el", "rinde"))
    cultivo = f"{articulo} {leg['nombre'].split(' (')[0].lower()}"
    if factor_prov >= 1.1:
        motivos.append(f"En {nombre} {cultivo} {verbo} más que en el resto de CyL, "
                       f"comparado con el trigo (Anuario MAPA): +{(factor_prov - 1) * 100:.0f} %")
    elif factor_prov <= 0.9:
        motivos.append(f"En {nombre} {cultivo} {verbo} menos que en el resto de CyL, "
                       f"comparado con el trigo (Anuario MAPA): {(factor_prov - 1) * 100:.0f} %")
    if igp:
        motivos.append(f"Tu parcela está en la zona de la IGP Lenteja de La Armuña: se paga a unos "
                       f"{_IGP_ARMUNA['precio_eur_t']:,} €/t (Lonja de Salamanca) si la inscribes en el "
                       "Consejo Regulador".replace(",", "."))
    return motivos


def _motivo_rendimiento(leg: dict, rendimiento: float, margen: float) -> str:
    kg = f"{rendimiento:,.0f}".replace(",", ".")
    signo = "deja" if margen >= 0 else "pierde"
    return (f"Rendimiento esperado en tu parcela: {kg} kg/ha según el clima de los últimos años; "
            f"{signo} unos {abs(margen):.0f} €/ha por campaña")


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
    clase_pendiente: str | None,
    pendiente: float | None,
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
    problemas = []   # (texto, gravedad): suman 1 → regular, 2 o más → mal
    if calizo and leg["penaliza_caliza"]:
        problemas.append(("suelo calizo: riesgo de hojas amarillas (clorosis)", 1))
    if leg["requiere_drenaje"] and drenaje == "malo":
        problemas.append(("suelo pesado: se encharca en años lluviosos", 1))
    if leg["cosecha_a_ras"] and clase_pendiente:
        problemas.append((f"pendiente del {_num(pendiente, 0)} %: cuesta cosecharla a ras de suelo",
                          2 if clase_pendiente == "fuerte" else 1))
    if problemas:
        gravedad = sum(g for _, g in problemas)
        f["suelo"] = {"nivel": "regular" if gravedad == 1 else "mal",
                      "texto": _mayuscula("; ".join(t for t, _ in problemas))}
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
# 6. CONFIANZA (satélite MODIS frente al clima de la comarca)
# ---------------------------------------------------------------------------

def _correlacion(xs: list[float], ys: list[float]) -> float | None:
    n = len(xs)
    mx, my = sum(xs) / n, sum(ys) / n
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    sxx = sum((x - mx) ** 2 for x in xs)
    syy = sum((y - my) ** 2 for y in ys)
    if sxx == 0 or syy == 0:
        return None
    return sxy / (sxx * syy) ** 0.5


def _confianza(vegetacion: dict | None, series: dict, anios: list[int]) -> dict:
    """
    ¿Sigue el verdor de la parcela en mayo (NDVI medio de mayo, MODIS) a la lluvia
    de primavera de la comarca (POWER)? Si sí, los riesgos calculados con el clima
    describen bien la parcela. Correlación de Pearson por campaña.
    Con datos reales (Valladolid, 2015-2025) el NDVI de mayo sigue a la lluvia
    (r = 0,58) y el máximo de marzo a mayo no (r = 0,30: se satura y llega antes).
    Si no hay media de mayo se usa el máximo de marzo a mayo.
    """
    fuente = "NASA MODIS (NDVI medio de mayo) frente a la lluvia de primavera de NASA POWER"
    campanas = (vegetacion or {}).get("campanas") or []
    if not campanas:
        return {"nivel": "sin_dato", "fuente": fuente,
                "texto": "Todavía no hay datos del satélite (NASA MODIS) para contrastar el clima con tu parcela."}

    lluvia = series.get(S_PRIMAVERA)
    por_anio = dict(zip(anios, lluvia)) if (anios and lluvia) else {}
    pares = []
    for c in campanas:
        ndvi = next((c[k] for k in ("media_ndvi_mayo", "max_ndvi_mar_may", "ndvi_max_mar_may")
                     if c.get(k) is not None), None)
        ll = por_anio.get(c.get("campana"))
        if ndvi is not None and ll is not None:
            pares.append((ll, float(ndvi)))

    n = len(pares)
    r = _correlacion([a for a, _ in pares], [b for _, b in pares]) if n >= _NDVI_MIN_CAMPANAS else None
    if r is None:
        return {"nivel": "sin_dato", "fuente": fuente, "campanas": n,
                "texto": f"Pocas campañas con datos del satélite ({n}) para contrastar el clima con tu parcela."}

    detalle = {"fuente": fuente, "campanas": n, "correlacion": round(r, 2)}
    if r >= _CONFIANZA_ALTA:
        return {"nivel": "alta", **detalle,
                "texto": f"El satélite (NASA MODIS, {n} campañas) confirma que, en las primaveras secas, "
                         "tu parcela está menos verde en mayo: el clima de la comarca refleja bien lo que pasa en tu tierra."}
    if r >= _CONFIANZA_MEDIA:
        return {"nivel": "media", **detalle,
                "texto": f"El satélite (NASA MODIS, {n} campañas) confirma solo en parte que la lluvia de "
                         "primavera marca tus cosechas: tómalo como una orientación."}
    return {"nivel": "baja", **detalle,
            "texto": f"Según el satélite (NASA MODIS, {n} campañas), la lluvia de primavera de la comarca no "
                     "explica bien cómo crece tu parcela: contrasta el resultado con tu experiencia."}


# ---------------------------------------------------------------------------
# 7. FRASES Y TEXTOS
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
    agua_util: float | None = None,
    factor_agua: float = 1.0,
    pendiente: float | None = None,
    clase_pendiente: str | None = None,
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
        motivos.append("Suelo calizo" + (f" (pH {_num(ph)})" if ph is not None else "") + ": vigilar clorosis")
    elif ph is not None and not calizo and not leg["penaliza_caliza"]:
        motivos.append(f"Suelo con pH {_num(ph)}: dentro de su rango")

    if secano and agua_util is not None and abs(agua_util - _AGUA_UTIL_REF) >= _AGUA_UTIL_AVISO:
        if factor_agua < 1:
            motivos.append(f"Tu suelo guarda bastante agua ({_num(agua_util)} % de agua útil): "
                           "aguanta mejor las primaveras secas")
        else:
            motivos.append(f"Tu suelo guarda poca agua ({_num(agua_util)} % de agua útil): "
                           "nota antes las primaveras secas")

    if leg["cosecha_a_ras"] and clase_pendiente:
        motivos.append(f"Pendiente {clase_pendiente} ({_num(pendiente, 0)} %): {leg['nombre'].lower()} "
                       "se siega a ras de suelo y se pierde grano al cosechar")

    if leg["requiere_drenaje"] and drenaje == "malo":
        detalle = f"{arcilla:.0f} % de arcilla" if arcilla is not None else "textura arcillosa"
        motivos.append(f"Suelo pesado ({detalle}): se encharca en años lluviosos, elige parcelas bien drenadas")

    if co is not None and co < _CO_BAJO_G_KG:
        motivos.append(
            f"Materia orgánica baja ({_num(co)} g/kg de carbono): la leguminosa ayuda a recuperar el suelo"
        )

    frase_n = (
        f"Fija {leg['credito_n_kg_ha']} kg N/ha: el cereal siguiente necesita "
        f"menos abono y rinde mejor (ITACyL)"
    )
    if n_suelo is not None and n_suelo < _N_BAJO_G_KG:
        frase_n += f"; tu suelo tiene poco nitrógeno ({_num(n_suelo, 2)} g/kg)"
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
        "trigo_duro":{"siembra": [11, 12], "floracion": [5],       "cosecha": [7]},
        "avena":     {"siembra": [10, 11], "floracion": [5],       "cosecha": [7]},
        "centeno":   {"siembra": [10],     "floracion": [5],       "cosecha": [7]},
        "triticale": {"siembra": [10, 11], "floracion": [5],       "cosecha": [7]},
        "girasol":   {"siembra": [4, 5],   "floracion": [7],       "cosecha": [9]},
        "barbecho":  {"siembra": [],       "floracion": [],        "cosecha": []},
    }


def _avisos() -> list[str]:
    return [
        "Herramienta de apoyo a la decisión: no sustituye al agricultor ni al técnico.",
        "El clima es de la comarca (~50 km); el suelo es de la parcela (250 m).",
        "El fósforo y el potasio no se detectan por satélite: necesitas un análisis de suelo.",
    ]
