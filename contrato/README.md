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
| `clima` | `anios` y una lista por indicador, un valor por año en el mismo orden | De NASA POWER |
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
