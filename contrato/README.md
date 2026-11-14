# Contrato de datos

Este es el formato que se pasan las tres partes de la app. Si alguien necesita cambiarlo, se habla entre los tres y se cambia aquí, en `main`.

- **A (datos)** recoge los datos de cada fuente (`datos/recogida.py`, `datos/servidor.py`). Qué entrega cada fuente: `DATOS_FUENTES.md`.
- **B (motor)** convierte esos datos en `suelo`, `clima`, `sigpac` y `vegetacion` (`motor/adaptador.py`) y rellena `rotacion_actual`, `ranking`, `descartadas`, `calendario`, `avisos` y `confianza` (`motor/engine.py`). La API es `main.py`.
- **C (interfaz)** lo lee y lo muestra (`frontend/`). Sin API, usa `ejemplo.json`.

`ejemplo.json`, `ejemplo_2.json` y `sigpac_ejemplo.json` tienen **datos inventados** solo para desarrollar. No son datos reales.

Este README está al día en estas primeras secciones. Las secciones "v2" a "v5" de más abajo son el historial de cambios.

## Endpoints (`main.py`)

```
GET /analyze?referencia=47-136-0-0-2-12-2&rotacion=trigo,cebada,trigo&riego=secano&prioridad=ganar
```

| Parámetro | Valores |
| --- | --- |
| `referencia` | Referencia SIGPAC `provincia-municipio-agregado-zona-poligono-parcela-recinto`. Con ella se usan datos reales |
| `lat`, `lon` | Solo si no hay `referencia`: devuelve los datos de ejemplo (`"origen": "ejemplo"`) |
| `rotacion` | Cultivos de las 3 últimas campañas, separados por comas: `trigo`, `trigo_duro`, `cebada`, `avena`, `centeno`, `triticale`, `girasol`, `barbecho` |
| `riego` | `secano` o `regadio` |
| `prioridad` | `ganar` (la web manda siempre esta), `riesgo` o `suelo` |
| `espera` | Segundos máximos esperando a POWER y SoilGrids (25 por defecto) |

Devuelve un JSON con la forma de `ejemplo.json`, con `"origen": "api"` y además `sigpac`, `vegetacion`, `lluvia_imerg_mensual_mm`, `pendientes` (fuentes que aún se descargan: volver a llamar) y `completo`. Si el recinto no es tierra arable o es de regadío: código 422 con los motivos.

Otros: `GET /sigpac?provincia=..&municipio=..&poligono=..&parcela=..&recinto=..` (busca el recinto y deja lanzada la descarga), `GET /sigpac/punto?lat=..&lon=..` (recinto en un punto), `GET /sigpac/ejemplo` y `GET /health`. Ver la sección v3 para la respuesta de `/sigpac`.

## Campos

| Bloque | Campo | Qué es |
| --- | --- | --- |
| `parcela` | `referencia`, `lat`, `lon`, `nombre`, `lugar`, `rotacion_actual`, `riego`, `prioridad`, `pendiente_media_pct` | Lo que ha metido el agricultor y los datos del recinto |
| `suelo` | `ph`, `arcilla_pct`, `arena_pct`, `limo_pct`, `carbono_organico_g_kg`, `nitrogeno_g_kg`, `cic_cmol_kg`, `densidad_aparente_kg_dm3`, `capacidad_campo_pct`, `punto_marchitez_pct`, `agua_util_pct`, `calizo`, `textura` | De SoilGrids (0-30 cm). `calizo` = pH > 7,5 como aproximación; `textura` según la clasificación USDA. Puede ser `null` si SoilGrids falla |
| `clima` | `anios` y una lista por indicador (`lluvia_otono_mm`, `lluvia_primavera_mm`, `dias_calor_mayo_30`, `heladas_invierno_menos8`, `heladas_tardias`), un valor por campaña en el mismo orden | De NASA POWER, campañas de octubre a julio desde 1982. Definiciones en `DATOS_FUENTES.md`. Un `null` es "sin dato ese año" |
| `clima.resumen` | Medias de la serie completa, de los últimos 15 años y desde 2000 | Para la comparación "el clima ha cambiado" |
| `economia.precio_n` | `valor_eur_kg_n`, `producto`, `fuente`, `fecha`... | Precio de mercado del nitrógeno (urea) |
| `rotacion_actual` | `cultivos`, `valor_eur_ha_3c`, `valor_por_campana[]`, `anios_buenos_40`, `anios_buenos_15` | La referencia con la que se compara. `anios_buenos_40` es la serie completa |
| `ranking[]` | `cultivo`, `nombre`, `puesto`, `rotacion`, `valor_base_eur_ha_3c`, `credito_n_kg_ha`, `anios_buenos_40`, `anios_buenos_15`, `riesgo_principal`, `motivos[]`, `datos_que_faltan[]`, `revisar_con_tecnico`, `factores` | Una entrada por leguminosa, ya ordenadas |
| `descartadas[]` | `cultivo`, `nombre`, `motivo`, `factor` | Leguminosas que no encajan con el suelo (`factor` es siempre `suelo`: no hay restricciones del agricultor) |
| `calendario` | Por cultivo: meses de `siembra`, `floracion` y `cosecha` (1 = enero) | Las 6 leguminosas y los 8 cultivos de la rotación actual |
| `confianza` | `nivel`, `texto`, `campanas`, `correlacion`, `fuente` | ¿El clima de la comarca describe bien la parcela? (ver v5) |
| `avisos[]` | Textos | Se muestran siempre |

**Cálculo del valor en la interfaz:** `valor = valor_base_eur_ha_3c + credito_n_kg_ha × economia.precio_n.valor_eur_kg_n`. El motor devuelve `valor_base_eur_ha_3c` sin el ahorro de nitrógeno.

## Campos añadidos (v2, opcionales; la interfaz funciona sin ellos)

| Campo | Quién | Qué es |
| --- | --- | --- |
| `parcela.lugar` | A | Municipio y provincia, para mostrarlo en el resultado |
| `parcela.rotacion_actual` | Interfaz | Ahora admite `trigo`, `trigo_duro`, `cebada`, `avena`, `centeno`, `triticale`, `girasol` y `barbecho` |
| `economia.precio_n` | A | Precio de **mercado** del nitrógeno: `valor_eur_kg_n`, `producto`, `precio_producto_eur_t`, `tipo`, `fuente`, `url`, `fecha`. Sustituye al slider: la interfaz ya no deja elegir el precio. A lo actualiza desde una fuente (por ejemplo, el precio mensual de la urea del Banco Mundial o el informe de Plataforma Tierra). `valor_eur_kg_n = precio_producto_eur_t / 1000 / riqueza en N` (urea: 0,46) |
| `ranking[].factores` | B | Una nota por factor para la tabla comparativa: `sequia`, `calor`, `heladas`, `suelo`, `dinero`. Cada uno: `{"nivel": "bien" \| "regular" \| "mal", "texto": "frase corta para el agricultor"}` |
| `descartadas[].factor` | B | Qué factor la descarta. Hoy siempre `suelo` (las restricciones del agricultor se quitaron en v3) |
| `clima.umbral_primavera_humeda_mm` | A o B | Por encima de este valor, la primavera se pinta como húmeda |
| `calendario` | B | Meses de siembra, floración y cosecha también de los cereales y cultivos de la rotación actual |

## Buscar una parcela por su referencia SIGPAC (v3)

La web entra con la referencia SIGPAC de la parcela (provincia, municipio, agregado, zona, polígono, parcela y recinto). El navegador **no puede** consultar el SIGPAC directamente, porque sus servicios bloquean llamadas desde otras webs (CORS). Por eso esta consulta la hace el backend (A) y la web solo llama a la API:

```
GET /sigpac?provincia=47&municipio=86&agregado=0&zona=0&poligono=12&parcela=34&recinto=1
```

Devuelve una entrada como las de `sigpac_ejemplo.json` → `parcelas[]`:

| Campo | Qué es |
| --- | --- |
| `referencia` | Los 7 números de la referencia |
| `lugar`, `provincia_nombre` | Municipio y provincia en texto |
| `centro` | `{lat, lon}` del recinto: es lo que luego se manda a `/analyze` |
| `superficie_ha`, `uso_sigpac`, `uso_texto` | Datos del recinto |
| `regadio` | `true` si el coeficiente de regadío es mayor que 0 (la web lo usa para rellenar "¿tiene riego?") |
| `geometria` | El contorno del recinto en GeoJSON (WGS84), para dibujarlo en el mapa |

Si no existe: código 404 con `{"error": "No existe esa parcela en el SIGPAC"}`.

**De dónde sacarlo (A):** la API OGC del FEGA (`https://sigpac-hubcloud.es/ogcapi`) o la descarga ATOM por municipio (`https://www.fega.gob.es/orig/`). Comprobad primero que responde y qué filtros admite.

**Cambio en `/analyze`:** la web ya no pregunta por comprador, ganadero ni maquinaria; no envía `comprador`, `ganado` ni `maquinaria`. El motor (B) no debería descartar cultivos por esas restricciones si no llegan.

`sigpac_ejemplo.json` y `ejemplo_2.json` son **datos inventados** para probar la entrada y la comparación de parcelas.

## Años de cada dato (v4)

- **Lluvia** (`lluvia_primavera_mm`, `lluvia_otono_mm`): 40 años, uno por cada valor de `clima.anios`.
- **Calor y heladas** (`dias_calor_mayo_30`, `heladas_invierno_menos8`, `heladas_tardias`): **solo desde 2000**. Se mantiene el mismo eje `clima.anios`, y los años anteriores a 2000 van como `null`. El motor (B) tiene que saltarse los `null` al contar años buenos y malos.
- **Cómo está hoy:** el motor acepta los `null`, pero el adaptador calcula calor y heladas desde 1982 con NASA POWER, como dice `DATOS_FUENTES.md`, así que con datos reales no llegan `null`. Solo `ejemplo.json` los tiene.
- `clima.resumen.dias_calor_mayo_media_desde_2000` sustituye a la media de 40 años para el calor.

## Prioridad (v4)

La web ya no pregunta la prioridad: manda siempre `prioridad=ganar`. El ranking es por euros, ya descontando el riesgo de los años malos. La web marca por su cuenta "la más segura" (más años buenos recientes) y "la mejor para tu tierra" (más nitrógeno y factor `suelo` bueno).

## Campos añadidos por el motor (v5, opcionales)

| Campo | Qué es |
| --- | --- |
| `confianza` | ¿El clima de la comarca describe bien la parcela? Compara el verdor de la parcela en mayo, cuando el cereal llena el grano (NDVI medio de mayo sin imágenes nubladas, **NASA MODIS**), con la lluvia de primavera (**NASA POWER**), campaña a campaña. El adaptador calcula `vegetacion.campanas[].media_ndvi_mayo` a partir de la serie de NDVI. `{"nivel": "alta" \| "media" \| "baja" \| "sin_dato", "texto": "frase para el agricultor", "campanas": 10, "correlacion": 0.62, "fuente": "..."}`. Sale `sin_dato` mientras MODIS se descarga o si hay menos de 5 campañas |
| `parcela.pendiente_media_pct` | Pendiente del recinto (SIGPAC). Con ≥ 10 % penaliza lenteja y garbanzo (se siegan a ras de suelo); aparece en el factor `suelo` y en `motivos` |
| `suelo.agua_util_pct` | Agua útil del suelo (SoilGrids). Ajusta el umbral de sequía de primavera: el suelo que guarda más agua aguanta mejor; aparece en `motivos` |
| `rotacion_actual.valor_por_campana` | Valor de cada campaña de la rotación del agricultor: `[{"cultivo": "trigo", "valor_eur_ha": 58.3}, ...]`. Cada cultivo (trigo, trigo duro, cebada, avena, centeno, triticale, girasol, barbecho) tiene su propio valor según rendimiento, precio de lonja y costes; las fuentes están en `CULTIVOS_ROTACION` de `motor/engine.py` |

Llamada con datos reales: `GET /analyze?referencia=47-136-0-0-2-12-2&rotacion=trigo,cebada,trigo&riego=secano`. Devuelve además `sigpac`, `vegetacion`, `lluvia_imerg_mensual_mm`, `pendientes` (fuentes que aún se descargan) y `completo`.

## Cómo se calcula el valor (v6)

Ningún campo cambia de nombre, pero **los valores en €/ha cambian de escala**: ahora son márgenes reales (rendimiento × precio − costes directos), así que `valor_base_eur_ha_3c` y `rotacion_actual.valor_eur_ha_3c` rondan 300-800 €/ha en 3 campañas en vez de 100-250.

- Cada año de la serie de clima se calcula el rendimiento de cada cultivo: el de un año normal × la respuesta a la lluvia de primavera de ese año (el guisante y la veza-avena suben y bajan mucho; la lenteja y el garbanzo, poco) × las pérdidas por los riesgos de ese año (calor, heladas, otoño seco, primavera muy húmeda) × suelo y pendiente.
- Margen de cada año = rendimiento × precio − costes directos. Se hace la media (mitad serie completa, mitad últimos 15 años).
- `valor_base_eur_ha_3c` = margen de la leguminosa + trigo + cebada (con el clima de la parcela) (margen de mercado, sin ayudas de la PAC). Sigue sin el ahorro de nitrógeno.
- El ranking se ordena por lo que ve el agricultor: `valor_base_eur_ha_3c + credito_n_kg_ha × precio_n`.
- Campos nuevos en `ranking[]`: `rendimiento_esperado_kg_ha` y `margen_campana_eur_ha`. El primer `motivo` dice el rendimiento esperado.
- Rendimientos, precios y costes, con sus fuentes, al principio de `motor/engine.py` (`LEGUMINOSAS` y `CULTIVOS_ROTACION`).

## Provincia e IGP (v7)

- `parcela.provincia` (código INE de provincia, sale de la referencia SIGPAC). El rendimiento de cada leguminosa se ajusta por su ventaja relativa en la provincia frente al trigo (Anuario MAPA 2023, campaña 2022). Si cambia mucho, aparece en `motivos` ("En Soria la veza-avena rinde más...").
- Lenteja dentro de la zona de la IGP Lenteja de La Armuña (aproximada por coordenadas): precio de la IGP (1.100 €/t, Lonja de Salamanca) y un motivo que lo explica.
- Parcelas de demo con datos reales: ver "Demo parcels" en el `README.md` principal.
