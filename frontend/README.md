# Interfaz (parte C)

Web estática en HTML, CSS y JavaScript, con Leaflet para el mapa. No hace falta instalar nada.

**Qué hace:** buscar la parcela por dirección, pueblo o coordenadas (buscador de OpenStreetMap), o por comunidad y provincia (Castilla y León y Castilla-La Mancha), o con el GPS del móvil; ajustarla arrastrando la chincheta sobre la foto de satélite; preguntar qué se ha sembrado (trigo, cebada, avena, centeno, triticale, girasol, barbecho...); y enseñar el veredicto, la tabla comparativa por factores, las 40 primaveras, el plan campaña a campaña y el resumen de la tierra.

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
