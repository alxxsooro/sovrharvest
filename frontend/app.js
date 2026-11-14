// Rotasat · interfaz (parte C)
// Pantallas: entrar con la referencia SIGPAC → mi parcela (análisis) → comparar con otra parcela.
// Lee el contrato (../contrato/README.md) desde la API de A/B o desde los datos de ejemplo.

const CFG = Object.assign({ API_URL: "", NOMBRE_APP: "Rotasat", CAMPANA_INICIAL: 2026 }, window.CONFIG || {});

const PROVINCIAS = { 5: "Ávila", 9: "Burgos", 24: "León", 34: "Palencia", 37: "Salamanca", 40: "Segovia", 42: "Soria", 47: "Valladolid", 49: "Zamora" };

const CULTIVOS = [["trigo", "Trigo blando"], ["trigo_duro", "Trigo duro"], ["cebada", "Cebada"], ["avena", "Avena"], ["centeno", "Centeno"], ["triticale", "Triticale"], ["girasol", "Girasol"], ["barbecho", "Barbecho (descanso)"]];
const NOMBRES = Object.fromEntries([...CULTIVOS, ["guisante", "Guisante"], ["lenteja", "Lenteja"], ["garbanzo", "Garbanzo"], ["yeros", "Yeros"], ["veza_avena", "Veza-avena"], ["altramuz", "Altramuz"], ["habas", "Habas"]]);
const LEGUMINOSAS = ["guisante", "lenteja", "garbanzo", "yeros", "veza_avena", "altramuz", "habas"];

const FACTORES = [
  { id: "sequia", nombre: "Si la primavera es seca", ico: "i-gota" },
  { id: "calor", nombre: "Si hace calor al florecer", ico: "i-sol" },
  { id: "heladas", nombre: "Si hiela", ico: "i-hielo" },
  { id: "suelo", nombre: "Con tu tierra", ico: "i-suelo" },
  { id: "dinero", nombre: "Dinero que deja", ico: "i-euro" }
];
const NIVELES = { bien: { ico: "i-ok", palabra: "Bien" }, regular: { ico: "i-medio", palabra: "Regular" }, mal: { ico: "i-mal", palabra: "Mal" } };

const MESES = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const MES = { 1: "ene", 2: "feb", 3: "mar", 4: "abr", 5: "may", 6: "jun", 7: "jul", 8: "ago", 9: "sep", 10: "oct", 11: "nov", 12: "dic" };

const TIPS = {
  ph: "Mide si la tierra es ácida (menos de 6,5), neutra o caliza (más de 7,5). Cada legumbre aguanta un rango distinto.",
  n: "Las legumbres sacan nitrógeno del aire y dejan parte en la tierra. Es abono que no tendrás que comprar para el cereal del año siguiente.",
  flor: "Cuando la planta florece es cuando más daño le hacen el calor y la sequía: se caen las flores y no cuaja el grano.",
  rastrojo: "Lo que queda en la parcela entre la cosecha y la siguiente siembra. En secano no hay agua para otro cultivo en verano.",
  seca: "Primavera (marzo a mayo) con menos lluvia de la que necesita el cultivo para dar una buena cosecha.",
  mo: "La materia orgánica es lo que hace la tierra más esponjosa y fértil. Las legumbres ayudan a subirla."
};

const estado = { parcela: null, lugar: "", datos: null, seleccion: null, plan: null, mapas: {}, capas: {} };
const SIN_MOVIMIENTO = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- utilidades ----------
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = (n) => `${Math.round(n).toLocaleString("es-ES")} €`;
const num = (n, d = 1) => Number(n).toLocaleString("es-ES", { maximumFractionDigits: d });
const nombre = (c) => NOMBRES[c] || (c.charAt(0).toUpperCase() + c.slice(1).replace("_", " "));
const ico = (id, cls = "ico") => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
const tip = (clave) => `<button type="button" class="que-es" aria-label="¿Qué es esto?" data-texto="${esc(TIPS[clave])}">?</button>`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const refTexto = (r) => [r.provincia, r.municipio, r.agregado, r.zona, r.poligono, r.parcela, r.recinto].join(" · ");

// ---------- sesión (sin contraseña: solo la referencia SIGPAC) ----------
function guardarParcela(p) { estado.parcela = p; try { localStorage.setItem("rotasat.parcela", JSON.stringify(p)); } catch { /* sin almacenamiento */ } }
function leerParcela() { try { return JSON.parse(localStorage.getItem("rotasat.parcela") || "null"); } catch { return null; } }
function salir() {
  estado.parcela = null; estado.datos = null;
  try { localStorage.removeItem("rotasat.parcela"); } catch { /* nada */ }
  $("#resultados").hidden = true; $("#resultado-comparar").hidden = true;
  location.hash = "#/entrar";
}

// ---------- SIGPAC ----------
function construirFormSigpac(form, texto) {
  const p = form.dataset.prefijo;
  form.innerHTML = `
    <div class="campo campo--ancho"><label for="${p}-provincia">Provincia</label>
      <select id="${p}-provincia" name="provincia" required><option value="">Elige la provincia</option>${Object.entries(PROVINCIAS).map(([c, n]) => `<option value="${c}">${String(c).padStart(2, "0")} · ${esc(n)}</option>`).join("")}</select></div>
    <div class="campo"><label for="${p}-municipio">Municipio</label><input id="${p}-municipio" name="municipio" inputmode="numeric" pattern="[0-9]*" required></div>
    <div class="campo"><label for="${p}-poligono">Polígono</label><input id="${p}-poligono" name="poligono" inputmode="numeric" pattern="[0-9]*" required></div>
    <div class="campo"><label for="${p}-parcela">Parcela</label><input id="${p}-parcela" name="parcela" inputmode="numeric" pattern="[0-9]*" required></div>
    <details><summary>Agregado, zona y recinto (si los sabes)</summary><div class="extra">
      <div class="campo"><label for="${p}-agregado">Agregado</label><input id="${p}-agregado" name="agregado" inputmode="numeric" value="0"></div>
      <div class="campo"><label for="${p}-zona">Zona</label><input id="${p}-zona" name="zona" inputmode="numeric" value="0"></div>
      <div class="campo"><label for="${p}-recinto">Recinto</label><input id="${p}-recinto" name="recinto" inputmode="numeric" value="1"></div>
    </div></details>
    <p class="ayuda-ref">Ejemplo: provincia 47, municipio 86, polígono 12, parcela 34.</p>
    <button type="submit" class="btn btn--principal">${esc(texto)}</button>`;
}

function leerFormSigpac(form) {
  const v = (n) => form.elements[n].value.trim();
  const faltan = ["provincia", "municipio", "poligono", "parcela"].filter((n) => !/^\d+$/.test(v(n)));
  const etiquetas = { provincia: "provincia", municipio: "municipio", poligono: "polígono", parcela: "parcela" };
  if (faltan.length) throw new Error(`Rellena con números: ${faltan.map((x) => etiquetas[x]).join(", ")}.`);
  const n = (x, def) => (/^\d+$/.test(v(x)) ? Number(v(x)) : def);
  return { provincia: n("provincia"), municipio: n("municipio"), agregado: n("agregado", 0), zona: n("zona", 0), poligono: n("poligono"), parcela: n("parcela"), recinto: n("recinto", 1) };
}

async function buscarSigpac(ref) {
  if (CFG.API_URL) {
    const r = await fetch(`${CFG.API_URL.replace(/\/$/, "")}/sigpac?${new URLSearchParams(ref)}`);
    if (r.status === 404) throw new Error("No existe esa parcela en el SIGPAC. Revisa los números.");
    if (!r.ok) throw new Error(`el servidor respondió ${r.status}`);
    return r.json();
  }
  const r = await fetch("../contrato/sigpac_ejemplo.json");
  const j = await r.json();
  const p = j.parcelas.find((x) => ["provincia", "municipio", "poligono", "parcela"].every((k) => x.referencia[k] === ref[k]));
  if (!p) throw new Error("Todavía no podemos buscar parcelas reales: falta conectar la API. Mientras tanto solo funcionan las dos parcelas de ejemplo (inventadas): 47 · 86 · polígono 12 · parcela 34 y 37 · 274 · polígono 5 · parcela 120.");
  return { ...p, origen: "ejemplo" };
}

// ---------- mapas ----------
let provinciasPromesa = null;
const cargarProvincias = () => (provinciasPromesa ||= fetch("castilla-y-leon.geojson").then((r) => r.json()));

function crearMapa(id) {
  if (estado.mapas[id]) return estado.mapas[id];
  const mapa = L.map(id, { zoomControl: false, attributionControl: true }).setView([41.75, -4.75], 7);
  const satelite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Imágenes © Esri" });
  const nombresSat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19 });
  const calles = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" });
  // Límites de parcelas SIGPAC: dos servicios oficiales por si uno no responde
  const recintosJunta = L.tileLayer.wms("https://idecyl.jcyl.es/geoserver/agricultura/wms", { layers: "spac_recinto_25", format: "image/png", transparent: true, version: "1.1.1", minZoom: 14, maxZoom: 19, attribution: "SIGPAC CyL © Junta de Castilla y León" });
  const recintosFega = L.tileLayer.wms("https://wms.mapa.gob.es/sigpac/wms", { layers: "recinto", format: "image/png", transparent: true, version: "1.1.1", minZoom: 14, maxZoom: 19, attribution: "SIGPAC © FEGA" });
  const base = L.layerGroup([satelite, nombresSat]).addTo(mapa);
  recintosJunta.addTo(mapa);
  L.control.layers({ "Satélite": base, "Mapa de carreteras": calles }, { "Parcelas SIGPAC (Junta CyL)": recintosJunta, "Parcelas SIGPAC (Ministerio)": recintosFega }, { position: "topright", collapsed: false }).addTo(mapa);
  L.control.zoom({ position: "bottomright", zoomInTitle: "Acercar", zoomOutTitle: "Alejar" }).addTo(mapa);
  estado.mapas[id] = mapa;
  return mapa;
}

async function pintarCastilla(id, codigoResaltado) {
  const mapa = crearMapa(id);
  const geo = await cargarProvincias();
  if (estado.capas[id]) estado.capas[id].remove();
  const anillos = [];
  geo.features.forEach((f) => {
    const polis = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    polis.forEach((pol) => anillos.push(pol[0].map(([x, y]) => [y, x])));
  });
  const mundo = [[85, -180], [85, 180], [-85, 180], [-85, -180]];
  const mascara = L.polygon([mundo, ...anillos], { stroke: false, fillColor: "#172219", fillOpacity: 0.55, interactive: false });
  const provincias = L.geoJSON(geo, {
    style: (f) => {
      const si = Number(f.properties.codigo) === Number(codigoResaltado);
      return { color: si ? "#c28f22" : "#f3f1e6", weight: si ? 3 : 1.2, opacity: 0.9, fillColor: "#c28f22", fillOpacity: si ? 0.12 : 0 };
    },
    onEachFeature: (f, capa) => capa.bindTooltip(f.properties.nombre, { sticky: true, direction: "top" })
  });
  estado.capas[id] = L.layerGroup([mascara, provincias]).addTo(mapa);
  return { mapa, provincias };
}

function dibujarRecinto(mapa, parcela, color, etiqueta) {
  const capa = L.geoJSON(parcela.geometria, { style: { color, weight: 3, fillColor: color, fillOpacity: 0.18 } });
  const c = parcela.centro;
  const marca = L.marker([c.lat, c.lon], { icon: L.divIcon({ className: "chincheta", html: `<span style="color:${color}">${ico("i-pin")}</span>`, iconSize: [44, 44], iconAnchor: [22, 42] }), title: etiqueta, keyboard: false });
  marca.bindTooltip(etiqueta, { permanent: true, direction: "right", offset: [14, -22], className: "recinto-etiqueta" });
  return L.layerGroup([capa, marca]).addTo(mapa);
}

// ---------- pantallas ----------
const VISTAS = { "#/entrar": "entrar", "#/mi-parcela": "parcela", "#/comparar": "comparar" };

async function enrutar() {
  let vista = VISTAS[location.hash] || (estado.parcela ? "parcela" : "entrar");
  if (!estado.parcela && vista !== "entrar") { location.hash = "#/entrar"; return; }
  document.querySelectorAll(".vista").forEach((v) => (v.hidden = v.id !== `vista-${vista}`));
  const conSesion = Boolean(estado.parcela) && vista !== "entrar";
  $("#menu").hidden = !conSesion; $("#sesion").hidden = !conSesion;
  document.querySelectorAll("#menu a").forEach((a) => (a.dataset.vista === vista ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  if (conSesion) $("#sesion-ref").textContent = `SIGPAC ${refTexto(estado.parcela.referencia)}`;
  avisoEjemplo();
  window.scrollTo(0, 0);
  if (vista === "entrar") await mostrarEntrar();
  if (vista === "parcela") await mostrarParcela();
  if (vista === "comparar") { const m = crearMapa("mapa-comparar"); setTimeout(() => m.invalidateSize(), 50); }
}

function avisoEjemplo() {
  const ej = (estado.parcela?.origen === "ejemplo") || (estado.datos?.origen === "ejemplo");
  const av = $("#aviso-ejemplo");
  av.hidden = !ej || !estado.parcela;
  av.textContent = "Estás viendo parcelas y datos de ejemplo inventados. Cuando esté conectada la API saldrán los datos reales.";
}

async function mostrarEntrar() {
  const { mapa } = await pintarCastilla("mapa-entrar", null);
  setTimeout(() => { mapa.invalidateSize(); mapa.fitBounds([[40.08, -7.08], [43.24, -1.77]]); }, 30);
}

async function entrar(ev) {
  ev.preventDefault();
  const err = $("#error-entrar"); err.hidden = true;
  const boton = ev.target.querySelector("button[type=submit]");
  try {
    const ref = leerFormSigpac(ev.target);
    boton.disabled = true; boton.textContent = "Buscando tu parcela…";
    const p = await buscarSigpac(ref);
    guardarParcela(p);
    estado.datos = null; $("#resultados").hidden = true;
    location.hash = "#/mi-parcela";
  } catch (e) {
    err.textContent = e.message; err.hidden = false;
  } finally { boton.disabled = false; boton.textContent = "Entrar"; }
}

async function mostrarParcela() {
  const p = estado.parcela;
  estado.lugar = p.lugar;
  $("#ficha-parcela").innerHTML = `
    <h1>Tu parcela</h1>
    <p class="ref">SIGPAC ${esc(refTexto(p.referencia))}</p>
    <dl>
      <dt>Dónde</dt><dd>${esc(p.lugar)}</dd>
      <dt>Superficie</dt><dd>${num(p.superficie_ha)} ha</dd>
      <dt>Uso</dt><dd>${esc(p.uso_texto || p.uso_sigpac || "")}</dd>
      <dt>Riego</dt><dd>${p.regadio ? "Regadío" : "Secano"}</dd>
    </dl>
    <div class="botones">
      <button type="button" class="btn btn--oscuro" id="btn-acercar">Ver mi parcela de cerca</button>
      <button type="button" class="btn btn--claro" id="btn-region">Ver Castilla y León</button>
    </div>`;
  document.querySelector(`#formulario input[name=riego][value=${p.regadio ? "regadio" : "secano"}]`).checked = true;
  const { mapa } = await pintarCastilla("mapa-parcela", p.referencia.provincia);
  if (estado.capas.recinto) estado.capas.recinto.remove();
  estado.capas.recinto = dibujarRecinto(mapa, p, "#b83a2c", "Tu parcela");
  const limites = L.geoJSON(p.geometria).getBounds();
  const hueco = window.innerWidth > 860 ? { paddingTopLeft: [400, 40], paddingBottomRight: [40, 40] } : { padding: [30, 30] };
  const acercar = () => mapa.flyToBounds(limites, { maxZoom: 17, duration: SIN_MOVIMIENTO ? 0 : 1.6, ...hueco });
  const region = () => mapa.flyToBounds([[40.08, -7.08], [43.24, -1.77]], { duration: SIN_MOVIMIENTO ? 0 : 1.2 });
  $("#btn-acercar").onclick = acercar; $("#btn-region").onclick = region;
  setTimeout(() => {
    mapa.invalidateSize();
    mapa.fitBounds([[40.08, -7.08], [43.24, -1.77]]);
    if (!estado.datos) setTimeout(acercar, SIN_MOVIMIENTO ? 0 : 900);
  }, 30);
}

// ---------- análisis ----------
function iniciarCampanas() {
  const fin = CFG.CAMPANA_INICIAL;
  const def = ["trigo", "cebada", "trigo"];
  $("#campanas").innerHTML = [0, 1, 2].map((i) => {
    const a = fin - 3 + i;
    return `<div class="campana"><label for="rot${i}">Campaña ${a}-${String(a + 1).slice(2)}</label>
      <select id="rot${i}" name="rot${i}">${CULTIVOS.map(([v, t]) => `<option value="${v}" ${v === def[i] ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></div>`;
  }).join("");
}

function leerRotacion() {
  const f = $("#formulario");
  return { rotacion: [f.rot0.value, f.rot1.value, f.rot2.value], riego: f.riego.value, prioridad: f.prioridad.value };
}

async function cargarAnalisis(parcela, r) {
  if (CFG.API_URL) {
    const q = new URLSearchParams({ lat: parcela.centro.lat, lon: parcela.centro.lon, rotacion: r.rotacion.join(","), riego: r.riego, prioridad: r.prioridad });
    const resp = await fetch(`${CFG.API_URL.replace(/\/$/, "")}/analyze?${q}`);
    if (!resp.ok) throw new Error(`el servidor respondió ${resp.status}`);
    return resp.json();
  }
  const resp = await fetch(`../contrato/${parcela.analisis || "ejemplo.json"}`);
  if (!resp.ok) throw new Error("no se encuentran los datos de ejemplo");
  const d = await resp.json();
  d.rotacion_actual.cultivos = r.rotacion;
  return d;
}

async function analizar(ev) {
  ev.preventDefault();
  const err = $("#error-form"); err.hidden = true;
  $("#cargando").hidden = false; $("#resultados").hidden = true;
  $("#cargando").scrollIntoView({ behavior: SIN_MOVIMIENTO ? "auto" : "smooth", block: "center" });
  try {
    const [d] = await Promise.all([cargarAnalisis(estado.parcela, leerRotacion()), esperar(900)]);
    estado.datos = d;
    pintar(d);
    avisoEjemplo();
    $("#resultados").hidden = false;
    $("#veredicto").scrollIntoView({ behavior: SIN_MOVIMIENTO ? "auto" : "smooth" });
  } catch (e) {
    err.textContent = `No hemos podido analizar la parcela: ${e.message}. Inténtalo de nuevo en un momento.`;
    err.hidden = false;
  } finally { $("#cargando").hidden = true; }
}

// ---------- comparar con otra parcela ----------
function resumen(d) {
  const c = d.clima, n = c.anios.length, corte = Math.max(0, n - 15);
  const seca = c.umbral_primavera_seca_mm ?? 120;
  const top = d.ranking?.[0];
  const dif = top ? valor(top, d) - d.rotacion_actual.valor_eur_ha_3c : 0;
  return {
    secas: Math.round((c.lluvia_primavera_mm.slice(corte).filter((v) => v < seca).length / (n - corte)) * 100),
    calor: Math.round((c.dias_calor_mayo_30.slice(corte).filter((v) => v > 3).length / (n - corte)) * 100),
    lluvia: c.resumen.lluvia_primavera_media_15,
    mejor: top && dif > 0 ? nombre(top.cultivo) : "Seguir con su rotación",
    gana: Math.max(0, dif),
    buenos: top ? top.anios_buenos_15 : null,
    tierra: `${d.suelo.calizo ? "Caliza" : d.suelo.ph < 6.5 ? "Ácida" : "Neutra"} (pH ${num(d.suelo.ph)}), ${d.suelo.textura}`
  };
}

async function comparar(ev) {
  ev.preventDefault();
  const err = $("#error-otra"); err.hidden = true;
  $("#resultado-comparar").hidden = true;
  try {
    const ref = leerFormSigpac(ev.target);
    $("#cargando-otra").hidden = false;
    const otra = await buscarSigpac(ref);
    const r = leerRotacion();
    const [da, db] = await Promise.all([cargarAnalisis(estado.parcela, r), cargarAnalisis(otra, r), esperar(700)]);
    const a = resumen(da), b = resumen(db);
    const fila = (t, va, vb, mejor) => {
      const ca = mejor === "a" ? "gana" : "", cb = mejor === "b" ? "gana" : "";
      return `<tr><th scope="row">${esc(t)}</th><td class="${ca}"><strong>${va}</strong></td><td class="${cb}"><strong>${vb}</strong></td></tr>`;
    };
    const menor = (x, y) => (x < y ? "a" : y < x ? "b" : ""), mayor = (x, y) => (x > y ? "a" : y > x ? "b" : "");
    $("#duelo").innerHTML = `
      <thead><tr><th></th><th><span class="marca-a"></span>Tu parcela<small>${esc(estado.parcela.lugar)} · ${num(estado.parcela.superficie_ha)} ha</small></th><th><span class="marca-b"></span>La otra parcela<small>${esc(otra.lugar)} · ${num(otra.superficie_ha)} ha</small></th></tr></thead>
      <tbody>
        ${fila("Mejor legumbre para meter", esc(a.mejor), esc(b.mejor), "")}
        ${fila("Lo que ganaría con ella (3 campañas)", `+${eur(a.gana)}/ha`, `+${eur(b.gana)}/ha`, mayor(a.gana, b.gana))}
        ${fila("Años buenos recientes de esa legumbre", a.buenos !== null ? `${a.buenos} de 15` : "—", b.buenos !== null ? `${b.buenos} de 15` : "—", mayor(a.buenos ?? 0, b.buenos ?? 0))}
        ${fila("Primaveras secas en los últimos 15 años", `${a.secas} %`, `${b.secas} %`, menor(a.secas, b.secas))}
        ${fila("Mayos con más de 3 días de calor fuerte", `${a.calor} %`, `${b.calor} %`, menor(a.calor, b.calor))}
        ${fila("Lluvia media de primavera (15 años)", `${num(a.lluvia, 0)} mm`, `${num(b.lluvia, 0)} mm`, mayor(a.lluvia, b.lluvia))}
        ${fila("Tipo de tierra", esc(a.tierra), esc(b.tierra), "")}
      </tbody>`;
    $("#nota-comparar").textContent = `Las dos parcelas se comparan con lo que has sembrado en la tuya: ${r.rotacion.map(nombre).join(" → ")}. "Mejor" marca la parcela que sale mejor en cada fila.` + ((da.origen === "ejemplo" || db.origen === "ejemplo") ? " Datos de ejemplo inventados." : "");
    $("#resultado-comparar").hidden = false;
    const mapa = crearMapa("mapa-comparar");
    await pintarCastilla("mapa-comparar", null);
    if (estado.capas.duelo) estado.capas.duelo.remove();
    estado.capas.duelo = L.layerGroup([dibujarRecinto(mapa, estado.parcela, "#b83a2c", "Tu parcela"), dibujarRecinto(mapa, otra, "#2f6e99", "La otra parcela")]);
    const limites = L.geoJSON(estado.parcela.geometria).getBounds().extend(L.geoJSON(otra.geometria).getBounds());
    setTimeout(() => { mapa.invalidateSize(); mapa.fitBounds(limites, { padding: [60, 60], maxZoom: 15 }); }, 30);
    $("#resultado-comparar").scrollIntoView({ behavior: SIN_MOVIMIENTO ? "auto" : "smooth" });
  } catch (e) {
    err.textContent = e.message; err.hidden = false;
  } finally { $("#cargando-otra").hidden = true; }
}

// ---------- 3. resultados ----------
const precioN = (d) => d.economia?.precio_n?.valor_eur_kg_n ?? d.economia?.precio_n_defecto_eur_kg ?? 1.2;
const valor = (l, d) => l.valor_base_eur_ha_3c + l.credito_n_kg_ha * precioN(d);

function pintar(d) {
  const av = $("#aviso-ejemplo");
  av.hidden = d.origen !== "ejemplo";
  av.textContent = d.origen === "ejemplo" ? "Estás viendo datos de ejemplo inventados. Cuando esté conectada la API, saldrán los datos reales de tu parcela." : "";
  estado.seleccion = d.ranking?.[0]?.cultivo || null;
  estado.plan = estado.seleccion;
  pintarVeredicto(d);
  pintarComparar(d);
  pintarDetalle(d);
  pintarPrimaveras(d.clima);
  pintarSelectorPlan(d);
  pintarPlan(d);
  pintarTierra(d.suelo);
  $("#avisos").innerHTML = (d.avisos || []).map((a) => `<li>${esc(a)}</li>`).join("");
}

function pintarVeredicto(d) {
  const lugar = estado.lugar || d.parcela?.lugar || "tu parcela";
  const actual = d.rotacion_actual;
  const top = d.ranking?.[0];
  const pn = d.economia?.precio_n;
  let titulo, razones = [];
  const dif = top ? valor(top, d) - actual.valor_eur_ha_3c : 0;
  if (top && dif > 0) {
    titulo = `Te conviene meter ${nombre(top.cultivo).toLowerCase()} en tu rotación`;
    razones.push(`Ganarías unos ${eur(dif)} más por hectárea en tres campañas.`);
    const buenos = (top.factores ? FACTORES.filter((f) => top.factores[f.id]?.nivel === "bien" && f.id !== "dinero").map((f) => top.factores[f.id].texto) : top.motivos);
    razones.push(...buenos.slice(0, 2));
    razones.push(`Deja unos ${top.credito_n_kg_ha} kg de nitrógeno: abono que no compras para el cereal siguiente.`);
  } else {
    titulo = "Por ahora, te conviene seguir con tu rotación";
    razones.push("Ninguna legumbre mejora lo que ganas ahora en tu parcela.", "Vuelve a mirarlo si sube el precio del abono o cambia el clima.");
  }
  const filas = [{ n: "Tu rotación actual", v: actual.valor_eur_ha_3c, c: "" }, ...(d.ranking || []).map((l, i) => ({ n: `Con ${nombre(l.cultivo).toLowerCase()}`, v: valor(l, d), c: i === 0 && dif > 0 ? "barra-eur--top" : "barra-eur--leg" }))];
  const max = Math.max(...filas.map((f) => f.v)) * 1.05;
  let eq = "";
  if (top && top.credito_n_kg_ha > 0) {
    const e = (actual.valor_eur_ha_3c - top.valor_base_eur_ha_3c) / top.credito_n_kg_ha;
    eq = e <= 0 ? ` Con ${nombre(top.cultivo).toLowerCase()} compensa aunque el abono estuviera muy barato.`
      : e < precioN(d) ? ` Dejaría de compensar si el abono bajara de ${num(e, 2)} €/kg de nitrógeno.`
      : ` Empezaría a compensar si el abono subiera de ${num(e, 2)} €/kg de nitrógeno.`;
  }
  $("#veredicto").innerHTML = `
    <div>
      <p class="veredicto__lugar">${ico("i-pin")} ${esc(lugar)}</p>
      <h2 id="t-veredicto">${esc(titulo)}</h2>
      <ul class="veredicto__razones">${razones.map((r) => `<li>${ico("i-ok")}<span>${esc(r)}</span></li>`).join("")}</ul>
    </div>
    <div class="dinero">
      <h3>Lo que ganarías en 3 campañas</h3>
      <p class="sub">Euros por hectárea, sumando el abono que ahorras</p>
      ${filas.map((f) => `<div class="barra-eur ${f.c}"><span>${esc(f.n)}</span><div class="barra-eur__pista"><div class="barra-eur__relleno" style="width:${(f.v / max) * 100}%"></div></div><strong>${eur(f.v)}</strong></div>`).join("")}
      <p class="precio-n">Abono nitrogenado a <strong>${num(precioN(d), 2)} €/kg de nitrógeno</strong>${pn ? ` (${esc(pn.producto)} a ${num(pn.precio_producto_eur_t, 0)} €/t, ${esc(pn.tipo.charAt(0).toLowerCase() + pn.tipo.slice(1))}). Fuente: ${pn.url ? `<a href="${esc(pn.url)}" target="_blank" rel="noopener">${esc(pn.fuente)}</a>` : esc(pn.fuente)}.` : "."}${esc(eq)}</p>
      <details class="como-calculamos"><summary>¿Cómo lo calculamos?</summary><ol>
        <li>Primero quitamos las legumbres que no aguantan tu tierra (pH, cal, encharcamiento).</li>
        <li>Con 40 años de clima de NASA contamos los años en que cada una habría ido mal por sequía, calor o heladas. Los últimos 15 años cuentan la mitad, para reflejar el clima de ahora.</li>
        <li>Calculamos los euros de 3 campañas: cosecha × precio − costes + el abono que ahorra el cereal siguiente + la ayuda de la PAC por rotar.</li>
        <li>Ordenamos según lo que te importa: ganar más (euros), arriesgar menos (pesan más los años buenos) o cuidar tu tierra (pesa la materia orgánica).</li>
      </ol></details>
    </div>`;
}

function celda(f, l) {
  const fa = l.factores?.[f.id];
  if (!fa) return `<td data-col="${esc(l.cultivo)}"><div class="nivel nivel--nd">Sin dato</div></td>`;
  const n = NIVELES[fa.nivel] || NIVELES.regular;
  return `<td data-col="${esc(l.cultivo)}"><div class="nivel nivel--${esc(fa.nivel)}">${ico(n.ico)}<span><b>${n.palabra}</b>${esc(fa.texto)}</span></div></td>`;
}

function pintarComparar(d) {
  const ranking = d.ranking || [], desc = d.descartadas || [];
  const actual = d.rotacion_actual.valor_eur_ha_3c;
  const cab = ranking.map((l) => {
    const dif = valor(l, d) - actual;
    return `<th scope="col"><button type="button" class="col-leg" data-col="${esc(l.cultivo)}" aria-pressed="${l.cultivo === estado.seleccion}">
      <span class="puesto">${l.puesto}.ª opción</span><strong>${esc(nombre(l.cultivo))}</strong><small class="${dif >= 0 ? "positivo" : "negativo"}">${dif >= 0 ? "+" : "−"}${eur(Math.abs(dif))}/ha</small></button></th>`;
  }).join("") + desc.map((x) => `<th scope="col"><div class="col-leg col-leg--descartada"><span class="puesto puesto--no">No apta</span><strong>${esc(x.nombre)}</strong><small>Descartada</small></div></th>`).join("");
  const filas = FACTORES.map((f) => `<tr><th scope="row" class="fila-factor">${ico(f.ico)}${esc(f.nombre)}</th>${ranking.map((l) => celda(f, l)).join("")}${desc.map((x) => {
    const toca = x.factor === f.id || (x.factor === "mercado" && f.id === "dinero");
    return `<td>${toca ? `<div class="nivel nivel--mal">${ico("i-mal")}<span><b>No apta</b>${esc(x.motivo)}</span></div>` : `<div class="nivel nivel--nd">—</div>`}</td>`;
  }).join("")}</tr>`).join("");
  $("#comparar").innerHTML = `<thead><tr><td></td>${cab}</tr></thead><tbody>${filas}</tbody>`;
  $("#comparar").querySelectorAll("button.col-leg").forEach((b) => b.addEventListener("click", () => {
    estado.seleccion = b.dataset.col;
    $("#comparar").querySelectorAll("button.col-leg").forEach((x) => x.setAttribute("aria-pressed", x === b));
    marcarColumna(); pintarDetalle(d);
  }));
  marcarColumna();
}

function marcarColumna() {
  document.querySelectorAll("#comparar td[data-col]").forEach((td) => td.classList.toggle("col-activa", td.dataset.col === estado.seleccion));
}

function pintarDetalle(d) {
  const l = (d.ranking || []).find((x) => x.cultivo === estado.seleccion);
  if (!l) { $("#detalle").innerHTML = ""; return; }
  const dif = valor(l, d) - d.rotacion_actual.valor_eur_ha_3c;
  $("#detalle").innerHTML = `
    <div>
      <h3>${esc(nombre(l.cultivo))}: por qué ${l.puesto === 1 ? "es la mejor opción" : `es la ${l.puesto}.ª opción`}</h3>
      <p class="detalle__rot">Tu plan sería: ${esc(l.rotacion.map(nombre).join(" → "))}</p>
      <div class="cifras-leg">
        <div><strong class="${dif >= 0 ? "positivo" : "negativo"}">${dif >= 0 ? "+" : "−"}${eur(Math.abs(dif))}</strong>por ha frente a lo de ahora</div>
        <div><strong>${l.anios_buenos_15} de 15</strong>años buenos recientes</div>
        <div><strong>${l.credito_n_kg_ha} kg</strong>de nitrógeno que deja ${tip("n")}</div>
      </div>
      <ul class="historia">${l.motivos.map((m) => `<li>${ico("i-brote")}<span>${esc(m)}</span></li>`).join("")}</ul>
    </div>
    <div class="ficha">
      <div class="ficha__item ficha__item--riesgo"><b>Lo que puede salir mal</b>${esc(l.riesgo_principal)}</div>
      <div class="ficha__item ficha__item--falta"><b>Lo que aún no sabemos</b><ul>${l.datos_que_faltan.map((m) => `<li>${esc(m)}</li>`).join("")}</ul></div>
      <div class="ficha__item ficha__item--tecnico"><b>Pregúntale a tu técnico</b>${esc(l.revisar_con_tecnico)}</div>
    </div>`;
}

function pintarPrimaveras(c) {
  const n = c.anios.length, corte = Math.max(0, n - 15);
  const seca = c.umbral_primavera_seca_mm ?? 120, humeda = c.umbral_primavera_humeda_mm ?? 180;
  const catLluvia = (v) => (v < seca ? "seca" : v > humeda ? "humeda" : "normal");
  const catCalor = (v) => (v === 0 ? "calor0" : v <= 3 ? "calor1" : "calor2");
  const tira = (vals, cat, txt) => `<div class="tira">${vals.map((v, i) => `<button type="button" class="anio anio--${cat(v)}" data-globo="${esc(`${c.anios[i]}: ${txt(v)}`)}" aria-label="${esc(`${c.anios[i]}: ${txt(v)}`)}"></button>`).join("")}</div>`;
  const etiquetas = `<div class="tira-anios">${c.anios.filter((_, i) => i % 5 === 0).map((a) => `<span>${a}</span>`).join("")}</div>
    <div class="marco-15" style="grid-template-columns:${corte}fr 15fr"><span>Antes</span><span>Últimos 15 años</span></div>`;
  const cuenta = (vals, fn, desde, hasta) => vals.slice(desde, hasta).filter(fn).length;
  const lp = c.lluvia_primavera_mm, dc = c.dias_calor_mayo_30;
  const secasAntes = cuenta(lp, (v) => v < seca, 0, corte), secasAhora = cuenta(lp, (v) => v < seca, corte, n);
  const calorAntes = cuenta(dc, (v) => v > 3, 0, corte), calorAhora = cuenta(dc, (v) => v > 3, corte, n);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  $("#primaveras").innerHTML = `
    <div class="tira-bloque">
      <div class="tira-titulo"><h3>${ico("i-gota")} Lluvia de marzo a mayo ${tip("seca")}</h3></div>
      ${tira(lp, catLluvia, (v) => `${num(v, 0)} mm de lluvia en primavera`)}${etiquetas}
      <div class="leyenda-tira"><span><i style="background:var(--amapola)"></i>Seca (menos de ${seca} mm)</span><span><i style="background:#a7c49a"></i>Normal</span><span><i style="background:var(--cielo)"></i>Húmeda (más de ${humeda} mm)</span></div>
    </div>
    <div class="tira-bloque">
      <div class="tira-titulo"><h3>${ico("i-sol")} Días de más de 30 °C en mayo ${tip("flor")}</h3></div>
      ${tira(dc, catCalor, (v) => `${v} días de más de 30 °C en mayo`)}${etiquetas}
      <div class="leyenda-tira"><span><i style="background:var(--rastrojo)"></i>Ninguno</span><span><i style="background:#e3b85c"></i>De 1 a 3 días</span><span><i style="background:var(--amapola)"></i>Más de 3 días</span></div>
    </div>
    <div class="conclusion">
      <div><strong>${pct(secasAhora, n - corte)} %</strong>de las primaveras de los últimos 15 años fueron secas. Antes, el ${pct(secasAntes, corte)} %.</div>
      <div><strong>${pct(calorAhora, n - corte)} %</strong>de los mayos recientes tuvieron más de 3 días de calor fuerte. Antes, el ${pct(calorAntes, corte)} %.</div>
      <div><strong>${num(c.resumen.lluvia_primavera_media_15, 0)} mm</strong>de lluvia media en primavera ahora, frente a ${num(c.resumen.lluvia_primavera_media_40, 0)} mm de media en 40 años.</div>
    </div>
    <p class="nota">Fuente: ${esc(c.fuente)}. El clima es el de tu comarca (unos 50 km a la redonda).</p>`;
}

function pintarSelectorPlan(d) {
  const ops = [{ id: "__actual", t: "Lo que siembras ahora" }, ...(d.ranking || []).map((l) => ({ id: l.cultivo, t: `Con ${nombre(l.cultivo).toLowerCase()}` }))];
  const s = $("#selector-plan");
  s.innerHTML = ops.map((o) => `<button type="button" role="tab" data-id="${esc(o.id)}" aria-selected="${o.id === estado.plan}">${esc(o.t)}</button>`).join("");
  s.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    estado.plan = b.dataset.id;
    s.querySelectorAll("button").forEach((x) => x.setAttribute("aria-selected", x === b));
    pintarPlan(d);
  }));
}

function tramos(cultivo, cal) {
  const info = cal[cultivo];
  const esLeg = LEGUMINOSAS.includes(cultivo);
  if (cultivo === "barbecho") return [{ tipo: "barbecho", desde: 0, n: 12, txt: "Barbecho: la tierra descansa" }];
  if (!info || !info.siembra?.length) return [{ tipo: "rastrojo", desde: 0, n: 12, txt: "Sin datos de calendario" }];
  const pos = (m) => MESES.indexOf(m);
  const ini = Math.min(...info.siembra.map(pos)), fin = Math.max(...info.cosecha.map(pos));
  const flor = info.floracion.map(pos), cos = info.cosecha.map(pos);
  const estadoMes = (i) => (i < ini || i > fin ? "rastrojo" : flor.includes(i) ? "flor" : cos.includes(i) ? "cosecha" : "cultivo");
  const out = [];
  for (let i = 0; i < 12; i++) {
    const e = estadoMes(i);
    const ult = out[out.length - 1];
    if (ult && ult.e === e) ult.n++; else out.push({ e, desde: i, n: 1 });
  }
  const color = esLeg ? "leguminosa" : "cereal";
  return out.map((t) => {
    if (t.e === "rastrojo") return { tipo: "rastrojo", ...t, txt: t.n >= 2 ? "rastrojo" : "", ic: "" };
    if (t.e === "flor") return { tipo: "flor", ...t, txt: "flor", ic: "i-flor" };
    if (t.e === "cosecha") return { tipo: color, ...t, txt: "cosecha", ic: "i-hoz" };
    return { tipo: color, ...t, txt: nombre(cultivo), ic: "i-brote" };
  });
}

function pintarPlan(d) {
  const cal = d.calendario || {};
  let cultivos, leg = null;
  if (estado.plan === "__actual" || !estado.plan) cultivos = d.rotacion_actual.cultivos;
  else { leg = d.ranking.find((l) => l.cultivo === estado.plan); cultivos = leg.rotacion; }
  const hoy = new Date();
  const meses = `<div class="meses"><span></span>${MESES.map((m) => `<span>${MES[m]}</span>`).join("")}</div>`;
  const filas = cultivos.map((c, i) => {
    const anio = CFG.CAMPANA_INICIAL + i;
    let enlace = `<div class="campania"><div></div><div class="enlace-n enlace-n--vacio"></div></div>`;
    if (i > 0 && LEGUMINOSAS.includes(cultivos[i - 1])) {
      enlace = `<div class="campania"><div></div><div class="enlace-n">↓ La ${esc(nombre(cultivos[i - 1]).toLowerCase())} deja unos ${leg?.credito_n_kg_ha ?? "30-50"} kg de nitrógeno: el ${esc(nombre(c).toLowerCase())} necesita menos abono ${tip("n")}</div></div>`;
    } else if (i > 1 && LEGUMINOSAS.includes(cultivos[i - 2])) {
      enlace = `<div class="campania"><div></div><div class="enlace-n">↓ Todavía nota el efecto de la ${esc(nombre(cultivos[i - 2]).toLowerCase())}</div></div>`;
    }
    // marca de "hoy" si cae dentro de esta campaña (octubre de anio a septiembre de anio+1)
    let marca = "";
    const m = hoy.getMonth() + 1, a = hoy.getFullYear();
    const dentro = (a === anio && m >= 10) || (a === anio + 1 && m <= 9);
    if (dentro) {
      const p = (MESES.indexOf(m) + (hoy.getDate() - 1) / 30) / 12 * 100;
      marca = `<span class="hoy" style="left:${p}%"></span>`;
    }
    const franja = tramos(c, cal).map((t) => `<div class="tramo tramo--${t.tipo}" style="grid-column:${t.desde + 1} / span ${t.n}" title="${esc(nombre(c))}">${t.ic ? ico(t.ic) : ""}${t.n >= 2 || t.tipo !== "rastrojo" ? esc(t.txt) : ""}</div>`).join("");
    return `${i > 0 ? enlace : ""}<div class="campania"><div class="campania__nombre"><strong>${esc(nombre(c))}</strong><span>Campaña ${anio}-${String(anio + 1).slice(2)}</span></div><div class="franja-marco"><div class="franja">${franja}</div>${marca}</div></div>`;
  }).join("");
  $("#plan").innerHTML = `<div class="meses-y-filas">${meses}${filas}</div>
    <div class="leyenda-plan"><span><i style="background:var(--veza)"></i>Legumbre</span><span><i style="background:var(--trigo)"></i>Cereal u otro cultivo</span><span><i style="background:var(--amapola)"></i>Floración: el momento delicado ${tip("flor")}</span><span><i style="background:var(--rastrojo)"></i>Rastrojo ${tip("rastrojo")}</span></div>`;
  $("#plan-nota").textContent = (cal.nota || "").replace(/\s*\(1 = enero\)/, "") + ". La línea negra marca el día de hoy.";
}

function pintarTierra(s) {
  const tipo = s.calizo ? "Caliza" : s.ph < 6.5 ? "Ácida" : "Neutra";
  const mo = s.carbono_organico_g_kg < 10 ? "Baja" : s.carbono_organico_g_kg < 20 ? "Media" : "Alta";
  $("#tierra").innerHTML = `
    <div class="dato-tierra"><span>Tipo de tierra ${tip("ph")}</span><strong>${tipo} (pH ${num(s.ph)})</strong></div>
    <div class="dato-tierra"><span>Textura</span><strong>${esc(s.textura.charAt(0).toUpperCase() + s.textura.slice(1))}</strong></div>
    <div class="dato-tierra"><span>Materia orgánica ${tip("mo")}</span><strong>${mo} (${num(s.carbono_organico_g_kg)} g/kg de carbono)</strong></div>
    <div class="dato-tierra"><span>Fósforo y potasio</span><strong>Hace falta un análisis de tierra</strong></div>`;
}

// ---------- globos de ayuda ----------
function iniciarAyudas() {
  const globo = document.createElement("div");
  globo.className = "globo"; globo.hidden = true; document.body.appendChild(globo);
  document.addEventListener("pointerover", (e) => {
    const t = e.target.closest("[data-globo]");
    if (!t) { globo.hidden = true; return; }
    const r = t.getBoundingClientRect();
    globo.textContent = t.dataset.globo; globo.hidden = false;
    globo.style.left = `${r.left + r.width / 2}px`; globo.style.top = `${r.top}px`;
  });
  document.addEventListener("click", (e) => {
    const q = e.target.closest(".que-es");
    document.querySelectorAll('.que-es[data-abierto="true"]').forEach((x) => { if (x !== q) x.dataset.abierto = "false"; });
    if (q) q.dataset.abierto = q.dataset.abierto === "true" ? "false" : "true";
  });
}


// ---------- globos de ayuda ----------
function iniciarAyudas() {
  const globo = document.createElement("div");
  globo.className = "globo"; globo.hidden = true; document.body.appendChild(globo);
  document.addEventListener("pointerover", (e) => {
    const t = e.target.closest("[data-globo]");
    if (!t) { globo.hidden = true; return; }
    const r = t.getBoundingClientRect();
    globo.textContent = t.dataset.globo; globo.hidden = false;
    globo.style.left = `${r.left + r.width / 2}px`; globo.style.top = `${r.top}px`;
  });
  document.addEventListener("click", (e) => {
    const q = e.target.closest(".que-es");
    document.querySelectorAll('.que-es[data-abierto="true"]').forEach((x) => { if (x !== q) x.dataset.abierto = "false"; });
    if (q) q.dataset.abierto = q.dataset.abierto === "true" ? "false" : "true";
  });
}

// ---------- arranque ----------
document.addEventListener("DOMContentLoaded", () => {
  document.title = `${CFG.NOMBRE_APP} · Qué legumbre sembrar en tu parcela`;
  $("#nombre-app").textContent = CFG.NOMBRE_APP;
  construirFormSigpac($("#form-entrar"), "Entrar");
  construirFormSigpac($("#form-otra"), "Comparar con mi parcela");
  iniciarCampanas(); iniciarAyudas();
  $("#form-entrar").addEventListener("submit", entrar);
  $("#form-otra").addEventListener("submit", comparar);
  $("#formulario").addEventListener("submit", analizar);
  $("#e-provincia").addEventListener("change", (e) => pintarCastilla("mapa-entrar", e.target.value || null));
  $("#btn-ejemplo").addEventListener("click", () => {
    const f = $("#form-entrar");
    Object.entries({ provincia: 47, municipio: 86, poligono: 12, parcela: 34 }).forEach(([k, v]) => (f.elements[k].value = v));
    f.requestSubmit();
  });
  $("#btn-salir").addEventListener("click", salir);
  $("#boton-imprimir").addEventListener("click", () => window.print());
  estado.parcela = leerParcela();
  window.addEventListener("hashchange", enrutar);
  enrutar();
});
