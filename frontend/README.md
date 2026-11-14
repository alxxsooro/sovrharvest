# Interfaz (parte C)

Web estática en HTML, CSS y JavaScript, con Leaflet para el mapa y Chart.js para el gráfico. No hace falta instalar nada.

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
| `app.js` | Mapa, llamada a la API o al ejemplo, y pintado de resultados |
| `config.js` | Dirección de la API y nombre de la app |

## Publicar (GitHub Pages)

En el repo: Settings → Pages → rama `main`, carpeta `/ (root)`. La web quedará en `https://alxxsooro.github.io/sovrharvest/frontend/`.
