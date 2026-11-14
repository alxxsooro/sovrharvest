// SovrHarvest · interfaz (parte C)
// Pantallas: entrar con la referencia SIGPAC → mi parcela (análisis) → comparar con otra parcela.
// Lee el contrato (../contrato/README.md) desde la API de A/B o desde los datos de ejemplo.

const CFG = Object.assign({ API_URL: "", NOMBRE_APP: "SovrHarvest", CAMPANA_INICIAL: 2026 }, window.CONFIG || {});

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
function guardarParcela(p) { estado.parcela = p; try { localStorage.setItem("sovrharvest.parcela", JSON.stringify(p)); } catch { /* sin almacenamiento */ } }
function leerParcela() { try { return JSON.parse(localStorage.getItem("sovrharvest.parcela") || "null"); } catch { return null; } }
function salir() {
  estado.parcela = null; estado.datos = null;
  try { localStorage.removeItem("sovrharvest.parcela"); } catch { /* nada */ }
  $("#resultados").hidden = true; estado.datos = null;
  location.hash = "#/entrar";
}

// ---------- SIGPAC ----------
function construirFormSigpac(form, texto) {
  const p = form.dataset.prefijo;
  const campo = (n, nombre, k, extra = "") => `<div class="campo"><label for="${p}-${k}"><i>${n}</i>${nombre}</label><input id="${p}-${k}" name="${k}" inputmode="numeric" pattern="[0-9]*" ${extra}></div>`;
  form.innerHTML = `
    <div class="campo campo--ancho"><label for="${p}-provincia"><i>1</i>Provincia</label>
      <select id="${p}-provincia" name="provincia" required><option value="">Elige la provincia</option>${Object.entries(PROVINCIAS).map(([c, n]) => `<option value="${c}">${String(c).padStart(2, "0")} · ${esc(n)}</option>`).join("")}</select></div>
    ${campo(2, "Municipio", "municipio", "required")}
    ${campo(3, "Agregado", "agregado", 'value="0"')}
    ${campo(4, "Zona", "zona", 'value="0"')}
    ${campo(5, "Polígono", "poligono", "required")}
    ${campo(6, "Parcela", "parcela", "required")}
    ${campo(7, "Recinto", "recinto", 'value="1"')}
    <p class="ayuda-ref">En el mismo orden que en tu declaración de la PAC. Agregado y zona casi siempre son 0; recinto, 1. Ejemplo: 47 · 86 · 0 · 0 · 12 · 34 · 1.</p>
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
  // Las dos parcelas inventadas funcionan siempre, haya API o no
  try {
    const j = await (await fetch("../contrato/sigpac_ejemplo.json")).json();
    const ej = j.parcelas.find((x) => ["provincia", "municipio", "poligono", "parcela"].every((k) => x.referencia[k] === ref[k]));
    if (ej) return { ...ej, origen: "ejemplo" };
  } catch { /* sin ejemplos */ }
  if (CFG.API_URL) {
    const r = await fetch(`${CFG.API_URL.replace(/\/$/, "")}/sigpac?${new URLSearchParams(ref)}`);
    if (r.status === 404) throw new Error("No existe esa parcela en el SIGPAC. Revisa los números.");
    if (!r.ok) throw new Error(`el servidor respondió ${r.status}`);
    return r.json();
  }
  const r = await fetch("../contrato/sigpac_ejemplo.json");
  const j = await r.json();
  const p = j.parcelas.find((x) => ["provincia", "municipio", "poligono", "parcela"].every((k) => x.referencia[k] === ref[k]));
  if (!p) throw new Error("Todavía no podemos buscar parcelas reales: falta conectar la API. Mientras tanto solo funcionan las dos parcelas de ejemplo (inventadas): 47 · 86 · 0 · 0 · 12 · 34 · 1 y 37 · 274 · 0 · 0 · 5 · 120 · 1.");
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
  L.control.layers({ "Satélite": base, "Mapa de carreteras": calles }, { "Parcelas SIGPAC (Junta CyL)": recintosJunta, "Parcelas SIGPAC (Ministerio)": recintosFega }, { position: "topright", collapsed: true }).addTo(mapa);
  L.control.zoom({ position: "bottomright", zoomInTitle: "Acercar", zoomOutTitle: "Alejar" }).addTo(mapa);
  L.control.scale({ position: "bottomleft", imperial: false }).addTo(mapa);
  estado.mapas[id] = mapa;
  return mapa;
}

async function pintarCastilla(id, codigoResaltado) {
  const mapa = crearMapa(id);
  const geo = await cargarProvincias();
  geoCyl = geo;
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

// Mini mapa de Castilla y León con la provincia y el punto de la parcela
let geoCyl = null;
function localizadorSVG(p) {
  if (!geoCyl) return "";
  const W = 180, H = 130, x0 = -7.1, x1 = -1.75, y0 = 40.05, y1 = 43.25;
  const k = Math.cos((41.6 * Math.PI) / 180);
  const sx = W / ((x1 - x0) * k), sy = H / (y1 - y0), s = Math.min(sx, sy);
  const X = (lon) => (lon - x0) * k * s, Y = (lat) => (y1 - lat) * s;
  const path = (f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).map((pol) => pol.map((r) => "M" + r.map(([lo, la]) => `${X(lo).toFixed(1)},${Y(la).toFixed(1)}`).join("L") + "Z").join("")).join("");
  const provs = geoCyl.features.map((f) => `<path d="${path(f)}" class="${Number(f.properties.codigo) === Number(p.referencia.provincia) ? "loc-prov loc-prov--si" : "loc-prov"}"/>`).join("");
  const prov = geoCyl.features.find((f) => Number(f.properties.codigo) === Number(p.referencia.provincia));
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tu parcela está en ${esc(prov?.properties.nombre || "Castilla y León")}">${provs}<circle cx="${X(p.centro.lon).toFixed(1)}" cy="${Y(p.centro.lat).toFixed(1)}" r="5" class="loc-punto"/></svg><span>${esc(prov?.properties.nombre || "")}</span>`;
}

function dibujarRecinto(mapa, parcela, color, etiqueta) {
  const capa = L.geoJSON(parcela.geometria, { style: { color, weight: 3, fillColor: color, fillOpacity: 0.18 } });
  const c = parcela.centro;
  const marca = L.marker([c.lat, c.lon], { icon: L.divIcon({ className: "chincheta", html: `<span style="color:${color}">${ico("i-pin")}</span>`, iconSize: [44, 44], iconAnchor: [22, 42] }), title: etiqueta, keyboard: false });
  marca.bindTooltip(etiqueta, { permanent: true, direction: "right", offset: [14, -22], className: "recinto-etiqueta" });
  return L.layerGroup([capa, marca]).addTo(mapa);
}

// ---------- pantallas ----------
const VISTAS = { "#/entrar": "entrar", "#/mi-parcela": "parcela", "#/pac": "pac" };
const SEGMENTOS = [["provincia", "Prov."], ["municipio", "Mun."], ["agregado", "Agr."], ["zona", "Zona"], ["poligono", "Pol."], ["parcela", "Parc."], ["recinto", "Rec."]];
const refHTML = (r) => `<div class="ref" aria-label="Referencia SIGPAC ${esc(refTexto(r))}">${SEGMENTOS.map(([k, t]) => `<span class="ref__seg ${k === "agregado" || k === "zona" ? "ref__seg--menor" : ""}"><b>${esc(r[k])}</b><small>${t}</small></span>`).join("")}</div>`;

async function enrutar() {
  const vista = VISTAS[location.hash] || (estado.parcela ? "parcela" : "entrar");
  if (!estado.parcela && vista !== "entrar") { location.hash = "#/entrar"; return; }
  document.querySelectorAll(".vista").forEach((v) => (v.hidden = v.id !== `vista-${vista}`));
  document.body.classList.toggle("modo-intro", vista === "entrar");
  const conSesion = Boolean(estado.parcela) && vista !== "entrar";
  $("#menu").hidden = !conSesion; $("#sesion").hidden = !conSesion;
  document.querySelectorAll("#menu a").forEach((a) => (a.dataset.pagina === vista ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  if (conSesion) $("#sesion-ref").textContent = `Pol. ${estado.parcela.referencia.poligono} · Parc. ${estado.parcela.referencia.parcela} · ${estado.parcela.lugar}`;
  avisoEjemplo();
  window.scrollTo(0, 0);
  if (vista === "entrar") await mostrarEntrar();
  if (vista === "parcela") await mostrarParcela();
  if (vista === "pac") mostrarPac();
}

function irA(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: SIN_MOVIMIENTO ? "auto" : "smooth", block: "start" });
}

function avisoEjemplo() {
  const ej = (estado.parcela?.origen === "ejemplo") || (estado.datos?.origen === "ejemplo");
  const av = $("#aviso-ejemplo");
  av.hidden = !ej || !estado.parcela || document.body.classList.contains("modo-intro");
  av.textContent = "Estás viendo parcelas y datos de ejemplo inventados. Cuando esté conectada la API saldrán los datos reales.";
}

// Entrada: mapa de España que se acerca a Castilla y León al hacer scroll
const ESPANA = [[35.9, -9.4], [43.9, 3.4]];
const intro = { mapa: null, regiones: null, cyl: null, desde: null, hasta: null, pedido: false };
let comunidadesPromesa = null;
const cargarComunidades = () => (comunidadesPromesa ||= fetch("espana-comunidades.geojson").then((r) => r.json()));
const suave = (x) => x * x * (3 - 2 * x);
const tope = (x) => Math.max(0, Math.min(1, x));

async function mostrarEntrar() {
  if (!intro.mapa) {
    intro.mapa = L.map("mapa-intro", { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false, zoomSnap: 0, fadeAnimation: false });
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Imágenes © Esri" }).addTo(intro.mapa);
    const geo = await cargarComunidades();
    intro.regiones = L.geoJSON(geo, { interactive: false }).addTo(intro.mapa);
    intro.regiones.eachLayer((c) => { if (c.feature.properties.codigo === "07") intro.cyl = c; });
    window.addEventListener("scroll", pedirIntro, { passive: true });
    window.addEventListener("resize", () => { calcularVistasIntro(); pedirIntro(); });
    $("#intro-baja").addEventListener("click", (e) => { e.preventDefault(); irAlAcceso(); });
  }
  await esperar(30);
  intro.mapa.invalidateSize();
  calcularVistasIntro();
  pintarIntro(SIN_MOVIMIENTO ? 1 : progresoIntro());
}

function calcularVistasIntro() {
  const m = intro.mapa; if (!m || !intro.cyl) return;
  const ancho = m.getSize().x;
  intro.desde = { zoom: m.getBoundsZoom(ESPANA, false, [20, 20]), centro: L.latLngBounds(ESPANA).getCenter() };
  const b = intro.cyl.getBounds();
  const escritorio = window.innerWidth > 860;
  const z = m.getBoundsZoom(b, false, escritorio ? [ancho * 0.62, 120] : [30, 300]);
  // en escritorio dejamos sitio a la derecha para la tarjeta de acceso
  const p = m.project(b.getCenter(), z);
  const centro = m.unproject(escritorio ? p.add([ancho * 0.21, 0]) : p.add([0, 130]), z);
  intro.hasta = { zoom: z, centro };
}

function progresoIntro() {
  const sec = $("#vista-entrar"); if (sec.hidden) return 0;
  const r = sec.getBoundingClientRect();
  return tope(-r.top / Math.max(1, sec.offsetHeight - window.innerHeight));
}

function pedirIntro() {
  if (intro.pedido || $("#vista-entrar").hidden) return;
  intro.pedido = true;
  requestAnimationFrame(() => { intro.pedido = false; pintarIntro(SIN_MOVIMIENTO ? 1 : progresoIntro()); });
}

function pintarIntro(p) {
  if (!intro.desde || !intro.hasta) return;
  const t = suave(tope((p - 0.04) / 0.6));
  const a = intro.desde, b = intro.hasta;
  intro.mapa.setView([a.centro.lat + (b.centro.lat - a.centro.lat) * t, a.centro.lng + (b.centro.lng - a.centro.lng) * t], a.zoom + (b.zoom - a.zoom) * t, { animate: false });
  intro.regiones.eachLayer((c) => {
    const esCyl = c === intro.cyl;
    c.setStyle(esCyl
      ? { color: "#c28f22", weight: 1 + 2.5 * t, opacity: 0.6 + 0.4 * t, fillColor: "#c28f22", fillOpacity: 0.16 * t }
      : { color: "#f3f1e6", weight: 0.8, opacity: 0.55 - 0.35 * t, fillColor: "#0f1811", fillOpacity: 0.6 * t });
  });
  $("#intro-velo").style.opacity = String(0.5 - 0.3 * t);
  const t1 = 1 - tope((p - 0.02) / 0.16);
  $("#intro-1").style.opacity = String(t1);
  $("#intro-1").style.transform = `translateY(calc(${window.innerWidth > 860 ? "-50%" : "0px"} - ${(1 - t1) * 40}px))`;
  $("#intro-1").style.visibility = t1 < 0.02 ? "hidden" : "visible";
  const t2 = tope((p - 0.24) / 0.12) * (1 - tope((p - 0.56) / 0.1));
  $("#intro-2").style.opacity = String(t2);
  $("#intro-2").style.visibility = t2 < 0.02 ? "hidden" : "visible";
  $("#acceso").classList.toggle("visible", p > 0.66);
}

function irAlAcceso() {
  const sec = $("#vista-entrar");
  window.scrollTo({ top: sec.offsetTop + sec.offsetHeight - window.innerHeight, behavior: SIN_MOVIMIENTO ? "auto" : "smooth" });
  setTimeout(() => $("#e-provincia").focus({ preventScroll: true }), SIN_MOVIMIENTO ? 0 : 900);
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
    <p class="ficha-parcela__lugar">${ico("i-pin")} ${esc(p.lugar)}</p>
    <h1>Tu parcela</h1>
    ${refHTML(p.referencia)}
    <div class="ficha-datos">
      <div><strong>${num(p.superficie_ha)}</strong><span>hectáreas</span></div>
      <div><strong>${p.regadio ? "Regadío" : "Secano"}</strong><span>${esc(p.uso_texto || p.uso_sigpac || "")}</span></div>
    </div>
    <div class="botones">
      <button type="button" class="btn btn--oscuro" id="btn-acercar">${ico("i-lupa")} De cerca</button>
      <button type="button" class="btn btn--claro" id="btn-region">Toda la región</button>
    </div>`;
  document.querySelector(`#formulario input[name=riego][value=${p.regadio ? "regadio" : "secano"}]`).checked = true;
  const { mapa } = await pintarCastilla("mapa-parcela", p.referencia.provincia);
  if (estado.capas.recinto) estado.capas.recinto.remove();
  estado.capas.recinto = dibujarRecinto(mapa, p, "#b83a2c", `Tu parcela · ${num(p.superficie_ha)} ha`);
  $("#localizador").innerHTML = localizadorSVG(p);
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
  return { rotacion: [f.rot0.value, f.rot1.value, f.rot2.value], riego: f.riego.value, prioridad: "ganar" };
}

async function cargarAnalisis(parcela, r) {
  if (CFG.API_URL) {
    const ref = parcela.referencia_texto || ["provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto"].map((k) => parcela.referencia[k] ?? 0).join("-");
    const q = new URLSearchParams({ referencia: ref, rotacion: r.rotacion.join(","), riego: r.riego, prioridad: r.prioridad });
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
    estado.ultimaSiembra = leerRotacion().rotacion[2];
    pintar(d);
    avisoEjemplo();
    $("#resultados").hidden = false;
    $("#veredicto").scrollIntoView({ behavior: SIN_MOVIMIENTO ? "auto" : "smooth" });
  } catch (e) {
    err.textContent = `No hemos podido analizar la parcela: ${e.message}. Inténtalo de nuevo en un momento.`;
    err.hidden = false;
  } finally { $("#cargando").hidden = true; }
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

function insignias(d) {
  const r = d.ranking || [];
  if (!r.length) return {};
  const segura = [...r].sort((a, b) => b.anios_buenos_15 - a.anios_buenos_15 || a.puesto - b.puesto)[0].cultivo;
  const puntosTierra = (l) => (l.factores?.suelo?.nivel === "bien" ? 100 : l.factores?.suelo?.nivel === "regular" ? 50 : 0) + l.credito_n_kg_ha;
  const tierra = [...r].sort((a, b) => puntosTierra(b) - puntosTierra(a) || a.puesto - b.puesto)[0].cultivo;
  return { segura, tierra };
}
const insigniasHTML = (cultivo, ins) => {
  const out = [];
  if (ins.segura === cultivo) out.push(`<span class="insignia insignia--segura">${ico("i-gota")}La más segura</span>`);
  if (ins.tierra === cultivo) out.push(`<span class="insignia insignia--tierra">${ico("i-suelo")}La mejor para tu tierra</span>`);
  return out.length ? `<span class="insignias">${out.join("")}</span>` : "";
};

function pintarVeredicto(d) {
  const lugar = estado.lugar || d.parcela?.lugar || "tu parcela";
  const actual = d.rotacion_actual;
  const top = d.ranking?.[0];
  const pn = d.economia?.precio_n;
  const dif = top ? valor(top, d) - actual.valor_eur_ha_3c : 0;
  const conviene = top && dif > 0;
  const titulo = conviene ? `Mete ${nombre(top.cultivo).toLowerCase()} en tu rotación` : "Sigue con tu rotación por ahora";
  const cifras = conviene
    ? [[`+${eur(dif)}`, "por hectárea en 3 campañas"], [`${top.anios_buenos_15} de 15`, "años buenos recientes"], [`${top.credito_n_kg_ha} kg`, "de nitrógeno gratis"]]
    : [["0 €", "ninguna legumbre mejora lo que ganas"], ["", ""], ["", ""]];
  const filas = [{ n: "Lo de ahora", v: actual.valor_eur_ha_3c, c: "" }, ...(d.ranking || []).map((l, i) => ({ n: nombre(l.cultivo), v: valor(l, d), c: i === 0 && conviene ? "barra-eur--top" : "barra-eur--leg" }))];
  const max = Math.max(...filas.map((f) => f.v)) * 1.05;
  let eq = "";
  if (top && top.credito_n_kg_ha > 0) {
    const e = (actual.valor_eur_ha_3c - top.valor_base_eur_ha_3c) / top.credito_n_kg_ha;
    eq = e <= 0 ? `Compensa aunque el abono estuviera muy barato.` : e < precioN(d) ? `Dejaría de compensar si el abono bajara de ${num(e, 2)} €/kg de nitrógeno.` : `Compensaría si el abono subiera de ${num(e, 2)} €/kg de nitrógeno.`;
  }
  $("#veredicto").innerHTML = `
    <div class="veredicto__principal">
      <p class="veredicto__lugar">${ico("i-pin")} ${esc(lugar)}</p>
      <h2 id="t-veredicto">${esc(titulo)}</h2>
      <div class="cifras-grandes">${cifras.filter((c) => c[0]).map(([v, t]) => `<div><strong>${esc(v)}</strong><span>${esc(t)}</span></div>`).join("")}</div>
      ${alternativasHTML(d)}
    </div>
    <div class="dinero">
      <h3>Euros por hectárea en 3 campañas</h3>
      ${filas.map((f) => `<div class="barra-eur ${f.c}"><span>${esc(f.n)}</span><div class="barra-eur__pista"><div class="barra-eur__relleno" style="width:${(f.v / max) * 100}%"></div></div><strong>${eur(f.v)}</strong></div>`).join("")}
      <p class="precio-n">Abono a <strong>${num(precioN(d), 2)} €/kg N</strong>, precio de mercado${pn?.fecha ? ` (${esc(pn.fecha.slice(0, 7).split("-").reverse().join("/"))})` : ""}${pn?.url ? ` · <a href="${esc(pn.url)}" target="_blank" rel="noopener">fuente</a>` : ""}</p>
      <details class="como-calculamos"><summary>¿Cómo lo calculamos?</summary><ol>
        <li>Quitamos las legumbres que no aguantan tu tierra.</li>
        <li>Contamos los años malos de cada una por sequía, calor o heladas. Los últimos 15 años pesan la mitad.</li>
        <li>Sumamos 3 campañas: cosecha × precio − costes + abono ahorrado. Las ayudas de la PAC las ves en «¿Cumplo la PAC?».</li>
        ${eq ? `<li>${esc(eq)}</li>` : ""}
      </ol></details>
    </div>`;
}

function alternativasHTML(d) {
  const ins = insignias(d), top = d.ranking?.[0];
  if (!top) return "";
  const busca = (c) => d.ranking.find((l) => l.cultivo === c);
  const seg = busca(ins.segura), tie = busca(ins.tierra);
  return `<div class="alternativas">
    <div class="alt"><span class="insignia insignia--segura">${ico("i-gota")}La más segura</span><strong>${esc(nombre(seg.cultivo))}</strong><span>${seg.anios_buenos_15} de 15 años buenos</span></div>
    <div class="alt"><span class="insignia insignia--tierra">${ico("i-suelo")}La mejor para tu tierra</span><strong>${esc(nombre(tie.cultivo))}</strong><span>${tie.credito_n_kg_ha} kg de nitrógeno</span></div>
  </div>`;
}

function celda(f, l) {
  const fa = l.factores?.[f.id];
  if (!fa) return `<td data-col="${esc(l.cultivo)}"><div class="nivel nivel--nd">—</div></td>`;
  const n = NIVELES[fa.nivel] || NIVELES.regular;
  return `<td data-col="${esc(l.cultivo)}"><div class="nivel nivel--${esc(fa.nivel)}" data-globo="${esc(fa.texto)}" tabindex="0" aria-label="${esc(`${n.palabra}: ${fa.texto}`)}">${ico(n.ico)}<b>${n.palabra}</b></div></td>`;
}

function pintarComparar(d) {
  const ranking = d.ranking || [], desc = d.descartadas || [];
  const actual = d.rotacion_actual.valor_eur_ha_3c;
  const ins = insignias(d);
  const cab = ranking.map((l) => {
    const dif = valor(l, d) - actual;
    return `<th scope="col"><button type="button" class="col-leg" data-col="${esc(l.cultivo)}" aria-pressed="${l.cultivo === estado.seleccion}">
      <span class="puesto">${l.puesto}.ª opción</span><strong>${esc(nombre(l.cultivo))}</strong><small class="${dif >= 0 ? "positivo" : "negativo"}">${dif >= 0 ? "+" : "−"}${eur(Math.abs(dif))}/ha</small>${insigniasHTML(l.cultivo, ins)}</button></th>`;
  }).join("") + desc.map((x) => `<th scope="col"><div class="col-leg col-leg--descartada"><span class="puesto puesto--no">No apta</span><strong>${esc(x.nombre)}</strong><small>Descartada</small></div></th>`).join("");
  const filas = FACTORES.map((f) => `<tr><th scope="row" class="fila-factor">${ico(f.ico)}${esc(f.nombre)}</th>${ranking.map((l) => celda(f, l)).join("")}${desc.map((x) => {
    const toca = x.factor === f.id || (x.factor === "mercado" && f.id === "dinero");
    return `<td>${toca ? `<div class="nivel nivel--mal" data-globo="${esc(x.motivo)}" tabindex="0" aria-label="${esc(`No apta: ${x.motivo}`)}">${ico("i-mal")}<b>No apta</b></div>` : `<div class="nivel nivel--nd">—</div>`}</td>`;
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
      ${insigniasHTML(l.cultivo, insignias(d))}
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
  // Cada serie con sus propios años: la lluvia tiene 40; calor y heladas, desde 2000 (null antes)
  const serie = (vals) => c.anios.map((a, i) => ({ a, v: vals?.[i] })).filter((x) => x.v !== null && x.v !== undefined);
  const lluvia = serie(c.lluvia_primavera_mm), calor = serie(c.dias_calor_mayo_30);
  const seca = c.umbral_primavera_seca_mm ?? 120, humeda = c.umbral_primavera_humeda_mm ?? 180;
  const catLluvia = (v) => (v < seca ? "seca" : v > humeda ? "humeda" : "normal");
  const catCalor = (v) => (v === 0 ? "calor0" : v <= 3 ? "calor1" : "calor2");
  const tira = (s, cat, txt) => {
    const n = s.length, corte = Math.max(0, n - 15);
    return `<div class="tira" style="grid-template-columns:repeat(${n},1fr)">${s.map((x) => `<button type="button" class="anio anio--${cat(x.v)}" data-globo="${esc(`${x.a}: ${txt(x.v)}`)}" aria-label="${esc(`${x.a}: ${txt(x.v)}`)}"></button>`).join("")}</div>
      <div class="tira-anios" style="grid-template-columns:repeat(${n},1fr)">${s.map((x, i) => (i % 5 === 0 ? `<span style="grid-column:${i + 1} / span 5">${x.a}</span>` : "")).join("")}</div>
      <div class="marco-15" style="grid-template-columns:${corte}fr 15fr"><span>${s[0].a}-${s[corte - 1]?.a ?? ""}</span><span>Últimos 15 años</span></div>`;
  };
  const pct = (s, fn, desde, hasta) => { const t = s.slice(desde, hasta); return t.length ? Math.round((t.filter((x) => fn(x.v)).length / t.length) * 100) : 0; };
  const cl = Math.max(0, lluvia.length - 15), cc = Math.max(0, calor.length - 15);
  const medLluvia = (t) => (t.length ? t.reduce((a, x) => a + x.v, 0) / t.length : 0);
  $("#primaveras").innerHTML = `
    <div class="tira-bloque">
      <div class="tira-titulo"><h3>${ico("i-gota")} Lluvia en primavera ${tip("seca")}</h3></div>
      ${tira(lluvia, catLluvia, (v) => `${num(v, 0)} mm de lluvia en primavera`)}
      <div class="leyenda-tira"><span><i style="background:var(--amapola)"></i>Seca (menos de ${seca} mm)</span><span><i style="background:#a7c49a"></i>Normal</span><span><i style="background:var(--cielo)"></i>Húmeda (más de ${humeda} mm)</span></div>
    </div>
    ${calor.length ? `<div class="tira-bloque">
      <div class="tira-titulo"><h3>${ico("i-sol")} Calor en mayo ${tip("flor")}</h3></div>
      ${tira(calor, catCalor, (v) => `${v} días de más de 30 °C en mayo`)}
      <div class="leyenda-tira"><span><i style="background:var(--rastrojo)"></i>Ninguno</span><span><i style="background:#e3b85c"></i>De 1 a 3 días</span><span><i style="background:var(--amapola)"></i>Más de 3 días</span></div>
    </div>` : ""}
    <div class="conclusion">
      <div><strong>${pct(lluvia, (v) => v < seca, cl, lluvia.length)} %</strong>primaveras secas ahora<em>antes: ${pct(lluvia, (v) => v < seca, 0, cl)} %</em></div>
      ${calor.length ? `<div><strong>${pct(calor, (v) => v > 3, cc, calor.length)} %</strong>mayos con calor fuerte ahora<em>antes: ${pct(calor, (v) => v > 3, 0, cc)} %</em></div>` : ""}
      <div><strong>${num(medLluvia(lluvia.slice(cl)), 0)} mm</strong>de lluvia en primavera ahora<em>media desde ${lluvia[0].a}: ${num(medLluvia(lluvia), 0)} mm</em></div>
    </div>
    <p class="nota">"Ahora" son los últimos 15 años. Fuente: ${esc(c.fuente)}; clima de tu comarca (unos 50 km).</p>`;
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

// Riesgo de cada mes, a partir de lo que ha pasado en los últimos 15 años con datos
function probabilidades(c) {
  const ult = (vals) => (vals || []).filter((v) => v !== null && v !== undefined).slice(-15);
  const frac = (vals, fn) => { const u = ult(vals); return u.length ? { p: u.filter(fn).length / u.length, n: u.filter(fn).length, de: u.length } : { p: 0, n: 0, de: 0 }; };
  const seca = c.umbral_primavera_seca_mm ?? 120;
  return {
    sequia: { ...frac(c.lluvia_primavera_mm, (v) => v < seca), meses: [3, 4, 5], ico: "i-gota", txt: "Primavera seca" },
    calor: { ...frac(c.dias_calor_mayo_30, (v) => v > 3), meses: [5], ico: "i-sol", txt: "Más de 3 días de calor fuerte" },
    tardia: { ...frac(c.heladas_tardias, (v) => v > 0), meses: [4, 5], ico: "i-hielo", txt: "Helada tardía" },
    invierno: { ...frac(c.heladas_invierno_menos8, (v) => v > 0), meses: [12, 1, 2], ico: "i-hielo", txt: "Helada fuerte (menos de −8 °C)" }
  };
}

function riesgosCultivo(cultivo, cal, prob) {
  const info = cal[cultivo];
  if (!info || !info.siembra?.length) return {};
  const pos = (m) => MESES.indexOf(m);
  const ini = Math.min(...info.siembra.map(pos)), fin = Math.max(...info.cosecha.map(pos));
  const enCampo = (m) => pos(m) >= ini && pos(m) <= fin;
  const flor = (m) => info.floracion.includes(m);
  const leg = LEGUMINOSAS.includes(cultivo);
  const out = {};
  const suma = (m, clave, sev) => { if (sev >= 0.2) (out[m] ||= []).push({ clave, sev, ...prob[clave] }); };
  MESES.forEach((m) => {
    if (!enCampo(m)) return;
    if (prob.sequia.meses.includes(m)) suma(m, "sequia", prob.sequia.p * (flor(m) ? 1 : 0.6));
    if (prob.calor.meses.includes(m) && flor(m)) suma(m, "calor", prob.calor.p);
    if (prob.tardia.meses.includes(m)) suma(m, "tardia", prob.tardia.p * (flor(m) ? 1 : 0.4));
    if (leg && prob.invierno.meses.includes(m)) suma(m, "invierno", prob.invierno.p * 0.7);
  });
  Object.values(out).forEach((l) => l.sort((a, b) => b.sev - a.sev));
  return out;
}

function pintarPlan(d) {
  const cal = d.calendario || {};
  const prob = probabilidades(d.clima);
  let cultivos, leg = null;
  if (estado.plan === "__actual" || !estado.plan) cultivos = d.rotacion_actual.cultivos;
  else { leg = d.ranking.find((l) => l.cultivo === estado.plan); cultivos = leg.rotacion; }
  const hoy = new Date();
  const meses = `<div class="meses"><span></span>${MESES.map((m) => `<span>${MES[m]}</span>`).join("")}</div>`;
  const filas = cultivos.map((c, i) => {
    const anio = CFG.CAMPANA_INICIAL + i;
    let enlace = "";
    if (i > 0 && LEGUMINOSAS.includes(cultivos[i - 1])) enlace = `<div class="campania campania--enlace"><div></div><div class="enlace-n"><span class="chip-n">↓ +${leg?.credito_n_kg_ha ?? "30-50"} kg N gratis</span></div></div>`;
    else if (i > 1 && LEGUMINOSAS.includes(cultivos[i - 2])) enlace = `<div class="campania campania--enlace"><div></div><div class="enlace-n"><span class="chip-n chip-n--suave">↓ aún nota la legumbre</span></div></div>`;
    else if (i > 0) enlace = `<div class="campania campania--enlace"><div></div><div class="enlace-n enlace-n--vacio"></div></div>`;
    let marca = "";
    const m = hoy.getMonth() + 1, a = hoy.getFullYear();
    if ((a === anio && m >= 10) || (a === anio + 1 && m <= 9)) marca = `<span class="hoy" style="left:${((MESES.indexOf(m) + (hoy.getDate() - 1) / 30) / 12) * 100}%"></span>`;
    const franja = tramos(c, cal).map((t) => `<div class="tramo tramo--${t.tipo}" style="grid-column:${t.desde + 1} / span ${t.n}">${t.ic ? ico(t.ic) : ""}${t.n >= 2 || t.tipo !== "rastrojo" ? `<span>${esc(t.txt)}</span>` : ""}</div>`).join("");
    const r = riesgosCultivo(c, cal, prob);
    const carril = MESES.map((mm) => {
      const lista = (r[mm] || []).slice(0, 2);
      if (!lista.length) return `<div class="riesgo-celda"></div>`;
      return `<div class="riesgo-celda">${lista.map((x) => {
        const nivel = x.sev >= 0.5 ? "alto" : x.sev >= 0.3 ? "medio" : "bajo";
        const texto = `${MES[mm]} · ${x.txt}: ${x.n} de ${x.de} años recientes`;
        return `<span class="riesgo riesgo--${nivel}" tabindex="0" data-globo="${esc(texto)}" aria-label="${esc(texto)}">${ico(x.ico)}</span>`;
      }).join("")}</div>`;
    }).join("");
    return `${enlace}<div class="campania"><div class="campania__nombre"><strong>${esc(nombre(c))}</strong><span>${anio}-${String(anio + 1).slice(2)}</span></div><div class="franja-marco"><div class="franja">${franja}</div>${marca}</div></div>
      <div class="campania campania--riesgo"><div class="campania__riesgo">Riesgo</div><div class="carril">${carril}</div></div>`;
  }).join("");
  $("#plan").innerHTML = `<div class="plan-marco">${meses}${filas}</div>
    <div class="leyenda-plan">
      <span><i style="background:var(--veza)"></i>Legumbre</span><span><i style="background:var(--trigo)"></i>Cereal</span><span><i style="background:var(--amapola)"></i>Flor</span><span><i class="rayado"></i>Rastrojo ${tip("rastrojo")}</span>
      <span class="leyenda-plan__sep"></span>
      <span><b class="riesgo riesgo--leyenda">${ico("i-gota")}</b>Sequía</span><span><b class="riesgo riesgo--leyenda">${ico("i-sol")}</b>Calor</span><span><b class="riesgo riesgo--leyenda">${ico("i-hielo")}</b>Helada</span>
      <span class="escala-riesgo"><i class="riesgo--alto"></i>A menudo <i class="riesgo--medio"></i>A veces <i class="riesgo--bajo"></i>Rara vez</span>
    </div>`;
  $("#plan-nota").textContent = "Toca un icono de riesgo para ver cuántos años pasó. Meses orientativos para secano de Castilla y León.";
}

// Rangos de pH de cada legumbre: Univ. de León, Vida Rural 2009
const PH_LEG = { lenteja: [5.5, 9], guisante: [5.5, 8], garbanzo: [6, 9], habas: [6, 9], altramuz: [0, 6.8] };
function pintarTierra(s) {
  const ar = s.arena_pct ?? 0, li = s.limo_pct ?? 0, cl = s.arcilla_pct ?? 0, tot = ar + li + cl || 1;
  const valen = Object.entries(PH_LEG).filter(([, [a, b]]) => s.ph >= a && s.ph <= b).map(([k]) => nombre(k));
  const noValen = Object.entries(PH_LEG).filter(([, [a, b]]) => s.ph < a || s.ph > b).map(([k]) => nombre(k));
  const legs = (b, m) => `<div class="clave__leg">${b.map((x) => `<span class="leg-bien">${esc(x)}</span>`).join("")}${m.map((x) => `<span class="leg-mal">${esc(x)}</span>`).join("")}</div>`;
  const claves = [];
  // pH y cal
  const tipo = s.calizo ? "caliza" : s.ph < 6.5 ? "ácida" : "neutra";
  claves.push({ ico: "i-suelo", titulo: `Tierra ${tipo}`, dato: `pH ${num(s.ph)}`,
    texto: s.calizo ? "El guisante puede amarillear y el altramuz no vale." : s.ph < 6.5 ? "Sufren el garbanzo y las habas." : "Le valen casi todas las legumbres.",
    extra: legs(valen, noValen) });
  // agua
  const agua = cl >= 35 ? { t: "Guarda bien el agua", x: "Aguanta la sequía, pero se encharca: ojo con garbanzo y lenteja." }
    : ar >= 55 ? { t: "Se seca rápido", x: "La sequía se nota más: mejor yeros, lenteja o garbanzo." }
    : { t: "Agua equilibrada", x: "Ni se encharca ni se seca enseguida." };
  claves.push({ ico: "i-gota", titulo: agua.t, dato: `${cl} % de arcilla, ${ar} % de arena`, texto: agua.x });
  // materia orgánica
  const co = s.carbono_organico_g_kg;
  claves.push(co < 10
    ? { ico: "i-brote", titulo: "Le falta materia orgánica", dato: `${num(co)} g/kg de carbono`, texto: "Tierra cansada: una legumbre la ayuda a recuperarse." }
    : co < 20 ? { ico: "i-brote", titulo: "Materia orgánica media", dato: `${num(co)} g/kg de carbono`, texto: "Correcta. La legumbre ayuda a mantenerla." }
    : { ico: "i-brote", titulo: "Buena materia orgánica", dato: `${num(co)} g/kg de carbono`, texto: "Tierra rica." });
  // nitrógeno
  if (s.nitrogeno_g_kg !== undefined) claves.push(s.nitrogeno_g_kg < 1
    ? { ico: "i-euro", titulo: "Poco nitrógeno de reserva", dato: `${num(s.nitrogeno_g_kg)} g/kg`, texto: "Aquí el nitrógeno de la legumbre se nota más en el bolsillo." }
    : { ico: "i-euro", titulo: "Nitrógeno de reserva normal", dato: `${num(s.nitrogeno_g_kg)} g/kg`, texto: "La legumbre te ahorrará abono igualmente." });
  $("#tierra").innerHTML = `
    <div class="composicion">
      <div class="composicion__barra" role="img" aria-label="Arena ${ar} %, limo ${li} %, arcilla ${cl} %">
        <div class="c-arena" style="width:${(ar / tot) * 100}%">Arena ${ar} %</div><div class="c-limo" style="width:${(li / tot) * 100}%">Limo ${li} %</div><div class="c-arcilla" style="width:${(cl / tot) * 100}%">Arcilla ${cl} %</div>
      </div>
      <div class="composicion__pie"><span>De qué está hecha tu tierra (${esc(s.textura)})</span><span>Fuente: ${esc(s.fuente || "SoilGrids")}</span></div>
    </div>
    <div class="claves-tierra">${claves.map((c) => `<article class="clave"><div class="clave__cabeza">${ico(c.ico)}<h3>${esc(c.titulo)}</h3></div><p class="clave__dato">${esc(c.dato)}</p><p>${esc(c.texto)}</p>${c.extra || ""}</article>`).join("")}</div>
    <p class="nota">Orientativo. Fósforo y potasio: hace falta un análisis de tierra.</p>`;
}


// ---------- PAC: ecorrégimen de rotación y ayuda a las legumbres ----------
// Cifras oficiales (FEGA / Junta de CyL). Orientativas: se revisan cada campaña.
const PAC = {
  rotacion_min: 0.25,      // CyL, campaña 2026/27: el 25 % de la tierra de cultivo cambia de cultivo cada año
  mejorantes_min: 0.10,    // al menos el 10 % con especies mejorantes...
  leguminosas_min: 0.05,   // ...y de ellas, leguminosas al menos el 5 %
  eco_tramo1: 42.81, eco_tramo2: 29.967, eco_umbral_ha: 70, eco_plurianual: 25, // secano peninsular, provisional 2026
  legumbres_eur_ha: 80.585093,   // lenteja, garbanzo, judía (definitivo 2025)
  resto_leg_eur_ha: 62.324195,   // guisante, habas, altramuz, yeros, veza (definitivo 2025)
  fuentes: [
    ["Rotación al 25 % en Castilla y León (campaña 2026/27)", "https://www.agronewscastillayleon.com/?p=201284"],
    ["Mejorantes 10 % y leguminosas 5 % (nota del FEGA)", "https://www.agronewscastillayleon.com/el-fega-publica-una-nota-aclaratoria-sobre-los-ecoregimenes-2023-2027"],
    ["Importes provisionales del ecorrégimen 2026", "https://www.agronewscastillayleon.com/ecorregimenes-pac-2026-importes-hectarea-anticipo-75"],
    ["Importes definitivos de la ayuda a legumbres 2025", "https://www.agronewscastillayleon.com/fega-importes-definitivos-ayudas-pac-2025-agricolas-ganaderas"]
  ]
};
const LEGUMBRES_PAC = ["lenteja", "garbanzo"];
const ayudaLeg = (c) => (LEGUMBRES_PAC.includes(c) ? PAC.legumbres_eur_ha : LEGUMINOSAS.includes(c) ? PAC.resto_leg_eur_ha : 0);
const ecoEurHa = (ha) => (Math.min(ha, PAC.eco_umbral_ha) * PAC.eco_tramo1 + Math.max(0, ha - PAC.eco_umbral_ha) * PAC.eco_tramo2) / ha;
const pacEstado = { opcion: null, total: null, plurianual: true };

function evaluarPac(cultivos, previo, haParcela, haTotal) {
  const parte = haParcela / haTotal;
  return cultivos.map((c, i) => {
    const antes = i === 0 ? previo : cultivos[i - 1];
    const rota = c !== antes ? parte : 0;
    const leg = LEGUMINOSAS.includes(c) ? parte : 0;
    const ok = { rotacion: rota >= PAC.rotacion_min, mejorantes: leg >= PAC.mejorantes_min, leguminosas: leg >= PAC.leguminosas_min };
    const cumple = ok.rotacion && ok.mejorantes && ok.leguminosas;
    const eco = cumple ? ecoEurHa(haTotal) * haTotal + (pacEstado.plurianual ? PAC.eco_plurianual * haTotal : 0) : 0;
    const asociada = ayudaLeg(c) * haParcela;
    const faltaLeg = Math.max(0, PAC.mejorantes_min * haTotal - leg * haTotal);
    return { c, anio: CFG.CAMPANA_INICIAL + i, rota, leg, ok, cumple, eco, asociada, faltaLeg };
  });
}

function mostrarPac() {
  const caja = $("#pac-contenido");
  const d = estado.datos, p = estado.parcela;
  if (!d) {
    caja.innerHTML = `<div class="pac-vacio"><p>Primero dinos qué has sembrado en tu parcela. Con eso comprobamos la PAC de cada rotación.</p><a class="btn btn--oscuro" href="#/mi-parcela">Ir a mi parcela</a></div>`;
    return;
  }
  const ops = [{ id: "__actual", t: "Lo que siembras ahora", cultivos: d.rotacion_actual.cultivos }, ...(d.ranking || []).map((l) => ({ id: l.cultivo, t: `Con ${nombre(l.cultivo).toLowerCase()}`, cultivos: l.rotacion }))];
  if (!pacEstado.opcion || !ops.some((o) => o.id === pacEstado.opcion)) pacEstado.opcion = d.ranking?.[0]?.cultivo || "__actual";
  if (!pacEstado.total) pacEstado.total = p.superficie_ha;
  const previo = estado.ultimaSiembra || d.rotacion_actual.cultivos[2];
  const total = Math.max(p.superficie_ha, Number(pacEstado.total) || p.superficie_ha);
  const res = Object.fromEntries(ops.map((o) => [o.id, evaluarPac(o.cultivos, previo, p.superficie_ha, total)]));
  const r = res[pacEstado.opcion];
  const suma = (x) => x.reduce((a, y) => a + y.eco + y.asociada, 0);
  const anios = r.filter((x) => x.cumple).length;
  const gana = suma(r), ahora = suma(res.__actual);
  const marca = (b) => `<span class="pac-ok pac-ok--${b ? "si" : "no"}">${ico(b ? "i-ok" : "i-mal")}</span>`;
  const pct = (x) => `${Math.round(x * 100)} %`;
  caja.innerHTML = `
    <div class="selector pac-selector" role="tablist">${ops.map((o) => `<button type="button" role="tab" data-id="${esc(o.id)}" aria-selected="${o.id === pacEstado.opcion}">${esc(o.t)}</button>`).join("")}</div>

    <div class="pac-veredicto pac-veredicto--${anios === 3 ? "si" : anios ? "parte" : "no"}">
      <div class="pac-veredicto__sello">${ico(anios === 3 ? "i-ok" : anios ? "i-medio" : "i-mal")}</div>
      <div>
        <h2>${anios === 3 ? "Cumples los 3 años" : anios ? `Cumples ${anios} de 3 años` : "No cumples el ecorrégimen"}</h2>
        <p>${anios === 3 ? "Tu explotación tendría legumbre todos los años." : "El ecorrégimen pide legumbre cada año en al menos el 10 % de tu tierra, no solo un año de cada tres."}</p>
      </div>
      <div class="pac-veredicto__cifra"><strong>${eur(gana)}</strong><span>en ayudas en 3 campañas${pacEstado.opcion !== "__actual" ? `<br>${gana - ahora >= 0 ? "+" : "−"}${eur(Math.abs(gana - ahora))} frente a lo de ahora` : ""}</span></div>
    </div>

    <div class="pac-ajustes">
      <label>Tierra de cultivo de toda tu explotación
        <span class="pac-campo"><input type="number" id="pac-total" min="${p.superficie_ha}" step="0.1" value="${esc(String(total))}" inputmode="decimal"> ha</span>
        <small>Esta parcela: ${num(p.superficie_ha)} ha. Si tienes más tierras, ponlas aquí.</small>
      </label>
      <label class="pac-check"><input type="checkbox" id="pac-plurianual" ${pacEstado.plurianual ? "checked" : ""}> Me comprometo a repetirlo al año siguiente <small>+${PAC.eco_plurianual} €/ha</small></label>
    </div>

    <div class="pac-tabla-marco"><table class="pac-tabla">
      <thead><tr><th>Campaña</th><th>Cambia de cultivo<small>mín. ${pct(PAC.rotacion_min)}</small></th><th>Especies mejorantes<small>mín. ${pct(PAC.mejorantes_min)}</small></th><th>Leguminosas<small>mín. ${pct(PAC.leguminosas_min)}</small></th><th>Ayudas</th></tr></thead>
      <tbody>${r.map((x) => `<tr class="${x.cumple ? "pac-fila--si" : ""}">
        <th><strong>${esc(nombre(x.c))}</strong><span>${x.anio}-${String(x.anio + 1).slice(2)}</span></th>
        <td data-l="Cambia de cultivo">${marca(x.ok.rotacion)}<b>${pct(x.rota)}</b></td>
        <td data-l="Mejorantes">${marca(x.ok.mejorantes)}<b>${pct(x.leg)}</b></td>
        <td data-l="Leguminosas">${marca(x.ok.leguminosas)}<b>${pct(x.leg)}</b></td>
        <td class="pac-euros" data-l="Ayudas"><strong>${eur(x.eco + x.asociada)}</strong>${x.eco ? `<span>Ecorrégimen ${eur(x.eco)}</span>` : `<span class="pac-falta">Te faltan ${num(x.faltaLeg)} ha de legumbre</span>`}${x.asociada ? `<span>Ayuda legumbre ${eur(x.asociada)}</span>` : ""}</td>
      </tr>`).join("")}</tbody>
    </table></div>

    ${anios < 3 ? `<div class="pac-consejo">${ico("i-brote")}<p><strong>Para cobrar todos los años:</strong> escalona. Pon legumbre cada año en una parte distinta de tu tierra, al menos ${num(PAC.mejorantes_min * total)} ha. Así cada parcela tiene su año de legumbre y la explotación cumple siempre.</p></div>` : ""}

    <div class="pac-reglas">
      <div><strong>${pct(PAC.rotacion_min)}</strong><span>de tu tierra cambia de cultivo cada año</span></div>
      <div><strong>${pct(PAC.mejorantes_min)}</strong><span>con especies mejorantes</span></div>
      <div><strong>${pct(PAC.leguminosas_min)}</strong><span>de ese total, leguminosas</span></div>
      <div><strong>${num(PAC.eco_tramo1, 2)} €</strong><span>por ha de ecorrégimen en secano (primeras ${PAC.eco_umbral_ha} ha)</span></div>
      <div><strong>${num(PAC.legumbres_eur_ha, 0)} €</strong><span>por ha de lenteja o garbanzo</span></div>
      <div><strong>${num(PAC.resto_leg_eur_ha, 0)} €</strong><span>por ha de guisante, habas, yeros…</span></div>
    </div>
    <p class="nota">Orientativo. Calculamos como si el resto de tu tierra no cambiara de cultivo ni tuviera legumbre. El ecorrégimen se cobra por toda la tierra de cultivo; la ayuda asociada, solo por las hectáreas de legumbre. Las cifras cambian cada campaña: confírmalo con tu técnico al hacer la solicitud única. No incluye la práctica de siembra directa.</p>
    <p class="nota">Fuentes: ${PAC.fuentes.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join(" · ")}</p>`;
  caja.querySelectorAll(".pac-selector button").forEach((b) => b.addEventListener("click", () => { pacEstado.opcion = b.dataset.id; mostrarPac(); }));
  $("#pac-total").addEventListener("change", (e) => { pacEstado.total = Number(String(e.target.value).replace(",", ".")); mostrarPac(); });
  $("#pac-plurianual").addEventListener("change", (e) => { pacEstado.plurianual = e.target.checked; mostrarPac(); });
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
  document.addEventListener("focusin", (e) => {
    const t = e.target.closest?.("[data-globo]");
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
  iniciarCampanas(); iniciarAyudas();
  $("#form-entrar").addEventListener("submit", entrar);
  $("#formulario").addEventListener("submit", analizar);
  if (CFG.API_URL) $("#btn-ejemplo").textContent = "Probar con una parcela real de ejemplo";
  $("#btn-ejemplo").addEventListener("click", () => {
    const f = $("#form-entrar");
    Object.entries(CFG.API_URL ? { provincia: 47, municipio: 136, agregado: 0, zona: 0, poligono: 2, parcela: 12, recinto: 2 } : { provincia: 47, municipio: 86, agregado: 0, zona: 0, poligono: 12, parcela: 34, recinto: 1 }).forEach(([k, v]) => (f.elements[k].value = v));
    f.requestSubmit();
  });
  $("#btn-salir").addEventListener("click", salir);
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-ir]"); if (b) irA(b.dataset.ir); });
  $("#boton-imprimir").addEventListener("click", () => window.print());
  estado.parcela = leerParcela();
  window.addEventListener("hashchange", enrutar);
  enrutar();
});
