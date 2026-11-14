# Contrato de datos por fuente (A → B)

Qué datos finales entrega la recogida (A) de cada fuente, con nombre, unidad y tratamiento. Es el complemento de `README.md` (formato de la API) y se alinea con él: los bloques `parcela`, `suelo` y `clima` de la API se rellenan a partir de aquí. Referente de las fuentes y sus trampas: `datos/RECOGIDA_DE_DATOS.md`.

Estado: **propuesta v1 para revisar con B**. Lo marcado como **[por confirmar]** necesita que B diga sí o no antes de fijarlo.

## Reglas comunes

- **Entrada:** referencia SIGPAC `provincia-municipio-agregado-zona-poligono-parcela-recinto` (ej. `47-136-0-0-2-12-2`). El centroide sale del polígono SIGPAC.
- **Cada fuente entrega** `estado` (`ok` o `error`), `fuente`, `resolucion`, `fecha_consulta` (UTC, ISO 8601) y, si falla, `error`. Un fallo de una fuente no tumba las demás: B debe tratar cualquier bloque como posiblemente ausente.
- **Valores ausentes:** nunca se rellenan. Se descartan y se cuentan en `ausentes_descartados`.
- **Series:** listas `[fecha, valor]`, fechas ISO (`2020-01-31`, o `2020-01` si es mensual), con la unidad escrita.
- **Los datos en bruto** se guardan aparte (`{fuente}_bruto.json`) y B no los necesita.

## 1. SIGPAC → `parcela`

| Campo | Tipo | Unidad | Notas |
|---|---|---|---|
| `referencia_sigpac` | texto | | Misma que la entrada |
| `lat`, `lon` | número | grados | Centroide del recinto |
| `geometria` | GeoJSON Polygon | EPSG:4258 | Convertida desde WKT |
| `superficie_ha` | número | ha | Campo `superficie` de SIGPAC |
| `pendiente_media_pct` | número | % | |
| `altitud_m` | número | m | |
| `uso_sigpac` | texto | | Solo se acepta `TA` (tierra arable) |
| `coef_regadio` | número | | Solo se acepta 0 |
| `riego` | texto | | `secano` si `coef_regadio` = 0 |
| `avisos` | lista de textos | | Si el uso no es `TA` o hay regadío, el recinto se descarta y se avisa |

`parcela.lugar` (municipio y provincia en texto) **no viene de SIGPAC**: solo da códigos numéricos. Hace falta una tabla de códigos INE si se quiere mostrar. **[por confirmar]** si C lo necesita.

## 2. SoilGrids → `suelo` (0-30 cm)

Media ponderada por espesor de 0-5, 5-15 y 15-30 cm. Las unidades ya vienen convertidas.

| Campo | Unidad | Origen | Estado |
|---|---|---|---|
| `ph` | pH | `phh2o` ÷ 10 | Ya en el contrato |
| `arcilla_pct`, `arena_pct`, `limo_pct` | % | `clay`, `sand`, `silt` ÷ 10 | Ya en el contrato |
| `carbono_organico_g_kg` | g/kg | `soc` ÷ 10 | Ya en el contrato |
| `nitrogeno_g_kg` | g/kg | `nitrogen` ÷ 100 | Ya en el contrato |
| `cic_cmol_kg` | cmol(c)/kg | `cec` ÷ 10 | **Nuevo** |
| `densidad_aparente_kg_dm3` | kg/dm³ | `bdod` ÷ 100 | **Nuevo** |
| `capacidad_campo_pct` | % vol | `wv0033` ÷ 10 | **Nuevo** |
| `punto_marchitez_pct` | % vol | `wv1500` ÷ 10 | **Nuevo** |
| `agua_util_pct` | % vol | `capacidad_campo_pct` − `punto_marchitez_pct` | **Nuevo**, derivado |
| `calizo` | booleano | pH > 7,5 | Ya en el contrato (aproximación: SoilGrids no da carbonatos) |
| `textura` | texto | Clase de textura a partir de arcilla, arena y limo | Ya en el contrato. **[por confirmar]** que B usa la clasificación USDA |

Además: `fuente`, `resolucion` ("250 m, modelado"), `por_profundidad` (opcional, cada valor en sus 3 intervalos). El agricultor puede corregir los valores.

## 3. NASA POWER → `clima` (serie larga, 1981 en adelante, ~50 km)

**Series diarias** que se entregan limpias (para quien las necesite):

| Serie | Unidad |
|---|---|
| `T2M_MAX`, `T2M_MIN` | °C |
| `PRECTOTCORR` | mm/día |
| `EVPTRNS` | MJ/m²/día (÷ 2,45 para mm/día) |
| `RH2M` | % |
| `ALLSKY_SFC_SW_DWN` | MJ/m²/día (empieza en 1984 en el punto de prueba) |
| `WS2M` | m/s |
| `PS` | kPa |

**Indicadores anuales** (una lista por indicador, un valor por año, mismo orden que `anios`). Los nombres son los que ya están en el contrato; las definiciones son una propuesta **[por confirmar con B]**:

| Campo | Definición propuesta |
|---|---|
| `lluvia_otono_mm` | Suma de `PRECTOTCORR` del 1 de septiembre al 30 de noviembre |
| `lluvia_primavera_mm` | Suma de `PRECTOTCORR` del 1 de marzo al 31 de mayo |
| `dias_calor_mayo_30` | Días de mayo con `T2M_MAX` ≥ 30 °C |
| `heladas_invierno_menos8` | Días de diciembre a febrero con `T2M_MIN` ≤ −8 °C |
| `heladas_tardias` | Días de marzo y abril con `T2M_MIN` ≤ 0 °C |

**Nuevos, opcionales:**

| Campo | Definición propuesta |
|---|---|
| `evapotranspiracion_mm` | Suma de `EVPTRNS` ÷ 2,45 por campaña (1 oct a 31 jul) |
| `et0_mm` | ET0 FAO-56 Penman-Monteith por campaña (se calcula con T, humedad, radiación, viento y presión) |
| `balance_hidrico_mm` | Lluvia de la campaña − `et0_mm` |

`clima.resumen` (medias de los últimos 40 y 15 años) lo calcula A.

## 4. NASA GPM IMERG → `clima` (contraste, 2000 en adelante, ~10 km)

Solo la serie mensual, en mm/mes (ya convertida desde mm/hora):

| Campo | Tipo | Unidad |
|---|---|---|
| `lluvia_imerg_mensual_mm` | lista `[año-mes, valor]` | mm/mes |

**Decisión por confirmar con B:** propongo que los indicadores `lluvia_otono_mm` y `lluvia_primavera_mm` salgan de **POWER**, para que los 40 años sean de una sola fuente y comparables. IMERG (más fino, pero solo desde 2000) queda como contraste, y se puede usar para los últimos 15 años si B prefiere. Mezclar las dos fuentes en una misma serie introduciría saltos artificiales.

Estado de la descarga: **verificada** (24 meses en 84 s, por Harmony). Necesita un token de Earthdata en `EARTHDATA_TOKEN`; si falta, el bloque llega con `estado: error`.

## 5. NASA MODIS → `vegetacion` (bloque nuevo, 2000 en adelante, 250 m)

Índice de zona, no de la parcela exacta. Una entrada por campaña (1 oct del año anterior al 31 jul del año):

| Campo | Tipo | Unidad |
|---|---|---|
| `campana` | entero | Año en que termina |
| `ndvi_max_mar_may` | número | NDVI (0-1) |
| `pico_ndvi` | número | NDVI (0-1) |
| `fecha_pico` | fecha | ±16 días (compuestos de 16 días) |
| `fecha_arranque` | fecha | **[por confirmar]** primer compuesto con NDVI ≥ 20 % de la amplitud de la campaña |
| `integral_ndvi_dias` | número | NDVI·días, desde el arranque hasta el 31 de julio |
| `compuestos_validos` | entero | Cuántos compuestos sin hueco se usaron |

Además `ndvi` (serie completa `[fecha, valor]`) y `ausentes_descartados`.

## Entrada de la API

El contrato actual usa `lat` y `lon`. Con la referencia SIGPAC como entrada, propongo añadir `sigpac=47-136-0-0-2-12-2` y derivar de ahí `lat` y `lon`. **[por confirmar con B y C]** si `lat` y `lon` se mantienen como alternativa.

## Lo que necesito de B

1. ¿Valen las definiciones de los indicadores anuales (fechas y umbrales)?
2. ¿Los indicadores de lluvia salen de POWER, con IMERG de contraste?
3. ¿Qué campos nuevos de suelo, evapotranspiración y vegetación necesita de verdad el motor? Los que no se usen, no se calculan.
4. ¿Hace falta `parcela.lugar` y de dónde se saca?
