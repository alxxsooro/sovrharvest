// Rotasat · interfaz (parte C)
// Lee el JSON del contrato (../contrato/README.md) desde la API o desde el ejemplo.

const CFG = window.CONFIG || { API_URL: "", NOMBRE_APP: "Rotasat", CAMPANA_INICIAL: 2026 };

const PRESETS = [
  { nombre: "Tierra de Campos (Valladolid)", lat: 41.88, lon: -5.04 },
  { nombre: "La Armuña (Salamanca)", lat: 41.05, lon: -5.62 },
  { nombre: "Oeste de Zamora (suelo ácido)", lat: 41.75, lon: -6.35 }
];

const LEGUMINOSAS = ["guisante", "lenteja", "garbanzo", "yeros", "veza_avena", "altramuz", "habas"];
// Orden de los meses de una campaña: octubre a septiembre
const MESES_CAMPANA = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const NOMBRE_MES = { 1: "ene", 2: "feb", 3: "mar", 4: "abr", 5: "may", 6: "jun", 7: "jul", 8: "ago", 9: "sep", 10: "oct", 11: "nov", 12: "dic" };

const estado = { lat: null, lon: null, marcador: null, datos: null, planSeleccionado: null, grafico: null };

// ---------- utilidades ----------
const $ = (sel) => document.querySelector(sel);
function esc(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
const eur = (n) => `${Math.round(n).toLocaleString("es-ES")} €`;
const num = (n, d = 1) => Number(n).toLocaleString("es-ES", { maximumFractionDigits: d });
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace("_", "-");

// ---------- mapa ----------
function iniciarMapa() {
  const mapa = L.map("mapa").setView([41.65, -4.72], 7);
  const calles = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19, attribution: "© OpenStreetMap"
  });
  const satelite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19, attribution: "Imágenes © Esri"
  });
  satelite.addTo(mapa);
  L.control.layers({ "Satélite": satelite, "Mapa": calles }).addTo(mapa);

  mapa.on("click", (e) => marcarParcela(mapa, e.latlng.lat, e.latlng.lng));

  const contenedor = $("#presets");
  PRESETS.forEach((p) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = p.nombre;
    b.addEventListener("click", () => { marcarParcela(mapa, p.lat, p.lon); mapa.setView([p.lat, p.lon], 12); });
    contenedor.appendChild(b);
  });
}

function marcarParcela(mapa, lat, lon) {
  estado.lat = lat; estado.lon = lon;
  if (estado.marcador) estado.marcador.setLatLng([lat, lon]);
  else estado.marcador = L.marker([lat, lon]).addTo(mapa);
  $("#coords-texto").textContent = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
  $("#error-form").hidden = true;
}

// ---------- formulario y carga de datos ----------
function leerFormulario() {
  const f = $("#formulario");
  return {
    lat: estado.lat, lon: estado.lon,
    rotacion: [f.rot1.value, f.rot2.value, f.rot3.value],
    riego: f.riego.value,
    comprador: f.comprador.checked ? 1 : 0,
    ganado: f.ganado.checked ? 1 : 0,
    maquinaria: f.maquinaria.checked ? 1 : 0,
    prioridad: f.prioridad.value
  };
}

async function cargarDatos(params) {
  if (CFG.API_URL) {
    const q = new URLSearchParams({ ...params, rotacion: params.rotacion.join(",") });
    const r = await fetch(`${CFG.API_URL.replace(/\/$/, "")}/analyze?${q}`);
    if (!r.ok) throw new Error(`La API respondió ${r.status}`);
    return r.json();
  }
  const r = await fetch("../contrato/ejemplo.json");
  if (!r.ok) throw new Error("No se encuentra ../contrato/ejemplo.json");
  return r.json();
}

async function analizar(ev) {
  ev.preventDefault();
  const error = $("#error-form");
  if (estado.lat === null) {
    error.textContent = "Marca primero tu parcela en el mapa o elige una de ejemplo.";
    error.hidden = false;
    return;
  }
  error.hidden = true;
  $("#cargando").hidden = false;
  $("#resultados").hidden = true;
  try {
    const datos = await cargarDatos(leerFormulario());
    estado.datos = datos;
    pintarResultados(datos);
    $("#resultados").hidden = false;
    $("#resultados").scrollIntoView({ behavior: "smooth" });
  } catch (e) {
    error.textContent = `No se ha podido analizar la parcela: ${e.message}`;
    error.hidden = false;
  } finally {
    $("#cargando").hidden = true;
  }
}

// ---------- resultados ----------
function pintarResultados(d) {
  const avisoEj = $("#aviso-ejemplo");
  avisoEj.hidden = d.origen !== "ejemplo";
  avisoEj.textContent = d.aviso_origen || "";

  pintarSuelo(d.suelo);
  pintarClima(d.clima);
  pintarGrafico(d.clima);
  configurarSlider(d);
  pintarDescartadas(d.descartadas || []);
  estado.planSeleccionado = d.ranking?.[0]?.cultivo || null;
  pintarSelectorPlan(d);
  pintarCalendario(d);
  $("#avisos").innerHTML = (d.avisos || []).map((a) => `<li>${esc(a)}</li>`).join("");
}

function pintarSuelo(s) {
  $("#suelo-fuente").textContent = `Fuente: ${s.fuente}`;
  const filas = [
    ["pH", `${num(s.ph)}${s.calizo ? " (calizo)" : s.ph < 6.5 ? " (ácido)" : ""}`],
    ["Textura", s.textura],
    ["Arcilla / arena / limo", `${s.arcilla_pct} / ${s.arena_pct} / ${s.limo_pct} %`],
    ["Carbono orgánico", `${num(s.carbono_organico_g_kg)} g/kg`],
    ["Nitrógeno", `${num(s.nitrogeno_g_kg)} g/kg`]
  ];
  $("#suelo-datos").innerHTML = filas.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("") +
    `<dt>Fósforo y potasio</dt><dd class="fuente" style="margin:0">No se miden por satélite: requieren análisis de suelo</dd>`;
}

function pintarClima(c) {
  $("#clima-fuente").textContent = `Fuente: ${c.fuente} · ${c.anios[0]}-${c.anios[c.anios.length - 1]}`;
  const r = c.resumen;
  const flecha = (a, b, malo) => {
    const sube = b > a;
    const clase = (sube === malo) ? "sube" : "baja";
    return `<span class="${clase}">${sube ? "▲" : "▼"} ${num(Math.abs(b - a))}</span>`;
  };
  $("#clima-datos").innerHTML = `
    <dt>Lluvia de primavera</dt>
    <dd>${num(r.lluvia_primavera_media_40, 0)} mm (40 años) → ${num(r.lluvia_primavera_media_15, 0)} mm (15 años) ${flecha(r.lluvia_primavera_media_40, r.lluvia_primavera_media_15, false)}</dd>
    <dt>Días > 30 °C en mayo</dt>
    <dd>${num(r.dias_calor_mayo_media_40)} (40 años) → ${num(r.dias_calor_mayo_media_15)} (15 años) ${flecha(r.dias_calor_mayo_media_40, r.dias_calor_mayo_media_15, true)}</dd>`;
}

function pintarGrafico(c) {
  const ctx = $("#grafico-lluvia");
  if (estado.grafico) estado.grafico.destroy();
  const n = c.anios.length;
  const colores = c.anios.map((_, i) => (i >= n - 15 ? "#2f6b3a" : "#a9c9a4"));
  estado.grafico = new Chart(ctx, {
    data: {
      labels: c.anios,
      datasets: [
        { type: "bar", label: "Lluvia mar-may (mm)", data: c.lluvia_primavera_mm, backgroundColor: colores },
        { type: "line", label: "Primavera seca", data: c.anios.map(() => c.umbral_primavera_seca_mm), borderColor: "#c8553d", borderDash: [6, 4], pointRadius: 0, borderWidth: 1.5 }
      ]
    },
    options: {
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { title: { display: true, text: "mm" } }, x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 10 } } }
    }
  });
}

// ---------- slider del nitrógeno y ranking ----------
function configurarSlider(d) {
  const s = $("#precio-n");
  s.min = d.economia.precio_n_min;
  s.max = d.economia.precio_n_max;
  s.value = d.economia.precio_n_defecto_eur_kg;
  s.oninput = () => pintarRanking(d, Number(s.value));
  pintarRanking(d, Number(s.value));
}

function valorLeguminosa(l, precioN) {
  return l.valor_base_eur_ha_3c + l.credito_n_kg_ha * precioN;
}

function pintarRanking(d, precioN) {
  $("#precio-n-valor").textContent = num(precioN, 2);
  const actual = d.rotacion_actual;
  $("#texto-actual").innerHTML =
    `Tu rotación actual (${esc(actual.cultivos.join(" → "))}): <strong>${eur(actual.valor_eur_ha_3c)}/ha</strong> en 3 campañas · ` +
    `buena en ${actual.anios_buenos_15} de los últimos 15 años.`;

  $("#ranking").innerHTML = (d.ranking || []).map((l, i) => {
    const valor = valorLeguminosa(l, precioN);
    const dif = valor - actual.valor_eur_ha_3c;
    const equilibrio = l.credito_n_kg_ha > 0 ? (actual.valor_eur_ha_3c - l.valor_base_eur_ha_3c) / l.credito_n_kg_ha : null;
    let textoEq = "";
    if (equilibrio !== null) {
      textoEq = equilibrio <= 0
        ? "Gana a tu rotación actual con cualquier precio del abono."
        : `Gana a tu rotación actual si el N cuesta más de ${num(equilibrio, 2)} €/kg.`;
    }
    return `
      <article class="leg ${i === 0 ? "leg--primera" : ""}">
        <span class="leg__puesto">${l.puesto}.º</span>
        <h3>${esc(l.nombre)}</h3>
        <p class="leg__rot">${esc(l.rotacion.map(capital).join(" → "))}</p>
        <div class="cifras">
          <div class="cifra"><strong>${eur(valor)}</strong><span>por ha en 3 campañas</span></div>
          <div class="cifra ${dif >= 0 ? "cifra--gana" : "cifra--pierde"}"><strong>${dif >= 0 ? "+" : "−"}${eur(Math.abs(dif))}</strong><span>frente a la actual</span></div>
          <div class="cifra"><strong>${l.anios_buenos_15}/15</strong><span>años buenos (40 años: ${l.anios_buenos_40}/40)</span></div>
        </div>
        <p class="ayuda" style="margin:0 0 6px">${esc(textoEq)} Deja ${l.credito_n_kg_ha} kg N/ha al cereal siguiente.</p>
        <h4>Por qué</h4>
        <ul>${l.motivos.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>
        <p class="riesgo"><strong>Riesgo principal:</strong> ${esc(l.riesgo_principal)}</p>
        <h4>Datos que faltan</h4>
        <ul>${l.datos_que_faltan.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>
        <h4>Revisar con el técnico</h4>
        <p style="margin:0;font-size:.92rem">${esc(l.revisar_con_tecnico)}</p>
      </article>`;
  }).join("");
}

function pintarDescartadas(lista) {
  $("#descartadas").innerHTML = lista.length
    ? `<h3>Descartadas para tu parcela</h3>` +
      lista.map((x) => `<div class="descartada"><strong>${esc(x.nombre)}:</strong> ${esc(x.motivo)}</div>`).join("")
    : "";
}

// ---------- calendario de rotación ----------
function pintarSelectorPlan(d) {
  const opciones = [{ id: "__actual", nombre: "Rotación actual" }, ...(d.ranking || []).map((l) => ({ id: l.cultivo, nombre: `Con ${l.nombre.toLowerCase()}` }))];
  const sel = $("#selector-plan");
  sel.innerHTML = opciones.map((o) =>
    `<button role="tab" data-id="${esc(o.id)}" aria-selected="${o.id === estado.planSeleccionado}">${esc(o.nombre)}</button>`).join("");
  sel.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    estado.planSeleccionado = b.dataset.id;
    sel.querySelectorAll("button").forEach((x) => x.setAttribute("aria-selected", x === b));
    pintarCalendario(d);
  }));
}

function filaCultivo(cultivo, cal) {
  const info = cal[cultivo];
  const tipo = LEGUMINOSAS.includes(cultivo) ? "leguminosa" : "cereal";
  if (!info) return MESES_CAMPANA.map(() => `<div class="cal__celda">?</div>`).join("");
  const pos = (m) => MESES_CAMPANA.indexOf(m);
  const inicio = Math.min(...info.siembra.map(pos));
  const fin = Math.max(...info.cosecha.map(pos));
  const flor = info.floracion.map(pos);
  return MESES_CAMPANA.map((m, i) => {
    if (i < inicio || i > fin) return `<div class="cal__celda cal__celda--rastrojo" title="Sin cultivo">${i > fin ? "rastrojo" : ""}</div>`;
    let clase = `cal__celda--${tipo}`, txt = "";
    if (info.siembra.includes(m)) txt = "siembra";
    if (flor.includes(i)) { clase = "cal__celda--floracion"; txt = "flor"; }
    if (info.cosecha.includes(m)) txt = "cosecha";
    return `<div class="cal__celda ${clase}" title="${esc(capital(cultivo))} · ${NOMBRE_MES[m]}">${txt}</div>`;
  }).join("");
}

function pintarCalendario(d) {
  const cal = d.calendario || {};
  let cultivos, leg = null;
  if (estado.planSeleccionado === "__actual" || !estado.planSeleccionado) cultivos = d.rotacion_actual.cultivos;
  else { leg = d.ranking.find((l) => l.cultivo === estado.planSeleccionado); cultivos = leg.rotacion; }

  const cabecera = `<div></div>` + MESES_CAMPANA.map((m) => `<div class="cal__mes">${NOMBRE_MES[m]}</div>`).join("");
  const filas = cultivos.map((c, i) => {
    const anio = CFG.CAMPANA_INICIAL + i;
    let efecto = "";
    if (leg && i > 0 && LEGUMINOSAS.includes(cultivos[0])) {
      efecto = i === 1
        ? `<p class="cal__efecto">↓ Aprovecha el nitrógeno que deja la ${esc(cultivos[0])}: ${leg.credito_n_kg_ha} kg N/ha menos de abono</p>`
        : `<p class="cal__efecto">↓ Todavía nota el efecto de la leguminosa</p>`;
    }
    return efecto + `<div class="cal__fila"><strong>${esc(capital(c))}</strong>Campaña ${anio}-${String(anio + 1).slice(2)}</div>` + filaCultivo(c, cal);
  }).join("");
  $("#calendario").innerHTML = `<div class="cal">${cabecera}${filas}</div>`;
  $("#calendario-nota").textContent = cal.nota || "";
}

// ---------- arranque ----------
document.addEventListener("DOMContentLoaded", () => {
  document.title = `${CFG.NOMBRE_APP} · Qué leguminosa meter en tu rotación`;
  $("#nombre-app").textContent = CFG.NOMBRE_APP;
  iniciarMapa();
  $("#formulario").addEventListener("submit", analizar);
  $("#boton-imprimir").addEventListener("click", () => window.print());
  $("#boton-volver").addEventListener("click", () => {
    $("#resultados").hidden = true;
    $("#paso-entrada").scrollIntoView({ behavior: "smooth" });
  });
});
