# SovrHarvest · Recogida de datos

**Alcance:** solo recogida. Sin motor, ranking ni economía. Una consulta por recinto, en vivo, para toda Castilla y León.

**Nota:** los endpoints y nombres de producto marcados como "por verificar" no se han podido probar; hay que comprobarlos con una llamada de prueba antes de construir nada encima.

## Entrada común

La entrada del script es un número de referencia SIGPAC, no un archivo: `provincia-municipio-agregado-zona-poligono-parcela-recinto` (ejemplo: `47-136-0-0-2-12-2`). Se admiten `-`, `/`, `:` o espacios como separador.

A partir de la referencia, el script consulta SIGPAC (`.../query/recinfo/{prov}/{mun}/{agg}/{zona}/{pol}/{parc}/{rec}.json`, verificado) y obtiene el polígono (GeoJSON, convertido desde WKT) y el centroide (lat, lon). Todas las demás fuentes se consultan con el centroide, salvo MODIS si se quiere medias sobre el polígono.

Script: `datos/recogida.py`. Uso: `python recogida.py 47-136-0-0-2-12-2 [--desde 2015] [--hasta 2025] [--fuentes power,imerg,modis,soilgrids] [--salida salida]`. Requiere `requests` y `h5py`. Para IMERG hay que definir la variable de entorno `EARTHDATA_TOKEN`. Guarda en `salida/{referencia}/` un `{fuente}_bruto.json` por fuente y un `resultado.json` con las series, los indicadores, los valores descartados y los errores de cada fuente.

## Fuentes decididas

### 1. SIGPAC (recinto)
- **Qué:** polígono, superficie, uso, pendiente media, coeficiente de regadío.
- **Cómo:** visor FEGA o descarga por provincia, exportando el recinto a GeoJSON. Existe un servicio de consulta por punto que usa el visor (por verificar: dirección exacta en la pestaña de red del navegador).
- **Condición:** solo recintos de uso tierra arable en secano. Si el coeficiente de regadío no es cero, se avisa y se descarta.

### 2. NASA POWER (temperatura del aire)
- **Qué:** Tmax y Tmin diarias a 2 m, lluvia diaria y variables para el balance hídrico (evapotranspiración, humedad, radiación y viento). Todo incluido, ya no es opcional.
- **Endpoint:** https://power.larc.nasa.gov/api/temporal/daily/point (parámetros: T2M_MAX, T2M_MIN, PRECTOTCORR, EVPTRNS, RH2M, ALLSKY_SFC_SW_DWN, WS2M, community=AG, latitude, longitude, start, end, format=JSON).
- **Variables verificadas (2026-11-14, comunidad AG, diario):**

  | Parámetro | Qué es | Unidad |
  |---|---|---|
  | `T2M_MAX`, `T2M_MIN` | Temperatura máxima y mínima a 2 m | °C |
  | `PRECTOTCORR` | Lluvia diaria corregida, desde 1981 | mm/día |
  | `EVPTRNS` | Evapotranspiración (flujo de energía) | MJ/m²/día |
  | `RH2M` | Humedad relativa a 2 m | % |
  | `QV2M` | Humedad específica a 2 m | g/kg |
  | `ALLSKY_SFC_SW_DWN` | Radiación solar de onda corta incidente | MJ/m²/día |
  | `WS2M` | Viento a 2 m | m/s |
  | `PS`, `T2MDEW` | Presión en superficie, punto de rocío | kPa, °C |

- **Evapotranspiración, dos vías:**
  - `EVPTRNS` viene en energía, no en mm. Para pasar a mm/día, dividir entre 2,45 (calor latente de vaporización).
  - `PET` no existe en POWER (la API da error). Para la evapotranspiración de referencia (ET0), calcularla con Penman-Monteith FAO-56 a partir de `T2M_MAX`, `T2M_MIN`, `RH2M`, `ALLSKY_SFC_SW_DWN`, `WS2M` y `PS`.
- **Aviso:** `ALLSKY_SFC_SW_DWN` (radiación) empieza en 1984 en el punto de prueba (-4,9, 41,6): los tres primeros años vienen como -999 y se descartan. El resto de variables empiezan en 1981.
- **Lluvia:** `PRECTOTCORR` de POWER sirve como serie larga desde 1981 (~50 km). IMERG da más resolución (~10 km) desde 1998.
- **Ventana:** 1981 hasta el año actual. Sin clave de acceso.
- **Trampa:** el valor -999 significa dato ausente.
- **Resolución:** ~50 km. Decirlo en el pitch.

### 3. NASA GPM IMERG (lluvia)
- **Qué:** precipitación diaria acumulada (mm).
- **Acceso:** GES DISC, requiere cuenta gratuita de Earthdata (por verificar: nombre exacto del producto diario Final y servicio de subconjunto por punto).
- **Mensual (decidido):** se usa el producto mensual `GPM_3IMERGM` versión 07 (0,1°, desde 1998, un archivo HDF5 por mes, ej. `3B-MO.MS.MRG.3IMERG.20200101-S000000-E235959.01.V07B.HDF5`; verificado en el catálogo CMR). Se usa para totales de otoño y primavera. Trampa: la variable `precipitation` viene en **mm/hora** (verificado en OPeNDAP), no en mm/mes; para pasar a mm/mes multiplicar por 24 y por los días del mes. El valor ausente es -9999,9.
- **Diario:** `GPM_3IMERGDF` v07 queda como alternativa, solo si el mensual no basta.
- **Ventana:** 1998 (el producto) hasta el año actual; en el proyecto, desde 2000.
- **Resolución:** ~10 km (0,1 grados).
- **Riesgo:** es la fuente más lenta; probar con un solo año antes de comprometerse a la serie completa.

### 4. NASA MODIS (NDVI)
- **Qué:** NDVI compuesto cada 16 días, producto MOD13Q1, banda 250m_16_days_NDVI. Factor de escala 0,0001; el valor -3000 significa sin dato.
- **Acceso sencillo:** servicio REST del ORNL DAAC (https://modis.ornl.gov/rst/api/v1/MOD13Q1/subset; por verificar: formato de la respuesta y límite de fechas por petición). Alternativa: AppEEARS con cuenta de Earthdata, que es asíncrono.
- **Ventana:** 2000 hasta el año actual. Guardar el máximo de NDVI entre marzo y mayo de cada año.
- **Indicadores por campaña (se calculan a partir de la serie, no vienen de la API):**
  - **Fecha del pico de NDVI:** fecha del compuesto con el NDVI máximo de la campaña. Precisión de ±16 días, por ser compuestos de 16 días.
  - **Fecha de arranque de la campaña:** propuesta, por confirmar con el equipo: primer compuesto, desde el 1 de octubre, en que el NDVI sube por encima del 20 % de la amplitud estacional (entre el mínimo y el máximo de la campaña).
  - **Integral del NDVI de la campaña:** integral trapezoidal del NDVI desde la fecha de arranque hasta el 31 de julio (unidad: NDVI·días). Los huecos (-3000) no se rellenan: se integra entre los valores válidos vecinos y se registra cuántos huecos hubo.
  - Ventana de campaña propuesta, por confirmar: del 1 de octubre al 31 de julio.
- **Resolución:** 250 m. Es un índice de zona, no de parcela exacta. Decirlo en el pitch.

### 5. SoilGrids (suelo)
- **Qué:** pH (phh2o), arcilla (clay), arena (sand), limo (silt), carbono orgánico (soc), nitrógeno (nitrogen), capacidad de intercambio catiónico (cec), densidad aparente (bdod) y retención de agua (wv0033 a capacidad de campo, wv1500 en punto de marchitez; wv0010 también existe).
- **Profundidades:** la API da tres intervalos: 0-5, 5-15 y 15-30 cm. Se pide 0-30 cm calculando la media ponderada por espesor: (5 × valor 0-5 + 10 × valor 5-15 + 15 × valor 15-30) / 30.
- **Endpoint:** https://rest.isric.org/soilgrids/v2.0/properties/query (parámetros: lon, lat, property, depth, value=mean). Se pueden pedir varias `property` y varias `depth` en una sola llamada.
- **Conversión de unidades (verificado con la API, campo `d_factor`):** dividir el valor devuelto entre el factor.

  | Propiedad | Factor | Unidad final |
  |---|---|---|
  | `phh2o` | ÷10 (78 = 7,8) | pH |
  | `clay`, `sand`, `silt` | ÷10 | % (llegan en g/kg) |
  | `soc` | ÷10 | g/kg (llega en dg/kg) |
  | `nitrogen` | ÷100 | g/kg (llega en cg/kg) |
  | `cec` | ÷10 | cmol(c)/kg (llega en mmol(c)/kg) |
  | `bdod` | ÷100 | kg/dm³ (llega en cg/cm³) |
  | `wv0033`, `wv1500`, `wv0010` | ÷10 | % de volumen, o 10⁻² cm³/cm³ |

- **Verificación:** las 11 propiedades devolvieron valores en el punto (-4,9, 41,6), incluidas `wv0033` y `wv1500`.
- **Trampas:** El servicio limita las peticiones y a veces cae.
- **Resolución:** 250 m, modelado. No da carbonatos. Permitir que el agricultor corrija el valor.
- **Origen:** ISRIC (Países Bajos), no es de NASA.

## Requisito del reto

Se exige al menos un recurso de NASA: se cumple con POWER, IMERG y MODIS.

## Condiciones de recogida

- Una llamada por fuente y recinto, con reintentos y un tiempo máximo por llamada.
- Cada respuesta se guarda en bruto con fecha de consulta y fuente.
- Los valores ausentes (-999 en POWER, -3000 en MODIS) se descartan y se registran, no se rellenan.
- Series temporales como listas fecha-valor, con las unidades escritas.
- Registrar el error de cada fuente por separado, para que un fallo de una no tire las demás.

## Resultados de la verificación (2026-11-14)

### SIGPAC: verificado
- Consulta por punto: `https://sigpac-hubcloud.es/servicioconsultassigpac/query/recinfobypoint/4258/{lon}/{lat}.json`. Probado con (-4.9, 41.6): devuelve un recinto real.
- Responde en gzip: hay que enviar `Accept-Encoding` (con curl, `--compressed`).
- Campos: provincia, municipio, agregado, zona, poligono, parcela, recinto, superficie, pendiente_media, coef_regadio, admisibilidad, incidencias, uso_sigpac (ej. `TA`), region, altitud, srid y `wkt`.
- La geometría viene en WKT (SRID 4258), no en GeoJSON: hay que convertirla.

### IMERG: verificado (2026-11-14)
- Producto mensual: `GPM_3IMERGM` v07 (concept id `C2723754851-GES_DISC`), 0,1°, desde 1998. Un archivo global de 18 MB por mes: no descargarlo.
- **Vía que funciona: Harmony** (`https://harmony.earthdata.nasa.gov/C2723754851-GES_DISC/ogc-api-coverages/1.0.0/collections/Grid%2Fprecipitation/coverage/rangeset`), con `subset=lat(a:b)`, `subset=lon(a:b)`, `subset=time("2024-01-01T00:00:00Z":"2024-12-31T23:59:59Z")` y `format=application/x-netcdf4`. Es asíncrono: se envía el trabajo, se consulta `/jobs/{jobID}` hasta `successful` y se descarga un NetCDF de ~45 KB por mes con solo las celdas de la parcela. El nombre de variable es `Grid/precipitation` (con `/`, codificado como `%2F`).
- Probado: 24 meses (2023-2024) en 84 s, sin ausentes.
- Autenticación: token de Earthdata en `Authorization: Bearer`, guardado en la variable de entorno `EARTHDATA_TOKEN`. Hay que haber aprobado antes la aplicación GES DISC en la cuenta (`https://urs.earthdata.nasa.gov/approve_app?client_id=e2WVk8Pw6weeLUKZYOxvTQ`); sin eso todo da 403 `EULA Acceptance Failure`.
- Leer el NetCDF requiere `h5py`. La variable `precipitation` tiene forma (tiempo, lon, lat); se toma la celda más cercana al centroide.
- Unidades: `precipitation` viene en **mm/hora**; mm/mes = valor × 24 × días del mes. Valor ausente: -9999,9.
- Descartado: Hydrology Data Rods (discontinuado). OPeNDAP directo (`gpm1.gesdisc...`) dio 401 y luego timeout de conexión: no usarlo.
- Alternativa diaria: `GPM_3IMERGDF` v07, solo si el mensual no basta.
- Ventana: 1998 (el producto) hasta el año actual; en el proyecto, desde 2000.

### MODIS (ORNL): formato verificado, límite de fechas sin confirmar
- Fechas disponibles: `https://modis.ornl.gov/rst/api/v1/MOD13Q1/dates?latitude=..&longitude=..` (la serie empieza el 2000-02-18).
- Subconjunto: `.../MOD13Q1/subset?latitude=..&longitude=..&band=250m_16_days_NDVI&startDate=A2020065&endDate=A2020065&kmAboveBelow=0&kmLeftRight=0`.
- Respuesta JSON: el valor está en `subset[].data` (ej. `5047` = NDVI 0,5047 con escala 0,0001); incluye `calendar_date`, `modis_date`, `units`, `scale`, `tile`.
- Muy lento: una sola fecha tarda 45-55 s. Con 3 y con 12 fechas devolvió 502 (Proxy Error) a los 60 s, así que el límite de fechas no se pudo confirmar y los rangos largos no son viables.
- Para la serie completa: pedir fecha por fecha, con reintentos y tiempo máximo alto, o usar AppEEARS (el catálogo de productos responde sin cuenta; la API de tareas exige cuenta de Earthdata).

## Enfermedades de recintos vecinos (implementado y probado, 2026-11-14)

Script: `datos/vecinos.py`. Uso: `python vecinos.py 47-136-0-0-2-12-2 [--radio 2000] [--max-vecinos 30] [--desde 2019] [--salida salida]`. Guarda `salida/{referencia}/vecinos.json`. Catálogo de enfermedades: `datos/enfermedades_itacyl.json` (fuente de cada una: su ficha en plagas.itacyl.es). Leyendas por año: `datos/mcsncyl/leyenda_AAAA.csv`.

**Objetivo:** no sugerir un cultivo que sufra las enfermedades que los vecinos pueden estar arrastrando. **No detecta enfermedad**: infiere riesgo de inóculo del historial de cultivos de la zona.

**Cómo funciona:**
1. Vecinos: rejilla de puntos (cada 400 m) dentro del radio, consulta SIGPAC por punto en cada uno; se quedan los recintos distintos de uso `TA` y sin regadío (máximo 30, los más cercanos). El radio de 2000 m es una estimación: el criterio de "cercano" de Sanidad Vegetal no se ha podido confirmar.
2. Cultivo de cada año (desde 2019, cuando las leguminosas ya vienen separadas) en el centroide del recinto y de cada vecino: Mapa de Cultivos y Superficies Naturales de CyL (MCSNCyL, ITACyL), WMS `https://servicios.itacyl.es/arcgis/services/MCSNCyL/MapServer/WMSServer`, `GetFeatureInfo` (ver detalles en CLAUDE.md). Los códigos se traducen con la leyenda de cada año; si falta, con el nombre que devuelve el WMS. Un código fuera de la leyenda queda como `desconocido`.
3. Para cada enfermedad: intensidad = años con cultivo hospedante / años de su ventana (ventana = rotación mínima de la ficha). Propia y media de vecinos. Umbrales **estimados** (no vienen de ninguna fuente): `precaucion` desde 0,2 y `evitar` desde 0,5. Las enfermedades sin consejo de rotación en su ficha (roya parda, oídio, fusariosis de espiga) no pasan de `precaucion`; las de semilla no se deducen del vecindario.
4. Cada cultivo candidato (trigo, cebada, avena, centeno, guisante, lenteja, garbanzo, yeros, veza, colza, girasol) recibe `evitar`, `precaucion` o `sin_senal`, con los motivos y la ficha de origen. `sin_senal` quiere decir que el vecindario no da señal, no que sea seguro.

**Resultado en el recinto de prueba (47-136-0-0-2-12-2, probado con radio de 1500 m; el valor por defecto es 2000 m, 30 vecinos, ~40 s, 0 errores):** cereales `evitar` (el propio recinto y los vecinos llevan cereal casi todos los años: pie negro, roya parda, oídio, fusariosis); guisante, lenteja, garbanzo, yeros, veza, colza y girasol `sin_senal` (la verticilosis y la roya de leguminosas quedan por debajo de 0,2).

**Limitaciones:**
- El cultivo se lee en el centroide del recinto, a 10 m de resolución: un píxel de camino o de lindero da el cultivo equivocado. Mejora posible: varios puntos por recinto y voto mayoritario.
- Antes de 2019 las leguminosas de grano van en clases genéricas y el MCSNCyL no distingue lentejas, garbanzos y yeros.
- No lee los avisos de `plagas.itacyl.es/alertas` (sin API ni RSS que conste) ni usa clima de POWER todavía.
- Precisión del mapa de cultivos (94 % en 2021) solo según prensa; licencia no indicada en la web.
- Las fichas de roya amarilla, septoria, rincosporiosis, helmintosporiosis, rabia/ascochyta y mildiu de leguminosas solo traían el patógeno en la web (datos en PDF): no están en el catálogo. Faltan ascochyta y las enfermedades menores.
- Los números de las fichas se extrajeron con un resumen automático: revisarlos antes de citarlos.
- Tests: `tests/test_vecinos.py` (sin red; `RUN_LIVE=1` activa una prueba contra el WMS real).

## Pendiente de verificar

- Límite de fechas por petición del servicio MODIS del ORNL (los rangos de 3 y 12 fechas fallaron por tiempo).
- Fuente y valores de los umbrales de cada leguminosa (guisante, lenteja, garbanzo, yeros, veza-avena): se necesitan solo cuando se pase a procesar.
