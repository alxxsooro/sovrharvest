// Configuración de la interfaz.
// API_URL = dirección del servidor (uvicorn main:app, desde la raíz del repo).
// Si la web la sirve el propio servidor (http://localhost:8000/), usa esa misma dirección.
// Abierta como archivo suelto, apunta a http://localhost:8000.
// Vacío = sin API: usa los datos de ejemplo de ../contrato/ (solo dos parcelas inventadas).
window.CONFIG = {
  API_URL: location.protocol.startsWith("http") ? location.origin : "http://localhost:8000",
  NOMBRE_APP: "SovrHarvest",
  CAMPANA_INICIAL: 2026, // primera campaña del plan: 2026-27
  GEOCODER: "https://nominatim.openstreetmap.org" // buscador de direcciones (OpenStreetMap, gratis, máx. 1 búsqueda por segundo)
};
