// Rotasat · interfaz (parte C)
// Lee el contrato (../contrato/README.md) desde la API de A o desde el ejemplo.

const CFG = Object.assign({ API_URL: "", NOMBRE_APP: "Rotasat", CAMPANA_INICIAL: 2026, GEOCODER: "https://nominatim.openstreetmap.org" }, window.CONFIG || {});

const ZONAS = {
  "Castilla y León": { centro: [41.75, -4.75], zoom: 7, provincias: { "Ávila": [40.66, -4.70], "Burgos": [42.34, -3.70], "León": [42.60, -5.57], "Palencia": [42.01, -4.53], "Salamanca": [40.97, -5.66], "Segovia": [40.95, -4.12], "Soria": [41.76, -2.46], "Valladolid": [41.65, -4.72], "Zamora": [41.50, -5.74] } },
  "Castilla-La Mancha": { centro: [39.55, -3.00], zoom: 7, provincias: { "Albacete": [38.99, -1.86], "Ciudad Real": [38.99, -3.93], "Cuenca": [40.07, -2.14], "Guadalajara": [40.63, -3.17], "Toledo": [39.86, -4.03] } }
};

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

const estado = { mapa: null, marcador: null, lat: null, lon: null, lugar: "", datos: null, seleccion: null, plan: null };

// ---------- utilidades ----------
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = (n) => `${Math.round(n).toLocaleString("es-ES")} €`;
const num = (n, d = 1) => Number(n).toLocaleString("es-ES", { maximumFractionDigits: d });
const nombre = (c) => NOMBRES[c] || (c.charAt(0).toUpperCase() + c.slice(1).replace("_", " "));
const ico = (id, cls = "ico") => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
const tip = (clave) => `<button type="button" class="que-es" aria-label="¿Qué es esto?" data-texto="${esc(TIPS[clave])}">?</button>`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 1. mapa y búsqueda ----------
function iniciarMapa() {
  const mapa = L.map("mapa", { zoomControl: false }).setView([41.0, -4.2], 6);
  const satelite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Imágenes © Esri" });
  const nombresSat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19 });
  const calles = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" });
  const conNombres = L.layerGroup([satelite, nombresSat]).addTo(mapa);
  L.control.layers({ "Satélite": conNombres, "Mapa de carreteras": calles }, null, { position: "topright" }).addTo(mapa);
  L.control.zoom({ position: "bottomright", zoomInTitle: "Acercar", zoomOutTitle: "Alejar" }).addTo(mapa);
  mapa.on("click", (e) => ponerChincheta(e.latlng.lat, e.latlng.lng, true));
  estado.mapa = mapa;
}

function ponerChincheta(lat, lon, buscarNombre) {
  estado.lat = lat; estado.lon = lon;
  if (!estado.marcador) {
    const icono = L.divIcon({ className: "chincheta", html: ico("i-pin"), iconSize: [44, 44], iconAnchor: [22, 42] });
    estado.marcador = L.marker([lat, lon], { draggable: true, icon: icono, keyboard: true, title: "Tu parcela (arrástrala para ajustar)" }).addTo(estado.mapa);
    estado.marcador.on("dragend", () => { const p = estado.marcador.getLatLng(); ponerChincheta(p.lat, p.lng, true); });
  } else estado.marcador.setLatLng([lat, lon]);
  $("#ubicada").hidden = false;
  $("#ubicada-coords").textContent = `${lat.toFixed(5)}, ${lon.toFixed(5)} · Arrastra la chincheta para ajustar`;
  $("#error-form").hidden = true;
  if (buscarNombre) nombrarLugar(lat, lon);
  else $("#ubicada-lugar").textContent = estado.lugar || "Parcela marcada";
}

let ultimaInversa = 0;
async function nombrarLugar(lat, lon) {
  const id = ++ultimaInversa;
  $("#ubicada-lugar").textContent = "Parcela marcada";
  await esperar(700); // respeta el límite de 1 petición por segundo del buscador
  if (id !== ultimaInversa) return;
  try {
    const r = await fetch(`${CFG.GEOCODER}/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=14&accept-language=es`);
    const j = await r.json();
    const a = j.address || {};
    const pueblo = a.village || a.town || a.city || a.municipality || a.hamlet || "";
    const prov = a.province || a.state_district || a.state || "";
    estado.lugar = [pueblo, prov].filter(Boolean).join(", ");
    if (id === ultimaInversa) $("#ubicada-lugar").textContent = estado.lugar ? `Parcela en ${estado.lugar}` : "Parcela marcada";
  } catch { /* sin nombre: no pasa nada */ }
}

async function buscar(ev) {
  ev.preventDefault();
  const q = $("#campo-buscar").value.trim();
  const err = $("#error-buscar"); err.hidden = true;
  const lista = $("#sugerencias"); lista.hidden = true; lista.innerHTML = "";
  if (!q) { err.textContent = "Escribe una dirección, un pueblo o unas coordenadas."; err.hidden = false; return; }
  const coords = q.match(/^\s*(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)\s*$/);
  if (coords) {
    const lat = parseFloat(coords[1].replace(",", ".")), lon = parseFloat(coords[2].replace(",", "."));
    estado.mapa.setView([lat, lon], 16); ponerChincheta(lat, lon, true); return;
  }
  try {
    const r = await fetch(`${CFG.GEOCODER}/search?format=jsonv2&q=${encodeURIComponent(q)}&countrycodes=es&limit=6&addressdetails=1&accept-language=es`);
    const res = await r.json();
    if (!res.length) { err.textContent = "No encontramos esa dirección. Prueba solo con el nombre del pueblo y luego mueve la chincheta."; err.hidden = false; return; }
    lista.innerHTML = res.map((x, i) => {
      const partes = x.display_name.split(", ");
      return `<li><button type="button" data-i="${i}">${ico("i-pin")}<span>${esc(partes.slice(0, 2).join(", "))}<small>${esc(partes.slice(2, 5).join(", "))}</small></span></button></li>`;
    }).join("");
    lista.hidden = false;
    lista.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      const x = res[Number(b.dataset.i)];
      const lat = Number(x.lat), lon = Number(x.lon);
      estado.mapa.setView([lat, lon], 16);
      lista.hidden = true;
      const a = x.address || {};
      estado.lugar = [a.village || a.town || a.city || a.municipality || x.name, a.province || a.state].filter(Boolean).join(", ");
      ponerChincheta(lat, lon, false);
    }));
  } catch {
    err.textContent = "El buscador no responde ahora mismo. Marca la parcela haciendo clic en el mapa.";
    err.hidden = false;
  }
}

function usarGPS() {
  const err = $("#error-buscar");
  if (!navigator.geolocation) { err.textContent = "Este dispositivo no puede dar tu ubicación."; err.hidden = false; return; }
  navigator.geolocation.getCurrentPosition(
    (p) => { estado.mapa.setView([p.coords.latitude, p.coords.longitude], 17); ponerChincheta(p.coords.latitude, p.coords.longitude, true); },
    () => { err.textContent = "No hemos podido saber tu ubicación. Da permiso de ubicación al navegador o busca la dirección."; err.hidden = false; },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

function iniciarZonas() {
  const sc = $("#sel-comunidad"), sp = $("#sel-provincia");
  sc.innerHTML = `<option value="">Comunidad</option>` + Object.keys(ZONAS).map((z) => `<option>${esc(z)}</option>`).join("");
  sp.innerHTML = `<option value="">Provincia</option>`;
  sc.addEventListener("change", () => {
    const z = ZONAS[sc.value];
    sp.innerHTML = `<option value="">Provincia</option>` + (z ? Object.keys(z.provincias).map((p) => `<option>${esc(p)}</option>`).join("") : "");
    if (z) estado.mapa.setView(z.centro, z.zoom);
  });
  sp.addEventListener("change", () => {
    const z = ZONAS[sc.value]; if (!z || !sp.value) return;
    estado.mapa.setView(z.provincias[sp.value], 10);
  });
}

// ---------- 2. cuestionario ----------
function iniciarCampanas() {
  const anioFin = CFG.CAMPANA_INICIAL; // la última campaña cerrada termina en este año
  const def = ["trigo", "cebada", "trigo"];
  $("#campanas").innerHTML = [0, 1, 2].map((i) => {
    const a = anioFin - 3 + i;
    return `<div class="campana"><label for="rot${i}">Campaña ${a}-${String(a + 1).slice(2)}</label>
      <select id="rot${i}" name="rot${i}">${CULTIVOS.map(([v, t]) => `<option value="${v}" ${v === def[i] ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></div>`;
  }).join("");
}

function leerFormulario() {
  const f = $("#formulario");
  return {
    lat: estado.lat, lon: estado.lon,
    rotacion: [f.rot0.value, f.rot1.value, f.rot2.value],
    riego: f.riego.value, comprador: f.comprador.value, ganado: f.ganado.value,
    maquinaria: f.maquinaria.value, prioridad: f.prioridad.value
  };
}

async function cargarDatos(p) {
  if (CFG.API_URL) {
    const q = new URLSearchParams({ ...p, rotacion: p.rotacion.join(",") });
    const r = await fetch(`${CFG.API_URL.replace(/\/$/, "")}/analyze?${q}`);
    if (!r.ok) throw new Error(`el servidor respondió ${r.status}`);
    return r.json();
  }
  const r = await fetch("../contrato/ejemplo.json");
  if (!r.ok) throw new Error("no se encuentran los datos de ejemplo");
  const d = await r.json();
  d.rotacion_actual.cultivos = p.rotacion; // en el ejemplo, refleja lo que ha elegido el agricultor
  return d;
}

async function analizar(ev) {
  ev.preventDefault();
  const err = $("#error-form");
  if (estado.lat === null) {
    err.textContent = "Primero marca tu parcela en el mapa (paso 1).";
    err.hidden = false;
    $("#paso-ubicar").scrollIntoView({ behavior: "smooth" });
    return;
  }
  err.hidden = true;
  $("#cargando").hidden = false; $("#resultados").hidden = true;
  $("#cargando").scrollIntoView({ behavior: "smooth", block: "center" });
  try {
    const p = leerFormulario();
    const [d] = await Promise.all([cargarDatos(p), esperar(900)]);
    estado.datos = d;
    pintar(d);
    $("#resultados").hidden = false;
    $("#veredicto").scrollIntoView({ behavior: "smooth" });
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

// ---------- arranque ----------
document.addEventListener("DOMContentLoaded", () => {
  document.title = `${CFG.NOMBRE_APP} · Qué legumbre sembrar en tu parcela`;
  $("#nombre-app").textContent = CFG.NOMBRE_APP;
  iniciarMapa(); iniciarZonas(); iniciarCampanas(); iniciarAyudas();
  $("#form-buscar").addEventListener("submit", buscar);
  $("#btn-gps").addEventListener("click", usarGPS);
  $("#formulario").addEventListener("submit", analizar);
  $("#boton-imprimir").addEventListener("click", () => window.print());
  $("#boton-volver").addEventListener("click", () => { $("#resultados").hidden = true; $("#paso-ubicar").scrollIntoView({ behavior: "smooth" }); });
});
