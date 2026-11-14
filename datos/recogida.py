#!/usr/bin/env python3
"""SovrHarvest · recogida de datos a partir de una referencia SIGPAC.

Uso:
    python recogida.py 47-136-0-0-2-12-2 [--desde 2015] [--fuentes power,soilgrids] [--salida salida]

Entrada: referencia de recinto SIGPAC (provincia-municipio-agregado-zona-poligono-parcela-recinto).
Referente de datos: datos/RECOGIDA_DE_DATOS.md. Una consulta por fuente y recinto; cada fuente
falla por separado y deja su error registrado sin tirar las demás.
"""
import argparse, csv, json, math, os, re, sys, threading, time, calendar
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
import requests

SIGPAC = "https://sigpac-hubcloud.es/servicioconsultassigpac/query/recinfo/{}/{}/{}/{}/{}/{}/{}.json"
POWER = "https://power.larc.nasa.gov/api/temporal/daily/point"
SOILGRIDS = "https://rest.isric.org/soilgrids/v2.0/properties/query"
MODIS = "https://modis.ornl.gov/rst/api/v1/MOD13Q1"
HARMONY = "https://harmony.earthdata.nasa.gov"
IMERG_MENSUAL = "C2723754851-GES_DISC"  # GPM_3IMERGM v07

POWER_PARAMS = {  # parametro: unidad
    "T2M_MAX": "°C", "T2M_MIN": "°C", "PRECTOTCORR": "mm/día", "EVPTRNS": "MJ/m²/día",
    "RH2M": "%", "ALLSKY_SFC_SW_DWN": "MJ/m²/día", "WS2M": "m/s", "PS": "kPa"}
# propiedad: (divisor, unidad final)
SOIL_PROPS = {"phh2o": (10, "pH"), "clay": (10, "%"), "sand": (10, "%"), "silt": (10, "%"),
              "soc": (10, "g/kg"), "nitrogen": (100, "g/kg"), "cec": (10, "cmol(c)/kg"),
              "bdod": (100, "kg/dm³"), "wv0033": (10, "% vol"), "wv1500": (10, "% vol")}
SOIL_DEPTHS = {"0-5cm": 5, "5-15cm": 10, "15-30cm": 15}  # espesor en cm, para la media 0-30


def http_get(url, params=None, timeout=60, reintentos=3, headers=None):
    """GET con reintentos y tiempo máximo por llamada."""
    ultimo = None
    for i in range(reintentos):
        try:
            r = requests.get(url, params=params, timeout=timeout, headers=headers)
            r.raise_for_status()
            return r
        except Exception as e:  # noqa: BLE001
            ultimo = e
            time.sleep(2 * (i + 1))
    raise RuntimeError(f"{type(ultimo).__name__}: {ultimo}")


def parsear_referencia(texto):
    partes = re.split(r"[^0-9]+", texto.strip())
    partes = [p for p in partes if p != ""]
    if len(partes) != 7:
        raise ValueError("Referencia SIGPAC no válida: se esperan 7 campos "
                         "(provincia-municipio-agregado-zona-poligono-parcela-recinto)")
    return [int(p) for p in partes]


def centroide_wkt(wkt):
    """Centroide (lat, lon) del primer anillo de un POLYGON/MULTIPOLYGON en WKT."""
    anillo = re.search(r"\(\(([^()]+)\)", wkt).group(1)
    pts = [tuple(map(float, p.split())) for p in anillo.split(",")]
    a = cx = cy = 0.0
    for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
        c = x0 * y1 - x1 * y0
        a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c
    if abs(a) < 1e-18:
        return sum(p[1] for p in pts) / len(pts), sum(p[0] for p in pts) / len(pts)
    return cy / (3 * a), cx / (3 * a)


def wkt_a_geojson(wkt):
    m = re.search(r"\(\(([^()]+)\)", wkt).group(1)
    anillo = [[float(v) for v in p.split()] for p in m.split(",")]
    return {"type": "Polygon", "coordinates": [anillo]}


# ---------------------------------------------------------------- fuentes
def f_sigpac(ref):
    r = http_get(SIGPAC.format(*ref), timeout=30)
    d = r.json()
    d = d[0] if isinstance(d, list) else d
    return {"bruto": d}


def f_power(lat, lon, anio_fin):
    r = http_get(POWER, params=dict(parameters=",".join(POWER_PARAMS), community="AG", latitude=lat,
                                   longitude=lon, start=19810101, end=f"{anio_fin}1231", format="JSON"), timeout=180)
    bruto = r.json()
    series, ausentes = {}, {}
    for p, serie in bruto["properties"]["parameter"].items():
        ok = [[f"{k[:4]}-{k[4:6]}-{k[6:]}", v] for k, v in serie.items() if v != -999]
        series[p] = {"unidad": POWER_PARAMS[p], "datos": ok}
        ausentes[p] = len(serie) - len(ok)
    return {"bruto": bruto, "series": series, "ausentes_descartados": ausentes,
            "resolucion": "~50 km"}


def f_soilgrids(lat, lon):
    params = [("lon", lon), ("lat", lat), ("value", "mean")]
    params += [("property", p) for p in SOIL_PROPS] + [("depth", d) for d in SOIL_DEPTHS]
    r = http_get(SOILGRIDS, params=params, timeout=90, reintentos=4)
    bruto = r.json()
    res = {}
    for capa in bruto["properties"]["layers"]:
        nombre = capa["name"]
        div, unidad = SOIL_PROPS[nombre]
        por_prof = {}
        for dep in capa["depths"]:
            v = dep["values"].get("mean")
            por_prof[dep["label"]] = None if v is None else v / div
        if all(por_prof.get(k) is not None for k in SOIL_DEPTHS):
            media = sum(por_prof[k] * e for k, e in SOIL_DEPTHS.items()) / sum(SOIL_DEPTHS.values())
        else:
            media = None
        res[nombre] = {"unidad": unidad, "por_profundidad": por_prof, "media_0_30cm": media}
    return {"bruto": bruto, "series": res, "resolucion": "250 m, modelado"}


def f_imerg(lat, lon, anio_ini, anio_fin):
    """IMERG mensual (GPM_3IMERGM v07) por Harmony: subconjunto espacial de ~45 KB por mes."""
    token = os.environ.get("EARTHDATA_TOKEN")
    if not token:
        raise RuntimeError("Falta la variable de entorno EARTHDATA_TOKEN (cuenta gratuita de Earthdata)")
    try:
        import h5py
    except ImportError:
        raise RuntimeError("Falta h5py (pip install h5py)")
    H = {"Authorization": f"Bearer {token}"}
    datos, ausentes, bruto = [], 0, {}
    hoy = date.today()
    for a0 in range(max(anio_ini, 2000), anio_fin + 1, 6):  # trabajos de 6 años como máximo
        a1 = min(a0 + 5, anio_fin)
        params = [("subset", f"lat({lat - 0.06:.4f}:{lat + 0.06:.4f})"), ("subset", f"lon({lon - 0.06:.4f}:{lon + 0.06:.4f})"),
                  ("subset", f'time("{a0}-01-01T00:00:00Z":"{a1}-12-31T23:59:59Z")'), ("format", "application/x-netcdf4")]
        r = requests.get(f"{HARMONY}/{IMERG_MENSUAL}/ogc-api-coverages/1.0.0/collections/Grid%2Fprecipitation/coverage/rangeset",
                         params=params, headers=H, timeout=60)
        r.raise_for_status()
        job = r.json()["jobID"]
        t0 = time.time()
        while True:
            j = http_get(f"{HARMONY}/jobs/{job}", timeout=30, headers=H).json()
            if j["status"] in ("successful", "complete_with_errors"):
                break
            if j["status"] in ("failed", "canceled") or time.time() - t0 > 900:
                raise RuntimeError(f"Harmony {j['status']}: {j.get('message', '')[:200]}")
            time.sleep(5)
        for l in (l for l in j["links"] if l.get("rel") == "data"):
            m = re.search(r"3IMERG\.(\d{4})(\d{2})01", l["href"])
            y, mo = int(m.group(1)), int(m.group(2))
            if date(y, mo, 1) >= date(hoy.year, hoy.month, 1):
                continue
            blob = http_get(l["href"], timeout=120, headers=H).content
            tmp = os.path.join(os.environ.get("TEMP", "."), f"imerg_{y}{mo:02d}.nc4")
            with open(tmp, "wb") as f:
                f.write(blob)
            with h5py.File(tmp) as h:
                g = h["Grid"]
                i = int(abs(g["lon"][...] - lon).argmin()); k = int(abs(g["lat"][...] - lat).argmin())
                v = float(g["precipitation"][0, i, k])
                celda = [float(g["lat"][k]), float(g["lon"][i])]
            os.remove(tmp)
            bruto[f"{y}-{mo:02d}"] = {"valor_mm_h": v, "celda_lat_lon": celda}
            if v <= -9999:
                ausentes += 1
                continue
            datos.append([f"{y}-{mo:02d}", round(v * 24 * calendar.monthrange(y, mo)[1], 2)])  # mm/h -> mm/mes
    datos.sort()
    return {"bruto": bruto, "series": {"precipitacion_mensual": {"unidad": "mm/mes", "datos": datos}},
            "ausentes_descartados": ausentes, "resolucion": "~10 km (0,1 grados)",
            "nota": "Vía Harmony (subconjunto espacial). mm/hora convertido a mm/mes."}


_CACHE_MODIS = os.environ.get("SOVR_CACHE_MODIS", os.path.join("salida", "_cache_modis.json"))
_cerrojo_cache = threading.Lock()


def _cache_leer():
    try:
        with open(_CACHE_MODIS, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _modis_valor(lat, lon, modis_date):
    """Una fecha MODIS en un punto. Se guarda en caché en disco para poder reanudar."""
    clave = f"{lat:.4f},{lon:.4f},{modis_date}"
    with _cerrojo_cache:
        hit = _cache_leer().get(clave)
    if hit:
        return hit[0], hit[1]
    res = _modis_valor_red(lat, lon, modis_date)
    with _cerrojo_cache:
        c = _cache_leer()
        c[clave] = list(res)
        os.makedirs(os.path.dirname(_CACHE_MODIS) or ".", exist_ok=True)
        with open(_CACHE_MODIS, "w", encoding="utf-8") as f:
            json.dump(c, f)
    return res


def _modis_valor_red(lat, lon, modis_date):
    r = http_get(f"{MODIS}/subset", params=dict(latitude=lat, longitude=lon, band="250m_16_days_NDVI",
                 startDate=modis_date, endDate=modis_date, kmAboveBelow=0, kmLeftRight=0),
                 timeout=150, reintentos=3, headers={"Accept": "application/json"})
    s = r.json()["subset"][0]
    return s["calendar_date"], s["data"][0]


def _campana(puntos, anio):
    """Indicadores de la campaña oct(anio-1)-jul(anio) a partir de [(fecha, ndvi)] válidos."""
    ini, fin = date(anio - 1, 10, 1), date(anio, 7, 31)
    p = sorted((date.fromisoformat(f), v) for f, v in puntos if ini <= date.fromisoformat(f) <= fin)
    if len(p) < 4:
        return None
    vmax_f, vmax = max(p, key=lambda t: t[1])
    vmin = min(v for f, v in p if f <= vmax_f)
    umbral = vmin + 0.2 * (vmax - vmin)
    arranque = next((f for f, v in p if v >= umbral), None)
    pm = [(f, v) for f, v in p if date(anio, 3, 1) <= f <= date(anio, 5, 31)]
    integral = 0.0
    for (f0, v0), (f1, v1) in zip(p, p[1:]):
        if arranque and f0 >= arranque:
            integral += (v0 + v1) / 2 * (f1 - f0).days
    return {"campana": anio, "pico_ndvi": round(vmax, 4), "fecha_pico": vmax_f.isoformat(),
            "fecha_arranque": arranque.isoformat() if arranque else None,
            "integral_ndvi_dias": round(integral, 2),
            "max_ndvi_mar_may": round(max(v for _, v in pm), 4) if pm else None,
            "compuestos_validos": len(p)}


def f_modis(lat, lon, anio_ini, anio_fin, workers):
    fechas = http_get(f"{MODIS}/dates", params=dict(latitude=lat, longitude=lon), timeout=120,
                      headers={"Accept": "application/json"}).json()["dates"]
    sel = []
    for d in fechas:
        f = date.fromisoformat(d["calendar_date"])
        if any(date(y - 1, 10, 1) <= f <= date(y, 7, 31) for y in range(anio_ini, anio_fin + 1)):
            sel.append(d["modis_date"])
    puntos, ausentes, errores = [], [], []

    def uno(md):
        try:
            return md, _modis_valor(lat, lon, md), None
        except Exception as e:  # noqa: BLE001
            return md, None, str(e)

    with ThreadPoolExecutor(workers) as ex:
        for md, res, err in ex.map(uno, sel):
            if err:
                errores.append({"fecha": md, "error": err})
            elif res[1] == -3000:
                ausentes.append(res[0])
            else:
                puntos.append([res[0], res[1] * 0.0001])
    campanas = [c for y in range(anio_ini, anio_fin + 1) if (c := _campana(puntos, y))]
    return {"bruto": {"compuestos": sel}, "series": {"ndvi": {"unidad": "NDVI (sin unidad)", "datos": puntos}},
            "campanas": campanas, "ausentes_descartados": ausentes, "errores_por_fecha": errores,
            "resolucion": "250 m (índice de zona, no de parcela exacta)",
            "nota": "Fecha de arranque: primer compuesto con NDVI >= 20% de la amplitud (por confirmar)"}


def f_modis_csv(ruta):
    """MODIS desde un CSV de AppEEARS (MOD13Q1.061, banda 250m_16_days_NDVI) ya descargado.

    Devuelve lo mismo que f_modis. AppEEARS ya entrega el NDVI con escala aplicada (0,6398) y
    el valor ausente como -0,3 (= -3000 x 0,0001): se descarta y se registra, no se rellena.
    Campañas = las que tengan algún compuesto entre el 1 de marzo y el 31 de mayo; lo que usa
    el motor es max_ndvi_mar_may.
    """
    col = "MOD13Q1_061__250m_16_days_NDVI"
    puntos, ausentes = [], []
    with open(ruta, encoding="utf-8-sig", newline="") as f:
        for fila in csv.DictReader(f):
            try:
                v = float(fila[col])
            except (KeyError, ValueError):
                ausentes.append(fila.get("Date"))
                continue
            if v <= -0.3:
                ausentes.append(fila["Date"])
            else:
                puntos.append([fila["Date"], v])
    puntos.sort()
    anios = sorted({date.fromisoformat(f).year for f, _ in puntos})
    campanas = []
    for y in anios:
        pm = [v for f, v in puntos if date(y, 3, 1) <= date.fromisoformat(f) <= date(y, 5, 31)]
        if not pm:
            continue  # campaña sin primavera en el CSV (p. ej. la que aún no ha llegado a marzo)
        c = _campana(puntos, y) or {"campana": y}
        c.update(max_ndvi_mar_may=round(max(pm), 4), compuestos_mar_may=len(pm))
        campanas.append(c)
    return {"bruto": {"archivo": os.path.basename(ruta), "compuestos": len(puntos)},
            "series": {"ndvi": {"unidad": "NDVI (sin unidad)", "datos": puntos}},
            "campanas": campanas, "ausentes_descartados": ausentes, "errores_por_fecha": [],
            "resolucion": "250 m (índice de zona, no de parcela exacta)",
            "nota": "Leído de un CSV de AppEEARS (MOD13Q1.061)."}


# ---------------------------------------------------------------- orquestación
def ejecutar(nombre, fn):
    t0 = time.time()
    try:
        out = fn()
        out.update(fuente=nombre, estado="ok")
    except Exception as e:  # noqa: BLE001
        out = {"fuente": nombre, "estado": "error", "error": str(e)}
    out["fecha_consulta"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    out["segundos"] = round(time.time() - t0, 1)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("referencia", help="Referencia SIGPAC, ej. 47-136-0-0-2-12-2")
    ap.add_argument("--desde", type=int, default=2015, help="Primer año para IMERG y MODIS (por defecto 2015)")
    ap.add_argument("--hasta", type=int, default=date.today().year - 1, help="Último año (por defecto, el anterior)")
    ap.add_argument("--fuentes", default="power,imerg,modis,soilgrids")
    ap.add_argument("--salida", default="salida")
    ap.add_argument("--workers-modis", type=int, default=4)
    a = ap.parse_args()

    ref = parsear_referencia(a.referencia)
    clave = "-".join(map(str, ref))
    carpeta = os.path.join(a.salida, clave)
    os.makedirs(carpeta, exist_ok=True)

    sig = ejecutar("sigpac", lambda: f_sigpac(ref))
    if sig["estado"] != "ok":
        sys.exit(f"SIGPAC falló, no se puede continuar: {sig['error']}")
    rec = sig["bruto"]
    avisos = []
    if rec.get("uso_sigpac") != "TA":
        avisos.append(f"Uso {rec.get('uso_sigpac')}: solo se admite tierra arable (TA)")
    if rec.get("coef_regadio") not in (0, 0.0):
        avisos.append(f"Coeficiente de regadío {rec.get('coef_regadio')} distinto de cero: es regadío")
    lat, lon = centroide_wkt(rec["wkt"])
    sig.update(centroide={"lat": lat, "lon": lon}, geojson=wkt_a_geojson(rec["wkt"]), avisos=avisos)
    if avisos:
        guardar(carpeta, {"referencia": clave, "descartado": True, "avisos": avisos, "sigpac": sig})
        sys.exit("Recinto descartado: " + "; ".join(avisos))

    pedidas = [f.strip() for f in a.fuentes.split(",") if f.strip()]
    tareas = {
        "power": lambda: f_power(lat, lon, a.hasta),
        "imerg": lambda: f_imerg(lat, lon, a.desde, a.hasta),
        "modis": lambda: f_modis(lat, lon, a.desde, a.hasta, a.workers_modis),
        "soilgrids": lambda: f_soilgrids(lat, lon),
    }
    resultados = {"sigpac": sig}
    with ThreadPoolExecutor(len(pedidas) or 1) as ex:
        futs = {n: ex.submit(ejecutar, n, tareas[n]) for n in pedidas if n in tareas}
        for n, f in futs.items():
            resultados[n] = f.result()
            print(f"[{n}] {resultados[n]['estado']} ({resultados[n]['segundos']} s)"
                  + (f" · {resultados[n]['error']}" if resultados[n]["estado"] == "error" else ""))
    guardar(carpeta, {"referencia": clave, "centroide": sig["centroide"], "fuentes": resultados})
    print("Guardado en", carpeta)


def guardar(carpeta, resumen):
    """Cada respuesta en bruto va en su fichero; el resumen sin lo bruto en resultado.json."""
    fuentes = resumen.get("fuentes", {"sigpac": resumen.get("sigpac")})
    ligero = json.loads(json.dumps(resumen))
    for n, r in fuentes.items():
        with open(os.path.join(carpeta, f"{n}_bruto.json"), "w", encoding="utf-8") as f:
            json.dump({"fuente": n, "fecha_consulta": r.get("fecha_consulta"), "bruto": r.get("bruto")}, f,
                      ensure_ascii=False)
        if "fuentes" in ligero:
            ligero["fuentes"][n].pop("bruto", None)
    with open(os.path.join(carpeta, "resultado.json"), "w", encoding="utf-8") as f:
        json.dump(ligero, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
