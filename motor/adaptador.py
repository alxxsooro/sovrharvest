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

import csv
import io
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


def _puntos_ndvi(datos: list) -> list[tuple[date, float, bool]]:
    """
    Normaliza la serie de NDVI a (fecha, ndvi, nublado). Admite [fecha, ndvi]
    (recogida.py, servicio ORNL, sin marca de calidad), [fecha, ndvi, nublado]
    o {"fecha", "ndvi", "nublado"} (p. ej. desde AppEEARS).
    """
    puntos = []
    for p in datos or []:
        if isinstance(p, dict):
            f, v, nub = p.get("fecha"), p.get("ndvi"), bool(p.get("nublado"))
        else:
            f, v = p[0], p[1]
            nub = bool(p[2]) if len(p) > 2 else False
        if f is None or v is None:
            continue
        puntos.append((date.fromisoformat(str(f)[:10]), float(v), nub))
    return sorted(puntos)


def media_ndvi_mayo(puntos: list[tuple[date, float, bool]]) -> dict[int, float]:
    """
    NDVI medio de mayo por campaña, sin las imágenes nubladas. Mayo es cuando el
    cereal llena el grano: es el momento en que la sequía de primavera se nota en
    el verdor (el máximo de marzo a mayo se satura y suele llegar antes).
    """
    por_anio: dict[int, list[float]] = {}
    for f, v, nublado in puntos:
        if f.month == 5 and not nublado:
            por_anio.setdefault(f.year, []).append(v)
    return {a: round(sum(vs) / len(vs), 4) for a, vs in por_anio.items()}


def vegetacion_desde_modis(modis: dict) -> dict:
    """
    Campañas de A (recogida.py) y, para cada una, el NDVI medio de mayo calculado
    aquí a partir de la serie completa (series.ndvi.datos).
    """
    puntos = _puntos_ndvi(modis.get("series", {}).get("ndvi", {}).get("datos", []))
    mayo = media_ndvi_mayo(puntos)
    campanas = {c["campana"]: dict(c) for c in modis.get("campanas", [])}
    for anio, valor in mayo.items():
        campanas.setdefault(anio, {"campana": anio})["media_ndvi_mayo"] = valor
    return {
        "fuente": "NASA MODIS MOD13Q1 (250 m, índice de zona)",
        "campanas": [campanas[a] for a in sorted(campanas)],
        "compuestos": len(puntos),
        "compuestos_nublados": sum(1 for _, _, n in puntos if n),
    }


# ---------------------------------------------------------------------------
# Vigilancia del vigor: ¿está la parcela menos verde de lo normal en estas fechas?
# ---------------------------------------------------------------------------
# Una planta sana refleja mucho infrarrojo cercano y poco rojo; enferma, con plaga o
# con sed, pierde clorofila y el NDVI baja. El satélite no sabe CUÁL es la causa:
# solo avisa de que la parcela va peor que en los años anteriores por estas fechas.

_VENTANA_DIAS = 12          # compuestos de otros años a menos de 12 días de la misma fecha
_MIN_ANIOS_REF = 3          # sin al menos 3 años de referencia no se compara
_DESV_MIN = 0.03            # para que una diferencia mínima no salte como alerta
_NDVI_SIN_CULTIVO = 0.25    # por debajo, en lo normal, el campo está en rastrojo o recién sembrado


def _estado_vigor(v: float, media: float, z: float, cambio_pct: float) -> str:
    if media < _NDVI_SIN_CULTIVO and v < _NDVI_SIN_CULTIVO + 0.05:
        return "sin_cultivo"
    # Los años de referencia mezclan cereal, legumbre y barbecho, así que la dispersión es
    # grande: se pide a la vez una caída clara (%) y que se salga de lo habitual (z).
    # Con la parcela de la demo marca la primavera seca de 2023 y el arranque flojo de 2018.
    if cambio_pct <= -30 and z <= -1:
        return "alerta"
    if cambio_pct <= -15 and z <= -0.5:
        return "vigilar"
    return "normal"


def vigilancia_ndvi(puntos: list[tuple[date, float, bool]], hoy: date | None = None) -> dict | None:
    """
    Compara cada imagen de los últimos 12 meses con las de los años anteriores en la
    misma época (± _VENTANA_DIAS). Devuelve la última y la serie, cada una con su
    estado: normal, vigilar, alerta o sin_cultivo (sin cultivo verde que vigilar).
    None si no hay imágenes válidas.
    """
    hoy = hoy or date.today()
    validos = [(f, v) for f, v, nublado in puntos if not nublado]
    if not validos:
        return None
    ultima_f = max(f for f, _ in validos)

    def comparar(f: date, v: float) -> dict:
        ref = []
        for g, w in validos:
            delta = (g - f).days
            k = round(delta / 365.25)
            if k != 0 and abs(delta - k * 365.25) <= _VENTANA_DIAS:
                ref.append((g.year, w))
        item = {"fecha": f.isoformat(), "ndvi": round(v, 3), "anios_referencia": len({a for a, _ in ref})}
        if item["anios_referencia"] < _MIN_ANIOS_REF:
            item["estado"] = "sin_referencia"
            return item
        vs = [w for _, w in ref]
        media = sum(vs) / len(vs)
        desv = (sum((w - media) ** 2 for w in vs) / len(vs)) ** 0.5
        z = (v - media) / max(desv, _DESV_MIN)
        cambio = (v / media - 1) * 100 if media > 0 else 0.0
        item.update(normal=round(media, 3), minimo=round(min(vs), 3), maximo=round(max(vs), 3),
                    z=round(z, 2), cambio_pct=round(cambio), estado=_estado_vigor(v, media, z, cambio))
        return item

    desde = ultima_f - timedelta(days=365)
    serie = [comparar(f, v) for f, v in sorted(validos) if f > desde]
    # La misma fecha de la campaña pasada (la imagen más cercana a un año antes, ± 35 días: en invierno hay muchas nubladas)
    hace_un_anio = None
    objetivo = ultima_f - timedelta(days=365)
    cerca = [(abs((f - objetivo).days), f, v) for f, v in validos if abs((f - objetivo).days) <= 35]
    if cerca:
        _, f, v = min(cerca)
        hace_un_anio = comparar(f, v)
    return {
        "fuente": "NASA MODIS MOD13Q1 (NDVI, 250 m, cada 16 días)",
        "ultima": serie[-1],
        "hace_un_anio": hace_un_anio,
        "dias_desde_ultima": (hoy - ultima_f).days,
        "serie": serie,
    }


def ndvi_desde_appeears(csv_texto: str) -> list[list]:
    """
    Serie de NDVI desde el CSV de resultados de una petición de puntos de AppEEARS
    (MOD13Q1, capa _250m_16_days_NDVI): [[fecha, ndvi, nublado], ...].
    "nublado" = calidad MODLAND "most probably cloudy" o nubes mezcladas.
    Sirve para descargar de antemano el NDVI de las parcelas de la demo:
    modis = {"estado": "ok", "series": {"ndvi": {"datos": ndvi_desde_appeears(texto)}}}
    """
    filas = list(csv.DictReader(io.StringIO(csv_texto)))
    if not filas:
        return []

    def columna(sufijo):
        return next((k for k in filas[0] if k.endswith(sufijo)), None)

    c_ndvi = columna("_250m_16_days_NDVI")
    c_modland = columna("_VI_Quality_MODLAND_Description")
    c_mezcla = columna("_VI_Quality_Mixed_Clouds_Description")
    if c_ndvi is None:
        raise ValueError("El CSV no tiene la columna de NDVI de MOD13Q1 (_250m_16_days_NDVI)")

    serie = []
    for f in filas:
        valor = float(f[c_ndvi])
        if valor <= -0.2:                     # relleno de "sin dato" (-3000 × 0,0001)
            continue
        nublado = (c_modland is not None and "cloudy" in f[c_modland].lower()) or \
                  (c_mezcla is not None and f[c_mezcla] == "Yes")
        serie.append([f["Date"], valor, nublado])
    return serie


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
              "vigilancia": None, "lluvia_imerg_mensual_mm": None}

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
        salida["vigilancia"] = vigilancia_ndvi(
            _puntos_ndvi(fuentes["modis"].get("series", {}).get("ndvi", {}).get("datos", [])))
    elif "modis" in fuentes:
        avisos.append(_error("NASA MODIS", fuentes.get("modis")))

    if _ok(fuentes.get("imerg")):
        salida["lluvia_imerg_mensual_mm"] = imerg_mensual(fuentes["imerg"])
    elif "imerg" in fuentes:
        avisos.append(_error("NASA IMERG", fuentes.get("imerg")))

    salida["avisos"] = avisos
    salida["pendientes"] = pendientes
    return salida
