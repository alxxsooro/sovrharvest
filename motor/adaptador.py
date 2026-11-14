"""
Adaptador: salida de la recogida de Persona A (datos/recogida.py) → entrada del motor.

Recibe el diccionario `fuentes` que guarda recogida.py en resultado.json
({"sigpac": {...}, "power": {...}, "soilgrids": {...}, "imerg": {...}, "modis": {...}})
y devuelve los bloques del contrato: suelo, clima, sigpac, vegetacion.

Definiciones de los indicadores: las de contrato/DATOS_FUENTES.md (Persona A).
Campaña Y = de octubre de Y-1 a julio de Y (misma convención que MODIS):
  lluvia_otono_mm          suma de PRECTOTCORR, 1 sep - 30 nov de Y-1
  lluvia_primavera_mm      suma de PRECTOTCORR, 1 mar - 31 may de Y
  dias_calor_mayo_30       días de mayo de Y con T2M_MAX >= 30 °C
  heladas_invierno_menos8  días de 1 dic de Y-1 a fin de feb de Y con T2M_MIN <= -8 °C
  heladas_tardias          días de 1 mar - 30 abr de Y con T2M_MIN <= 0 °C

Cada fuente puede llegar con estado "error" o "pendiente" (datos/servidor.py la sigue
recogiendo en segundo plano): su bloque sale como None, se avisa y, si está pendiente,
se apunta en "pendientes" para que la web vuelva a preguntar.
"""

from __future__ import annotations

from datetime import date, timedelta

from motor.engine import CEREAL

# Una campaña solo se usa si cada ventana tiene al menos este porcentaje de días con dato
_COBERTURA_MIN = 0.95
_N_RECIENTES = 15
_UMBRAL_PRIMAVERA_HUMEDA_MM = 180   # para pintar en la interfaz (contrato v2)
_PH_CALIZO = 7.5


# ---------------------------------------------------------------------------
# Utilidades
# ---------------------------------------------------------------------------

def _ok(fuente: dict | None) -> bool:
    return bool(fuente) and fuente.get("estado") == "ok"


def _pendiente(fuente: dict | None) -> bool:
    return bool(fuente) and fuente.get("estado") == "pendiente"


def _error(nombre: str, fuente: dict | None) -> str:
    if not fuente:
        return f"No se ha consultado {nombre}."
    if _pendiente(fuente):
        return f"{nombre} todavía se está descargando: el resultado se completará en unos minutos."
    return f"{nombre} no ha respondido: {fuente.get('error', 'error desconocido')}"


def _serie_diaria(power: dict, parametro: str) -> dict[date, float]:
    datos = power.get("series", {}).get(parametro, {}).get("datos", [])
    return {date.fromisoformat(f): float(v) for f, v in datos}


def _ventana(serie: dict[date, float], ini: date, fin: date) -> list[float] | None:
    """Valores entre ini y fin (incluidos), o None si falta más del 5 % de los días."""
    dias = (fin - ini).days + 1
    valores = [serie[ini + timedelta(d)] for d in range(dias) if ini + timedelta(d) in serie]
    if len(valores) < _COBERTURA_MIN * dias:
        return None
    return valores


def _fin_febrero(anio: int) -> date:
    return date(anio, 3, 1) - timedelta(days=1)


# ---------------------------------------------------------------------------
# Clima (NASA POWER)
# ---------------------------------------------------------------------------

def clima_desde_power(power: dict) -> tuple[dict | None, list[str]]:
    avisos: list[str] = []
    tmax = _serie_diaria(power, "T2M_MAX")
    tmin = _serie_diaria(power, "T2M_MIN")
    lluvia = _serie_diaria(power, "PRECTOTCORR")
    if not (tmax and tmin and lluvia):
        return None, ["NASA POWER no ha devuelto temperatura y lluvia diarias."]

    fechas = set(tmax) | set(tmin) | set(lluvia)
    primera, ultima = min(fechas), max(fechas)

    anios, otono, primavera, calor, hel_inv, hel_tard = [], [], [], [], [], []
    descartadas = []
    for y in range(primera.year + 1, ultima.year + 1):
        ventanas = {
            "otono":    _ventana(lluvia, date(y - 1, 9, 1), date(y - 1, 11, 30)),
            "prim":     _ventana(lluvia, date(y, 3, 1), date(y, 5, 31)),
            "calor":    _ventana(tmax, date(y, 5, 1), date(y, 5, 31)),
            "hel_inv":  _ventana(tmin, date(y - 1, 12, 1), _fin_febrero(y)),
            "hel_tard": _ventana(tmin, date(y, 3, 1), date(y, 4, 30)),
        }
        if any(v is None for v in ventanas.values()):
            # Campaña incompleta (p. ej. el año en curso): fuera, para que todas las series cuadren
            descartadas.append(y)
            continue
        anios.append(y)
        otono.append(round(sum(ventanas["otono"]), 1))
        primavera.append(round(sum(ventanas["prim"]), 1))
        calor.append(sum(1 for t in ventanas["calor"] if t >= 30))
        hel_inv.append(sum(1 for t in ventanas["hel_inv"] if t <= -8))
        hel_tard.append(sum(1 for t in ventanas["hel_tard"] if t <= 0))

    if not anios:
        return None, ["Las series de NASA POWER no tienen ninguna campaña completa."]
    incompletas = [y for y in descartadas if primera.year + 1 < y < ultima.year]
    if incompletas:
        avisos.append(f"Campañas sin datos completos de NASA POWER, no usadas: {incompletas}.")

    def media(lista):
        return round(sum(lista) / len(lista), 1) if lista else None

    calor_desde_2000 = [c for a, c in zip(anios, calor) if a >= 2000]

    clima = {
        "fuente": "NASA POWER (diario, ~50 km)",
        "anios": anios,
        "lluvia_otono_mm": otono,
        "lluvia_primavera_mm": primavera,
        "dias_calor_mayo_30": calor,
        "heladas_invierno_menos8": hel_inv,
        "heladas_tardias": hel_tard,
        "umbral_primavera_seca_mm": CEREAL["lluvia_prim_min_mm"],
        "umbral_primavera_humeda_mm": _UMBRAL_PRIMAVERA_HUMEDA_MM,
        # Los nombres *_40 se mantienen por el contrato; son la serie completa
        "resumen": {
            "lluvia_primavera_media_40": media(primavera),
            "lluvia_primavera_media_15": media(primavera[-_N_RECIENTES:]),
            "dias_calor_mayo_media_40": media(calor),
            "dias_calor_mayo_media_15": media(calor[-_N_RECIENTES:]),
            "dias_calor_mayo_media_desde_2000": media(calor_desde_2000),
        },
    }
    return clima, avisos


# ---------------------------------------------------------------------------
# Suelo (SoilGrids)
# ---------------------------------------------------------------------------

def textura_usda(arcilla: float, arena: float, limo: float) -> str:
    """Clase de textura USDA (nombres en español) a partir de porcentajes."""
    if limo + 1.5 * arcilla < 15:
        return "arenosa"
    if limo + 1.5 * arcilla < 30:
        return "arenosa-franca"
    if (7 <= arcilla < 20 and arena > 52) or (arcilla < 7 and limo < 50 and limo + 2 * arcilla >= 30):
        return "franco-arenosa"
    if 7 <= arcilla < 27 and 28 <= limo < 50 and arena <= 52:
        return "franca"
    if (limo >= 50 and 12 <= arcilla < 27) or (50 <= limo < 80 and arcilla < 12):
        return "franco-limosa"
    if limo >= 80 and arcilla < 12:
        return "limosa"
    if 20 <= arcilla < 35 and limo < 28 and arena > 45:
        return "franco-arcillo-arenosa"
    if 27 <= arcilla < 40 and 20 < arena <= 45:
        return "franco-arcillosa"
    if 27 <= arcilla < 40 and arena <= 20:
        return "franco-arcillo-limosa"
    if arcilla >= 35 and arena > 45:
        return "arcillo-arenosa"
    if arcilla >= 40 and limo >= 40:
        return "arcillo-limosa"
    return "arcillosa"


def suelo_desde_soilgrids(soilgrids: dict) -> tuple[dict | None, list[str]]:
    series = soilgrids.get("series", {})

    def v(prop):
        x = series.get(prop, {}).get("media_0_30cm")
        return None if x is None else round(float(x), 2)

    ph, arcilla, arena, limo = v("phh2o"), v("clay"), v("sand"), v("silt")
    if ph is None:
        return None, ["SoilGrids no tiene pH para este punto: no se ha evaluado el suelo."]

    avisos = []
    textura = None
    if None not in (arcilla, arena, limo):
        textura = textura_usda(arcilla, arena, limo)
    else:
        avisos.append("SoilGrids no tiene textura completa para este punto.")

    cc, pm = v("wv0033"), v("wv1500")
    suelo = {
        "fuente": "SoilGrids 250 m (0-30 cm)",
        "ph": round(ph, 1),
        "arcilla_pct": arcilla,
        "arena_pct": arena,
        "limo_pct": limo,
        "carbono_organico_g_kg": v("soc"),
        "nitrogeno_g_kg": v("nitrogen"),
        "cic_cmol_kg": v("cec"),
        "densidad_aparente_kg_dm3": v("bdod"),
        "capacidad_campo_pct": cc,
        "punto_marchitez_pct": pm,
        "agua_util_pct": None if None in (cc, pm) else round(cc - pm, 2),
        "calizo": ph > _PH_CALIZO,   # aproximación: SoilGrids no da carbonatos
        "textura": textura,
    }
    return suelo, avisos


# ---------------------------------------------------------------------------
# SIGPAC, MODIS e IMERG (se pasan tal cual, ordenados)
# ---------------------------------------------------------------------------

def sigpac_desde_recogida(sigpac: dict) -> dict:
    # recogida.py lo trae en "bruto"; la vista de datos/servidor.py, en "recinto"
    rec = sigpac.get("bruto") or sigpac.get("recinto") or {}
    coef = rec.get("coef_regadio") or 0
    claves = ("provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto")
    return {
        "referencia_sigpac": "-".join(str(rec.get(k, "")) for k in claves),
        "centro": sigpac.get("centroide"),
        "geometria": sigpac.get("geojson"),
        "superficie_ha": rec.get("superficie"),
        "pendiente_media_pct": rec.get("pendiente_media"),
        "altitud_m": rec.get("altitud"),
        "uso_sigpac": rec.get("uso_sigpac"),
        "coef_regadio": coef,
        "riego": "regadio" if coef else "secano",
        "avisos": sigpac.get("avisos", []),
    }


def vegetacion_desde_modis(modis: dict) -> dict:
    return {
        "fuente": "NASA MODIS MOD13Q1 (250 m, índice de zona)",
        "campanas": sorted(modis.get("campanas", []), key=lambda c: c["campana"]),
    }


def imerg_mensual(imerg: dict) -> list:
    return imerg.get("series", {}).get("precipitacion_mensual", {}).get("datos", [])


# ---------------------------------------------------------------------------
# Entrada principal
# ---------------------------------------------------------------------------

def desde_recogida(fuentes: dict) -> dict:
    """
    fuentes: el bloque "fuentes" de resultado.json de recogida.py.
    Devuelve {"suelo", "clima", "sigpac", "vegetacion", "lluvia_imerg_mensual_mm",
              "avisos", "pendientes"}.
    Los bloques de fuentes que fallan o siguen pendientes salen como None.
    """
    avisos: list[str] = []
    pendientes = [n for n, f in fuentes.items() if _pendiente(f)]
    salida = {"suelo": None, "clima": None, "sigpac": None, "vegetacion": None,
              "lluvia_imerg_mensual_mm": None}

    if _ok(fuentes.get("power")):
        salida["clima"], a = clima_desde_power(fuentes["power"])
        avisos += a
    else:
        avisos.append(_error("NASA POWER", fuentes.get("power")))

    if _ok(fuentes.get("soilgrids")):
        salida["suelo"], a = suelo_desde_soilgrids(fuentes["soilgrids"])
        avisos += a
    else:
        avisos.append(_error("SoilGrids", fuentes.get("soilgrids")))

    if _ok(fuentes.get("sigpac")):
        salida["sigpac"] = sigpac_desde_recogida(fuentes["sigpac"])
        avisos += salida["sigpac"]["avisos"]

    # Opcionales: si fallan solo se avisa
    if _ok(fuentes.get("modis")):
        salida["vegetacion"] = vegetacion_desde_modis(fuentes["modis"])
    elif "modis" in fuentes:
        avisos.append(_error("NASA MODIS", fuentes.get("modis")))

    if _ok(fuentes.get("imerg")):
        salida["lluvia_imerg_mensual_mm"] = imerg_mensual(fuentes["imerg"])
    elif "imerg" in fuentes:
        avisos.append(_error("NASA IMERG", fuentes.get("imerg")))

    salida["avisos"] = avisos
    salida["pendientes"] = pendientes
    return salida
