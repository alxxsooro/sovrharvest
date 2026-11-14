# SovrHarvest · Recogida de datos

**Alcance:** solo recogida. Sin motor, ranking ni economía. Una consulta por recinto, en vivo, para toda Castilla y León.

**Nota:** los endpoints y nombres de producto marcados como "por verificar" no se han podido probar; hay que comprobarlos con una llamada de prueba antes de construir nada encima.

## Entrada común

Por cada recinto: referencia SIGPAC, polígono (GeoJSON), centroide (lat, lon). Todas las demás fuentes se consultan con el centroide, salvo MODIS si se quiere medias sobre el polígono.

## Fuentes decididas

### 1. SIGPAC (recinto)
- **Qué:** polígono, superficie, uso, pendiente media, coeficiente de regadío.
- **Cómo:** visor FEGA o descarga por provincia, exportando el recinto a GeoJSON. Existe un servicio de consulta por punto que usa el visor (por verificar: dirección exacta en la pestaña de red del navegador).
- **Condición:** solo recintos de uso tierra arable en secano. Si el coeficiente de regadío no es cero, se avisa y se descarta.

### 2. NASA POWER (temperatura del aire)
- **Qué:** Tmax y Tmin diarias a 2 m. Opcional: humedad, radiación y evapotranspiración, para el balance hídrico.
- **Endpoint:** https://power.larc.nasa.gov/api/temporal/daily/point (parámetros: T2M_MAX, T2M_MIN, community=AG, latitude, longitude, start, end, format=JSON).
- **Ventana:** 1981 hasta el año actual. Sin clave de acceso.
- **Trampa:** el valor -999 significa dato ausente.
- **Resolución:** ~50 km. Decirlo en el pitch.

### 3. NASA GPM IMERG (lluvia)
- **Qué:** precipitación diaria acumulada (mm).
- **Acceso:** GES DISC, requiere cuenta gratuita de Earthdata (por verificar: nombre exacto del producto diario Final y servicio de subconjunto por punto).
- **Ventana:** 2000 hasta el año actual. Si la descarga diaria es demasiado lenta, usar IMERG mensual para totales de otoño y primavera.
- **Resolución:** ~10 km (0,1 grados).
- **Riesgo:** es la fuente más lenta; probar con un solo año antes de comprometerse a la serie completa.

### 4. NASA MODIS (NDVI)
- **Qué:** NDVI compuesto cada 16 días, producto MOD13Q1, banda 250m_16_days_NDVI. Factor de escala 0,0001; el valor -3000 significa sin dato.
- **Acceso sencillo:** servicio REST del ORNL DAAC (https://modis.ornl.gov/rst/api/v1/MOD13Q1/subset; por verificar: formato de la respuesta y límite de fechas por petición). Alternativa: AppEEARS con cuenta de Earthdata, que es asíncrono.
- **Ventana:** 2000 hasta el año actual. Guardar el máximo de NDVI entre marzo y mayo de cada año.
- **Resolución:** 250 m. Es un índice de zona, no de parcela exacta. Decirlo en el pitch.

### 5. SoilGrids (suelo)
- **Qué:** pH (phh2o), arcilla (clay), arena (sand), carbono orgánico (soc), nitrógeno (nitrogen) a 0-5 cm y 5-15 cm.
- **Endpoint:** https://rest.isric.org/soilgrids/v2.0/properties/query (parámetros: lon, lat, property, depth, value=mean).
- **Trampas:** el pH viene multiplicado por 10 (78 = 7,8); arcilla y arena en g/kg. El servicio limita las peticiones y a veces cae.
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

### IMERG: producto identificado, descarga sin probar
- Producto diario Final: `GPM_3IMERGDF` versión 07, 0,1°, desde 1998. Un archivo por día, con nombres como `3B-DAY.MS.MRG.3IMERG.20200101-S000000-E235959.V07B.nc4`.
- Consultable sin cuenta: catálogo CMR (`https://cmr.earthdata.nasa.gov/search/granules.json?short_name=GPM_3IMERGDF&version=07&...`) y la estructura del archivo (OPeNDAP `.dds`, grilla 3600 x 1800).
- Subconjunto por punto: OPeNDAP, pidiendo una sola celda con `precipitation[0:0][lon_idx][lat_idx]` (`https://gpm1.gesdisc.eosdis.nasa.gov/opendap/GPM_L3/GPM_3IMERGDF.07/{año}/{mes}/{archivo}.nc4.ascii?...`). Redirige a login de Earthdata (HTTP 302): requiere cuenta.
- El servicio Hydrology Data Rods está discontinuado: no usarlo.
- No probada la descarga real de datos por falta de credenciales de Earthdata.

### MODIS (ORNL): formato verificado, límite de fechas sin confirmar
- Fechas disponibles: `https://modis.ornl.gov/rst/api/v1/MOD13Q1/dates?latitude=..&longitude=..` (la serie empieza el 2000-02-18).
- Subconjunto: `.../MOD13Q1/subset?latitude=..&longitude=..&band=250m_16_days_NDVI&startDate=A2020065&endDate=A2020065&kmAboveBelow=0&kmLeftRight=0`.
- Respuesta JSON: el valor está en `subset[].data` (ej. `5047` = NDVI 0,5047 con escala 0,0001); incluye `calendar_date`, `modis_date`, `units`, `scale`, `tile`.
- Muy lento: una sola fecha tarda 45-55 s. Con 3 y con 12 fechas devolvió 502 (Proxy Error) a los 60 s, así que el límite de fechas no se pudo confirmar y los rangos largos no son viables.
- Para la serie completa: pedir fecha por fecha, con reintentos y tiempo máximo alto, o usar AppEEARS (el catálogo de productos responde sin cuenta; la API de tareas exige cuenta de Earthdata).

## Pendiente de verificar

- Descarga real de datos de IMERG con cuenta de Earthdata (probar con un solo año).
- Límite de fechas por petición del servicio MODIS del ORNL (los rangos de 3 y 12 fechas fallaron por tiempo).
- Fuente y valores de los umbrales de cada leguminosa (guisante, lenteja, garbanzo, yeros, veza-avena): se necesitan solo cuando se pase a procesar.
