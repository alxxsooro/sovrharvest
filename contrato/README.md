# Contrato de datos

Este es el formato que se pasan las tres partes de la app. Si alguien necesita cambiarlo, se habla entre los tres y se cambia aquí, en `main`.

- **A (datos/backend)** rellena `parcela`, `suelo` y `clima`, y sirve todo por la API.
- **B (motor)** rellena `rotacion_actual`, `ranking`, `descartadas`, `calendario` y `avisos`.
- **C (interfaz)** lo lee y lo muestra. Mientras no haya API, usa `ejemplo.json`.

`ejemplo.json` tiene **datos inventados** solo para desarrollar. No son datos reales.

## Endpoint

```
GET /analyze?lat=41.88&lon=-5.04&rotacion=trigo,cebada,trigo&riego=secano&comprador=1&ganado=0&maquinaria=1&prioridad=ganar
```

| Parámetro | Valores |
| --- | --- |
| `lat`, `lon` | Coordenadas de la parcela (grados decimales) |
| `rotacion` | Cultivos actuales separados por comas, en orden: `trigo`, `cebada` |
| `riego` | `secano` o `regadio` |
| `comprador` | `1` si tiene comprador de legumbre, `0` si no |
| `ganado` | `1` si tiene ganadero o comprador de forraje cerca, `0` si no |
| `maquinaria` | `1` si puede sembrar y cosechar leguminosa, `0` si no |
| `prioridad` | `ganar`, `riesgo` o `suelo` |

Devuelve un JSON con la misma forma que `ejemplo.json`, con `"origen": "api"`. Hay que activar CORS en FastAPI para que la web pueda llamarla.

## Campos

| Bloque | Campo | Qué es |
| --- | --- | --- |
| `parcela` | `lat`, `lon`, `nombre`, `rotacion_actual`, `riego`, `restricciones`, `prioridad` | Lo que ha metido el agricultor |
| `suelo` | `ph`, `arcilla_pct`, `arena_pct`, `limo_pct`, `carbono_organico_g_kg`, `nitrogeno_g_kg`, `calizo`, `textura` | De SoilGrids (0-30 cm). `calizo` = pH > 7,5 como aproximación |
| `clima` | `anios` y una lista por indicador, un valor por año en el mismo orden | Temperatura de NASA POWER y lluvia de NASA IMERG. Referente de datos: `datos/RECOGIDA_DE_DATOS.md` |
| `clima.resumen` | Medias de los últimos 40 y 15 años | Para la comparación "el clima ha cambiado" |
| `economia` | `precio_n_defecto_eur_kg`, `precio_n_min`, `precio_n_max` | Para el slider del precio del nitrógeno |
| `rotacion_actual` | `valor_eur_ha_3c`, `anios_buenos_40`, `anios_buenos_15` | La referencia con la que se compara |
| `ranking[]` | `cultivo`, `nombre`, `puesto`, `rotacion`, `valor_base_eur_ha_3c`, `credito_n_kg_ha`, `anios_buenos_40`, `anios_buenos_15`, `riesgo_principal`, `motivos[]`, `datos_que_faltan[]`, `revisar_con_tecnico` | Una entrada por leguminosa recomendada, ya ordenadas |
| `descartadas[]` | `cultivo`, `nombre`, `motivo` | Leguminosas que no encajan y por qué |
| `calendario` | Por cultivo: meses de `siembra`, `floracion` y `cosecha` (1 = enero) | Para dibujar la rotación |
| `avisos[]` | Textos | Se muestran siempre |

**Cálculo del valor en la interfaz:** `valor = valor_base_eur_ha_3c + credito_n_kg_ha × economia.precio_n.valor_eur_kg_n`. El motor (B) debe devolver `valor_base_eur_ha_3c` sin el ahorro de nitrógeno.

## Campos añadidos (v2, opcionales; la interfaz funciona sin ellos)

| Campo | Quién | Qué es |
| --- | --- | --- |
| `parcela.lugar` | A | Municipio y provincia, para mostrarlo en el resultado |
| `parcela.rotacion_actual` | Interfaz | Ahora admite `trigo`, `trigo_duro`, `cebada`, `avena`, `centeno`, `triticale`, `girasol` y `barbecho` |
| `economia.precio_n` | A | Precio de **mercado** del nitrógeno: `valor_eur_kg_n`, `producto`, `precio_producto_eur_t`, `tipo`, `fuente`, `url`, `fecha`. Sustituye al slider: la interfaz ya no deja elegir el precio. A lo actualiza desde una fuente (por ejemplo, el precio mensual de la urea del Banco Mundial o el informe de Plataforma Tierra). `valor_eur_kg_n = precio_producto_eur_t / 1000 / riqueza en N` (urea: 0,46) |
| `ranking[].factores` | B | Una nota por factor para la tabla comparativa: `sequia`, `calor`, `heladas`, `suelo`, `dinero`. Cada uno: `{"nivel": "bien" \| "regular" \| "mal", "texto": "frase corta para el agricultor"}` |
| `descartadas[].factor` | B | Qué factor la descarta: `suelo`, `mercado`, `heladas`, etc. |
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
- `clima.resumen.dias_calor_mayo_media_desde_2000` sustituye a la media de 40 años para el calor.

## Prioridad (v4)

La web ya no pregunta la prioridad: manda siempre `prioridad=ganar`. El ranking es por euros, ya descontando el riesgo de los años malos. La web marca por su cuenta "la más segura" (más años buenos recientes) y "la mejor para tu tierra" (más nitrógeno y factor `suelo` bueno).

## Campos añadidos por el motor (v5, opcionales)

| Campo | Qué es |
| --- | --- |
| `confianza` | ¿El clima de la comarca describe bien la parcela? Compara el verdor de la parcela en mayo, cuando el cereal llena el grano (NDVI medio de mayo sin imágenes nubladas, **NASA MODIS**), con la lluvia de primavera (**NASA POWER**), campaña a campaña. El adaptador calcula `vegetacion.campanas[].media_ndvi_mayo` a partir de la serie de NDVI. `{"nivel": "alta" \| "media" \| "baja" \| "sin_dato", "texto": "frase para el agricultor", "campanas": 10, "correlacion": 0.62, "fuente": "..."}`. Sale `sin_dato` mientras MODIS se descarga o si hay menos de 5 campañas |
| `parcela.pendiente_media_pct` | Pendiente del recinto (SIGPAC). Con ≥ 10 % penaliza lenteja y garbanzo (se siegan a ras de suelo); aparece en el factor `suelo` y en `motivos` |
| `suelo.agua_util_pct` | Agua útil del suelo (SoilGrids). Ajusta el umbral de sequía de primavera: el suelo que guarda más agua aguanta mejor; aparece en `motivos` |

Llamada con datos reales: `GET /analyze?referencia=47-136-0-0-2-12-2&rotacion=trigo,cebada,trigo&riego=secano`. Devuelve además `sigpac`, `vegetacion`, `lluvia_imerg_mensual_mm`, `pendientes` (fuentes que aún se descargan) y `completo`.
| `rotacion_actual.valor_por_campana` | Valor de cada campaña de la rotación del agricultor: `[{"cultivo": "trigo", "valor_eur_ha": 58.3}, ...]`. Cada cultivo (trigo, trigo duro, cebada, avena, centeno, triticale, girasol, barbecho) tiene su propio valor según rendimiento, precio de lonja y costes; las fuentes están en `CULTIVOS_ROTACION` de `motor/engine.py` |
