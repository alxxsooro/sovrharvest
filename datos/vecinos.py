#!/usr/bin/env python3
"""SovrHarvest · filtro de rotación por vecindad (enfermedades de los recintos vecinos).

Uso:
    python vecinos.py 47-136-0-0-2-12-2 [--radio 2000] [--max-vecinos 30] [--desde 2019] [--salida salida]

Qué hace (y qué NO hace):
  1. Busca los recintos de tierra arable en secano que rodean al recinto (SIGPAC, consulta por punto).
  2. Para cada uno, y para el propio recinto, saca el cultivo de cada año del Mapa de Cultivos y
     Superficies Naturales de Castilla y León (MCSNCyL, ITACyL, teledetección a 10 m), servicio WMS.
  3. Cruza ese historial con el catálogo de enfermedades de ITACyL (enfermedades_itacyl.json):
     si en la ventana de años de una enfermedad los vecinos tuvieron un cultivo hospedante,
     los cultivos hospedantes de esa enfermedad se marcan como "evitar" o "precaución".

  NO detecta enfermedad: infiere riesgo de inóculo a partir del historial de cultivos de la zona.
  Los avisos oficiales de Sanidad Vegetal (plagas.itacyl.es/alertas) no se leen: no hay API.
Referente de datos: datos/RECOGIDA_DE_DATOS.md (sección "Enfermedades de recintos vecinos").
"""
import argparse, csv, io, json, math, os, re, sys, time, unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from urllib.parse import quote

import requests

from recogida import centroide_wkt, http_get, parsear_referencia, wkt_a_geojson

AQUI = os.path.dirname(os.path.abspath(__file__))
WMS = "https://servicios.itacyl.es/arcgis/services/MCSNCyL/MapServer/WMSServer"
SIGPAC_PUNTO = "https://sigpac-hubcloud.es/servicioconsultassigpac/query/recinfobypoint/4258/{lon}/{lat}.json"
SIGPAC_REC = "https://sigpac-hubcloud.es/servicioconsultassigpac/query/recinfo/{}/{}/{}/{}/{}/{}/{}.json"
CATALOGO = os.path.join(AQUI, "enfermedades_itacyl.json")
DIR_LEYENDAS = os.path.join(AQUI, "mcsncyl")
CACHE_CAPAS = os.path.join(DIR_LEYENDAS, "wms_capas.json")

# Parámetros heurísticos: NO vienen de ninguna fuente, son estimaciones del equipo a revisar.
PARAMETROS = {
    "radio_m": 2000,          # "cercano" según Sanidad: por confirmar con ITACyL
    "paso_m": 400,            # separación de los puntos de muestreo para descubrir vecinos
    "max_vecinos": 30,
    "umbral_evitar": 0.5,     # fracción de vecinos con cultivo hospedante en la ventana
    "umbral_precaucion": 0.2,
}

CANDIDATOS = ["trigo", "cebada", "avena", "centeno", "guisante", "lenteja", "garbanzo", "yeros",
              "veza", "colza", "girasol"]
CEREALES = {"trigo", "cebada", "avena", "centeno", "cereal_otro"}
LEGUMBRES = {"guisante", "lenteja", "garbanzo", "yeros", "veza", "habas", "leguminosa_grano"}


# ---------------------------------------------------------------- cultivos
def _sin_acentos(t):
    return "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn")


def grupo_cultivo(nombre):
    """Nombre de clase del MCSNCyL (cualquier año) → grupo de cultivo normalizado."""
    n = _sin_acentos(nombre or "").lower().replace("�", "").strip()
    n = re.sub(r"\b(secano|regadio)\b", "", n).strip()
    tabla = [
        ("trigo", "trigo"), ("cebada", "cebada"), ("avena", "avena"), ("centeno", "centeno"),
        ("otros cereales", "cereal_otro"), ("triticale", "cereal_otro"),
        ("guisante", "guisante"), ("veza", "veza"), ("garbanzo", "garbanzo"), ("lenteja", "lenteja"),
        ("yero", "yeros"), ("alubia", "habas"), ("haba", "habas"),
        ("otras leguminosas", "leguminosa_grano"), ("soja", "leguminosa_grano"),
        ("colza", "colza"), ("girasol", "girasol"), ("alfalfa", "alfalfa"),
        ("forraj", "forraje"), ("festuca", "forraje"), ("esparceta", "forraje"), ("prado", "forraje"),
        ("erial", "sin_cultivo"), ("suelo desnudo", "sin_cultivo"), ("pastizal", "pastizal"),
    ]
    for clave, g in tabla:
        if n.startswith(clave):
            return g
    return "otro"


def es_hospedante(cultivo, hospedantes):
    """¿El cultivo (grupo) es hospedante? Las clases genéricas cuentan como hospedantes (conservador)."""
    if cultivo in hospedantes:
        return True
    if cultivo == "cereal_otro" and CEREALES & set(hospedantes):
        return True
    if cultivo == "leguminosa_grano" and LEGUMBRES & set(hospedantes):
        return True
    return False


def leer_leyenda(anio):
    """{código: nombre de clase} del CSV de leyenda de ese año (datos/mcsncyl/leyenda_AAAA.csv)."""
    ruta = os.path.join(DIR_LEYENDAS, f"leyenda_{anio}.csv")
    if not os.path.exists(ruta):
        return {}
    crudo = open(ruta, "rb").read()
    try:
        texto = crudo.decode("utf-8-sig")
    except UnicodeDecodeError:
        texto = crudo.decode("latin-1")
    out = {}
    for fila in csv.reader(io.StringIO(texto), delimiter=";"):
        if len(fila) >= 2 and fila[0].strip().isdigit() and fila[1].strip():
            out[int(fila[0])] = fila[1].strip()
    return out


# ---------------------------------------------------------------- MCSNCyL (WMS)
def capas_wms(refrescar=False):
    """{año: nombre de capa}. Los nombres vienen en Latin-1 y llevan un sufijo numérico variable."""
    if not refrescar and os.path.exists(CACHE_CAPAS):
        return {int(k): v for k, v in json.load(open(CACHE_CAPAS, encoding="utf-8")).items()}
    r = http_get(WMS, params={"service": "WMS", "request": "GetCapabilities", "version": "1.3.0"}, timeout=60)
    xml = r.content.decode("latin-1")
    capas = {}
    for m in re.finditer(r'<Layer queryable="1">\s*<Name>(_(\d{3})-[^<]*)</Name>', xml):
        capas[2000 + int(m.group(2))] = m.group(1)
    if not capas:
        raise RuntimeError("El WMS de MCSNCyL no devolvió capas por año")
    os.makedirs(DIR_LEYENDAS, exist_ok=True)
    json.dump(capas, open(CACHE_CAPAS, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    return capas


def _caja(lat, lon, d=0.0005):
    return f"{lat - d},{lon - d},{lat + d},{lon + d}"  # WMS 1.3.0 con EPSG:4326: latitud primero


def parsear_feature_info(xml):
    """Respuesta de GetFeatureInfo (text/xml de ESRI) → (código de píxel o None, nombre o None)."""
    m = re.search(r"<FIELDS\s([^>]*?)/?>", xml)
    if not m:
        return None, None
    attrs = dict(re.findall(r'([\w]+)="([^"]*)"', m.group(1)))
    codigo = int(attrs["PixelValue"]) if attrs.get("PixelValue", "").lstrip("-").isdigit() else None
    nombre = None
    for k in ("Cubierta", "Cobertura", "Land_Cover", "Descripcio"):
        if attrs.get(k):
            nombre = attrs[k]
            break
    return codigo, nombre


def cultivo_punto(lat, lon, anio, capas, leyendas):
    """Cultivo (grupo) en un punto y año. Devuelve dict con grupo, clase, código; o error."""
    capa = capas.get(anio)
    if capa is None:
        return {"error": f"sin capa para {anio}"}
    q = quote(capa.encode("latin-1"), safe="")
    url = (f"{WMS}?service=WMS&version=1.3.0&request=GetFeatureInfo&layers={q}&query_layers={q}"
           f"&crs=EPSG:4326&bbox={_caja(lat, lon)}&width=101&height=101&i=50&j=50&info_format=text%2Fxml")
    try:
        xml = http_get(url, timeout=40, reintentos=3).content.decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001
        return {"error": str(e)}
    codigo, nombre = parsear_feature_info(xml)
    if codigo is None:
        return {"error": "sin dato en el punto"}
    clase = leyendas.get(anio, {}).get(codigo) or nombre
    if not clase:  # código fuera de la leyenda del año: se registra como desconocido, no como error
        return {"grupo": "desconocido", "clase": None, "codigo": codigo}
    return {"grupo": grupo_cultivo(clase), "clase": clase, "codigo": codigo}


def historial(lat, lon, anios, capas, leyendas):
    return {a: cultivo_punto(lat, lon, a, capas, leyendas) for a in anios}


# ---------------------------------------------------------------- vecinos (SIGPAC)
def _metros_a_grados(lat, dx, dy):
    return dy / 111320.0, dx / (111320.0 * math.cos(math.radians(lat)))


def puntos_muestreo(lat, lon, radio_m, paso_m):
    """Rejilla de puntos dentro del radio, de más cerca a más lejos (el propio centro excluido)."""
    n = int(radio_m // paso_m)
    pts = []
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            d = math.hypot(i * paso_m, j * paso_m)
            if 0 < d <= radio_m:
                dlat, dlon = _metros_a_grados(lat, j * paso_m, i * paso_m)
                pts.append((d, lat + dlat, lon + dlon))
    return [(la, lo) for _, la, lo in sorted(pts)]


def distancia_m(lat1, lon1, lat2, lon2):
    dy = (lat2 - lat1) * 111320.0
    dx = (lon2 - lon1) * 111320.0 * math.cos(math.radians((lat1 + lat2) / 2))
    return math.hypot(dx, dy)


def recinto_en_punto(lat, lon):
    """Recinto SIGPAC bajo un punto, o None (caminos, fuera de parcela, error)."""
    try:
        r = requests.get(SIGPAC_PUNTO.format(lat=lat, lon=lon), timeout=30)
        if r.status_code != 200 or not r.content.strip():
            return None
        d = r.json()
        d = d[0] if isinstance(d, list) and d else d
        return d if isinstance(d, dict) and d.get("wkt") else None
    except Exception:  # noqa: BLE001
        return None


def clave_recinto(d):
    return "-".join(str(d[k]) for k in ("provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto"))


def buscar_vecinos(lat, lon, propia, radio_m, paso_m, max_vecinos, workers=8):
    """Recintos TA en secano alrededor. Devuelve (lista de vecinos, descartados por tipo)."""
    pts = puntos_muestreo(lat, lon, radio_m, paso_m)
    with ThreadPoolExecutor(workers) as ex:
        recs = list(ex.map(lambda p: recinto_en_punto(*p), pts))
    vistos, vecinos, descartados = {propia}, [], {}
    for d in recs:
        if not d:
            continue
        k = clave_recinto(d)
        if k in vistos:
            continue
        vistos.add(k)
        if d.get("uso_sigpac") != "TA":
            descartados["uso_" + str(d.get("uso_sigpac"))] = descartados.get("uso_" + str(d.get("uso_sigpac")), 0) + 1
            continue
        if d.get("coef_regadio") not in (0, 0.0, None):
            descartados["regadio"] = descartados.get("regadio", 0) + 1
            continue
        la, lo = centroide_wkt(d["wkt"])
        vecinos.append({"referencia": k, "lat": la, "lon": lo, "distancia_m": round(distancia_m(lat, lon, la, lo)),
                        "superficie": d.get("superficie"), "uso": d.get("uso_sigpac")})
    vecinos.sort(key=lambda v: v["distancia_m"])
    return vecinos[:max_vecinos], descartados


# ---------------------------------------------------------------- reglas de enfermedad
def cargar_catalogo():
    return json.load(open(CATALOGO, encoding="utf-8"))["enfermedades"]


def _expuesto(hist, hospedantes, anio_fin, ventana):
    """Años de la ventana en que ese recinto tuvo un cultivo hospedante, con el cultivo."""
    out = []
    for a in range(anio_fin - ventana + 1, anio_fin + 1):
        h = hist.get(a) or {}
        if h.get("grupo") and es_hospedante(h["grupo"], hospedantes):
            out.append({"anio": a, "cultivo": h["grupo"]})
    return out


def evaluar(propio, vecinos, anio_fin, catalogo=None, params=None, candidatos=None):
    """Cruza historiales y catálogo. propio: historial; vecinos: [{'referencia', 'historial'}]."""
    catalogo = catalogo or cargar_catalogo()
    p = {**PARAMETROS, **(params or {})}
    candidatos = candidatos or CANDIDATOS
    enfermedades, decision = [], {c: {"decision": "sin_senal", "motivos": []} for c in candidatos}
    orden = {"sin_senal": 0, "precaucion": 1, "evitar": 2}
    def nivel_de(intensidad, tope):
        n = ("evitar" if intensidad >= p["umbral_evitar"]
             else "precaucion" if intensidad >= p["umbral_precaucion"] else "sin_senal")
        return n if orden[n] <= orden[tope] else tope

    for e in catalogo:
        ventana = e["ventana_anios"]
        tope = e.get("max_nivel", "evitar")
        propio_exp = _expuesto(propio, e["hospedantes"], anio_fin, ventana)
        # Intensidad = años-con-hospedante / años de la ventana (la repetición del hospedante acumula inóculo).
        i_propia = len(propio_exp) / ventana
        # Una enfermedad que viaja en semilla no se deduce del vecindario
        if e["transmision"] == "semilla":
            n_exp, i_vec = 0, 0.0
        else:
            ints = [len(_expuesto(v["historial"], e["hospedantes"], anio_fin, ventana)) / ventana for v in vecinos]
            n_exp = sum(1 for i in ints if i > 0)
            i_vec = sum(ints) / len(ints) if ints else 0.0
        if propio_exp or n_exp:
            enfermedades.append({"id": e["id"], "nombre": e["nombre"], "transmision": e["transmision"],
                                 "ventana_anios": ventana, "propio": propio_exp,
                                 "intensidad_propia": round(i_propia, 2), "intensidad_vecinos": round(i_vec, 2),
                                 "vecinos_con_hospedante": n_exp, "vecinos_total": len(vecinos),
                                 "fuente": e["fuente"]})
        niv_p, niv_v = nivel_de(i_propia, tope), nivel_de(i_vec, tope)
        nivel = niv_p if orden[niv_p] >= orden[niv_v] else niv_v
        if nivel == "sin_senal":
            continue
        for c in candidatos:
            if es_hospedante(c, e["hospedantes"]):
                d = decision[c]
                d["motivos"].append({"enfermedad": e["nombre"], "nivel": nivel, "origen": "propio" if niv_p == nivel else "vecinos",
                                     "intensidad_propia": round(i_propia, 2), "intensidad_vecinos": round(i_vec, 2),
                                     "ventana_anios": ventana, "fuente": e["fuente"]})
                if orden[nivel] > orden[d["decision"]]:
                    d["decision"] = nivel
    return enfermedades, decision


# ---------------------------------------------------------------- orquestación
def analizar(ref, radio_m=None, max_vecinos=None, desde=2019, workers=8, paso_m=None):
    p = dict(PARAMETROS)
    p.update({k: v for k, v in dict(radio_m=radio_m, max_vecinos=max_vecinos, paso_m=paso_m).items() if v})
    errores = []
    rec = http_get(SIGPAC_REC.format(*ref), timeout=30).json()
    rec = rec[0] if isinstance(rec, list) else rec
    avisos = []
    if rec.get("uso_sigpac") != "TA":
        avisos.append(f"Uso {rec.get('uso_sigpac')}: solo se admite tierra arable (TA)")
    if rec.get("coef_regadio") not in (0, 0.0):
        avisos.append(f"Coeficiente de regadío {rec.get('coef_regadio')} distinto de cero: es regadío")
    lat, lon = centroide_wkt(rec["wkt"])
    clave = "-".join(map(str, ref))

    capas = capas_wms()
    anios = [a for a in sorted(capas) if desde <= a <= date.today().year]
    leyendas = {a: leer_leyenda(a) for a in anios}

    vecinos, descartados = buscar_vecinos(lat, lon, clave, p["radio_m"], p["paso_m"], p["max_vecinos"], workers)

    puntos = [("propio", lat, lon)] + [(v["referencia"], v["lat"], v["lon"]) for v in vecinos]
    with ThreadPoolExecutor(workers) as ex:
        hists = list(ex.map(lambda t: historial(t[1], t[2], anios, capas, leyendas), puntos))
    propio, hv = hists[0], hists[1:]
    for v, h in zip(vecinos, hv):
        v["historial"] = h
    # año final: el último con dato en el propio recinto (el año en curso puede no estar)
    con_dato = [a for a in anios if propio.get(a, {}).get("grupo")]
    if not con_dato:
        raise RuntimeError("MCSNCyL no devolvió ningún cultivo para el recinto: " + json.dumps(propio)[:300])
    anio_fin = con_dato[-1]
    for who, h in [("propio", propio)] + [(v["referencia"], v["historial"]) for v in vecinos]:
        for a, r in h.items():
            if "error" in r:
                errores.append({"recinto": who, "anio": a, "error": r["error"]})
    enf, dec = evaluar({a: r for a, r in propio.items()}, vecinos, anio_fin, params=p)
    return {
        "referencia": clave, "centroide": {"lat": lat, "lon": lon}, "avisos": avisos,
        "parametros": p, "anio_fin": anio_fin, "anios": anios,
        "propio": {"historial": propio}, "vecinos": vecinos, "descartados": descartados,
        "enfermedades": enf, "candidatos": dec, "errores": errores,
        "aviso": "Riesgo de inóculo inferido del historial de cultivos de la zona (MCSNCyL, ITACyL) y de las fichas de "
                 "Sanidad Vegetal; no es una detección de enfermedad. Los umbrales de decisión son estimaciones. "
                 "Contrastar con un técnico y con los avisos de plagas.itacyl.es.",
        "fuentes": {"cultivos": "https://mcsncyl.itacyl.es", "enfermedades": "https://plagas.itacyl.es",
                    "recintos": "SIGPAC (FEGA)"},
        "fecha_consulta": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("referencia")
    ap.add_argument("--radio", type=int, default=None, help="radio en metros (por defecto 2000)")
    ap.add_argument("--max-vecinos", type=int, default=None)
    ap.add_argument("--desde", type=int, default=2019, help="primer año (antes de 2019 las leguminosas van agrupadas)")
    ap.add_argument("--salida", default="salida")
    a = ap.parse_args()
    ref = parsear_referencia(a.referencia)
    t0 = time.time()
    res = analizar(ref, a.radio, a.max_vecinos, a.desde)
    carpeta = os.path.join(a.salida, res["referencia"])
    os.makedirs(carpeta, exist_ok=True)
    with open(os.path.join(carpeta, "vecinos.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    print(f"{len(res['vecinos'])} vecinos TA secano en {res['parametros']['radio_m']} m "
          f"(descartados: {res['descartados']}) · {round(time.time() - t0, 1)} s · errores: {len(res['errores'])}")
    for c, d in res["candidatos"].items():
        print(f"  {c:10s} {d['decision']:10s}", "; ".join(sorted({m['enfermedad'] for m in d['motivos']}))[:90])
    print("Guardado en", carpeta)


if __name__ == "__main__":
    main()
