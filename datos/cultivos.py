"""SovrHarvest · qué se siembra en cada parcela (declaración de la PAC, FEGA).

Proxy de las teselas vectoriales de la capa «Cultivo declarado» del SIGPAC
(https://sigpac-hubcloud.es/mvt/cultivo_declarado@3857@geojson/{z}/{x}/{y}.geojson). El navegador
no las pide directamente (CORS); el servidor las descarga, las convierte a longitud/latitud, se
queda solo con el código del producto y las guarda en caché.

Códigos de producto de la Solicitud Única (circulares del FEGA): 1 trigo blando, 3 trigo duro,
5 cebada, 6 centeno, 8 avena, 13 triticale, 33 girasol, 35 colza, 40 guisantes, 41 habas,
43 altramuz dulce, 50 garbanzos, 51 lentejas, 52 veza, 53 yeros, 60 alfalfa, 61 veza forrajera,
238 altramuz, 241 mezcla veza-avena.
"""
from __future__ import annotations

import json
import math
import os
import sys

_AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _AQUI)
import recogida as rc  # noqa: E402

SALIDA = os.environ.get("SOVR_SALIDA", os.path.join(_AQUI, "salida"))
CACHE = os.path.join(SALIDA, "teselas_cultivo")
URL = "https://sigpac-hubcloud.es/mvt/cultivo_declarado@3857@geojson/{z}/{x}/{y}.geojson"
URL_ANTERIOR = "https://sigpac-hubcloud.es/mvt/anterior/cultivo_declarado@3857@geojson/{z}/{x}/{y}.geojson"

GRUPO = {1: "trigo", 3: "trigo", 5: "cebada", 6: "centeno", 8: "avena", 13: "triticale",
         33: "girasol", 35: "colza", 40: "guisante", 41: "habas", 43: "altramuz", 238: "altramuz",
         50: "garbanzo", 51: "lenteja", 52: "veza_avena", 61: "veza_avena", 241: "veza_avena",
         53: "yeros", 60: "alfalfa", 20: "barbecho", 21: "barbecho", 62: "barbecho"}


def _a_lonlat(x: float, y: float, z: int, tx: int, ty: int, modo: str, extent: float) -> list[float]:
    if modo == "metros":
        lon = x / 6378137.0 * 180 / math.pi
        lat = math.degrees(2 * math.atan(math.exp(y / 6378137.0)) - math.pi / 2)
        return [round(lon, 6), round(lat, 6)]
    if modo == "pixel":
        n = 2 ** z
        lon = (tx + x / extent) / n * 360 - 180
        lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (ty + y / extent) / n))))
        return [round(lon, 6), round(lat, 6)]
    return [round(x, 6), round(y, 6)]


def _recorrer(coords, fn):
    if coords and isinstance(coords[0], (int, float)):
        return fn(coords[0], coords[1])
    return [_recorrer(c, fn) for c in coords]


def _primeros(coords):
    while coords and not isinstance(coords[0], (int, float)):
        coords = coords[0]
    return coords


def _producto(props: dict) -> int | None:
    for k in ("parc_producto", "PARC_PRODUCTO", "producto", "PRODUCTO", "cultivo", "CULTIVO", "uso_producto"):
        if k in props and props[k] not in (None, ""):
            try:
                return int(props[k])
            except (TypeError, ValueError):
                return None
    return None


def tesela(z: int, x: int, y: int) -> dict:
    os.makedirs(CACHE, exist_ok=True)
    ruta = os.path.join(CACHE, f"{z}_{x}_{y}.json")
    if os.path.exists(ruta):
        with open(ruta, encoding="utf-8") as fh:
            return json.load(fh)
    bruto = None
    for url in (URL, URL_ANTERIOR):          # si la campaña vigente aún no tiene datos, la anterior
        r = rc.http_get(url.format(z=z, x=x, y=y), timeout=40, reintentos=2,
                        headers={"Accept-Encoding": "gzip"})
        bruto = r.json()
        if bruto.get("features"):
            break
    feats = bruto.get("features", []) if bruto else []
    # Las coordenadas pueden venir en metros (EPSG:3857), en píxeles de la tesela o en grados
    muestra = next((_primeros(f["geometry"]["coordinates"]) for f in feats if f.get("geometry")), None)
    modo = "grados"
    if muestra:
        if abs(muestra[0]) > 360 or abs(muestra[1]) > 360:
            modo = "metros"
        elif 0 <= muestra[0] <= 8192 and 0 <= muestra[1] <= 8192 and not (-10 < muestra[0] < 5 and 35 < muestra[1] < 45):
            modo = "pixel"
    extent = float(bruto.get("extent", 4096)) if bruto else 4096.0
    out = []
    for f in feats:
        g = f.get("geometry")
        if not g:
            continue
        cod = _producto(f.get("properties") or {})
        out.append({"type": "Feature", "properties": {"p": cod, "g": GRUPO.get(cod, "otro")},
                    "geometry": {"type": g["type"],
                                 "coordinates": _recorrer(g["coordinates"], lambda a, b: _a_lonlat(a, b, z, x, y, modo, extent))}})
    res = {"type": "FeatureCollection", "features": out}
    with open(ruta, "w", encoding="utf-8") as fh:
        json.dump(res, fh)
    return res
