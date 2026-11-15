"""SovrHarvest · mapa de la mejor leguminosa por zona de Castilla y León.

Calcula el ranking del motor en ~35 puntos de cereal de secano repartidos por las nueve
provincias, con el clima real de NASA POWER (40 años) y el suelo de SoilGrids de cada punto.
El resultado se guarda en datos/salida/zonas.json y la API lo sirve en GET /zonas.

Se calcula una vez (tarda unos minutos: cada punto descarga su clima y su suelo) y luego se
reutiliza. Para recalcularlo, borrar datos/salida/zonas.json o llamar a /zonas?recalcular=true.

Desde la raíz del repo también se puede lanzar a mano:
    python -m datos.zonas
"""
from __future__ import annotations

import json
import os
import sys
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime

_AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _AQUI)
sys.path.insert(0, os.path.dirname(_AQUI))

import recogida as rc  # noqa: E402
from motor.adaptador import desde_recogida  # noqa: E402
from motor.engine import run_motor  # noqa: E402

SALIDA = os.environ.get("SOVR_SALIDA", os.path.join(_AQUI, "salida"))
ARCHIVO = os.path.join(SALIDA, "zonas.json")
PRECIO_N = 1.14   # €/kg N, el mismo que usa la API (contrato, economia.precio_n)

# Puntos en zonas de cereal de secano: (nombre, provincia, lat, lon)
PUNTOS = [
    ("Medina de Rioseco", 47, 41.88, -5.04), ("Villalón de Campos", 47, 42.10, -5.03),
    ("Tordesillas", 47, 41.50, -5.00), ("Medina del Campo", 47, 41.31, -4.91),
    ("Peñafiel", 47, 41.60, -4.12),
    ("Paredes de Nava", 34, 42.15, -4.69), ("Frechilla", 34, 42.13, -4.84),
    ("Osorno", 34, 42.41, -4.36), ("Baltanás", 34, 41.94, -4.25), ("Herrera de Pisuerga", 34, 42.59, -4.33),
    ("Villadiego", 9, 42.52, -4.01), ("Castrojeriz", 9, 42.29, -4.14), ("Lerma", 9, 42.03, -3.76),
    ("Briviesca", 9, 42.55, -3.32), ("Aranda de Duero", 9, 41.67, -3.69), ("Alfoz de Burgos", 9, 42.35, -3.80),
    ("Sahagún", 24, 42.37, -5.03), ("Valencia de Don Juan", 24, 42.29, -5.52),
    ("Mansilla de las Mulas", 24, 42.50, -5.42),
    ("Toro", 49, 41.52, -5.39), ("Villalpando", 49, 41.86, -5.41), ("Benavente", 49, 42.00, -5.68),
    ("Fuentesaúco", 49, 41.23, -5.50), ("Aliste", 49, 41.80, -6.30),
    ("La Armuña", 37, 41.05, -5.60), ("Peñaranda de Bracamonte", 37, 40.90, -5.20),
    ("Cantalapiedra", 37, 41.13, -5.18), ("Vitigudino", 37, 41.01, -6.43),
    ("Arévalo", 5, 41.06, -4.72), ("Madrigal de las Altas Torres", 5, 41.09, -5.00),
    ("Cuéllar", 40, 41.40, -4.31), ("Sepúlveda", 40, 41.30, -3.75), ("Santa María la Real de Nieva", 40, 41.07, -4.40),
    ("Almazán", 42, 41.49, -2.53), ("Gómara", 42, 41.62, -2.22), ("San Esteban de Gormaz", 42, 41.58, -3.20),
    ("Ólvega", 42, 41.78, -1.98),
]

estado = {"calculando": False, "hechos": 0, "total": len(PUNTOS), "error": None}
_cerrojo = threading.Lock()


def _punto(nombre: str, provincia: int, lat: float, lon: float) -> dict:
    hasta = date.today().year - 1
    fuentes = {
        "power": rc.ejecutar("power", lambda: rc.f_power(lat, lon, hasta)),
        "soilgrids": rc.ejecutar("soilgrids", lambda: rc.f_soilgrids(lat, lon)),
    }
    datos = desde_recogida(fuentes)
    if datos["clima"] is None:
        raise RuntimeError(f"{nombre}: sin clima de NASA POWER")
    parcela = {"rotacion_actual": ["trigo", "cebada", "trigo"], "riego": "secano", "prioridad": "ganar",
               "lat": lat, "lon": lon, "provincia": provincia}
    r = run_motor(parcela, datos["suelo"], datos["clima"], precio_n_eur_kg=PRECIO_N)
    ranking = [{"cultivo": x["cultivo"],
                "valor_eur_ha_3c": round(x["valor_base_eur_ha_3c"] + x["credito_n_kg_ha"] * PRECIO_N),
                "anios_buenos_15": x["anios_buenos_15"]} for x in r["ranking"]]
    return {"nombre": nombre, "provincia": provincia, "lat": lat, "lon": lon,
            "mejor": ranking[0]["cultivo"] if ranking else None, "ranking": ranking,
            "actual_eur_ha_3c": round(r["rotacion_actual"]["valor_eur_ha_3c"]),
            "ph": (datos["suelo"] or {}).get("ph")}


def calcular() -> dict:
    """Calcula todos los puntos (en paralelo) y guarda zonas.json."""
    with _cerrojo:
        if estado["calculando"]:
            return estado
        estado.update(calculando=True, hechos=0, error=None)
    try:
        puntos, fallos = [], []
        with ThreadPoolExecutor(6) as pool:
            fut = {pool.submit(_punto, *p): p[0] for p in PUNTOS}
            for f in as_completed(fut):
                try:
                    puntos.append(f.result())
                except Exception as e:  # noqa: BLE001
                    fallos.append(f"{fut[f]}: {e}")
                estado["hechos"] += 1
        res = {"generado": datetime.now().isoformat(timespec="minutes"),
               "fuente": "NASA POWER (clima diario desde 1981) y SoilGrids (suelo 0-30 cm); motor SovrHarvest",
               "precio_n_eur_kg": PRECIO_N, "puntos": sorted(puntos, key=lambda p: p["nombre"]), "fallos": fallos}
        if not puntos:
            raise RuntimeError("Ningún punto ha devuelto datos: " + "; ".join(fallos[:3]))
        os.makedirs(SALIDA, exist_ok=True)
        with open(ARCHIVO, "w", encoding="utf-8") as fh:
            json.dump(res, fh, ensure_ascii=False, indent=1)
        return res
    except Exception as e:  # noqa: BLE001
        estado["error"] = str(e)
        raise
    finally:
        estado["calculando"] = False


def leer() -> dict | None:
    if not os.path.exists(ARCHIVO):
        return None
    with open(ARCHIVO, encoding="utf-8") as fh:
        return json.load(fh)


if __name__ == "__main__":
    r = calcular()
    print(f"{len(r['puntos'])} puntos en {ARCHIVO}; fallos: {r['fallos']}")
