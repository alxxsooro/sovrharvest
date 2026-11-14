# Interfaz (parte C)

Web estática en HTML, CSS y JavaScript, con Leaflet para el mapa. No hace falta instalar nada.

**Pantallas (menú de arriba):**

1. **Entrar**: el agricultor escribe la referencia SIGPAC de su parcela (sin contraseña). La web llama a `GET /sigpac` de la API; sin API usa `contrato/sigpac_ejemplo.json` (dos parcelas inventadas: 47-86-12-34 y 37-274-5-120).
2. **Mi parcela**: mapa de Castilla y León con su provincia resaltada y el recinto dibujado (vuela hasta él), qué ha sembrado, y el resultado: veredicto, tabla por factores, 40 primaveras, plan por campañas y su tierra.
3. **Comparar parcelas**: busca otra parcela por SIGPAC y compara las dos con la misma rotación.

La parcela se recuerda en el navegador (`localStorage`) hasta pulsar "Cambiar de parcela". `castilla-y-leon.geojson` son los límites de provincias, sacados de es-atlas (licencia MIT). La capa "Límites de parcelas (SIGPAC)" del mapa es el WMS del FEGA (`wms.mapa.gob.es/sigpac/wms`, capa `recinto`) y solo se ve al acercarse mucho.

**Precio del abono:** no lo elige el usuario. Sale de `economia.precio_n` del contrato, con su fuente y fecha.

## Cómo verla en tu ordenador

Desde la **raíz del repo** (no desde `frontend/`), porque la web lee `../contrato/ejemplo.json`:

```bash
python3 -m http.server 8000
```

Abre http://localhost:8000/frontend/

Si abres `index.html` con doble clic no funciona: el navegador bloquea la lectura del JSON.

## Conectar con la API de A

En `config.js`, pon la dirección de la API:

```js
API_URL: "http://localhost:8000"
```

Con `API_URL` vacío usa los datos de ejemplo y lo avisa con una banda roja.

## Archivos

| Archivo | Qué hace |
| --- | --- |
| `index.html` | Estructura: parcela y formulario, resumen de suelo y clima, ranking, calendario |
| `styles.css` | Estilos, también los de impresión (botón "Imprimir informe") |
| `app.js` | Mapa y buscador, cuestionario, llamada a la API o al ejemplo, y pintado de resultados |
| `config.js` | Dirección de la API, nombre de la app y buscador de direcciones |

## Publicar (GitHub Pages)

En el repo: Settings → Pages → rama `main`, carpeta `/ (root)`. La web quedará en `https://alxxsooro.github.io/sovrharvest/frontend/`.
