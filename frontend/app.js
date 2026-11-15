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
  estado.parcela = null; estado.datos = null; estado.pintada = null;
  try { localStorage.removeItem("sovrharvest.parcela"); } catch { /* nada */ }
  $("#resultados").hidden = true; estado.datos = null;
  location.hash = "#/entrar";
}

// ---------- SIGPAC ----------
const CLAVES_REF = ["provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto"];
const NOMBRES_REF = ["Provincia", "Municipio", "Agregado", "Zona", "Polígono", "Parcela", "Recinto"];

// Acepta "47 136 0 0 2 12 2", "47:136:0:0:2:12:2", "47-136-2-12"... (4 números: agregado y zona 0, recinto 1; 5: con recinto)
function partirRef(texto) {
  const n = (texto.match(/\d+/g) || []).map(Number);
  if (n.length === 7) return n;
  if (n.length === 4) return [n[0], n[1], 0, 0, n[2], n[3], 1];
  return null;
}

function construirFormSigpac(form, texto) {
  const p = form.dataset.prefijo;
  form.innerHTML = `
    <label class="ref-caja__titulo" for="${p}-ref">Referencia SIGPAC</label>
    <input class="ref-caja" id="${p}-ref" name="ref" autocomplete="off" spellcheck="false" inputmode="numeric" placeholder="47 136 0 0 2 12 2" required>
    <div class="ref-vista" aria-live="polite">${NOMBRES_REF.map((t, i) => `<span class="ref-vista__seg" data-i="${i}"><b>·</b><small>${t}</small></span>`).join("")}</div>
    <p class="ayuda-ref">Los 7 números separados por espacios, guiones o dos puntos. Si solo pones 4 (provincia, municipio, polígono y parcela), agregado y zona serán 0 y recinto 1.</p>
    <button type="submit" class="btn btn--principal">${esc(texto)}</button>`;
  const caja = form.elements.ref;
  const vista = () => {
    const crudo = (caja.value.match(/\d+/g) || []).map(Number);
    const ref = crudo.length === 7 ? crudo : null;
    form.querySelectorAll(".ref-vista__seg").forEach((seg, i) => {
      const v = crudo[i];
      seg.querySelector("b").textContent = v ?? "·";
      seg.classList.toggle("ref-vista__seg--lleno", v !== undefined);
      seg.classList.toggle("ref-vista__seg--siguiente", !ref && i === crudo.length);
      seg.title = i === 0 && PROVINCIAS[v] ? PROVINCIAS[v] : "";
    });
    const prov = (ref || crudo)[0];
    form.querySelector('.ref-vista__seg[data-i="0"] small').textContent = PROVINCIAS[prov] || "Provincia";
  };
  caja.addEventListener("input", vista);
  form.ponerRef = (r) => { caja.value = CLAVES_REF.map((k) => r[k] ?? 0).join(" "); vista(); };
  vista();
}

function leerFormSigpac(form) {
  const ref = partirRef(form.elements.ref.value);
  if (!ref) throw new Error("Escribe la referencia completa: provincia, municipio, polígono y parcela como mínimo.");
  if (!PROVINCIAS[ref[0]]) throw new Error(`La provincia ${ref[0]} no es de Castilla y León (05 Ávila, 09 Burgos, 24 León, 34 Palencia, 37 Salamanca, 40 Segovia, 42 Soria, 47 Valladolid, 49 Zamora).`);
  return Object.fromEntries(CLAVES_REF.map((k, i) => [k, ref[i]]));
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
    if (r.status === 404) {
      const j = await r.json().catch(() => ({}));
      console.warn("SIGPAC:", j.detalle || j.error);
      throw new Error(`No encontramos esa parcela en el SIGPAC. Revisa los números.${j.detalle ? ` (${j.detalle})` : ""}`);
    }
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
  const satelite = L.tileLayer("https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}&format=image/jpeg", { maxZoom: 19, attribution: "Ortofoto PNOA © Instituto Geográfico Nacional" });
  const nombresSat = L.tileLayer("https://www.ign.es/wmts/ign-base?service=WMTS&request=GetTile&version=1.0.0&layer=IGNBaseOrto&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}&format=image/png", { maxZoom: 19, attribution: "© IGN" });
  const calles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" });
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
const VISTAS = { "#/entrar": "entrar", "#/mi-parcela": "parcela", "#/recomendacion": "reco" };
const SEGMENTOS = [["provincia", "Prov."], ["municipio", "Mun."], ["agregado", "Agr."], ["zona", "Zona"], ["poligono", "Pol."], ["parcela", "Parc."], ["recinto", "Rec."]];
const refHTML = (r) => `<div class="ref" aria-label="Referencia SIGPAC ${esc(refTexto(r))}">${SEGMENTOS.map(([k, t]) => `<span class="ref__seg ${k === "agregado" || k === "zona" ? "ref__seg--menor" : ""}"><b>${esc(r[k])}</b><small>${t}</small></span>`).join("")}</div>`;

async function enrutar() {
  const vista = VISTAS[location.hash] || (estado.parcela ? "parcela" : "entrar");
  if (!estado.parcela && vista !== "entrar") { location.hash = "#/entrar"; return; }
  document.querySelectorAll(".vista").forEach((v) => (v.hidden = v.id !== `vista-${vista}`));
  document.body.classList.toggle("modo-intro", vista === "entrar");
  const conSesion = Boolean(estado.parcela) && vista !== "entrar";
  $("#sesion").hidden = !conSesion; $("#nav-pag").hidden = !conSesion;
  $("#sesion-menu").hidden = true; $("#sesion-chip").setAttribute("aria-expanded", "false");
  document.querySelectorAll("#nav-pag a").forEach((a) => (a.dataset.pag === vista ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  if (conSesion) {
    const p = estado.parcela;
    $("#sesion-lugar").textContent = (p.lugar || "Tu parcela").split(",")[0];
    $("#sesion-ha").textContent = `${num(p.superficie_ha)} ha · ${p.regadio ? "regadío" : "secano"}`;
    $("#sesion-ref").innerHTML = `Referencia SIGPAC<b>${esc(refTexto(p.referencia))}</b>${esc(p.lugar || "")}`;
  }
  avisoEjemplo();
  window.scrollTo(0, 0);
  if (vista === "entrar") await mostrarEntrar();
  if (vista === "parcela") await mostrarParcela();
  if (vista === "reco") mostrarReco();
}

function mostrarReco() {
  const cargando = Boolean(estado.analizando);
  $("#reco-vacio").hidden = cargando || Boolean(estado.datos);
  $("#cargando").hidden = !cargando;
  $("#resultados").hidden = cargando || !estado.datos;
  if (!$("#resultados").hidden && cm.mapa) setTimeout(() => cm.mapa.invalidateSize(), 50);
}

function irA(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: SIN_MOVIMIENTO ? "auto" : "smooth", block: "start" });
}

function avisoEjemplo() {
  const ej = (estado.parcela?.origen === "ejemplo") || (estado.datos?.origen === "ejemplo");
  const av = $("#aviso-ejemplo");
  av.hidden = !ej || !estado.parcela || document.body.classList.contains("modo-intro");
  av.textContent = "Esta es la parcela de ejemplo, con datos inventados. Para ver una real, pulsa «Cambiar de parcela» y escribe su referencia SIGPAC o su dirección.";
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
    L.tileLayer("https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}&format=image/jpeg", { maxZoom: 19, attribution: "Ortofoto PNOA © Instituto Geográfico Nacional" }).addTo(intro.mapa);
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

function limpiarAvisosEntrada() { $("#error-entrar").hidden = true; }

// Nombre del sitio a partir de las coordenadas (OpenStreetMap)
async function direccionDe(centro) {
  if (!CFG.GEOCODER || !centro) return null;
  try {
    const q = new URLSearchParams({ format: "jsonv2", lat: centro.lat, lon: centro.lon, zoom: 16, "accept-language": "es" });
    const r = await fetch(`${CFG.GEOCODER}/reverse?${q}`);
    const j = await r.json(), a = j.address || {};
    const pueblo = a.village || a.town || a.city || a.municipality || a.hamlet;
    return [a.road, pueblo, a.province || a.state_district].filter(Boolean).join(", ") || null;
  } catch { return null; }
}

async function abrirParcela(p) {
  if (p.origen !== "ejemplo") p.lugar = (await direccionDe(p.centro)) || p.lugar;
  guardarParcela(p);
  estado.datos = null; $("#resultados").hidden = true;
  location.hash = "#/mi-parcela";
}

async function entrar(ev) {
  ev.preventDefault();
  limpiarAvisosEntrada();
  const boton = ev.target.querySelector("button[type=submit]");
  try {
    const ref = leerFormSigpac(ev.target);
    boton.disabled = true; boton.textContent = "Buscando tu parcela…";
    await abrirParcela(await buscarSigpac(ref));
  } catch (e) {
    $("#error-entrar").textContent = e.message; $("#error-entrar").hidden = false;
  } finally { boton.disabled = false; boton.textContent = "Entrar"; }
}

// ---------- buscar por dirección ----------
function cambiarModo(modo) {
  ["calle", "mapa", "sigpac"].forEach((m) => { $(`#tab-${m}`).setAttribute("aria-selected", m === modo); $(`#modo-${m}`).hidden = m !== modo; });
  limpiarAvisosEntrada();
  if (modo === "calle") $("#calle").focus();
}

// ---------- buscar la finca en el mapa ----------
const bm = { mapa: null, capa: null, parcela: null };
async function abrirBuscadorMapa(prov) {
  const geo = await cargarProvincias();
  geoCyl = geo;
  const caja = $("#buscador-mapa");
  caja.hidden = false; document.body.classList.add("sin-scroll");
  const sel = $("#buscador-provincia");
  sel.innerHTML = `<option value="">Toda Castilla y León</option>${Object.entries(PROVINCIAS).map(([c, n]) => `<option value="${c}" ${String(c) === String(prov) ? "selected" : ""}>${esc(n)}</option>`).join("")}`;
  if (!bm.mapa) {
    bm.mapa = L.map("mapa-buscador", { zoomControl: false, minZoom: 7, maxZoom: 19 });
    L.control.zoom({ position: "bottomright", zoomInTitle: "Acercar", zoomOutTitle: "Alejar" }).addTo(bm.mapa);
    L.tileLayer("https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}&format=image/jpeg", { maxZoom: 19, attribution: "Ortofoto PNOA © IGN" }).addTo(bm.mapa);
    L.tileLayer("https://www.ign.es/wmts/ign-base?service=WMTS&request=GetTile&version=1.0.0&layer=IGNBaseOrto&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}&format=image/png", { maxZoom: 19 }).addTo(bm.mapa);
    L.tileLayer.wms("https://idecyl.jcyl.es/geoserver/agricultura/wms", { layers: "spac_recinto_25", format: "image/png", transparent: true, version: "1.1.1", minZoom: 14, maxZoom: 19, attribution: "SIGPAC CyL © Junta de Castilla y León" }).addTo(bm.mapa);
    L.geoJSON(geo, { style: { color: "#f3f1e6", weight: 2, fillOpacity: 0 }, interactive: false }).addTo(bm.mapa);
    bm.mapa.on("click", pincharBuscador);
    bm.mapa.on("zoomend", () => {
      if (bm.parcela) return;
      $("#buscador-pista").hidden = false;
      $("#buscador-pista").textContent = bm.mapa.getZoom() >= 14 ? "Pincha en tu finca" : "Acércate con la rueda del ratón o con los dedos hasta ver las lindes y pincha en tu finca";
    });
  }
  centrarProvincia(prov);
  setTimeout(() => bm.mapa.invalidateSize(), 30);
}
function centrarProvincia(prov) {
  const f = geoCyl.features.find((x) => Number(x.properties.codigo) === Number(prov));
  bm.mapa.fitBounds(f ? L.geoJSON(f).getBounds() : [[40.08, -7.08], [43.24, -1.77]], { padding: [20, 20] });
  $("#buscador-pista").hidden = false;
  $("#buscador-pista").textContent = "Acércate con la rueda del ratón o con los dedos hasta ver las lindes y pincha en tu finca";
}
function cerrarBuscadorMapa() { $("#buscador-mapa").hidden = true; document.body.classList.remove("sin-scroll"); }

async function pincharBuscador(e) {
  const ficha = $("#buscador-ficha");
  if (bm.mapa.getZoom() < 14) { bm.mapa.setView(e.latlng, Math.min(bm.mapa.getZoom() + 3, 16)); return; }
  if (!CFG.API_URL) { ficha.hidden = false; ficha.innerHTML = `<p>Para buscar en el mapa hace falta la API. Usa la parcela de ejemplo o la referencia SIGPAC.</p>`; return; }
  ficha.hidden = false; ficha.innerHTML = `<p class="buscador-mapa__cargando">Buscando la parcela…</p>`;
  $("#mapa-buscador").classList.add("buscando");
  try {
    const r = await fetch(api(`/sigpac/punto?${new URLSearchParams({ lat: e.latlng.lat, lon: e.latlng.lng })}`));
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No hay ninguna parcela ahí.");
    const p = await r.json();
    p.lugar = (await direccionDe(p.centro)) || p.lugar;
    bm.parcela = p;
    if (bm.capa) bm.capa.remove();
    bm.capa = L.geoJSON(p.geometria, { style: { color: "#fff", weight: 3, fillColor: "#c28f22", fillOpacity: 0.45 } }).addTo(bm.mapa);
    $("#buscador-pista").hidden = true;
    ficha.innerHTML = `<div class="buscador-mapa__datos"><b>${esc(p.lugar || "Parcela")}</b><span>${num(p.superficie_ha)} ha · ${esc(p.uso_texto || p.uso_sigpac || "")} · SIGPAC ${esc(refTexto(p.referencia))}</span></div>
      <button type="button" class="btn btn--principal" id="btn-entrar-mapa">Entrar con esta parcela</button>`;
    $("#btn-entrar-mapa").onclick = async () => { $("#form-entrar").ponerRef(p.referencia); cerrarBuscadorMapa(); await abrirParcela(p); };
  } catch (err) {
    ficha.innerHTML = `<p>${esc(err.message)} Prueba a pinchar en el centro de tu finca.</p>`;
  } finally { $("#mapa-buscador").classList.remove("buscando"); }
}

async function buscarCalle(ev) {
  ev.preventDefault();
  limpiarAvisosEntrada();
  const texto = $("#calle").value.trim(), lista = $("#lista-calles");
  if (texto.length < 3) { $("#error-entrar").textContent = "Escribe la calle o el camino y el pueblo."; $("#error-entrar").hidden = false; return; }
  lista.innerHTML = `<li class="lista-calles__cargando">Buscando…</li>`;
  try {
    const q = new URLSearchParams({ format: "jsonv2", q: texto, countrycodes: "es", viewbox: "-7.1,43.25,-1.75,40.05", bounded: 1, limit: 5, addressdetails: 1, "accept-language": "es" });
    const res = await (await fetch(`${CFG.GEOCODER}/search?${q}`)).json();
    if (!res.length) { lista.innerHTML = ""; throw new Error("No encontramos esa dirección en Castilla y León. Prueba con el nombre del camino o del paraje y el pueblo."); }
    lista.innerHTML = res.map((r, i) => {
      const a = r.address || {}, principal = r.name || a.road || r.display_name.split(",")[0];
      const resto = [a.village || a.town || a.city || a.municipality, a.province].filter(Boolean).join(", ");
      return `<li><button type="button" data-i="${i}">${ico("i-pin")}<span><b>${esc(principal)}</b><small>${esc(resto)}</small></span></button></li>`;
    }).join("");
    lista.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => elegirCalle(res[b.dataset.i], b)));
  } catch (e) {
    $("#error-entrar").textContent = e.message || "No se pudo buscar la dirección."; $("#error-entrar").hidden = false;
  }
}

async function elegirCalle(r, boton) {
  limpiarAvisosEntrada();
  if (!CFG.API_URL) { $("#error-entrar").textContent = "Para buscar por dirección hace falta conectar la API. Con datos de ejemplo usa la referencia SIGPAC."; $("#error-entrar").hidden = false; return; }
  boton.classList.add("cargando"); boton.disabled = true;
  try {
    const resp = await fetch(`${CFG.API_URL.replace(/\/$/, "")}/sigpac/punto?${new URLSearchParams({ lat: r.lat, lon: r.lon })}`);
    if (!resp.ok) throw new Error((await resp.json().catch(() => ({}))).error || "No hay ninguna parcela SIGPAC en ese punto.");
    const p = await resp.json();
    // La misma finca con su referencia SIGPAC: se rellena el formulario
    $("#form-entrar").ponerRef(p.referencia);
    await abrirParcela(p);
  } catch (e) {
    $("#error-entrar").textContent = e.message; $("#error-entrar").hidden = false;
  } finally { boton.classList.remove("cargando"); boton.disabled = false; }
}

// Parcela que se está viendo: la mía o una que se ha pinchado en el mapa
const activa = () => estado.activa || estado.parcela;
const esMia = (p) => Boolean(p?.referencia && estado.parcela) && refTexto(p.referencia) === refTexto(estado.parcela.referencia);

function pintarFicha(p, cargando = false) {
  const mia = esMia(p);
  $("#ficha-parcela").classList.toggle("ficha-parcela--otra", !mia);
  if (cargando) { $("#ficha-parcela").innerHTML = `<p class="ficha-parcela__lugar">${ico("i-pin")} Buscando la parcela…</p><h1>Otra parcela</h1><div class="ficha-cargando"></div>`; return; }
  $("#ficha-parcela").innerHTML = `
    <p class="ficha-parcela__lugar">${ico("i-pin")} ${esc(p.lugar || "")}</p>
    <h1>${mia ? "Tu parcela" : "Otra parcela"}</h1>
    ${refHTML(p.referencia)}
    <div class="ficha-datos">
      <div><strong>${num(p.superficie_ha)}</strong><span>hectáreas</span></div>
      <div><strong>${p.regadio ? "Regadío" : "Secano"}</strong><span>${esc(p.uso_texto || p.uso_sigpac || "")}</span></div>
    </div>
    <div class="botones">
      ${mia ? `<button type="button" class="btn btn--oscuro" id="btn-sembrar">${ico("i-brote")} Qué me conviene sembrar</button>
      <button type="button" class="btn btn--claro" id="btn-region">Toda la región</button>`
    : `<button type="button" class="btn btn--oscuro" id="btn-sembrar">${ico("i-brote")} Qué conviene aquí</button>
      <button type="button" class="btn btn--claro" id="btn-volver">Volver a mi parcela</button>`}
    </div>
    <p class="ficha-pista">${mia ? "Pincha otra parcela en el mapa para ver sus datos." : "Tu parcela sigue marcada en rojo."}</p>`;
  const mapa = estado.mapas["mapa-parcela"];
  const hueco = window.innerWidth > 860 ? { paddingTopLeft: [380, 40], paddingBottomRight: [40, 40] } : { padding: [30, 30] };
  const acercar = () => mapa.flyToBounds(L.geoJSON(p.geometria).getBounds(), { maxZoom: 17, duration: SIN_MOVIMIENTO ? 0 : 1.2, ...hueco });
  $("#btn-sembrar").onclick = () => $("#paso-siembra").scrollIntoView({ behavior: SIN_MOVIMIENTO ? "auto" : "smooth", block: "start" });
  if ($("#btn-region")) $("#btn-region").onclick = () => mapa.flyToBounds([[40.08, -7.08], [43.24, -1.77]], { duration: SIN_MOVIMIENTO ? 0 : 1.2 });
  if ($("#btn-volver")) $("#btn-volver").onclick = () => elegirParcela(estado.parcela);
  document.querySelector(`#formulario input[name=riego][value=${p.regadio ? "regadio" : "secano"}]`).checked = true;
  estado.lugar = p.lugar;
  return acercar;
}

async function elegirParcela(p) {
  const mapa = estado.mapas["mapa-parcela"];
  estado.activa = esMia(p) ? null : p;
  if (estado.capas.activa) { estado.capas.activa.remove(); estado.capas.activa = null; }
  if (!esMia(p)) {
    estado.capas.activa = L.geoJSON(p.geometria, { style: { color: "#f3f1e6", weight: 3, fillColor: "#2f6e99", fillOpacity: 0.35 } }).addTo(mapa);
    estado.capas.recinto.eachLayer((l) => l.bringToFront?.());
  }
  const acercar = pintarFicha(p);
  acercar();
  // Si ya había un análisis, se repite para la parcela elegida sin mover la página
  if (estado.datos) await analizar(null, { quieto: true });
}

async function pincharMapa(e) {
  if (!CFG.API_URL) { aviso("Para ver otras parcelas hace falta conectar la API."); return; }
  if (estado.buscandoClic) return;
  estado.buscandoClic = true;
  $("#mapa-parcela").classList.add("buscando");
  pintarFicha({}, true);
  try {
    const r = await fetch(`${CFG.API_URL.replace(/\/$/, "")}/sigpac/punto?${new URLSearchParams({ lat: e.latlng.lat, lon: e.latlng.lng })}`);
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No hay ninguna parcela SIGPAC ahí.");
    const p = await r.json();
    p.lugar = (await direccionDe(p.centro)) || p.lugar;
    await elegirParcela(p);
  } catch (err) {
    pintarFicha(activa());
    aviso(err.message);
  } finally { $("#mapa-parcela").classList.remove("buscando"); estado.buscandoClic = false; }
}

function aviso(texto) {
  let t = $("#aviso-mapa");
  if (!t) { t = document.createElement("div"); t.id = "aviso-mapa"; t.className = "aviso-mapa"; t.setAttribute("role", "status"); $(".parcela-hero").appendChild(t); }
  t.textContent = texto; t.hidden = false;
  clearTimeout(t._t); t._t = setTimeout(() => (t.hidden = true), 4000);
}

async function mostrarParcela() {
  const p = estado.parcela;
  if (estado.pintada === refTexto(p.referencia) && estado.mapas["mapa-parcela"]) { setTimeout(() => estado.mapas["mapa-parcela"].invalidateSize(), 30); return; }
  estado.pintada = refTexto(p.referencia);
  estado.activa = null;
  const { mapa } = await pintarCastilla("mapa-parcela", p.referencia.provincia);
  if (estado.capas.recinto) estado.capas.recinto.remove();
  if (estado.capas.activa) { estado.capas.activa.remove(); estado.capas.activa = null; }
  estado.capas.recinto = dibujarRecinto(mapa, p, "#b83a2c", `Tu parcela · ${num(p.superficie_ha)} ha`);
  $("#localizador").innerHTML = localizadorSVG(p);
  if (!mapa._clicParcela) { mapa.on("click", pincharMapa); mapa._clicParcela = true; }
  const acercar = pintarFicha(p);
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
  // La parcela de ejemplo (inventada) siempre usa los datos de ejemplo, haya API o no
  if (CFG.API_URL && parcela.origen !== "ejemplo") {
    const ref = parcela.referencia_texto || ["provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto"].map((k) => parcela.referencia[k] ?? 0).join("-");
    const q = new URLSearchParams({ referencia: ref, rotacion: r.rotacion.join(","), riego: r.riego, prioridad: r.prioridad });
    const resp = await fetch(`${CFG.API_URL.replace(/\/$/, "")}/analyze?${q}`);
    if (resp.status === 422) {
      const j = await resp.json().catch(() => ({}));
      throw new Error((j.avisos || []).join(". ") || j.error || "esta parcela no se puede analizar");
    }
    if (!resp.ok) throw new Error(`el servidor respondió ${resp.status}`);
    return resp.json();
  }
  if (CFG.API_URL && parcela.origen === "ejemplo" && parcela.centro) {
    try {
      const q = new URLSearchParams({ lat: parcela.centro.lat, lon: parcela.centro.lon, rotacion: r.rotacion.join(","), riego: r.riego, prioridad: r.prioridad });
      const resp = await fetch(`${CFG.API_URL.replace(/\/$/, "")}/analyze?${q}`);
      if (resp.ok) return resp.json();
    } catch { /* sin API: datos del archivo */ }
  }
  const resp = await fetch(`../contrato/${parcela.analisis || "ejemplo.json"}`);
  if (!resp.ok) throw new Error("no se encuentran los datos de ejemplo");
  const d = await resp.json();
  d.rotacion_actual.cultivos = r.rotacion;
  return d;
}

async function analizar(ev, { quieto = false } = {}) {
  ev?.preventDefault();
  const err = $("#error-form"); err.hidden = true;
  if (!quieto) { estado.analizando = true; if (location.hash !== "#/recomendacion") location.hash = "#/recomendacion"; else mostrarReco(); }
  else $("#resultados").classList.add("resultados--cargando");
  try {
    const [d] = await Promise.all([cargarAnalisis(activa(), leerRotacion()), esperar(quieto ? 300 : 900)]);
    estado.datos = d;
    pintar(d);
    avisoEjemplo();
    cambiarPestana("reco", false);
  } catch (e) {
    err.textContent = `No hemos podido analizar ${esMia(activa()) ? "tu parcela" : "esta parcela"}: ${e.message}.`;
    err.hidden = false;
    if (!quieto) location.hash = "#/mi-parcela";
  } finally {
    estado.analizando = false;
    $("#resultados").classList.remove("resultados--cargando");
    if (location.hash === "#/recomendacion") { mostrarReco(); window.scrollTo(0, 0); }
  }
}

// ---------- 3. resultados ----------
const precioMercado = (d) => d.economia?.precio_n?.valor_eur_kg_n ?? d.economia?.precio_n_defecto_eur_kg ?? 1.2;
const precioN = (d) => precioMercado(d) * (estado.factorN ?? 1);
// Ranking ordenado con el precio del abono elegido (el del motor usa el de mercado)
// Puntuación de 0 a 100 con tres factores: dinero (50 %), clima de tu zona (30 %) y tu tierra (20 %)
const PESOS = { dinero: 0.5, clima: 0.3, tierra: 0.2 };
const NIVEL_NUM = { bien: 1, regular: 0.5, mal: 0 };
function puntuaciones(d) {
  const r = d.ranking || [];
  const vs = r.map((l) => valor(l, d)), min = Math.min(...vs), max = Math.max(...vs);
  const n = Math.max(1, Math.min(15, (d.clima?.anios || []).length || 15));
  return Object.fromEntries(r.map((l) => {
    const dinero = max > min ? (valor(l, d) - min) / (max - min) : 1;
    const clima = Math.min(1, (l.anios_buenos_15 ?? 0) / n);
    const tierra = NIVEL_NUM[l.factores?.suelo?.nivel] ?? 0.5;
    return [l.cultivo, { dinero, clima, tierra, total: Math.round(100 * (PESOS.dinero * dinero + PESOS.clima * clima + PESOS.tierra * tierra)) }];
  }));
}
const ordenar = (d) => {
  const p = puntuaciones(d);
  return [...(d.ranking || [])].sort((a, b) => p[b.cultivo].total - p[a.cultivo].total || valor(b, d) - valor(a, d)).map((l, i) => ({ ...l, puesto: i + 1, nota: p[l.cultivo] }));
};
const medidor = (v) => `<span class="medidor" aria-hidden="true">${[0, 1, 2, 3, 4].map((i) => `<i class="${v * 5 > i + 0.25 ? "lleno" : ""}"></i>`).join("")}</span>`;
const nivelTxt = (v) => (v >= 0.75 ? "muy bien" : v >= 0.45 ? "bien" : v >= 0.2 ? "regular" : "flojo");
const ESCENARIOS_N = [[0.7, "−30 %"], [1, "Actual"], [1.3, "+30 %"], [1.6, "+60 %", "como en 2022"]];
const valor = (l, d) => l.valor_base_eur_ha_3c + l.credito_n_kg_ha * precioN(d);

function pintar(d) {
  const av = $("#aviso-ejemplo");
  av.hidden = d.origen !== "ejemplo";
  av.textContent = d.origen === "ejemplo" ? "Esta es la parcela de ejemplo, con datos inventados. Para ver una real, pulsa «Cambiar de parcela» y escribe su referencia SIGPAC o su dirección." : "";
  estado.factorN = 1;
  estado.seleccion = d.ranking?.[0]?.cultivo || null;
  estado.plan = estado.seleccion;
  pintarVeredicto(d);
  pintarComparar(d);
  pintarDetalle(d);
  pintarPrimaveras(d.clima);
  pintarSelectorPlan(d);
  pintarPlan(d);
  pintarTierra(d.suelo);
  $("#avisos").innerHTML = "";
  estado.simLeg = null;
  pintarSimulador(d); pintarSanidad(d); pintarCerealDespues(d);
  estado.riesgoPintado = false;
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

function cambiarPrecioN(f) {
  estado.factorN = f;
  const d = estado.datos;
  pintarVeredicto(d); pintarComparar(d); pintarDetalle(d); pintarSimulador(d);
}

function pintarVeredicto(d) {
  setTimeout(() => document.querySelectorAll(".precio-abono__opciones button").forEach((b) => (b.onclick = () => cambiarPrecioN(Number(b.dataset.f)))), 0);
  d = { ...d, ranking: ordenar(d) };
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
      <div class="precio-abono">
        <p>¿Y si cambia el precio del abono? <span>Ahora ${num(precioMercado(d), 2)} €/kg de nitrógeno${pn?.fecha ? `, ${esc(pn.fecha.slice(0, 7).split("-").reverse().join("/"))}` : ""}${pn?.url ? ` · <a href="${esc(pn.url)}" target="_blank" rel="noopener">fuente</a>` : ""}</span></p>
        <div class="precio-abono__opciones" role="radiogroup" aria-label="Precio del abono">${ESCENARIOS_N.map(([f, t, x]) => `<button type="button" role="radio" data-f="${f}" aria-checked="${(estado.factorN ?? 1) === f}" title="${x || ""}"><b>${t}</b><small>${num(precioMercado(d) * f, 2)} €/kg</small></button>`).join("")}</div>
      </div>
      <details class="como-calculamos"><summary>¿Cómo lo calculamos?</summary><ol>
        <li>Quitamos las legumbres que no aguantan tu tierra.</li>
        <li>Contamos los años malos de cada una por sequía, calor o heladas. Los últimos 15 años pesan la mitad.</li>
        <li>Sumamos 3 campañas: cosecha × precio − costes + abono ahorrado.</li>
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

// ---------- ranking: de mejor a peor ----------
const MEDALLA = ["oro", "plata", "bronce"];
const ordinal = (n) => `${n}.ª`;
function resumenLeg(l) {
  const partes = [];
  partes.push(l.anios_buenos_15 >= 12 ? "Aguanta bien el clima de tu zona" : l.anios_buenos_15 >= 8 ? "Sale bien la mayoría de los años" : "Falla bastantes años en tu zona");
  partes.push(`deja ${l.credito_n_kg_ha} kg de abono`);
  return partes.join(" · ");
}

function pintarComparar(d) {
  const ranking = ordenar(d), desc = d.descartadas || [];
  const actual = d.rotacion_actual.valor_eur_ha_3c;
  const difs = ranking.map((l) => valor(l, d) - actual);
  $("#ranking").dataset.pesos = "";
  const maxAbs = Math.max(1, ...difs.map(Math.abs));
  $("#ranking").innerHTML = ranking.map((l, i) => {
    const dif = difs[i];
    return `<li><button type="button" class="puesto-fila ${i < 3 ? `puesto-fila--${MEDALLA[i]}` : ""}" data-col="${esc(l.cultivo)}" aria-pressed="${l.cultivo === estado.seleccion}">
      <span class="puesto-fila__num">${l.puesto}</span>
      <span class="puesto-fila__txt"><strong>${esc(nombre(l.cultivo))}</strong>
        <span class="puesto-fila__notas"><span>${medidor(l.nota.dinero)}Dinero</span><span>${medidor(l.nota.clima)}Clima</span><span>${medidor(l.nota.tierra)}Tierra</span></span></span>
      <span class="puesto-fila__eur ${dif >= 0 ? "positivo" : "negativo"}"><em class="puesto-fila__nota">${l.nota.total}<small>/100</small></em><b>${dif >= 0 ? "+" : "−"}${eur(Math.abs(dif))}</b><small>por ha frente a lo de ahora</small>
        <i class="puesto-fila__barra"><i style="width:${(Math.abs(dif) / maxAbs) * 100}%"></i></i></span>
    </button></li>`;
  }).join("") + (desc.length ? `<li class="ranking__sep">No valen para tu tierra</li>` + desc.map((x) => `<li><div class="puesto-fila puesto-fila--no">
      <span class="puesto-fila__num">${ico("i-mal")}</span>
      <span class="puesto-fila__txt"><strong>${esc(x.nombre)}</strong><small>${esc(x.motivo)}</small></span></div></li>`).join("") : "");
  $("#ranking").querySelectorAll("button.puesto-fila").forEach((b) => b.addEventListener("click", () => {
    estado.seleccion = b.dataset.col;
    $("#ranking").querySelectorAll("button.puesto-fila").forEach((x) => x.setAttribute("aria-pressed", x === b));
    pintarDetalle(d);
    if (window.innerWidth < 960) $("#detalle").scrollIntoView({ behavior: SIN_MOVIMIENTO ? "auto" : "smooth", block: "start" });
  }));
}

function pintarDetalle(d) {
  const orden = ordenar(d);
  const l = orden.find((x) => x.cultivo === estado.seleccion);
  if (!l) { $("#detalle").innerHTML = ""; return; }
  const top = orden[0];
  const dif = valor(l, d) - d.rotacion_actual.valor_eur_ha_3c;
  const frenteTop = l.puesto > 1 ? valor(top, d) - valor(l, d) : 0;
  const nom = nombre(l.cultivo), nomMin = nom.toLowerCase();
  const sinRiesgo = /sin riesgo/i.test(l.riesgo_principal || "");
  const frase = `${dif >= 0 ? `Con ${nomMin} ganarías unos <b>${eur(dif)} más por hectárea</b> en tres campañas` : `Con ${nomMin} ganarías unos <b>${eur(-dif)} menos por hectárea</b> en tres campañas`} que con lo que siembras ahora. En los últimos 15 años, en tu zona, habría salido bien <b>${l.anios_buenos_15} de 15</b> veces${l.puesto > 1 ? `. Deja ${eur(frenteTop)} menos por hectárea que la ${nombre(top.cultivo).toLowerCase()}, la primera opción` : ""}.`;
  const anio0 = CFG.CAMPANA_INICIAL;
  $("#detalle").innerHTML = `
    <header class="detalle__cabeza">
      <span class="detalle__medalla ${l.puesto <= 3 ? `detalle__medalla--${MEDALLA[l.puesto - 1]}` : ""}">${l.puesto}</span>
      <div><p class="detalle__puesto">${l.puesto === 1 ? "La mejor opción para tu parcela" : `${ordinal(l.puesto)} opción para tu parcela`}</p>
      <h3>${esc(nom)}</h3></div>
    </header>
    <p class="detalle__frase">${frase}</p>
    <div class="detalle__plan">${l.rotacion.map((c, i) => `<div class="${LEGUMINOSAS.includes(c) ? "es-leg" : ""}"><small>${anio0 + i}-${String(anio0 + i + 1).slice(2)}</small><strong>${esc(nombre(c))}</strong></div>`).join(`<span aria-hidden="true">→</span>`)}</div>
    <div class="cifras-leg">
      <div><strong class="${dif >= 0 ? "positivo" : "negativo"}">${dif >= 0 ? "+" : "−"}${eur(Math.abs(dif))}</strong>por hectárea en 3 campañas</div>
      <div><strong>${l.anios_buenos_15} de 15</strong>años que habría salido bien</div>
      <div><strong>${l.credito_n_kg_ha} kg</strong>de nitrógeno gratis para el cereal ${tip("n")}</div>
    </div>
    <h4 class="detalle__sub">Su nota: ${l.nota.total} de 100</h4>
    <div class="desglose">
      ${[["dinero", "Dinero", `${dif >= 0 ? "+" : "−"}${eur(Math.abs(dif))}/ha frente a lo de ahora`], ["clima", "Clima de tu zona", `${l.anios_buenos_15} de 15 años buenos`], ["tierra", "Tu tierra", esc(l.factores?.suelo?.texto || "")]].map(([k, t, x]) => `
        <div class="desglose__fila"><span class="desglose__nombre">${t}<small>${Math.round(PESOS[k] * 100)} % de la nota</small></span>
        <span class="desglose__barra"><i style="width:${Math.round(l.nota[k] * 100)}%"></i></span><span class="desglose__txt"><b>${nivelTxt(l.nota[k])}</b>${x}</span></div>`).join("")}
    </div>
    <h4 class="detalle__sub">Por qué</h4>
    <ul class="historia">${l.motivos.map((m) => `<li>${ico("i-brote")}<span>${esc(m)}</span></li>`).join("")}</ul>
    <div class="ficha">
      <div class="ficha__item ${sinRiesgo ? "ficha__item--ok" : "ficha__item--riesgo"}"><b>${sinRiesgo ? "Riesgos" : "Lo que puede salir mal"}</b>${esc(l.riesgo_principal)}</div>
      <div class="ficha__item ficha__item--falta"><b>Lo que aún no sabemos</b><ul>${l.datos_que_faltan.map((m) => `<li>${esc(m)}</li>`).join("")}</ul></div>
      <div class="ficha__item ficha__item--tecnico"><b>Pregúntale a tu técnico</b>${esc(l.revisar_con_tecnico)}</div>
    </div>`;
}

function pintarPrimaveras(c) {
  // Cada serie con sus propios años: la lluvia tiene 40; calor y heladas, desde 2000 (null antes)
  const serie = (vals) => c.anios.map((a, i) => ({ a, v: vals?.[i] })).filter((x) => x.v !== null && x.v !== undefined);
  const lluvia = serie(c.lluvia_primavera_mm), calor = serie(c.dias_calor_mayo_30);
  const seca = c.umbral_primavera_seca_mm ?? 120, humeda = c.umbral_primavera_humeda_mm ?? 180;
  const deCada10 = (t, fn) => (t.length ? Math.round((t.filter((x) => fn(x.v)).length / t.length) * 10) : 0);
  const iconos = (n, clase) => `<span class="de10">${Array.from({ length: 10 }, (_, i) => `<i class="${i < n ? clase : ""}"></i>`).join("")}</span>`;
  const mosaico = (t, cat, valor, unidad) => `<div class="mosaico">${t.map((x) => `<button type="button" class="tesela tesela--${cat(x.v)}" data-globo="${esc(`${x.a}: ${valor(x.v)} ${unidad}`)}" aria-label="${esc(`${x.a}: ${valor(x.v)} ${unidad}`)}"><small>${x.a}</small><b>${valor(x.v)}</b></button>`).join("")}</div>`;
  const bloque = ({ icono, titulo, ayuda, s, cat, mala, claseMala, txtMala, valor, unidad, leyenda }) => {
    const corte = Math.max(0, s.length - 15), antes = s.slice(0, corte), ahora = s.slice(corte);
    const nA = deCada10(antes, mala), nH = deCada10(ahora, mala);
    const cambio = nH > nA ? "Ahora pasa más a menudo" : nH < nA ? "Ahora pasa menos" : "Pasa igual que antes";
    return `<article class="clima2">
      <header class="clima2__cabeza"><h3>${ico(icono)} ${titulo} ${tip(ayuda)}</h3><span class="clima2__cambio clima2__cambio--${nH > nA ? "peor" : nH < nA ? "mejor" : "igual"}">${cambio}</span></header>
      <div class="clima2__comparar">
        <div><small>Antes (${antes[0]?.a ?? ""}-${antes[antes.length - 1]?.a ?? ""})</small><strong>${nA} de cada 10</strong>${iconos(nA, claseMala)}<span>${txtMala}</span></div>
        <div class="clima2__ahora"><small>Ahora (últimos 15 años)</small><strong>${nH} de cada 10</strong>${iconos(nH, claseMala)}<span>${txtMala}</span></div>
      </div>
      <div class="clima2__mosaicos">
        ${antes.length ? `<div><p class="clima2__sub">Antes</p>${mosaico(antes, cat, valor, unidad)}</div>` : ""}
        <div class="clima2__reciente"><p class="clima2__sub">Últimos 15 años</p>${mosaico(ahora, cat, valor, unidad)}</div>
      </div>
      <div class="clima-leyenda">${leyenda.map(([cl, t]) => `<span><i class="tesela--${cl}"></i>${t}</span>`).join("")}</div>
    </article>`;
  };
  $("#primaveras").innerHTML = `
    ${bloque({ icono: "i-gota", titulo: "Lluvia de marzo a mayo", ayuda: "seca", s: lluvia, cat: (v) => (v < seca ? "seca" : v > humeda ? "humeda" : "normal"), mala: (v) => v < seca, claseMala: "seca", txtMala: `primaveras secas (menos de ${seca} mm)`, valor: (v) => num(v, 0), unidad: "mm", leyenda: [["seca", `Seca, menos de ${seca} mm`], ["normal", "Normal"], ["humeda", `Húmeda, más de ${humeda} mm`]] })}
    ${calor.length ? bloque({ icono: "i-sol", titulo: "Calor en mayo, cuando florecen", ayuda: "flor", s: calor, cat: (v) => (v === 0 ? "calor0" : v <= 3 ? "calor1" : "calor2"), mala: (v) => v > 3, claseMala: "calor2", txtMala: "mayos con más de 3 días de más de 30 °C", valor: (v) => String(v), unidad: "días de más de 30 °C", leyenda: [["calor0", "Ningún día"], ["calor1", "1 a 3 días"], ["calor2", "Más de 3 días"]] }) : ""}`;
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
  const leyenda = `<div class="plan-leyenda" aria-label="Leyenda">
      <div class="plan-leyenda__grupo"><span class="plan-leyenda__titulo">En el campo</span>
        <span><i class="sw sw--leg"></i>Legumbre</span><span><i class="sw sw--cer"></i>Cereal</span><span><i class="sw sw--flor"></i>Floración</span><span><i class="sw sw--ras"></i>Rastrojo</span></div>
      <div class="plan-leyenda__grupo"><span class="plan-leyenda__titulo">Peligros</span>
        <span>${ico("i-gota")}Sequía</span><span>${ico("i-sol")}Calor</span><span>${ico("i-hielo")}Helada</span>
        <span class="plan-leyenda__escala"><i class="riesgo--alto"></i><i class="riesgo--medio"></i><i class="riesgo--bajo"></i>de frecuente a raro</span></div>
    </div>`;
  $("#plan").innerHTML = `${leyenda}<div class="plan-marco">${meses}${filas}</div>`;
  $("#plan-nota").textContent = "";
}

// Rangos de pH de cada legumbre: Univ. de León, Vida Rural 2009
const PH_LEG = { lenteja: [5.5, 9], guisante: [5.5, 8], garbanzo: [6, 9], habas: [6, 9], altramuz: [0, 6.8] };
function pintarTierra(s) {
  if (!s) {
    $("#tierra").innerHTML = `<p class="nota">No hemos podido obtener los datos de suelo de esta parcela (SoilGrids no respondió o no tiene valores en este punto). El resto del análisis no depende de ellos.</p>`;
    return;
  }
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
  if (co != null) claves.push(co < 10
    ? { ico: "i-brote", titulo: "Le falta materia orgánica", dato: `${num(co)} g/kg de carbono`, texto: "Tierra cansada: una legumbre la ayuda a recuperarse." }
    : co < 20 ? { ico: "i-brote", titulo: "Materia orgánica media", dato: `${num(co)} g/kg de carbono`, texto: "Correcta. La legumbre ayuda a mantenerla." }
    : { ico: "i-brote", titulo: "Buena materia orgánica", dato: `${num(co)} g/kg de carbono`, texto: "Tierra rica." });
  // nitrógeno
  if (s.nitrogeno_g_kg != null) claves.push(s.nitrogeno_g_kg < 1
    ? { ico: "i-euro", titulo: "Poco nitrógeno de reserva", dato: `${num(s.nitrogeno_g_kg)} g/kg`, texto: "Aquí el nitrógeno de la legumbre se nota más en el bolsillo." }
    : { ico: "i-euro", titulo: "Nitrógeno de reserva normal", dato: `${num(s.nitrogeno_g_kg)} g/kg`, texto: "La legumbre te ahorrará abono igualmente." });
  $("#tierra").innerHTML = `
    <div class="composicion">
      <div class="composicion__barra" role="img" aria-label="Arena ${ar} %, limo ${li} %, arcilla ${cl} %">
        <div class="c-arena" style="width:${(ar / tot) * 100}%">Arena ${ar} %</div><div class="c-limo" style="width:${(li / tot) * 100}%">Limo ${li} %</div><div class="c-arcilla" style="width:${(cl / tot) * 100}%">Arcilla ${cl} %</div>
      </div>
      <div class="composicion__pie"><span>De qué está hecha tu tierra ${s.textura ? `(${esc(s.textura)})` : ""}</span></div>
    </div>
    <div class="claves-tierra">${claves.map((c) => `<article class="clave"><div class="clave__cabeza">${ico(c.ico)}<h3>${esc(c.titulo)}</h3></div><p class="clave__dato">${esc(c.dato)}</p><p>${esc(c.texto)}</p>${c.extra || ""}</article>`).join("")}</div>`;
}



// ---------- 7. la mejor legumbre en cada zona de Castilla y León ----------
const COLOR_LEG = { lenteja: "#a65628", garbanzo: "#e6a01e", guisante: "#2e9e44", veza_avena: "#6f57c9", yeros: "#1c8fd1", altramuz: "#e0457b" };
const INICIAL_LEG = { lenteja: "L", garbanzo: "G", guisante: "Gu", veza_avena: "V", yeros: "Y", altramuz: "A" };
const COLOR_CULTIVO = { ...COLOR_LEG, habas: "#8a6d3b", trigo: "#ecd9a0", cebada: "#e2cf9d", centeno: "#ddd2b6", avena: "#ddd2b6", triticale: "#ddd2b6", girasol: "#f3dc6b", colza: "#e9e27a", alfalfa: "#b9d7a8", barbecho: "#efe8da", otro: "#d7d9d2" };
const NOMBRE_GRUPO = { trigo: "Trigo", cebada: "Cebada", centeno: "Centeno", avena: "Avena", triticale: "Triticale", girasol: "Girasol", colza: "Colza", alfalfa: "Alfalfa", barbecho: "Barbecho", habas: "Habas", otro: "Otro cultivo" };
const nombreGrupo = (g) => NOMBRE_GRUPO[g] || nombre(g);
const api = (ruta) => `${CFG.API_URL.replace(/\/$/, "")}${ruta}`;
const cm = { mapa: null, provincias: null, parcelas: null, teselas: {}, ha: null, filtro: "todas", ganan: null, verGanan: false };

async function pintarZonas() {
  if (!CFG.API_URL) { $("#bloque-zonas").hidden = true; return; }
  $("#bloque-zonas").hidden = false;
  try {
    if (!cm.ha) cm.ha = await (await fetch(api("/cultivos/provincias"))).json();
  } catch { $("#bloque-zonas").hidden = true; return; }
  if (!geoCyl) geoCyl = await cargarProvincias();
  if (!cm.mapa) {
    $("#zonas").innerHTML = `
      <div class="cultivos-barra">
        <div class="cultivos-filtros" role="radiogroup" aria-label="Qué ver">
          <button type="button" role="radio" data-f="todas" aria-checked="true">La que más se siembra</button>
          ${["guisante", "lenteja", "garbanzo", "veza_avena", "yeros"].map((c) => `<button type="button" role="radio" data-f="${c}" aria-checked="false"><i style="background:${COLOR_LEG[c]}"></i>${esc(nombre(c))}</button>`).join("")}
        </div>
        <label class="cultivos-ganan"><input type="checkbox" id="ver-ganan"> Dónde más ganaría cada una</label>
      </div>
      <div class="cultivos-marco"><div id="mapa-cultivos" class="mapa mapa--cultivos"></div>
        <div class="cultivos-pista" id="cultivos-pista">Acerca el mapa a una zona para ver qué hay sembrado en cada parcela</div>
        <div class="cultivos-leyenda" id="cultivos-leyenda"></div></div>
      <p class="cultivos-fuente">Por provincias: superficie de secano del Anuario de Estadística del MAPA. De cerca: lo que cada agricultor declaró en la PAC en cada parcela (capa «Cultivo declarado» del SIGPAC, FEGA).</p>`;
    cm.mapa = L.map("mapa-cultivos", { zoomControl: true, scrollWheelZoom: false, minZoom: 6, maxZoom: 17 }).fitBounds([[40.08, -7.08], [43.24, -1.77]]);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, className: "base-gris", attribution: "© OpenStreetMap" }).addTo(cm.mapa);
    cm.mapa.on("focus click", () => cm.mapa.scrollWheelZoom.enable());
    cm.parcelas = L.layerGroup().addTo(cm.mapa);
    cm.mapa.on("moveend", cargarParcelasVisibles);
    $("#zonas").querySelectorAll(".cultivos-filtros button").forEach((b) => (b.onclick = () => {
      cm.filtro = b.dataset.f;
      $("#zonas").querySelectorAll(".cultivos-filtros button").forEach((x) => x.setAttribute("aria-checked", x === b));
      estilarProvincias(); pintarGanan();
    }));
    $("#ver-ganan").onchange = (e) => { cm.verGanan = e.target.checked; pintarGanan(); };
    if (estado.parcela?.centro) L.marker([estado.parcela.centro.lat, estado.parcela.centro.lon], { icon: L.divIcon({ className: "chincheta", html: `<span style="color:#b83a2c">${ico("i-pin")}</span>`, iconSize: [36, 36], iconAnchor: [18, 34] }), title: "Tu parcela" }).addTo(cm.mapa).bindTooltip("Tu parcela");
  }
  if (cm.provincias) cm.provincias.remove();
  cm.provincias = L.geoJSON(geoCyl, { style: estiloProvincia, onEachFeature: (f, capa) => capa.bindTooltip(() => tooltipProvincia(f), { sticky: true, className: "tip-cultivos" }) }).addTo(cm.mapa);
  estilarProvincias();
  setTimeout(() => cm.mapa.invalidateSize(), 50);
}

const haProv = (cultivo, cod) => Number(cm.ha?.hectareas?.[cultivo]?.[String(cod)] || 0);
const LEG_MAPA = ["guisante", "lenteja", "garbanzo", "veza_avena", "yeros"];
function dominante(cod) {
  const v = LEG_MAPA.map((c) => [c, haProv(c, cod)]).sort((a, b) => b[1] - a[1]);
  const total = v.reduce((a, x) => a + x[1], 0);
  return { cultivo: v[0][0], ha: v[0][1], cuota: total ? v[0][1] / total : 0, total };
}
function estiloProvincia(f) {
  const cod = Number(f.properties.codigo);
  if (cm.filtro === "todas") {
    const d = dominante(cod);
    return { color: "#fff", weight: 2, fillColor: COLOR_LEG[d.cultivo], fillOpacity: 0.25 + 0.5 * d.cuota };
  }
  const max = Math.max(...Object.keys(cm.ha.provincias).map((k) => haProv(cm.filtro, k)), 1);
  const v = haProv(cm.filtro, cod) / max;
  return { color: "#fff", weight: 2, fillColor: COLOR_LEG[cm.filtro], fillOpacity: v > 0 ? 0.08 + 0.72 * v : 0.03 };
}
function estilarProvincias() {
  if (!cm.provincias) return;
  if (cm.mapa.getZoom() >= 13) cm.provincias.setStyle({ fillOpacity: 0, weight: 1.5, color: "#6b7466" });
  else cm.provincias.setStyle(estiloProvincia);
  pintarLeyendaCultivos();
}
function tooltipProvincia(f) {
  const cod = f.properties.codigo;
  const filas = LEG_MAPA.map((c) => [c, haProv(c, cod)]).sort((a, b) => b[1] - a[1]);
  return `<b>${esc(f.properties.nombre)}</b><br>${filas.map(([c, h]) => `<span class="tip-fila"><i style="background:${COLOR_LEG[c]}"></i>${esc(nombre(c))}<b>${h.toLocaleString("es-ES")} ha</b></span>`).join("")}`;
}
function pintarLeyendaCultivos() {
  const z = cm.mapa.getZoom();
  const leg = $("#cultivos-leyenda");
  if (z >= 13) {
    const grupos = ["guisante", "lenteja", "garbanzo", "veza_avena", "yeros", "altramuz", "trigo", "cebada", "girasol", "barbecho", "otro"];
    leg.innerHTML = `<b>Qué hay sembrado</b>${grupos.map((g) => `<span><i style="background:${COLOR_CULTIVO[g]}"></i>${esc(nombreGrupo(g))}</span>`).join("")}`;
  } else if (cm.filtro === "todas") {
    leg.innerHTML = `<b>La legumbre que más se siembra</b>${LEG_MAPA.map((c) => `<span><i style="background:${COLOR_LEG[c]}"></i>${esc(nombre(c))}</span>`).join("")}<small>Color más fuerte: esa legumbre ocupa más parte del total</small>`;
  } else {
    leg.innerHTML = `<b>Hectáreas de ${esc(nombre(cm.filtro).toLowerCase())}</b><span class="escala-ha" style="--c:${COLOR_LEG[cm.filtro]}"><i></i>poca → mucha</span>`;
  }
  $("#cultivos-pista").hidden = z >= 13;
}

async function cargarParcelasVisibles() {
  estilarProvincias();
  const z = cm.mapa.getZoom();
  if (z < 13) { cm.parcelas.clearLayers(); cm.teselas = {}; return; }
  const zt = 14, b = cm.mapa.getBounds();
  const t = (lat, lon) => ({ x: Math.floor((lon + 180) / 360 * 2 ** zt), y: Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** zt) });
  const a = t(b.getNorth(), b.getWest()), c = t(b.getSouth(), b.getEast());
  const visibles = new Set();
  for (let x = a.x; x <= c.x; x++) for (let y = a.y; y <= c.y; y++) visibles.add(`${zt}/${x}/${y}`);
  if (visibles.size > 40) { aviso2("Acerca un poco más el mapa para ver las parcelas"); return; }
  Object.keys(cm.teselas).forEach((k) => { if (!visibles.has(k)) { cm.teselas[k]?.remove?.(); delete cm.teselas[k]; } });
  $("#cultivos-pista").hidden = true;
  for (const k of visibles) {
    if (cm.teselas[k]) continue;
    cm.teselas[k] = "cargando";
    fetch(api(`/cultivos/tesela/${k}`)).then((r) => (r.ok ? r.json() : Promise.reject())).then((g) => {
      if (cm.teselas[k] !== "cargando") return;
      cm.teselas[k] = L.geoJSON(g, {
        style: (f) => ({ color: "#ffffff", weight: 0.6, fillColor: COLOR_CULTIVO[f.properties.g] || COLOR_CULTIVO.otro, fillOpacity: LEGUMINOSAS.includes(f.properties.g) ? 0.9 : 0.75 }),
        onEachFeature: (f, capa) => capa.bindTooltip(esc(nombreGrupo(f.properties.g)), { sticky: true })
      }).addTo(cm.parcelas);
    }).catch(() => { delete cm.teselas[k]; aviso2("El SIGPAC no ha respondido para esta zona. Prueba a moverte un poco."); });
  }
}
function aviso2(t) { const p = $("#cultivos-pista"); p.textContent = t; p.hidden = false; }

async function pintarGanan() {
  if (cm.ganan) { cm.ganan.remove(); cm.ganan = null; }
  if (!cm.verGanan) return;
  try {
    const r = await fetch(api("/zonas"));
    if (r.status === 202) { const e = await r.json(); aviso2(`Calculando dónde más ganaría cada legumbre: ${e.hechos} de ${e.total} zonas…`); setTimeout(pintarGanan, 4000); return; }
    const z = await r.json();
    cm.ganan = L.layerGroup(z.puntos.filter((p) => cm.filtro === "todas" || p.mejor === cm.filtro).map((p) =>
      L.marker([p.lat, p.lon], { icon: L.divIcon({ className: "", html: `<span class="ganan" style="background:${COLOR_LEG[p.mejor] || "#888"}">${INICIAL_LEG[p.mejor] || "?"}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] }) })
        .bindTooltip(`<b>${esc(p.nombre)}</b><br>La que más ganaría: ${esc(nombre(p.mejor))}<br>${p.ranking.slice(1, 3).map((x, i) => `${i + 2}.ª ${esc(nombre(x.cultivo))}`).join(" · ")}`))).addTo(cm.mapa);
  } catch { /* sin datos */ }
}

// ---------- 6. informe de una página para el técnico ----------
function siluetaSVG(geo) {
  if (geo?.type === "FeatureCollection") geo = geo.features?.[0];
  if (geo?.type === "Feature") geo = geo.geometry;
  if (!geo?.coordinates) return "";
  const anillos = (geo.type === "Polygon" ? [geo.coordinates] : geo.coordinates).map((p) => p[0]);
  const todos = anillos.flat(), xs = todos.map((p) => p[0]), ys = todos.map((p) => p[1]);
  const k = Math.cos(((Math.min(...ys) + Math.max(...ys)) / 2) * Math.PI / 180);
  const w = (Math.max(...xs) - Math.min(...xs)) * k || 1e-6, h = Math.max(...ys) - Math.min(...ys) || 1e-6, s = 150 / Math.max(w, h);
  const d = anillos.map((r) => "M" + r.map(([x, y]) => `${(10 + (x - Math.min(...xs)) * k * s).toFixed(1)},${(10 + (Math.max(...ys) - y) * s).toFixed(1)}`).join("L") + "Z").join("");
  return `<svg viewBox="0 0 170 170" class="informe__silueta"><path d="${d}"/></svg>`;
}

function construirInforme() {
  const d = estado.datos, p = activa();
  if (!d || !p) return;
  const orden = ordenar(d), top = orden[0], actual = d.rotacion_actual.valor_eur_ha_3c;
  const hoy = new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  const c = d.clima, cl = (c?.lluvia_primavera_mm || []).filter((v) => v !== null);
  const ult = cl.slice(-15), seca = c?.umbral_primavera_seca_mm ?? 120;
  const s = d.suelo || {};
  $("#informe").innerHTML = `
    <header class="informe__cabeza"><div><strong>${esc(CFG.NOMBRE_APP)}</strong> · Informe de rotación con legumbre</div><span>${esc(hoy)}</span></header>
    <section class="informe__parcela">
      ${siluetaSVG(p.geometria)}
      <div><h1>${esc(p.lugar || "Parcela")}</h1>
        <p>Referencia SIGPAC <b>${esc(refTexto(p.referencia))}</b></p>
        <p>${num(p.superficie_ha)} ha · ${p.regadio ? "Regadío" : "Secano"} · ${esc(p.uso_texto || p.uso_sigpac || "")}</p>
        <p>Sembrado en las últimas campañas: ${esc(d.rotacion_actual.cultivos.map(nombre).join(", "))}</p></div>
    </section>
    ${top ? `<section class="informe__reco">
      <p class="informe__etiqueta">Recomendación</p>
      <h2>${valor(top, d) > actual ? `Meter ${esc(nombre(top.cultivo).toLowerCase())} en la rotación` : "Seguir con la rotación actual"}</h2>
      <p>Plan: ${top.rotacion.map((x, i) => `${esc(nombre(x))} (${CFG.CAMPANA_INICIAL + i}-${String(CFG.CAMPANA_INICIAL + i + 1).slice(2)})`).join(" → ")}</p>
      <div class="informe__cifras"><div><b>${valor(top, d) - actual >= 0 ? "+" : "−"}${eur(Math.abs(valor(top, d) - actual))}</b>por ha en 3 campañas frente a lo actual</div><div><b>${top.anios_buenos_15} de 15</b>años recientes que habría salido bien</div><div><b>${top.credito_n_kg_ha} kg/ha</b>de nitrógeno para el cereal siguiente</div></div>
    </section>` : ""}
    <section><p class="informe__etiqueta">Comparativa de legumbres (abono a ${num(precioN(d), 2)} €/kg N)</p>
      <table class="informe__tabla"><thead><tr><th>Puesto</th><th>Legumbre</th><th>€/ha en 3 campañas</th><th>Frente a lo actual</th><th>Años buenos (15)</th><th>N que deja</th></tr></thead><tbody>
      ${orden.map((l) => `<tr><td>${l.puesto}.º</td><td>${esc(nombre(l.cultivo))}</td><td>${eur(valor(l, d))}</td><td>${valor(l, d) - actual >= 0 ? "+" : "−"}${eur(Math.abs(valor(l, d) - actual))}</td><td>${l.anios_buenos_15}</td><td>${l.credito_n_kg_ha} kg</td></tr>`).join("")}
      <tr class="informe__actual"><td>—</td><td>Rotación actual</td><td>${eur(actual)}</td><td>—</td><td>—</td><td>—</td></tr>
      ${(d.descartadas || []).map((x) => `<tr class="informe__desc"><td>—</td><td>${esc(x.nombre)}</td><td colspan="4">No apta: ${esc(x.motivo)}</td></tr>`).join("")}
      </tbody></table></section>
    ${top ? `<section class="informe__dos">
      <div><p class="informe__etiqueta">Por qué ${esc(nombre(top.cultivo).toLowerCase())}</p><ul>${top.motivos.map((m) => `<li>${esc(m)}</li>`).join("")}</ul></div>
      <div><p class="informe__etiqueta">A revisar con el técnico</p><ul><li><b>Riesgo:</b> ${esc(top.riesgo_principal)}</li><li><b>Consultar:</b> ${esc(top.revisar_con_tecnico)}</li>${top.datos_que_faltan.map((m) => `<li><b>Falta:</b> ${esc(m)}</li>`).join("")}</ul></div>
    </section>` : ""}
    <section class="informe__dos">
      <div><p class="informe__etiqueta">Clima de la zona (NASA)</p><ul>
        <li>Primaveras secas (menos de ${seca} mm) en los últimos 15 años: ${ult.filter((v) => v < seca).length} de ${ult.length}</li>
        <li>Lluvia media de marzo a mayo: ${num(ult.reduce((a, v) => a + v, 0) / (ult.length || 1), 0)} mm (últimos 15 años)</li>
        ${c?.fuente ? `<li>Fuente: ${esc(c.fuente)}</li>` : ""}</ul></div>
      <div><p class="informe__etiqueta">Suelo (0-30 cm)</p><ul>
        ${s.ph != null ? `<li>pH ${num(s.ph)}${s.calizo ? ", calizo" : ""}</li>` : ""}
        ${s.textura ? `<li>Textura ${esc(s.textura)} (arcilla ${num(s.arcilla_pct, 0)} %, arena ${num(s.arena_pct, 0)} %)</li>` : ""}
        ${s.carbono_organico_g_kg != null ? `<li>Carbono orgánico ${num(s.carbono_organico_g_kg)} g/kg</li>` : ""}
        ${s.fuente ? `<li>Fuente: ${esc(s.fuente)}</li>` : ""}</ul></div>
    </section>
    <footer class="informe__pie">Herramienta de apoyo a la decisión: no sustituye el criterio del agricultor ni del técnico. Clima de la comarca (unos 50 km); suelo modelado a 250 m. Fósforo y potasio requieren análisis de tierra.</footer>`;
}

function imprimirInforme() {
  construirInforme();
  document.body.classList.add("modo-informe");
  const fin = () => { document.body.classList.remove("modo-informe"); window.removeEventListener("afterprint", fin); };
  window.addEventListener("afterprint", fin);
  setTimeout(() => window.print(), 50);
}


// ---------- pestañas del resultado ----------
function cambiarPestana(id, mover = true) {
  ["reco", "sim", "san"].forEach((k) => {
    const sel = k === id;
    $(`#tab-${k}`).setAttribute("aria-selected", sel);
    $(`#panel-${k}`).hidden = !sel;
  });
  if (id === "san" && !estado.riesgoPintado && estado.datos) { estado.riesgoPintado = true; pintarRiesgo(estado.datos); }
  if (id === "san" && rg.mapa) setTimeout(() => rg.mapa.invalidateSize(), 50);
  if (id === "reco" && cm.mapa) setTimeout(() => cm.mapa.invalidateSize(), 50);
  if (mover) window.scrollTo({ top: 0, behavior: SIN_MOVIMIENTO ? "auto" : "smooth" });
}

// ---------- enfermedades ----------
// Fuentes: ITACyL, fichas de plagas y enfermedades de leguminosas (rabia LE-E-02, 2024) y alerta
// fitosanitaria de la Junta de CyL (rabia y mildiu); Vida Rural (2008) sobre bacteriosis del guisante.
const ENFERMEDADES = {
  rabia: { nombre: "Rabia (ascoquitosis)", que: "Hongo que mancha hojas, tallos y vainas; puede secar la planta.",
    tiempo: "Humedad alta (más del 85 %) con temperaturas suaves, de 15 a 25 °C: primaveras lluviosas.", serie: "humeda",
    cultivos: ["garbanzo", "guisante", "lenteja", "veza_avena", "yeros"] },
  mildiu: { nombre: "Mildiu", que: "Hongo que amarillea las hojas y deja una pelusilla gris por debajo.",
    tiempo: "Fresco (12-20 °C) y humedad persistente: primaveras lluviosas.", serie: "humeda",
    cultivos: ["guisante", "lenteja", "veza_avena", "yeros"] },
  bacteriosis: { nombre: "Bacteriosis del guisante", que: "Bacterias que entran por las heridas de la planta y la ennegrecen.",
    tiempo: "Heladas, granizo o viento fuerte que dañan la planta.", serie: "heladas",
    cultivos: ["guisante"] }
};
const PREVENIR = ["No volver a sembrar legumbre en la misma parcela hasta pasados al menos 3 años", "Semilla certificada, nunca de una parcela que tuvo la enfermedad", "Vigilar las parcelas en primavera y avisar al técnico al ver manchas"];

function pintarSanidad(d) {
  const c = d.clima || {};
  const ult = (v) => (v || []).filter((x) => x !== null && x !== undefined).slice(-15);
  const humeda = c.umbral_primavera_humeda_mm ?? 180;
  const lluvia = ult(c.lluvia_primavera_mm), hel = ult(c.heladas_tardias);
  const conteo = {
    humeda: { n: lluvia.filter((v) => v > humeda).length, de: lluvia.length, txt: `primaveras con más de ${humeda} mm` },
    heladas: { n: hel.filter((v) => v > 16).length, de: hel.length, txt: "años con más de 16 heladas en marzo y abril" }
  };
  const legs = ordenar(d).map((l) => l.cultivo);
  const rot = leerRotacion().rotacion;
  const repetida = rot.map((cultivo, i) => ({ cultivo, i })).filter((x) => LEGUMINOSAS.includes(x.cultivo));
  const aviso = repetida.length
    ? `<div class="san-aviso">${ico("i-mal")}<p><b>Ojo: sembraste ${esc(nombre(repetida[repetida.length - 1].cultivo).toLowerCase())} en ${CFG.CAMPANA_INICIAL - 3 + repetida[repetida.length - 1].i}-${String(CFG.CAMPANA_INICIAL - 2 + repetida[repetida.length - 1].i).slice(2)}.</b> Las enfermedades de las legumbres aguantan años en el suelo y en los restos: en esta parcela, espera hasta ${CFG.CAMPANA_INICIAL - 3 + repetida[repetida.length - 1].i + 4}-${String(CFG.CAMPANA_INICIAL - 2 + repetida[repetida.length - 1].i + 4).slice(2)} para volver a meter una legumbre.</p></div>`
    : `<div class="san-aviso san-aviso--ok">${ico("i-ok")}<p><b>Tu parcela lleva al menos 3 campañas sin legumbre.</b> Es el momento bueno para meter una: las enfermedades de las legumbres no tienen dónde quedarse.</p></div>`;
  $("#sanidad").innerHTML = `${aviso}
    <div class="san-lista">${Object.values(ENFERMEDADES).filter((e) => e.cultivos.some((x) => legs.includes(x))).map((e) => {
      const k = conteo[e.serie], frac = k.de ? k.n / k.de : 0;
      const nivel = frac >= 0.4 ? "alto" : frac >= 0.2 ? "medio" : "bajo";
      return `<article class="san-tarjeta san-tarjeta--${nivel}">
        <header><h3>${esc(e.nombre)}</h3><span class="san-riesgo">${nivel === "alto" ? "Riesgo alto" : nivel === "medio" ? "Riesgo medio" : "Riesgo bajo"}</span></header>
        <p>${esc(e.que)}</p>
        <div class="san-dato"><strong>${k.n} de ${k.de}</strong><span>${esc(k.txt)} en tu zona en los últimos 15 años</span></div>
        <p class="san-tiempo"><b>La favorece:</b> ${esc(e.tiempo)}</p>
        <div class="san-afecta">${e.cultivos.filter((x) => legs.includes(x)).map((x) => `<span><i style="background:${COLOR_LEG[x]}"></i>${esc(nombre(x))}</span>`).join("")}</div>
      </article>`;
    }).join("")}</div>
    <div class="san-prevenir"><h3>Cómo prevenirlas</h3><ul>${PREVENIR.map((p) => `<li>${ico("i-ok")}${esc(p)}</li>`).join("")}</ul></div>
    <p class="san-fuente">Fuentes: <a href="https://plagas.itacyl.es/leguminosas-de-grano" target="_blank" rel="noopener">ITACyL, fichas de enfermedades de leguminosas</a> · Junta de Castilla y León, avisos fitosanitarios.</p>`;
}

// ---------- lo que gana el cereal de después ----------
// Vida Rural (MAPA, 2007): en Castilla y León y Navarra, meter guisante en la rotación subió
// entre un 15 y un 25 % el cereal siguiente y cerca de un 10 % el de dos campañas después.
function pintarCerealDespues(d) {
  const orden = ordenar(d), top = orden[0], h = d.historico;
  const trigo = (h?.cereales?.trigo || []).filter((v) => v !== null);
  const margenTrigo = trigo.length ? trigo.reduce((a, b) => a + b, 0) / trigo.length : null;
  $("#cereal-despues").innerHTML = `
    <div class="cereal-pasos">
      <div class="cereal-paso cereal-paso--leg" style="--c:${COLOR_LEG[top?.cultivo] || "var(--veza)"}"><small>Año 1</small><strong>${esc(nombre(top?.cultivo || "lenteja"))}</strong><span>Fija nitrógeno del aire en sus raíces</span></div>
      <div class="cereal-flecha">→</div>
      <div class="cereal-paso"><small>Año 2</small><strong>${esc(nombre(top?.rotacion?.[1] || "trigo"))}</strong><span class="cereal-sube">+15 a 25 % de cosecha</span><span>y ${top?.credito_n_kg_ha ?? 30} kg de nitrógeno que no compras</span></div>
      <div class="cereal-flecha">→</div>
      <div class="cereal-paso"><small>Año 3</small><strong>${esc(nombre(top?.rotacion?.[2] || "cebada"))}</strong><span class="cereal-sube">cerca de +10 %</span><span>todavía nota la legumbre</span></div>
    </div>
    <div class="cereal-por-que">
      <div>${ico("i-suelo")}<p><b>Corta las enfermedades del cereal.</b> Las del cuello y la raíz del trigo y la cebada necesitan cereal año tras año; un año sin cereal las frena.</p></div>
      <div>${ico("i-brote")}<p><b>Frena plagas y malas hierbas del cereal,</b> como el zabro, que viven de un cereal detrás de otro.</p></div>
      <div>${ico("i-gota")}<p><b>Mejora la tierra.</b> Los restos de la legumbre alimentan la vida del suelo y la materia orgánica hasta dos campañas después.</p></div>
    </div>
    <p class="cereal-nota">Nuestro cálculo de euros solo cuenta el nitrógeno que deja la legumbre, no esta subida de cosecha. Así que <b>la recomendación se queda corta</b>: la ganancia real del cereal suele ser mayor.</p>
    <p class="san-fuente">Fuentes: Vida Rural (Ministerio de Agricultura), ensayos de rotación con guisante en Castilla y León y Navarra; ITACyL.</p>`;
}


// ---------- riesgo de enfermedades ahora (NASA POWER, últimas 2 semanas) ----------
const rg = { mapa: null, capa: null, circulo: null, radio: 50, filtro: "todas", datos: null };
const NIVEL_COLOR = { alto: "#b83a2c", medio: "#d99a1e", bajo: "#4f8a3e" };
const NIVEL_TXT = { alto: "Riesgo alto", medio: "Riesgo medio", bajo: "Riesgo bajo" };
const ORDEN_NIVEL = { alto: 2, medio: 1, bajo: 0 };
const distKm = (a, b) => { const R = 6371, dLa = (b.lat - a.lat) * Math.PI / 180, dLo = (b.lon - a.lon) * Math.PI / 180; const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };

async function pintarRiesgo(d) {
  const caja = $("#riesgo-ahora");
  if (!CFG.API_URL || !estado.parcela?.centro) { $("#bloque-riesgo").hidden = true; return; }
  $("#bloque-riesgo").hidden = false;
  try {
    const r = await fetch(api("/riesgo/zonas"));
    if (r.status === 202) {
      const e = await r.json();
      caja.innerHTML = `<div class="zonas-cargando"><div class="zonas-cargando__barra"><i style="width:${(e.hechos / (e.total || 1)) * 100}%"></i></div><p>Descargando el tiempo de las últimas semanas de NASA en ${e.total} zonas: ${e.hechos} de ${e.total}. Se hace una vez al día.</p></div>`;
      setTimeout(() => pintarRiesgo(d), 4000);
      return;
    }
    if (!r.ok) throw new Error();
    rg.datos = await r.json();
  } catch { caja.innerHTML = `<div class="sim-vacio">No se ha podido descargar el tiempo de NASA ahora mismo. Vuelve a intentarlo en un rato.</div>`; return; }
  const E = rg.datos.enfermedades;
  caja.innerHTML = `
    <div class="riesgo-barra">
      <div class="cultivos-filtros" role="radiogroup" aria-label="Qué enfermedades ver">
        ${[["todas", "Todas"], ["legumbre", "De las legumbres"], ["cereal", "De los cereales"], ...Object.entries(E).map(([k, v]) => [k, v.nombre])].map(([k, t]) => `<button type="button" role="radio" data-f="${k}" aria-checked="${k === rg.filtro}">${esc(t)}</button>`).join("")}
      </div>
      <div class="riesgo-radio" role="radiogroup" aria-label="Distancia a tu finca">A ${[25, 50, 100].map((k) => `<button type="button" role="radio" data-r="${k}" aria-checked="${k === rg.radio}">${k} km</button>`).join("")} de tu finca</div>
    </div>
    <div class="riesgo-marco">
      <div class="riesgo-mapa-caja"><div id="mapa-riesgo" class="mapa mapa--riesgo"></div>
        <div class="riesgo-leyenda">${["alto", "medio", "bajo"].map((n) => `<span><i style="background:${NIVEL_COLOR[n]}"></i>${NIVEL_TXT[n]}</span>`).join("")}</div></div>
      <aside class="riesgo-lado" id="riesgo-lado"></aside>
    </div>
    <p class="cultivos-fuente">Tiempo de NASA POWER hasta el ${new Date(rg.datos.puntos[0]?.hasta || Date.now()).toLocaleDateString("es-ES", { day: "numeric", month: "long" })} (los satélites van unos días por detrás). Los satélites no ven las plagas: miden el tiempo que las hace aparecer. Para los avisos oficiales de plagas detectadas en el campo, consulta el <a href="https://plagas.itacyl.es" target="_blank" rel="noopener">Observatorio de Plagas del ITACyL</a>.</p>`;
  caja.querySelectorAll(".cultivos-filtros button").forEach((b) => (b.onclick = () => { rg.filtro = b.dataset.f; caja.querySelectorAll(".cultivos-filtros button").forEach((x) => x.setAttribute("aria-checked", x === b)); dibujarRiesgo(d); }));
  caja.querySelectorAll(".riesgo-radio button").forEach((b) => (b.onclick = () => { rg.radio = Number(b.dataset.r); caja.querySelectorAll(".riesgo-radio button").forEach((x) => x.setAttribute("aria-checked", x === b)); dibujarRiesgo(d); }));
  if (rg.mapa) { rg.mapa.remove(); rg.mapa = null; }
  rg.mapa = L.map("mapa-riesgo", { scrollWheelZoom: false }).fitBounds([[40.08, -7.08], [43.24, -1.77]]);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, className: "base-gris", attribution: "© OpenStreetMap" }).addTo(rg.mapa);
  if (geoCyl) L.geoJSON(geoCyl, { style: { color: "#9aa38f", weight: 1, fillOpacity: 0 }, interactive: false }).addTo(rg.mapa);
  const c = estado.parcela.centro;
  L.marker([c.lat, c.lon], { icon: L.divIcon({ className: "chincheta", html: `<span style="color:#172219">${ico("i-pin")}</span>`, iconSize: [36, 36], iconAnchor: [18, 34] }) }).addTo(rg.mapa).bindTooltip("Tu finca");
  dibujarRiesgo(d);
  setTimeout(() => rg.mapa.invalidateSize(), 50);
}

const claveVisible = (k) => rg.filtro === "todas" || rg.filtro === k || rg.datos.enfermedades[k].grupo === rg.filtro;
function nivelPunto(p) {
  const ks = Object.keys(p.enfermedades).filter(claveVisible);
  return ks.reduce((m, k) => (ORDEN_NIVEL[p.enfermedades[k].nivel] > ORDEN_NIVEL[m] ? p.enfermedades[k].nivel : m), "bajo");
}

function dibujarRiesgo(d) {
  const c = estado.parcela.centro, E = rg.datos.enfermedades;
  if (rg.capa) rg.capa.remove();
  if (rg.circulo) rg.circulo.remove();
  rg.circulo = L.circle([c.lat, c.lon], { radius: rg.radio * 1000, color: "#172219", weight: 1.5, dashArray: "6 6", fillOpacity: 0.04 }).addTo(rg.mapa);
  rg.capa = L.layerGroup(rg.datos.puntos.map((p) => {
    const n = nivelPunto(p);
    const dentro = distKm(c, p) <= rg.radio;
    const lista = Object.entries(p.enfermedades).filter(([k]) => claveVisible(k)).map(([k, v]) => `<span class="tip-fila"><i style="background:${NIVEL_COLOR[v.nivel]}"></i>${esc(E[k].nombre)}<b>${v.dias ?? "—"} días</b></span>`).join("");
    return L.circleMarker([p.lat, p.lon], { radius: dentro ? 11 : 8, color: "#fff", weight: 2, fillColor: NIVEL_COLOR[n], fillOpacity: dentro ? 0.95 : 0.55 })
      .bindTooltip(`<b>${esc(p.nombre)}</b> · ${Math.round(distKm(c, p))} km<br>Días con tiempo favorable en 2 semanas:<br>${lista}`, { className: "tip-cultivos" });
  })).addTo(rg.mapa);
  rg.mapa.fitBounds(rg.circulo.getBounds(), { padding: [20, 20], maxZoom: 9 });

  // Resumen dentro del radio: peor nivel de cada enfermedad
  const cerca = rg.datos.puntos.filter((p) => distKm(c, p) <= rg.radio);
  const base = cerca.length ? cerca : [rg.datos.puntos.reduce((a, b) => (distKm(c, b) < distKm(c, a) ? b : a))];
  const resumen = Object.keys(E).filter(claveVisible).map((k) => {
    const peor = base.reduce((a, p) => (!a || ORDEN_NIVEL[p.enfermedades[k].nivel] > ORDEN_NIVEL[a.enfermedades[k].nivel] || (p.enfermedades[k].nivel === a.enfermedades[k].nivel && (p.enfermedades[k].dias ?? 0) > (a.enfermedades[k].dias ?? 0)) ? p : a), null);
    return { k, ...peor.enfermedades[k], donde: peor.nombre };
  }).sort((a, b) => ORDEN_NIVEL[b.nivel] - ORDEN_NIVEL[a.nivel]);
  // Cómo queda cada cultivo con el riesgo de ahora
  const peorDe = (cultivo) => resumen.filter((x) => E[x.k].cultivos.includes(cultivo)).sort((a, b) => ORDEN_NIVEL[b.nivel] - ORDEN_NIVEL[a.nivel])[0];
  const orden = ordenar(d);
  const evalua = (c) => { const p = peorDe(c); return { c, nivel: p?.nivel || "bajo", enf: resumen.filter((x) => E[x.k].cultivos.includes(c) && x.nivel !== "bajo").map((x) => E[x.k].nombre) }; };
  const legs = orden.map((l) => ({ ...evalua(l.cultivo), puesto: l.puesto }));
  const cereales = ["trigo", "cebada"].map(evalua);
  const mejorLeg = [...legs].sort((a, b) => ORDEN_NIVEL[a.nivel] - ORDEN_NIVEL[b.nivel] || a.puesto - b.puesto)[0];
  const mejorCer = [...cereales].sort((a, b) => ORDEN_NIVEL[a.nivel] - ORDEN_NIVEL[b.nivel])[0];
  const fila = (x, nom) => `<li class="riesgo-cult riesgo-cult--${x.nivel}"><span class="riesgo-cult__ico">${ico(x.nivel === "bajo" ? "i-ok" : x.nivel === "medio" ? "i-medio" : "i-mal")}</span><b>${esc(nom)}</b><small>${x.enf.length ? esc(x.enf.join(", ")) : "Sin riesgo ahora"}</small></li>`;
  const porque = (x) => (x.nivel === "bajo" ? "no tiene riesgo con el tiempo de estas semanas" : x.nivel === "medio" ? `solo tiene riesgo medio (${x.enf.join(", ").toLowerCase()})` : `todas tienen riesgo alto ahora; es la menos mala, pero vigila (${x.enf.join(", ").toLowerCase()})`);
  $("#riesgo-lado").innerHTML = `
    <p class="riesgo-lado__titulo">Lo mejor para sembrar ahora a ${rg.radio} km de tu finca</p>
    <div class="riesgo-mejor">
      <div style="--c:${COLOR_LEG[mejorLeg?.c] || "var(--veza)"}"><small>Legumbre</small><strong>${esc(nombre(mejorLeg?.c || ""))}</strong><span>${mejorLeg ? (mejorLeg.puesto === 1 ? "Es tu primera opción y " : `Sube desde el ${mejorLeg.puesto}.º puesto: `) + porque(mejorLeg) : ""}</span></div>
      <div style="--c:var(--trigo)"><small>Cereal</small><strong>${esc(nombreGrupo(mejorCer.c))}</strong><span>${cereales[0].nivel === cereales[1].nivel ? (cereales[0].nivel === "bajo" ? "Ni trigo ni cebada tienen riesgo ahora: elige según tu rotación" : `Trigo y cebada tienen riesgo ${cereales[0].nivel} ahora: elige según tu rotación y vigila`) : `${porque(mejorCer).charAt(0).toUpperCase()}${porque(mejorCer).slice(1)}`}</span></div>
    </div>
    <p class="riesgo-lado__sub">Cómo está cada cultivo</p>
    <ul class="riesgo-cultivos">${legs.map((x) => fila(x, nombre(x.c))).join("")}${cereales.map((x) => fila(x, nombreGrupo(x.c))).join("")}</ul>
    <details class="riesgo-detalle"><summary>Ver las enfermedades una a una</summary>
    <ul class="riesgo-lista">${resumen.map((x) => `<li class="riesgo-item riesgo-item--${x.nivel}">
      <span class="riesgo-item__punto"></span>
      <span><b>${esc(E[x.k].nombre)}</b><small>Afecta a: ${E[x.k].cultivos.map((cc) => esc(nombreGrupo(cc))).join(", ")}</small></span>
      <span class="riesgo-item__dato"><b>${x.dias ?? "—"} días</b><small>${x.normal !== null && x.normal !== undefined ? `normal: ${num(x.normal, 0)}` : ""}</small></span></li>`).join("")}</ul></details>`;
}

// ---------- ¿y si lo hubiera hecho antes? (rediseño) ----------
function pintarSimulador(d) {
  const caja = $("#simulador");
  const h = d.historico, orden = ordenar(d);
  const conHist = orden.filter((l) => l.historico_margen_eur_ha?.some((v) => v !== null));
  if (!h?.anios?.length || !conHist.length) {
    caja.innerHTML = `<div class="sim-vacio">Para simular los años pasados hace falta el clima año a año de tu parcela. Entra con una parcela real y vuelve a analizar.</div>`;
    return;
  }
  if (!conHist.some((l) => l.cultivo === estado.simLeg)) estado.simLeg = conHist[0].cultivo;
  const l = conHist.find((x) => x.cultivo === estado.simLeg);
  const actual = d.rotacion_actual.cultivos, plan = l.rotacion, pN = precioN(d);
  const margenDe = (c, i) => (LEGUMINOSAS.includes(c) ? (c === l.cultivo ? l.historico_margen_eur_ha[i] : null) : (h.cereales[c] || h.cereales.trigo)[i]);
  let accP = 0, accA = 0, kgN = 0;
  const anios = h.anios.map((a, i) => {
    const cp = plan[i % 3], ca = actual[i % 3];
    let mp = margenDe(cp, i); const ma = margenDe(ca, i);
    if (mp == null || ma == null) return { a, cp, ca, falta: true, accP, accA };
    let extra = 0, ahorro = 0;
    if (i > 0 && LEGUMINOSAS.includes(plan[(i - 1) % 3]) && !LEGUMINOSAS.includes(cp)) { ahorro = l.credito_n_kg_ha * pN; kgN += l.credito_n_kg_ha; }
    if (LEGUMINOSAS.includes(cp)) extra = h.pac_eur_ha_por_rotacion || 0;
    mp += ahorro + extra;
    accP += mp; accA += ma;
    return { a, cp, ca, mp, ma, ahorro, extra, accP, accA, ev: LEGUMINOSAS.includes(cp) ? l.historico_eventos?.[i] || [] : h.eventos_cereal?.[i] || [] };
  });
  const dif = accP - accA, nom = nombre(l.cultivo).toLowerCase();
  const legAnios = anios.filter((x) => !x.falta && LEGUMINOSAS.includes(x.cp));
  const malos = legAnios.filter((x) => x.ev.length);
  // Gráfica: lo que llevarías ganado de más (o de menos) año a año
  const W = 760, H = 250, pl = 58, pr = 18, pt = 18, pb = 30, n = anios.length;
  const serieD = anios.map((x) => (x.falta ? null : x.accP - x.accA));
  const vs = serieD.filter((v) => v !== null).concat(0);
  const lim = Math.max(Math.abs(Math.min(...vs)), Math.abs(Math.max(...vs)), 1) * 1.15;
  const X = (i) => pl + (i / (n - 1)) * (W - pl - pr), Y = (v) => pt + (1 - (v + lim) / (2 * lim)) * (H - pt - pb);
  const pts = serieD.map((v, i) => (v === null ? null : [X(i), Y(v)])).filter(Boolean);
  const lineaD = pts.map((p) => p.map((c) => c.toFixed(1)).join(",")).join(" ");
  const areaD = pts.length ? `${pts[0][0].toFixed(1)},${Y(0).toFixed(1)} ${lineaD} ${pts[pts.length - 1][0].toFixed(1)},${Y(0).toFixed(1)}` : "";
  const ticks = [lim / 1.15, 0, -lim / 1.15].map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 0 ? "sim2-cero" : "sim2-rejilla"}"/><text x="${pl - 8}" y="${Y(v) + 4}" class="sim2-eje" text-anchor="end">${v > 0 ? "+" : v < 0 ? "−" : ""}${eur(Math.abs(v))}</text>`).join("");
  caja.innerHTML = `
    <div class="sim-elige" role="radiogroup" aria-label="Elige la legumbre">${conHist.map((x) => `<button type="button" role="radio" data-c="${esc(x.cultivo)}" aria-checked="${x.cultivo === l.cultivo}"><i style="background:${COLOR_LEG[x.cultivo] || "#888"}"></i>${esc(nombre(x.cultivo))}</button>`).join("")}</div>
    <div class="sim2-titular ${dif >= 0 ? "positivo" : "negativo"}">
      <p>Si en ${h.anios[0]} hubieras empezado a meter ${esc(nom)} cada tres años, hoy tendrías</p>
      <strong>${dif >= 0 ? "" : "−"}${eur(Math.abs(dif))} ${dif >= 0 ? "más" : "menos"}</strong>
      <p>por hectárea que sembrando lo de siempre.</p>
    </div>
    <div class="sim2-cuerpo">
      <figure class="sim2-grafica">
        <figcaption>Lo que llevarías ganado de más (o de menos), año a año, en € por hectárea<small>Los puntos grandes son los años de ${esc(nom)}; los «!», años en que algo salió mal. Pasa el ratón por un punto para ver ese año.</small></figcaption>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Ventaja acumulada con ${esc(nom)} frente a lo de siempre">
          <defs><clipPath id="sim-arriba"><rect x="0" y="0" width="${W}" height="${Y(0)}"/></clipPath><clipPath id="sim-abajo"><rect x="0" y="${Y(0)}" width="${W}" height="${H}"/></clipPath></defs>
          ${ticks}
          <polygon points="${areaD}" class="sim2-hueco sube" clip-path="url(#sim-arriba)"/>
          <polygon points="${areaD}" class="sim2-hueco baja" clip-path="url(#sim-abajo)"/>
          <polyline points="${lineaD}" class="sim2-linea" style="stroke:var(--tinta)"/>
          ${anios.map((x, i) => {
            if (x.falta) return "";
            const leg = LEGUMINOSAS.includes(x.cp), dd = x.mp - x.ma;
            const t = `${x.a} · Con tu plan: ${nombreGrupo(x.cp).toLowerCase()}, ${eur(x.mp)}/ha${x.ahorro ? ` (con ${eur(x.ahorro)} de abono ahorrado)` : ""}${x.extra ? ` (con ${eur(x.extra)} de PAC)` : ""}. Lo de siempre: ${nombreGrupo(x.ca).toLowerCase()}, ${eur(x.ma)}/ha. Ese año ${dd >= 0 ? "ganas" : "pierdes"} ${eur(Math.abs(dd))}.${x.ev.length ? ` Hubo: ${x.ev.join(", ").toLowerCase()}.` : ""}`;
            return `<g class="sim2-pt" tabindex="0" data-globo="${esc(t)}" aria-label="${esc(t)}"><circle cx="${X(i).toFixed(1)}" cy="${Y(x.accP - x.accA).toFixed(1)}" r="14" class="sim2-pt__zona"/><circle cx="${X(i).toFixed(1)}" cy="${Y(x.accP - x.accA).toFixed(1)}" r="${leg ? 6 : 3.5}" class="sim2-punto ${leg ? "es-leg" : ""}" style="${leg ? `fill:${COLOR_LEG[x.cp]}` : ""}"/>${x.ev.length && leg ? `<text x="${X(i).toFixed(1)}" y="${(Y(x.accP - x.accA) - 12).toFixed(1)}" class="sim2-aviso" text-anchor="middle">!</text>` : ""}</g>`;
          }).join("")}
          ${anios.map((x, i) => (i % 2 === 0 || i === n - 1 ? `<text x="${X(i)}" y="${H - 8}" class="sim2-eje" text-anchor="middle">${x.a}</text>` : "")).join("")}
          <text x="${W - pr}" y="${pt + 10}" class="sim2-etq" text-anchor="end" style="fill:var(--veza)">Por encima: ganas más con ${esc(nom)}</text>
          <text x="${W - pr}" y="${H - pb - 6}" class="sim2-etq" text-anchor="end" style="fill:var(--amapola)">Por debajo: ganas menos</text>
        </svg>
      </figure>
      <div class="sim2-datos">
        <div><strong>${num(kgN, 0)} kg</strong><span>de abono nitrogenado que no habrías comprado (${eur(kgN * pN)}/ha)</span></div>
        <div><strong>${legAnios.length - malos.length} de ${legAnios.length}</strong><span>años de ${esc(nom)} que salieron bien</span></div>
        <div><strong>${legAnios.length * 1}</strong><span>veces que habrías cobrado la ayuda de la PAC por rotar</span></div>
      </div>
    </div>
    <p class="sim-explica">Tu plan: ${esc(plan.map(nombre).join(" → "))}, y vuelta a empezar. Lo de siempre: ${esc(actual.map(nombre).join(" → "))}. Cada año usamos el clima real que hubo en tu zona (NASA). Los euros de los cereales que van detrás de la legumbre incluyen el abono que te ahorras.</p>`;
  caja.querySelectorAll(".sim-elige button").forEach((b) => (b.onclick = () => { estado.simLeg = b.dataset.c; pintarSimulador(d); }));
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
  $("#form-calle").addEventListener("submit", buscarCalle);
  ["reco", "sim", "san"].forEach((k) => $(`#tab-${k}`).addEventListener("click", () => cambiarPestana(k)));
  $("#tab-mapa").addEventListener("click", () => cambiarModo("mapa"));
  $("#mapa-provincia").innerHTML += Object.entries(PROVINCIAS).map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join("");
  $("#btn-abrir-mapa").addEventListener("click", () => abrirBuscadorMapa($("#mapa-provincia").value));
  $("#mapa-provincia").addEventListener("change", (e) => { if (e.target.value) abrirBuscadorMapa(e.target.value); });
  $("#buscador-provincia").addEventListener("change", (e) => centrarProvincia(e.target.value));
  $("#btn-cerrar-mapa").addEventListener("click", cerrarBuscadorMapa);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#buscador-mapa").hidden) cerrarBuscadorMapa(); });
  $("#tab-sigpac").addEventListener("click", () => cambiarModo("sigpac"));
  $("#tab-calle").addEventListener("click", () => cambiarModo("calle"));
  $("#formulario").addEventListener("submit", analizar);
  $("#btn-ejemplo").addEventListener("click", () => {
    const f = $("#form-entrar");
    f.ponerRef({ provincia: 47, municipio: 86, agregado: 0, zona: 0, poligono: 12, parcela: 34, recinto: 1 });
    f.requestSubmit();
  });
  $("#btn-salir").addEventListener("click", salir);
  $("#sesion-chip").addEventListener("click", (e) => { e.stopPropagation(); const m = $("#sesion-menu"); m.hidden = !m.hidden; $("#sesion-chip").setAttribute("aria-expanded", String(!m.hidden)); });
  document.addEventListener("click", (e) => { if (!e.target.closest("#sesion")) { $("#sesion-menu").hidden = true; $("#sesion-chip").setAttribute("aria-expanded", "false"); } });
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-ir]"); if (b) irA(b.dataset.ir); });
  $("#boton-imprimir").addEventListener("click", imprimirInforme);
  estado.parcela = leerParcela();
  window.addEventListener("hashchange", enrutar);
  enrutar();
});
