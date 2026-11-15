// Traducción de la web al inglés (ES / EN).
// La web se escribe en español; cuando se elige EN, este archivo traduce lo que aparece en
// pantalla (textos y atributos como aria-label, title, placeholder o los globos de ayuda)
// y vigila los cambios para traducir también lo que se pinta después. Al volver a ES se
// restaura el texto original. No hace falta tocar app.js para añadir textos: basta con
// añadir la frase al diccionario (DIC) o, si lleva números, una regla (REGLAS).
(() => {
  "use strict";

  // ---------- cultivos, enfermedades, texturas, meses ----------
  const CULTIVOS = {
    "guisante": "pea", "lenteja": "lentil", "garbanzo": "chickpea", "yeros": "bitter vetch", "altramuz": "lupin",
    "veza-avena": "vetch-oat", "veza-avena (forraje)": "vetch-oat (forage)", "veza": "vetch", "habas": "faba beans",
    "trigo blando": "soft wheat", "trigo duro": "durum wheat", "trigo": "wheat", "cebada": "barley", "avena": "oats",
    "centeno": "rye", "triticale": "triticale", "girasol": "sunflower", "barbecho": "fallow", "barbecho (descanso)": "fallow (rest)",
    "otro cultivo": "other crop", "legumbre": "legume", "cereal": "cereal"
  };
  const ENFERMEDADES = {
    "rabia (ascoquitosis)": "ascochyta blight", "rabia": "ascochyta blight", "mildiu": "downy mildew", "roya amarilla": "yellow rust",
    "septoria": "septoria", "rincosporiosis": "scald", "helmintosporiosis": "net blotch", "bacteriosis del guisante": "pea bacterial blight"
  };
  const TEXTURAS = {
    "arenosa": "sandy", "arenosa-franca": "loamy sand", "franco-arenosa": "sandy loam", "franca": "loam", "franco-limosa": "silt loam",
    "limosa": "silt", "franco-arcillo-arenosa": "sandy clay loam", "franco-arcillosa": "clay loam", "franco-arcillo-limosa": "silty clay loam",
    "arcillo-arenosa": "sandy clay", "arcillo-limosa": "silty clay", "arcillosa": "clay"
  };
  const MESES = { enero: "January", febrero: "February", marzo: "March", abril: "April", mayo: "May", junio: "June", julio: "July", agosto: "August", septiembre: "September", octubre: "October", noviembre: "November", diciembre: "December" };
  const MESES_CORTOS = { ene: "Jan", feb: "Feb", mar: "Mar", abr: "Apr", may: "May", jun: "Jun", jul: "Jul", ago: "Aug", sep: "Sep", oct: "Oct", nov: "Nov", dic: "Dec" };

  const mayus = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  // Mantiene la mayúscula inicial del original
  const comoOriginal = (orig, en) => (/^[A-ZÁÉÍÓÚÑ]/.test(orig) ? mayus(en) : en);
  const buscar = (mapa, t) => { const k = String(t).trim().toLowerCase(); return k in mapa ? comoOriginal(t.trim(), mapa[k]) : null; };
  const cultivo = (t) => buscar(CULTIVOS, t) ?? t;
  const enfermedad = (t) => buscar(ENFERMEDADES, t) ?? t;
  // Lista "a, b y c" de cultivos o enfermedades
  const lista = (t, fn) => t.split(/, | y /).map((x) => fn(x)).join(", ");
  // 1.234,5 → 1,234.5
  const n = (t) => String(t).replace(/\d[\d.,]*\d|\d/g, (x) => x.replace(/[.,]/g, (c) => (c === "." ? "," : ".")));
  const ordinal = (k) => { const v = Number(k); const s = v % 100 >= 11 && v % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[v % 10] || "th"); return `${v}${s}`; };

  // ---------- frases exactas ----------
  const DIC = {
    // cabecera y páginas
    "SovrHarvest · Qué legumbre sembrar en tu parcela": "SovrHarvest · Which legume to sow on your plot",
    "SovrHarvest · Qué leguminosa sembrar en tu parcela": "SovrHarvest · Which legume to sow on your plot",
    "Inicio": "Home", "Páginas": "Pages", "Mi parcela": "My plot", "Qué me conviene sembrar": "What should I sow",
    "Cambiar de parcela": "Change plot", "Idioma": "Language",
    "Esta es la parcela de ejemplo, con datos inventados. Para ver una real, pulsa «Cambiar de parcela» y escribe su referencia SIGPAC o su dirección.": "This is the sample plot, with made-up data. To see a real one, click “Change plot” and enter its SIGPAC reference or its address.",
    // entrada
    "Cada parcela tiene su propio clima.": "Every plot has its own climate.",
    "Con décadas de datos de satélite de la NASA te decimos qué legumbre meter en tu rotación de cereal, y por qué.": "With decades of NASA satellite data, we tell you which legume to add to your cereal rotation, and why.",
    "Baja para empezar": "Scroll down to start",
    "Empezamos por Castilla y León.": "We start with Castilla y León.",
    "Nueve provincias de cereal de secano, donde una primavera seca decide el año.": "Nine provinces of rain-fed cereal, where a dry spring decides the year.",
    "Entra con tu parcela": "Sign in with your plot", "Cómo buscar tu parcela": "How to find your plot",
    "Mapa": "Map", "Dirección": "Address", "Referencia SIGPAC": "SIGPAC reference", "SIGPAC": "SIGPAC",
    "¿En qué provincia está?": "Which province is it in?", "Elige la provincia": "Choose the province",
    "Se abre la foto aérea de tu provincia. Acércate hasta ver tu finca y pincha en ella.": "The aerial photo of your province opens. Zoom in until you see your farm and click on it.",
    "Abrir el mapa": "Open the map", "Busca tu finca en el mapa": "Find your farm on the map",
    "Acércate con la rueda del ratón o con los dedos hasta ver las lindes y pincha en tu finca": "Zoom in with the mouse wheel or your fingers until you see the boundaries, then click on your farm",
    "Calle, camino o paraje, y pueblo": "Street, track or place, and village", "Buscar": "Search",
    "Camino de Villanueva, Medina de Rioseco": "Camino de Villanueva, Medina de Rioseco",
    "Los 7 números separados por espacios, guiones o dos puntos. Si solo pones 4 (provincia, municipio, polígono y parcela), agregado y zona serán 0 y recinto 1.": "The 7 numbers separated by spaces, dashes or colons. If you only enter 4 (province, municipality, polygon and parcel), aggregate and zone will be 0 and enclosure 1.",
    "Entrar": "Enter", "Entrar con esta parcela": "Enter with this plot",
    "Sin contraseña: solo usamos la referencia para encontrar tu parcela.": "No password: we only use the reference to find your plot.",
    "Probar con una parcela de ejemplo (inventada)": "Try a sample plot (made up)",
    "Provincia": "Province", "Municipio": "Municipality", "Agregado": "Aggregate", "Zona": "Zone", "Polígono": "Polygon", "Parcela": "Parcel", "Recinto": "Enclosure",
    "Prov.": "Prov.", "Mun.": "Mun.", "Agr.": "Agg.", "Pol.": "Pol.", "Parc.": "Parc.", "Rec.": "Encl.",
    "Cerrar": "Close", "Pincha en tu finca": "Click on your farm",
    "Escribe la calle o el camino y el pueblo.": "Type the street or track and the village.",
    "Escribe la referencia completa: provincia, municipio, polígono y parcela como mínimo.": "Type the full reference: at least province, municipality, polygon and parcel.",
    "No encontramos esa dirección en Castilla y León. Prueba con el nombre del camino o del paraje y el pueblo.": "We couldn't find that address in Castilla y León. Try the name of the track or place and the village.",
    "No se pudo buscar la dirección.": "The address search failed.",
    "No hay ninguna parcela ahí.": "There is no plot there.", "No hay ninguna parcela SIGPAC ahí.": "There is no SIGPAC plot there.",
    "No hay ninguna parcela SIGPAC en ese punto.": "There is no SIGPAC plot at that point.",
    "Prueba a pinchar en el centro de tu finca.": "Try clicking on the centre of your farm.",
    "Para buscar en el mapa hace falta la API. Usa la parcela de ejemplo o la referencia SIGPAC.": "Searching on the map needs the API. Use the sample plot or the SIGPAC reference.",
    "Para buscar por dirección hace falta conectar la API. Con datos de ejemplo usa la referencia SIGPAC.": "Searching by address needs the API. With sample data, use the SIGPAC reference.",
    "Para ver otras parcelas hace falta conectar la API.": "To see other plots the API must be connected.",
    "Todavía no podemos buscar parcelas reales: falta conectar la API. Mientras tanto solo funcionan las dos parcelas de ejemplo (inventadas): 47 · 86 · 0 · 0 · 12 · 34 · 1 y 37 · 274 · 0 · 0 · 5 · 120 · 1.": "We can't search real plots yet: the API isn't connected. Meanwhile only the two (made-up) sample plots work: 47 · 86 · 0 · 0 · 12 · 34 · 1 and 37 · 274 · 0 · 0 · 5 · 120 · 1.",
    // mi parcela
    "Mapa de tu parcela": "Map of your plot", "Datos de tu parcela": "Your plot's data", "Tu parcela": "Your plot", "Otra parcela": "Another plot",
    "hectáreas": "hectares", "Secano": "Rain-fed", "Regadío": "Irrigated", "secano": "rain-fed", "regadío": "irrigated", "Tierra arable": "Arable land",
    "Toda la región": "Whole region", "Volver a mi parcela": "Back to my plot", "Qué conviene aquí": "What suits this plot",
    "Pincha otra parcela en el mapa para ver sus datos.": "Click another plot on the map to see its data.",
    "Tu parcela sigue marcada en rojo.": "Your plot is still marked in red.",
    "Buscando la parcela…": "Looking for the plot…", "Buscando tu parcela…": "Looking for your plot…",
    "Satélite": "Satellite", "Mapa de carreteras": "Road map", "Parcelas SIGPAC (Junta CyL)": "SIGPAC plots (Junta CyL)", "Parcelas SIGPAC (Ministerio)": "SIGPAC plots (Ministry)",
    "Acercar": "Zoom in", "Alejar": "Zoom out", "Layers": "Layers",
    "¿Qué has sembrado en esta parcela?": "What have you sown on this plot?",
    "Las tres últimas campañas. Con eso lo comparamos con cada legumbre.": "The last three seasons. We compare that with each legume.",
    "Los últimos tres años": "The last three years", "¿Tiene riego?": "Is it irrigated?",
    "No, es de secano": "No, it's rain-fed", "Sí, es de regadío": "Yes, it's irrigated",
    "Ver qué me conviene sembrar": "See what I should sow",
    // recomendación
    "Primero, cuéntanos qué has sembrado": "First, tell us what you have sown",
    "Con las tres últimas campañas de tu parcela calculamos qué legumbre te conviene.": "With your plot's last three seasons we work out which legume suits you.",
    "Ir a mi parcela": "Go to my plot", "Revisando el clima y el suelo de tu parcela…": "Checking your plot's climate and soil…",
    "Partes del resultado": "Parts of the result", "Recomendación": "Recommendation", "¿Y si lo hubiera hecho antes?": "What if I had done it before?",
    "Enfermedades y cereal": "Diseases and cereal",
    "Sigue con tu rotación por ahora": "Stick with your rotation for now",
    "por hectárea en 3 campañas": "per hectare over 3 seasons", "años buenos recientes": "good recent years", "de nitrógeno gratis": "of free nitrogen",
    "ninguna legumbre mejora lo que ganas": "no legume improves what you earn",
    "La más segura": "The safest", "La mejor para tu tierra": "The best for your soil",
    "Euros por hectárea en 3 campañas": "Euros per hectare over 3 seasons", "Lo de ahora": "Current",
    "¿Y si cambia el precio del abono?": "What if the fertiliser price changes?", "Precio del abono": "Fertiliser price", "Actual": "Current", "como en 2022": "as in 2022",
    "¿Cómo lo calculamos?": "How do we calculate it?",
    "Quitamos las legumbres que no aguantan tu tierra.": "We drop the legumes your soil can't support.",
    "Contamos los años malos de cada una por sequía, calor o heladas. Los últimos 15 años pesan la mitad.": "We count each one's bad years due to drought, heat or frost. The last 15 years weigh half.",
    "Sumamos 3 campañas: cosecha × precio − costes + abono ahorrado.": "We add up 3 seasons: harvest × price − costs + fertiliser saved.",
    "Compensa aunque el abono estuviera muy barato.": "It pays off even if fertiliser were very cheap.",
    "Las legumbres para tu parcela, de mejor a peor": "Legumes for your plot, from best to worst",
    "Toca una para ver por qué está en ese puesto.": "Tap one to see why it is in that position.",
    "Dinero": "Money", "Clima": "Climate", "Tierra": "Soil", "por ha frente a lo de ahora": "per ha vs. what you do now",
    "No valen para tu tierra": "Not suitable for your soil",
    "La mejor opción para tu parcela": "The best option for your plot",
    "años que habría salido bien": "years it would have done well", "de nitrógeno gratis para el cereal": "of free nitrogen for the cereal",
    "Clima de tu zona": "Your area's climate", "Tu tierra": "Your soil", "Por qué": "Why",
    "muy bien": "very good", "bien": "good", "regular": "fair", "flojo": "weak", "mal": "poor",
    "Lo que puede salir mal": "What could go wrong", "Riesgos": "Risks", "Lo que aún no sabemos": "What we don't know yet", "Pregúntale a tu técnico": "Ask your adviser",
    "Aguanta bien el clima de tu zona": "Copes well with your area's climate", "Sale bien la mayoría de los años": "Does well most years", "Falla bastantes años en tu zona": "Fails quite a few years in your area",
    // primaveras
    "¿Cuántas primaveras han ido bien?": "How many springs went well?",
    "Lluvia y calor de cada primavera en tu comarca desde el año 2000, medidos por NASA.": "Rain and heat of every spring in your area since 2000, measured by NASA.",
    "secas": "dry", "con calor en la flor": "with heat at flowering", "más de 3 días de más de 30 °C en mayo": "more than 3 days above 30 °C in May",
    "La mayoría de las primaveras salen bien en tu zona.": "Most springs go well in your area.",
    "Más o menos la mitad de las primaveras salen bien en tu zona.": "About half of the springs go well in your area.",
    "Va a peor": "Getting worse", "Va a mejor": "Getting better", "Sigue igual": "No change",
    "Aún no tenemos el clima de tu zona.": "We don't have your area's climate yet.",
    // plan
    "Tu plan, campaña a campaña": "Your plan, season by season", "Qué hay en el campo cada mes.": "What is in the field each month.",
    "Qué hay en el campo cada mes y cuándo hay peligro.": "What is in the field each month.",
    "Elige el plan": "Choose the plan", "Lo que siembras ahora": "What you sow now", "Leyenda": "Legend", "En el campo": "In the field",
    "Legumbre": "Legume", "Cereal": "Cereal", "Floración": "Flowering", "Cosecha": "Harvest", "Rastrojo": "Stubble",
    "flor": "flower", "cosecha": "harvest", "rastrojo": "stubble", "hoy": "today", "Barbecho: la tierra descansa": "Fallow: the land rests",
    "Sin datos de calendario": "No calendar data", "↓ aún nota la legumbre": "↓ still benefits from the legume",
    // tierra
    "Tu tierra, en pocas palabras": "Your soil, in a nutshell",
    "Tierra caliza": "Limestone soil", "Tierra ácida": "Acid soil", "Tierra neutra": "Neutral soil",
    "El guisante puede amarillear y el altramuz no vale.": "Peas may turn yellow and lupin is not suitable.",
    "Sufren el garbanzo y las habas.": "Chickpeas and faba beans struggle.", "Le valen casi todas las legumbres.": "Almost every legume suits it.",
    "Guarda bien el agua": "Holds water well", "Aguanta la sequía, pero se encharca: ojo con garbanzo y lenteja.": "Copes with drought but waterlogs: careful with chickpea and lentil.",
    "Se seca rápido": "Dries out fast", "La sequía se nota más: mejor yeros, lenteja o garbanzo.": "Drought shows more: better bitter vetch, lentil or chickpea.",
    "Agua equilibrada": "Balanced water", "Ni se encharca ni se seca enseguida.": "It neither waterlogs nor dries out quickly.",
    "Le falta materia orgánica": "Lacks organic matter", "Tierra cansada: una legumbre la ayuda a recuperarse.": "Tired soil: a legume helps it recover.",
    "Materia orgánica media": "Average organic matter", "Correcta. La legumbre ayuda a mantenerla.": "Fine. The legume helps keep it.",
    "Buena materia orgánica": "Good organic matter", "Tierra rica.": "Rich soil.",
    "Poco nitrógeno de reserva": "Little reserve nitrogen", "Aquí el nitrógeno de la legumbre se nota más en el bolsillo.": "Here the legume's nitrogen shows more in your pocket.",
    "Nitrógeno de reserva normal": "Normal reserve nitrogen", "La legumbre te ahorrará abono igualmente.": "The legume will still save you fertiliser.",
    "Descargar informe para mi técnico (PDF)": "Download report for my adviser (PDF)", "Cambiar lo que he sembrado": "Change what I have sown",
    "Descargando el suelo de tu parcela (SoilGrids va lento hoy). Esta parte se completará sola en unos segundos.": "Downloading your plot's soil (SoilGrids is slow today). This part will fill in by itself in a few seconds.",
    "No hemos podido obtener los datos de suelo de esta parcela (SoilGrids no respondió o no tiene valores en este punto). Volveremos a intentarlo la próxima vez que analices la parcela.": "We couldn't get this plot's soil data (SoilGrids didn't respond or has no values at this point). We'll try again next time you analyse the plot.",
    // ayudas
    "¿Qué es esto?": "What is this?",
    "Mide si la tierra es ácida (menos de 6,5), neutra o caliza (más de 7,5). Cada legumbre aguanta un rango distinto.": "It measures whether the soil is acid (below 6.5), neutral or limestone (above 7.5). Each legume tolerates a different range.",
    "Las legumbres sacan nitrógeno del aire y dejan parte en la tierra. Es abono que no tendrás que comprar para el cereal del año siguiente.": "Legumes take nitrogen from the air and leave part of it in the soil. It's fertiliser you won't have to buy for next year's cereal.",
    "Cuando la planta florece es cuando más daño le hacen el calor y la sequía: se caen las flores y no cuaja el grano.": "Flowering is when heat and drought do the most damage: the flowers drop and the grain doesn't set.",
    "Lo que queda en la parcela entre la cosecha y la siguiente siembra. En secano no hay agua para otro cultivo en verano.": "What stays on the plot between harvest and the next sowing. In rain-fed land there is no water for another crop in summer.",
    "Primavera (marzo a mayo) con menos lluvia de la que necesita el cultivo para dar una buena cosecha.": "A spring (March to May) with less rain than the crop needs for a good harvest.",
    "La materia orgánica es lo que hace la tierra más esponjosa y fértil. Las legumbres ayudan a subirla.": "Organic matter is what makes soil spongier and more fertile. Legumes help raise it.",
    // simulador
    "¿Y si hubieras empezado hace 15 años?": "What if you had started 15 years ago?",
    "Con el clima real de cada año en tu zona: lo que habrías ganado metiendo una legumbre cada tres años, frente a lo que siembras ahora.": "With your area's real climate each year: what you would have earned adding a legume every three years, compared with what you sow now.",
    "Para simular los años pasados hace falta el clima año a año de tu parcela. Entra con una parcela real y vuelve a analizar.": "Simulating past years needs your plot's year-by-year climate. Enter a real plot and analyse again.",
    "Elige la legumbre": "Choose the legume", "por hectárea que sembrando lo de siempre.": "per hectare than sowing the usual.",
    "Lo que llevarías ganado de más (o de menos), año a año, en € por hectárea": "What you would have gained (or lost), year by year, in € per hectare",
    "Por debajo: ganas menos": "Below: you earn less", "veces que habrías cobrado la ayuda de la PAC por rotar": "times you would have received the CAP rotation payment",
    // enfermedades
    "¿Hay riesgo de enfermedades ahora cerca de tu finca?": "Is there disease risk near your farm right now?",
    "Cada hongo necesita un tiempo concreto: humedad, lluvia y temperaturas suaves. Miramos con datos de NASA si en las dos últimas semanas ha hecho ese tiempo cerca de tu finca.": "Each fungus needs specific weather: humidity, rain and mild temperatures. We use NASA data to check whether that weather has occurred near your farm in the last two weeks.",
    "Distancia a tu finca": "Distance to your farm", "A": "Within", "de tu finca": "of your farm",
    "Riesgo alto": "High risk", "Riesgo medio": "Medium risk", "Riesgo bajo": "Low risk",
    "Cómo está cada cultivo": "How each crop is doing", "Sin riesgo ahora": "No risk now",
    "Ver las enfermedades una a una": "See the diseases one by one",
    "Ni trigo ni cebada tienen riesgo ahora: elige según tu rotación": "Neither wheat nor barley is at risk now: choose according to your rotation",
    "No se ha podido descargar el tiempo de NASA ahora mismo. Vuelve a intentarlo en un rato.": "NASA weather couldn't be downloaded right now. Try again in a while.",
    "Ha hecho el tiempo que le gusta": "The weather it likes has occurred", "El tiempo empieza a favorecerla": "The weather is starting to favour it", "El tiempo de ahora no la favorece": "Current weather doesn't favour it",
    "más que otros años por estas fechas": "more than in other years at this time", "menos que otros años por estas fechas": "less than in other years at this time", "como otros años por estas fechas": "as in other years at this time",
    "Tu finca": "Your farm",
    // salud
    "¿Está sana tu parcela?": "Is your plot healthy?",
    "Un satélite de NASA mira lo verde que está tu parcela y lo compara con otros años en las mismas fechas. Si una plaga, una enfermedad o la sed la dañan, se ve menos verde. El verdor va de 0 (tierra desnuda) a 10 (cultivo muy verde).": "A NASA satellite checks how green your plot is and compares it with other years on the same dates. If a pest, a disease or thirst damages it, it looks less green. Greenness goes from 0 (bare soil) to 10 (very green crop).",
    "Sana": "Healthy", "Vigílala": "Keep an eye on it", "Revísala": "Check it", "En descanso": "Resting", "Sin comparar": "Not compared",
    "Tu parcela está igual de verde que otros años por estas fechas. No se ve nada raro.": "Your plot is as green as in other years at this time. Nothing looks unusual.",
    "Está algo menos verde de lo normal. Date una vuelta por ella en los próximos días.": "It's a bit less green than normal. Take a walk around it in the next few days.",
    "Está mucho menos verde de lo normal. Mírala cuanto antes o avisa a tu técnico.": "It's much less green than normal. Look at it as soon as possible or tell your adviser.",
    "Ahora no hay cultivo verde que vigilar: es rastrojo o está recién sembrada.": "There's no green crop to watch right now: it's stubble or freshly sown.",
    "Aún no hay imágenes de suficientes años para comparar.": "There aren't images from enough years to compare yet.",
    "Igual de verde que otros años": "As green as other years", "Algo menos verde de lo normal": "A bit less green than normal", "Mucho menos verde de lo normal": "Much less green than normal",
    "Sin cultivo verde": "No green crop", "Sin años para comparar": "No years to compare",
    "Esta campaña": "This season", "La campaña pasada, por estas fechas": "Last season, at this time", "La campaña pasada": "Last season",
    "Lo normal": "Normal", "No hay imagen sin nubes de esas fechas.": "There's no cloud-free image for those dates.",
    "Descargando las imágenes de satélite de tu parcela. Tarda unos minutos; esta parte se completará sola.": "Downloading your plot's satellite images. It takes a few minutes; this part will fill in by itself.",
    "La parcela de ejemplo no tiene imágenes de satélite. Entra con una parcela real para ver si está sana.": "The sample plot has no satellite images. Enter a real plot to see whether it's healthy.",
    "No hemos podido descargar las imágenes de satélite de esta parcela. Vuelve a intentarlo en un rato.": "We couldn't download this plot's satellite images. Try again in a while.",
    // cereal de después
    "Lo que gana el cereal de después": "What the following cereal gains",
    "La legumbre no solo deja nitrógeno: el trigo y la cebada que vienen detrás rinden más.": "The legume doesn't just leave nitrogen: the wheat and barley that follow yield more.",
    "Fija nitrógeno del aire en sus raíces": "Fixes nitrogen from the air in its roots", "+15 a 25 % de cosecha": "+15 to 25 % harvest",
    "cerca de +10 %": "about +10 %", "todavía nota la legumbre": "still benefits from the legume",
    "Corta las enfermedades del cereal.": "Breaks cereal diseases.",
    "Las del cuello y la raíz del trigo y la cebada necesitan cereal año tras año; un año sin cereal las frena.": "Wheat and barley root and crown diseases need cereal year after year; a year without cereal stops them.",
    "Frena plagas y malas hierbas del cereal,": "Holds back cereal pests and weeds,", "como el zabro, que viven de un cereal detrás de otro.": "such as the cereal ground beetle, which live off one cereal after another.",
    "Mejora la tierra.": "Improves the soil.", "Los restos de la legumbre alimentan la vida del suelo y la materia orgánica hasta dos campañas después.": "Legume residues feed soil life and organic matter for up to two seasons afterwards.",
    // mapa de cultivos y otros
    "Qué hay sembrado": "What is sown", "La legumbre que más se siembra": "The most sown legume", "La que más se siembra": "The most sown", "Dónde más ganaría cada una": "Where each one would earn most",
    "Acerca el mapa a una zona para ver qué hay sembrado en cada parcela": "Zoom into an area to see what is sown on each plot",
    "Acerca un poco más el mapa para ver las parcelas": "Zoom in a bit more to see the plots",
    "El SIGPAC no ha respondido para esta zona. Prueba a moverte un poco.": "SIGPAC didn't respond for this area. Try moving a little.",
    "Color más fuerte: esa legumbre ocupa más parte del total": "Stronger colour: that legume takes up more of the total", "Toda Castilla y León": "All of Castilla y León",
    // informe
    "Informe de rotación con legumbre": "Legume rotation report", "Seguir con la rotación actual": "Keep the current rotation", "Rotación actual": "Current rotation",
    "por ha en 3 campañas frente a lo actual": "per ha over 3 seasons vs. current", "años recientes que habría salido bien": "recent years it would have done well",
    "de nitrógeno para el cereal siguiente": "of nitrogen for the following cereal",
    "Puesto": "Rank", "€/ha en 3 campañas": "€/ha over 3 seasons", "Frente a lo actual": "Vs. current", "Años buenos (15)": "Good years (15)", "N que deja": "N left",
    "A revisar con el técnico": "To review with the adviser", "Clima de la zona (NASA)": "Area climate (NASA)", "Suelo (0-30 cm)": "Soil (0-30 cm)",
    "Herramienta de apoyo a la decisión: no sustituye el criterio del agricultor ni del técnico. Clima de la comarca (unos 50 km); suelo modelado a 250 m. Fósforo y potasio requieren análisis de tierra.": "Decision-support tool: it doesn't replace the farmer's or adviser's judgement. Climate for the area (about 50 km); soil modelled at 250 m. Phosphorus and potassium require a soil test.",
    "Riesgo:": "Risk:", "Consultar:": "Check:", "Falta:": "Missing:",
    // pie
    "Proyecto para NASA Space Apps Challenge 2026, reto Field Shift.": "Project for the NASA Space Apps Challenge 2026, Field Shift challenge.",
    "Clima: NASA POWER. Vegetación: MODIS/HLS. Suelo: SoilGrids (ISRIC). Mapa: ortofoto PNOA (IGN), OpenStreetMap, SIGPAC (FEGA) y es-atlas.": "Climate: NASA POWER. Vegetation: MODIS/HLS. Soil: SoilGrids (ISRIC). Map: PNOA orthophoto (IGN), OpenStreetMap, SIGPAC (FEGA) and es-atlas.",
    "Ortofoto PNOA © Instituto Geográfico Nacional": "PNOA orthophoto © Instituto Geográfico Nacional",
    "Ortofoto PNOA © Instituto Geográfico Nacional, © IGN, SIGPAC CyL © Junta de Castilla y León": "PNOA orthophoto © Instituto Geográfico Nacional, © IGN, SIGPAC CyL © Junta de Castilla y León",
    "Ortofoto PNOA © IGN": "PNOA orthophoto © IGN",
    // motor y datos de ejemplo
    "Calor en floración (mayo)": "Heat at flowering (May)", "Sequía en floración": "Drought at flowering", "Otoño seco (mala nascencia)": "Dry autumn (poor emergence)",
    "Primavera húmeda (rabia)": "Wet spring (ascochyta)", "Heladas tardías": "Late frosts", "Heladas fuertes de invierno": "Hard winter frosts",
    "Primavera seca": "Dry spring", "Helada tardía": "Late frost", "Más de 3 días de calor fuerte": "More than 3 days of strong heat", "Helada fuerte (menos de −8 °C)": "Hard frost (below −8 °C)",
    "Si la primavera es seca": "If the spring is dry", "Si hace calor al florecer": "If it's hot at flowering",
    "Variedad precoz para escapar del calor de mayo": "Early variety to escape the May heat",
    "Variedad y fecha de siembra (fin de invierno en Tierra de Campos)": "Variety and sowing date (late winter in Tierra de Campos)",
    "Variedad y fecha de siembra (final de invierno en Tierra de Campos)": "Variety and sowing date (late winter in Tierra de Campos)",
    "Contenido de cal activa del suelo (análisis)": "Active lime content of the soil (test)", "Contenido de cal del suelo (análisis)": "Lime content of the soil (test)",
    "Contenido de cal activa (análisis de suelo)": "Active lime content (soil test)",
    "Mercado de grano de yeros en la zona (consulta cooperativa)": "Bitter vetch grain market in the area (ask your cooperative)", "Mercado de grano de yeros en tu zona": "Bitter vetch grain market in your area",
    "Variedad mejorada con baja mortalidad a −14 °C": "Improved variety with low mortality at −14 °C",
    "Acuerdo de precio con ganadero o cooperativa forrajera": "Price agreement with a livestock farmer or forage cooperative",
    "Rendimiento real de la zona (pide a tu cooperativa o a ITACyL)": "Real yield in the area (ask your cooperative or ITACyL)",
    "Precio de compra en tu cooperativa": "Purchase price at your cooperative", "Precio de compra de tu cooperativa": "Purchase price at your cooperative",
    "pH del suelo (análisis de suelo)": "Soil pH (soil test)", "Textura del suelo (para saber si se encharca)": "Soil texture (to know whether it waterlogs)",
    "Rendimiento y costes en regadío": "Irrigated yield and costs", "Mercado del garbanzo en tu zona": "Chickpea market in your area",
    "En regadío la sequía de primavera no limita": "When irrigated, spring drought isn't a limit", "Con riego no depende de la lluvia": "With irrigation it doesn't depend on rain",
    "Sin datos de clima para evaluar el riesgo": "No climate data to assess the risk",
    "suelo calizo: riesgo de hojas amarillas (clorosis)": "limestone soil: risk of yellow leaves (chlorosis)", "Suelo calizo: riesgo de hojas amarillas (clorosis)": "Limestone soil: risk of yellow leaves (chlorosis)",
    "suelo pesado: se encharca en años lluviosos": "heavy soil: waterlogs in wet years", "Suelo pesado: se encharca en años lluviosos": "Heavy soil: waterlogs in wet years",
    "aguanta el suelo pesado": "copes with heavy soil", "sin problemas de suelo": "no soil problems", "Sin problemas de suelo": "No soil problems",
    "Suelo calizo: vigilar clorosis": "Limestone soil: watch for chlorosis", "Suelo calizo: el garbanzo prefiere poca cal": "Limestone soil: chickpea prefers little lime",
    "Suelo bien drenado: no hay riesgo de encharcamiento": "Well-drained soil: no risk of waterlogging", "suelo bien drenado": "well-drained soil",
    "Prefiere suelos con poca cal": "Prefers soils with little lime", "Rabia si la primavera es húmeda": "Ascochyta if the spring is wet",
    "Heladas en floración si se siembra en otoño": "Frost at flowering if sown in autumn", "Menor valor económico que lenteja y guisante": "Lower economic value than lentil and pea",
    "Has indicado que no tienes ganadero ni comprador de forraje cerca": "You said you have no livestock farmer or forage buyer nearby",
    "Sin ganadero ni comprador de forraje cerca": "No livestock farmer or forage buyer nearby",
    "Deja 30-50 kg N/ha: el trigo siguiente necesita menos abono y rinde +15-25 %": "Leaves 30-50 kg N/ha: the following wheat needs less fertiliser and yields +15-25 %",
    "Deja 30-50 kg N/ha para el cereal siguiente": "Leaves 30-50 kg N/ha for the following cereal", "Deja mucho nitrógeno, pero rinde menos aquí": "Leaves a lot of nitrogen, but yields less here",
    "Aguanta las primaveras secas": "Copes with dry springs", "Algún mayo caluroso": "The odd hot May", "La que más deja en esta parcela": "The one that leaves the most on this plot",
    "La que más deja en tu parcela": "The one that leaves the most on your plot", "Le va bien el calor de primavera": "Spring heat suits it", "Muy resistente a la sequía": "Very drought-resistant",
    "Florece en mayo; algo de riesgo si hace mucho calor": "Flowers in May; some risk if it's very hot", "Primaveras algo más lluviosas: el guisante cuaja mejor": "Slightly wetter springs: peas set better",
    "Primaveras con lluvia suficiente": "Springs with enough rain", "Rinde menos en suelo arenoso": "Yields less in sandy soil", "Se siembra en primavera, sin heladas": "Sown in spring, without frosts",
    "Se vende más barato en tu zona": "Sells cheaper in your area", "Sembrada a final de invierno, esquiva las heladas fuertes": "Sown in late winter, it avoids hard frosts",
    "Sembrado en otoño, puede helarse": "Sown in autumn, it can freeze", "Sufre si mayo viene seco": "Suffers if May is dry", "Suelo suelto y con poca cal": "Loose soil with little lime",
    "Has indicado regadío: no se cuenta el riesgo de sequía, pero los valores en € son de referencia de secano.": "You indicated irrigation: drought risk isn't counted, but the € values are rain-fed references.",
    "No hay datos de suelo: no se ha comprobado pH, cal ni drenaje.": "No soil data: pH, lime and drainage haven't been checked.",
    "No hay datos de clima: los riesgos climáticos no se han evaluado.": "No climate data: climate risks haven't been assessed.",
    "El riesgo del girasol (calor y sequía de verano) todavía no se calcula.": "Sunflower risk (summer heat and drought) isn't calculated yet.",
    "Todavía no hay datos del satélite (NASA MODIS) para contrastar el clima con tu parcela.": "There's no satellite data (NASA MODIS) yet to check the climate against your plot.",
    "Herramienta de apoyo a la decisión: no sustituye al agricultor ni al técnico.": "Decision-support tool: it doesn't replace the farmer or the adviser.",
    "La recogida de datos no está disponible: se muestran datos de ejemplo.": "Data collection isn't available: sample data is shown.",
    "esta parcela no se puede analizar": "this plot can't be analysed", "no se encuentran los datos de ejemplo": "the sample data can't be found",
    "tu parcela": "your plot", "esta parcela": "this plot", "de primavera": "spring", "de invierno": "winter",
    "Recinto no apto para el análisis": "Enclosure not suitable for analysis",
    "El clima es de la comarca (~50 km); el suelo es de la parcela (250 m).": "The climate is for the area (~50 km); the soil is for the plot (250 m).",
    "El clima es de la comarca (~50 km); el suelo y la vegetación son de la parcela (250 m / 30 m).": "The climate is for the area (~50 km); soil and vegetation are for the plot (250 m / 30 m).",
    "El fósforo y el potasio no se detectan por satélite: necesitas un análisis de suelo.": "Phosphorus and potassium can't be detected by satellite: you need a soil test.",
    "NASA MODIS (NDVI medio de mayo) frente a la lluvia de primavera de NASA POWER": "NASA MODIS (average May NDVI) vs. NASA POWER spring rain",
    "alta": "high", "media": "medium", "baja": "low"
  };
  // Nombres sueltos (cultivos, enfermedades, texturas, meses cortos)
  for (const m of [CULTIVOS, ENFERMEDADES, TEXTURAS]) for (const [es, en] of Object.entries(m)) { DIC[es] ??= en; DIC[mayus(es)] ??= mayus(en); }
  for (const [es, en] of Object.entries(MESES_CORTOS)) DIC[es] = en;

  // ---------- reglas con números o nombres ----------
  const NUM = "[\\d.,]+";
  const R = (src, fn) => [new RegExp(`^${src}$`), fn];
  const REGLAS = [
    R(`(\\d{1,2}) de (${Object.keys(MESES).join("|")}) de (\\d{4})`, (_, d, m, a) => `${MESES[m]} ${d}, ${a}`),
    R(`(\\d{1,2}) de (${Object.keys(MESES).join("|")})`, (_, d, m) => `${MESES[m]} ${d}`),
    R("Campaña (\\d{4}-\\d{2})", (_, c) => `Season ${c}`),
    R("Año (\\d)", (_, k) => `Year ${k}`),
    R("(\\d+) de (\\d+)", (_, a, b) => `${a} of ${b}`),
    R("de (\\d+)", (_, b) => `of ${b}`),
    R("(\\d+) de (\\d+) años buenos", (_, a, b) => `${a} of ${b} good years`),
    R("(\\d+) de 15 años buenos", (_, a) => `${a} of 15 good years`),
    R(`([+−-]?${NUM} €)/ha frente a lo de ahora`, (_, v) => `${n(v)}/ha vs. what you do now`),
    R(`(${NUM} €) más por hectárea`, (_, v) => `${n(v)} more per hectare`),
    R(`(${NUM} €) menos por hectárea`, (_, v) => `${n(v)} less per hectare`),
    R("(\\d+)\\.ª opción para tu parcela", (_, k) => `${ordinal(k)} option for your plot`),
    R("(\\d+) % de la nota", (_, k) => `${k} % of the score`),
    R("Su nota: (\\d+) de 100", (_, k) => `Its score: ${k} out of 100`),
    R(`(${NUM}) % de arcilla, (${NUM}) % de arena`, (_, a, b) => `${n(a)} % clay, ${n(b)} % sand`),
    R(`(Arena|Limo|Arcilla) (${NUM}) %`, (_, t, v) => `${{ Arena: "Sand", Limo: "Silt", Arcilla: "Clay" }[t]} ${n(v)} %`),
    R(`Arena (${NUM}) %, limo (${NUM}) %, arcilla (${NUM}) %`, (_, a, b, c) => `Sand ${n(a)} %, silt ${n(b)} %, clay ${n(c)} %`),
    R(`(${NUM}) g/kg de carbono`, (_, v) => `${n(v)} g/kg of carbon`),
    R(`(${NUM}) kg de nitrógeno`, (_, v) => `${n(v)} kg of nitrogen`),
    R(`Ahora (${NUM}) €/kg de nitrógeno(, [\\d/]+)?`, (_, v, f) => `Now ${n(v)} €/kg of nitrogen${f || ""}`),
    R(`Dejaría de compensar si el abono bajara de (${NUM}) €/kg de nitrógeno\\.`, (_, v) => `It would stop paying off if fertiliser fell below ${n(v)} €/kg of nitrogen.`),
    R(`Compensaría si el abono subiera de (${NUM}) €/kg de nitrógeno\\.`, (_, v) => `It would pay off if fertiliser rose above ${n(v)} €/kg of nitrogen.`),
    R("De qué está hecha tu tierra(?: \\((.+)\\))?", (_, t) => `What your soil is made of${t ? ` (${TEXTURAS[t] || t})` : ""}`),
    R(`pH (${NUM})`, (_, v) => `pH ${n(v)}`),
    R(`pH (${NUM}) dentro de su rango`, (_, v) => `pH ${n(v)} within its range`),
    R("tierra (.+), drena bien", (_, t) => `${TEXTURAS[t] || t} soil, drains well`),
    R(`Suelo con pH (${NUM}): dentro de su rango(?: \\((.+)\\))?`, (_, v, r) => `Soil with pH ${n(v)}: within its range${r ? ` (${n(r)})` : ""}`),
    R(`Suelo calizo \\(pH (${NUM})\\): vigilar clorosis`, (_, v) => `Limestone soil (pH ${n(v)}): watch for chlorosis`),
    R(`Suelo neutro-ácido \\(pH (${NUM})\\): sin riesgo de clorosis`, (_, v) => `Neutral-acid soil (pH ${n(v)}): no chlorosis risk`),
    R("Mete (.+) en tu rotación", (_, c) => `Add ${cultivo(c)} to your rotation`),
    R("Meter (.+) en la rotación", (_, c) => `Add ${cultivo(c)} to the rotation`),
    R("Con (.+) ganarías unos", (_, c) => `With ${cultivo(c)} you would earn about`),
    R("Con (.+)", (_, c) => (buscar(CULTIVOS, c) ? `With ${cultivo(c)}` : null)),
    R("en tres campañas que con lo que siembras ahora\\. En los últimos 15 años, en tu zona, habría salido bien", () => "over three seasons than with what you sow now. In the last 15 years, in your area, it would have done well"),
    R("veces\\.", () => "times."),
    R(`veces\\. Deja (${NUM} €) menos por hectárea que la (.+), la primera opción\\.`, (_, v, c) => `times. It leaves ${n(v)} less per hectare than ${cultivo(c)}, the top option.`),
    R(`y (${NUM}) kg de nitrógeno que no compras`, (_, v) => `and ${n(v)} kg of nitrogen you don't buy`),
    R(`↓ \\+(${NUM}) kg N gratis`, (_, v) => `↓ +${n(v)} kg N free`),
    R("Tu parcela está en ([^:]+)", (_, p) => `Your plot is in ${p}`),
    R(`Tu parcela · (${NUM}) ha`, (_, v) => `Your plot · ${n(v)} ha`),
    R(`(${NUM}) ha · (secano|regadío)`, (_, v, r) => `${n(v)} ha · ${r === "secano" ? "rain-fed" : "irrigated"}`),
    R("Referencia SIGPAC (.+)", (_, r) => `SIGPAC reference ${r}`),
    R("Hectáreas de (.+)", (_, c) => `Hectares of ${cultivo(c)}`),
    R("La que más ganaría: (.+)", (_, c) => `The one that would earn most: ${cultivo(c)}`),
    R("Calculando dónde más ganaría cada legumbre: (\\d+) de (\\d+) zonas…", (_, a, b) => `Working out where each legume would earn most: ${a} of ${b} areas…`),
    R("Descargando el tiempo de las últimas semanas de NASA en (\\d+) zonas: (\\d+) de (\\d+)\\. Se hace una vez al día\\.", (_, t, a, b) => `Downloading the last weeks' NASA weather for ${t} areas: ${a} of ${b}. It's done once a day.`),
    R("Rendimiento real de (.+) en la zona", (_, c) => `Real ${cultivo(c)} yield in the area`),
    R("Afecta a: (.+)", (_, l) => `Affects: ${lista(l, cultivo)}`),
    R("Lo mejor para sembrar ahora a (\\d+) km de tu finca", (_, k) => `Best to sow now within ${k} km of your farm`),
    R("(.+), (más|menos|como) (que )?otros años por estas fechas", (_, a, b) => { const x = traducirFrase(a); return x ? `${x}, ${b === "más" ? "more than" : b === "menos" ? "less than" : "as in"} other years at this time` : null; }),
    R("Es tu primera opción y (.+)", (_, r) => `It's your top option and ${porque(r)}`),
    R("Sube desde el (\\d+)\\.º puesto: (.+)", (_, k, r) => `Moves up from ${ordinal(k)} place: ${porque(r)}`),
    R("(Solo tiene riesgo medio \\(.+\\)|No tiene riesgo con el tiempo de estas semanas|Todas tienen riesgo alto ahora.*)", (_, r) => mayus(porque(r.charAt(0).toLowerCase() + r.slice(1)))),
    R("Trigo y cebada tienen riesgo (alto|medio) ahora: elige según tu rotación y vigila", (_, nv) => `Wheat and barley are at ${nv === "alto" ? "high" : "medium"} risk now: choose according to your rotation and keep watch`),
    R("(.+, .+)", (_, l) => (l.split(", ").every((x) => buscar(ENFERMEDADES, x)) ? l.split(", ").map(enfermedad).join(", ") : null)),
    R("Solo (\\d+|menos de 1) de cada 10 primaveras salen bien en tu zona\\.", (_, k) => `Only ${k === "menos de 1" ? "less than 1" : k} in 10 springs go well in your area.`),
    R("primaveras buenas para la legumbre desde (\\d{4})", (_, a) => `good springs for legumes since ${a}`),
    R("menos de (\\d+) mm de marzo a mayo", (_, k) => `less than ${k} mm from March to May`),
    R("En los últimos 10 años salieron bien (\\d+), lo mismo que antes\\.", (_, k) => `In the last 10 years ${k} went well, the same as before.`),
    R("En los últimos 10 años salieron bien (\\d+); antes, (\\d+) de cada 10\\.", (_, k, a) => `In the last 10 years ${k} went well; before, ${a} in 10.`),
    R("Secas: (.+)", (_, l) => `Dry: ${l.replace("ninguna", "none")}`),
    R("Con calor: (.+)", (_, l) => `Hot: ${l.replace("ninguna", "none")}`),
    // simulador
    R("Si en (\\d{4}) hubieras empezado a meter (.+) cada tres años, hoy tendrías", (_, a, c) => `If in ${a} you had started adding ${cultivo(c)} every three years, today you would have`),
    R(`(−?${NUM} €) (más|menos)`, (_, v, m) => `${n(v)} ${m === "más" ? "more" : "less"}`),
    R("Por encima: ganas más con (.+)", (_, c) => `Above: you earn more with ${cultivo(c)}`),
    R("años de (.+) que salieron bien", (_, c) => `years of ${cultivo(c)} that went well`),
    R(`de abono nitrogenado que no habrías comprado \\((${NUM} €)/ha\\)`, (_, v) => `of nitrogen fertiliser you wouldn't have bought (${n(v)}/ha)`),
    R(`(\\d{4}) · Con tu plan: (.+?), (${NUM} €)/ha(?: \\(con (${NUM} €) de abono ahorrado\\))?(?: \\(con (${NUM} €) de PAC\\))?\\. Lo de siempre: (.+?), (${NUM} €)/ha\\. Ese año (ganas|pierdes) (${NUM} €)\\.(?: Hubo: (.+)\\.)?`,
      (_, a, cp, mp, ah, pac, ca, ma, gp, dd, ev) => `${a} · With your plan: ${cultivo(cp)}, ${n(mp)}/ha${ah ? ` (with ${n(ah)} of fertiliser saved)` : ""}${pac ? ` (with ${n(pac)} of CAP)` : ""}. The usual: ${cultivo(ca)}, ${n(ma)}/ha. That year you ${gp === "ganas" ? "gain" : "lose"} ${n(dd)}.${ev ? ` There was: ${ev.split(", ").map((e) => (traducirFrase(mayus(e)) || e).toLowerCase().replace("(may)", "(May)")).join(", ")}.` : ""}`),
    // informe
    R("Plan: (.+)", (_, p) => `Plan: ${p.replace(/([^→()]+?) \((\d{4}-\d{2})\)/g, (m, c, a) => `${c.match(/^\s*/)[0]}${cultivo(c.trim())} (${a})`)}`),
    R(`Comparativa de legumbres \\(abono a (${NUM}) €/kg N\\)`, (_, v) => `Legume comparison (fertiliser at ${n(v)} €/kg N)`),
    R("Sembrado en las últimas campañas: (.+)", (_, l) => `Sown in recent seasons: ${lista(l, cultivo)}`),
    R("Por qué (.+)", (_, c) => `Why ${cultivo(c)}`),
    R("No apta: (.+)", (_, m) => `Not suitable: ${traducirFrase(m) || m}`),
    R("Primaveras secas \\(menos de (\\d+) mm\\) en los últimos 15 años: (\\d+) de (\\d+)", (_, u, a, b) => `Dry springs (below ${u} mm) in the last 15 years: ${a} of ${b}`),
    R("Lluvia media de marzo a mayo: (\\d+) mm \\(últimos 15 años\\)", (_, v) => `Average March–May rain: ${v} mm (last 15 years)`),
    R(`(${NUM}) kg/ha`, (_, v) => `${n(v)} kg/ha`),
    R(`pH (${NUM})(, calizo)?`, (_, v, c) => `pH ${n(v)}${c ? ", limestone" : ""}`),
    R(`Textura (.+) \\(arcilla (${NUM}) %, arena (${NUM}) %\\)`, (_, t, a, b) => `${mayus(TEXTURAS[t] || t)} texture (clay ${n(a)} %, sand ${n(b)} %)`),
    R(`Carbono orgánico (${NUM}) g/kg`, (_, v) => `Organic carbon ${n(v)} g/kg`),
    R("Fuente: (.+)", (_, f) => `Source: ${f}`),
    // motor: riesgos y motivos
    R("(.+) en (\\d+) de (\\d+) años(?:: (riesgo moderado|la tolera bien|puede reducir el rendimiento))?", (_, f, k, t, c) => {
      const x = frase(f); if (!x) return null;
      return `${x} in ${k} of ${t} years${c ? `: ${{ "riesgo moderado": "moderate risk", "la tolera bien": "it tolerates it well", "puede reducir el rendimiento": "it can reduce yield" }[c]}` : ""}`;
    }),
    R("(.+) en (\\d+) de los últimos (\\d+) años(?:: (.+))?", (_, f, k, t, c) => {
      const x = frase(f); if (!x) return null;
      const cola = c ? (c.match(/^la (.+) tolera la sequía$/) ? `${cultivo(c.match(/^la (.+) tolera la sequía$/)[1])} tolerates drought` : traducirFrase(c)) : "";
      return `${x} in ${k} of the last ${t} years${cola ? `: ${cola}` : ""}`;
    }),
    R("(.+): (\\d+) de (\\d+) años (con riesgo|con lluvia insuficiente)", (_, f, k, t, s) => { const x = frase(f); return x ? `${x}: ${k} of ${t} years ${s === "con riesgo" ? "at risk" : "with too little rain"}` : null; }),
    R("Muy tolerante a la sequía: (\\d+) de (\\d+) años buenos", (_, k, t) => `Very drought-tolerant: ${k} of ${t} good years`),
    R("Más de 3 días de calor en mayo en (\\d+) de (\\d+) años", (_, k, t) => `More than 3 hot days in May in ${k} of ${t} years`),
    R("Sin riesgo climático destacado en los últimos (\\d+) años", (_, k) => `No notable climate risk in the last ${k} years`),
    R("Ninguna primavera seca le afectó en los últimos (\\d+) años", (_, k) => `No dry spring affected it in the last ${k} years`),
    R("Solo le faltó lluvia en (\\d+) de las últimas (\\d+) primaveras", (_, k, t) => `It only lacked rain in ${k} of the last ${t} springs`),
    R("Le faltó lluvia en (\\d+) de las últimas (\\d+) primaveras", (_, k, t) => `It lacked rain in ${k} of the last ${t} springs`),
    R("otoño demasiado seco para nacer en (\\d+) de (\\d+) años", (_, k, t) => `autumn too dry to emerge in ${k} of ${t} years`),
    R("Ningún mayo con calor dañino en los últimos (\\d+) años", (_, k) => `No May with damaging heat in the last ${k} years`),
    R("Solo (\\d+) de los últimos (\\d+) mayos con calor fuerte al florecer", (_, k, t) => `Only ${k} of the last ${t} Mays with strong heat at flowering`),
    R("Calor fuerte al florecer en (\\d+) de los últimos (\\d+) años", (_, k, t) => `Strong heat at flowering in ${k} of the last ${t} years`),
    R("Ninguna helada dañina en los últimos (\\d+) años", (_, k) => `No damaging frost in the last ${k} years`),
    R("(Solo )?(\\d+) de los últimos (\\d+) años con heladas dañinas \\((.+)\\)", (_, s, k, t, tp) => `${s ? "Only " : ""}${k} of the last ${t} years with damaging frosts (${tp.replace("de primavera", "spring").replace("de invierno", "winter").replace(" y ", " and ")})`),
    R(`[Pp]endiente del (${NUM}) %: cuesta cosecharla a ras de suelo`, (_, v) => `${n(v)} % slope: hard to harvest close to the ground`),
    R(`Unos (${NUM}) € más por hectárea que tu rotación, en 3 campañas`, (_, v) => `About ${n(v)} € more per hectare than your rotation, over 3 seasons`),
    R(`Unos (${NUM}) € menos por hectárea que tu rotación, en 3 campañas`, (_, v) => `About ${n(v)} € less per hectare than your rotation, over 3 seasons`),
    R(`Parecido a tu rotación: unos (${NUM}) € menos por hectárea en 3 campañas`, (_, v) => `Similar to your rotation: about ${n(v)} € less per hectare over 3 seasons`),
    R(`Tu suelo guarda bastante agua \\((${NUM}) % de agua útil\\): aguanta mejor las primaveras secas`, (_, v) => `Your soil holds plenty of water (${n(v)} % available water): copes better with dry springs`),
    R(`Tu suelo guarda poca agua \\((${NUM}) % de agua útil\\): nota antes las primaveras secas`, (_, v) => `Your soil holds little water (${n(v)} % available water): feels dry springs sooner`),
    R(`Pendiente (suave|moderada|fuerte) \\((${NUM}) %\\): (.+) se siega a ras de suelo y se pierde grano al cosechar`, (_, cl, v, c) => `${{ suave: "Gentle", moderada: "Moderate", fuerte: "Steep" }[cl]} slope (${n(v)} %): ${cultivo(c)} is cut close to the ground and grain is lost at harvest`),
    R("Suelo pesado \\((.+)\\): se encharca en años lluviosos, elige parcelas bien drenadas", (_, d) => `Heavy soil (${d.replace(/([\d.,]+) % de arcilla/, (m, v) => `${n(v)} % clay`).replace("textura arcillosa", "clay texture")}): waterlogs in wet years, choose well-drained plots`),
    R(`Materia orgánica baja \\((${NUM}) g/kg de carbono\\): la leguminosa ayuda a recuperar el suelo`, (_, v) => `Low organic matter (${n(v)} g/kg of carbon): the legume helps the soil recover`),
    R(`Fija (${NUM}) kg N/ha: el cereal siguiente necesita menos abono y rinde mejor \\(ITACyL\\)`, (_, v) => `Fixes ${n(v)} kg N/ha: the following cereal needs less fertiliser and yields better (ITACyL)`),
    R(`tu suelo tiene poco nitrógeno \\((${NUM}) g/kg\\)`, (_, v) => `your soil has little nitrogen (${n(v)} g/kg)`),
    R(`Tu suelo tiene pH (${NUM}) y es calizo; el (.+) necesita pH inferior a (${NUM}) y sin cal`, (_, a, c, b) => `Your soil has pH ${n(a)} and is limestone; ${cultivo(c)} needs pH below ${n(b)} and no lime`),
    R(`Tu suelo es calizo(?: \\(pH (${NUM})\\))?; (.+) necesita suelos sin cal \\(pH < (${NUM})\\)`, (_, a, c, b) => `Your soil is limestone${a ? ` (pH ${n(a)})` : ""}; ${cultivo(c)} needs lime-free soil (pH < ${n(b)})`),
    R(`Tu suelo tiene pH (${NUM}), demasiado (alcalino|ácido); (.+) necesita pH (inferior|superior) a (${NUM})`, (_, a, t, c, s, b) => `Your soil has pH ${n(a)}, too ${t === "alcalino" ? "alkaline" : "acid"}; ${cultivo(c)} needs pH ${s === "inferior" ? "below" : "above"} ${n(b)}`),
    R(`Tu suelo tiene (${NUM}) % de arcilla y se encharca; (.+) necesita buen drenaje`, (_, a, c) => `Your soil has ${n(a)} % clay and waterlogs; ${cultivo(c)} needs good drainage`),
    R(`En (.+?) (?:el|la|los|las) (.+) (rinden?) (más|menos) que en el resto de CyL, comparado con el trigo \\(Anuario MAPA\\): ([+−-]?${NUM}) %`, (_, p, c, v, m, x) => `In ${p}, ${cultivo(c)} ${(v === "rinden" ? "yield" : "yields")} ${m === "más" ? "more" : "less"} than in the rest of CyL, compared with wheat (MAPA Yearbook): ${n(x)} %`),
    R(`Tu parcela está en la zona de la IGP Lenteja de La Armuña: se paga a unos (${NUM}) €/t \\(Lonja de Salamanca\\) si la inscribes en el Consejo Regulador`, (_, v) => `Your plot is in the La Armuña Lentil PGI area: it pays about ${n(v)} €/t (Salamanca market) if you register it with the Regulatory Council`),
    R(`Rendimiento esperado en tu parcela: (${NUM}) kg/ha según el clima de los últimos años; (deja|pierde) unos (${NUM}) €/ha por campaña`, (_, k, s, v) => `Expected yield on your plot: ${n(k)} kg/ha given recent years' climate; ${s === "pierde" ? "it loses" : "it leaves"} about ${n(v)} €/ha per season`),
    R("El satélite \\(NASA MODIS, (\\d+) campañas\\) confirma que, en las primaveras secas, tu parcela está menos verde en mayo: el clima de la comarca refleja bien lo que pasa en tu tierra\\.", (_, k) => `The satellite (NASA MODIS, ${k} seasons) confirms that in dry springs your plot is less green in May: the area's climate reflects well what happens on your land.`),
    R("El satélite \\(NASA MODIS, (\\d+) campañas\\) confirma solo en parte que la lluvia de primavera marca tus cosechas: tómalo como una orientación\\.", (_, k) => `The satellite (NASA MODIS, ${k} seasons) only partly confirms that spring rain drives your harvests: take it as a guide.`),
    R("Según el satélite \\(NASA MODIS, (\\d+) campañas\\), la lluvia de primavera de la comarca no explica bien cómo crece tu parcela: contrasta el resultado con tu experiencia\\.", (_, k) => `According to the satellite (NASA MODIS, ${k} seasons), the area's spring rain doesn't explain well how your plot grows: check the result against your experience.`),
    R("Pocas campañas con datos del satélite \\((\\d+)\\) para contrastar el clima con tu parcela\\.", (_, k) => `Few seasons with satellite data (${k}) to check the climate against your plot.`),
    R("Falta el indicador de clima '(.+)': ese riesgo no se ha evaluado\\.", (_, c) => `Climate indicator '${c}' is missing: that risk hasn't been assessed.`),
    R("El indicador de clima '(.+)' no tiene ningún dato: ese riesgo no se ha evaluado\\.", (_, c) => `Climate indicator '${c}' has no data: that risk hasn't been assessed.`),
    R("Las series de clima no tienen la misma longitud: se han usado solo los primeros (\\d+) años de cada una\\.", (_, k) => `The climate series don't have the same length: only the first ${k} years of each were used.`),
    R("No tenemos datos de '(.+)' en la rotación actual: se ha valorado como trigo\\.", (_, c) => `We have no data for '${cultivo(c)}' in the current rotation: it has been valued as wheat.`),
    // servidor y errores
    R("No hemos podido analizar (tu parcela|esta parcela): (.+)\\.", (_, p, e) => `We couldn't analyse ${p === "tu parcela" ? "your plot" : "this plot"}: ${traducirFrase(e) || e}.`),
    R("Coeficiente de regadío (.+) distinto de cero: es regadío", (_, c) => `Irrigation coefficient ${c} is not zero: it's irrigated land`),
    R("Uso (.+): solo se admite tierra arable \\(TA\\)", (_, u) => `Use ${u}: only arable land (TA) is accepted`),
    R("el servidor respondió (\\d+)", (_, c) => `the server responded ${c}`),
    R("(.+) todavía se está descargando: el resultado se completará en unos minutos\\.", (_, f) => `${f} is still downloading: the result will be complete in a few minutes.`),
    R("(.+) no ha respondido: (.+)", (_, f, e) => `${f} didn't respond: ${e}`),
    R("No encontramos esa parcela en el SIGPAC\\. Revisa los números\\.(.*)", (_, r) => `We couldn't find that plot in SIGPAC. Check the numbers.${r}`),
    R("La provincia (.+) no es de Castilla y León (.+)", (_, p, r) => `Province ${p} isn't in Castilla y León ${r}`),
    // números y unidades sueltos
    R(`[+−-]?${NUM}(?: ?(?:€/kg|€/ha|€|kg|g/kg|ha|km|m|mm|%|kg N/ha|/100))?`, (m) => n(m)),
    R(`([+−-]?${NUM}) kg N/ha`, (_, v) => `${n(v)} kg N/ha`)
  ];
  // Frases de riesgo del motor ("Primavera seca (< 120 mm)", "Más de 3 heladas tardías"…)
  function frase(f) {
    const d = traducirFrase(f); if (d) return d;
    let m;
    if ((m = f.match(/^Primavera seca \(< (\d+) mm\)$/))) return `Dry spring (< ${m[1]} mm)`;
    if ((m = f.match(/^Primavera muy húmeda \(> (\d+) mm, riesgo de rabia\)$/))) return `Very wet spring (> ${m[1]} mm, ascochyta risk)`;
    if ((m = f.match(/^Otoño seco \(< (\d+) mm, nascencia irregular\)$/))) return `Dry autumn (< ${m[1]} mm, uneven emergence)`;
    if ((m = f.match(/^Más de (\d+) días >30 °C en mayo$/))) return `More than ${m[1]} days >30 °C in May`;
    if ((m = f.match(/^Más de (\d+) días por encima de 30 °C en mayo$/))) return `More than ${m[1]} days above 30 °C in May`;
    if ((m = f.match(/^Más de (\d+) heladas tardías$/))) return `More than ${m[1]} late frosts`;
    if ((m = f.match(/^Más de (\d+) días por debajo de −8 °C en invierno$/))) return `More than ${m[1]} days below −8 °C in winter`;
    return null;
  }
  // "Es tu primera opción y …" / "Sube desde …: …"
  function porque(r) {
    if (r === "no tiene riesgo con el tiempo de estas semanas") return "has no risk with the weather of these weeks";
    let m;
    if ((m = r.match(/^solo tiene riesgo medio \((.+)\)$/))) return `only has medium risk (${lista(m[1], enfermedad)})`;
    if ((m = r.match(/^todas tienen riesgo alto ahora; es la menos mala, pero vigila \((.+)\)$/))) return `all of them are at high risk now; it's the least bad, but keep watch (${lista(m[1], enfermedad)})`;
    return traducirFrase(r) || r;
  }

  // ---------- traductor ----------
  const cache = new Map();
  function traducirFrase(k) {
    if (!k) return k;
    if (cache.has(k)) return cache.get(k);
    let out = null;
    if (Object.prototype.hasOwnProperty.call(DIC, k)) out = DIC[k];
    if (out == null) for (const [re, fn] of REGLAS) { const m = k.match(re); if (m) { out = fn(...m); if (out != null) break; } }
    // Frases compuestas: se traduce cada trozo
    if (out == null) for (const sep of ["; ", " · ", ". ", ": "]) {
      if (!k.includes(sep)) continue;
      const trozos = k.split(sep), tt = trozos.map((t) => (t ? traducirFrase(t) : t));
      if (tt.every((t) => t != null)) { out = tt.join(sep); break; }
    }
    // Con punto o dos puntos al final
    if (out == null && /[.:]$/.test(k)) { const sin = traducirFrase(k.slice(0, -1)); if (sin != null) out = sin + k.slice(-1); }
    // Con mayúscula inicial (el motor pone en mayúscula frases que el diccionario tiene en minúscula)
    if (out == null && /^[A-ZÁÉÍÓÚÑ]/.test(k)) { const min = k.charAt(0).toLowerCase() + k.slice(1); if (min !== k && (Object.prototype.hasOwnProperty.call(DIC, min))) out = mayus(DIC[min]); }
    if (cache.size > 5000) cache.clear();
    cache.set(k, out);
    return out;
  }
  function traducir(texto) {
    const limpio = texto.replace(/\s+/g, " ").trim();
    if (!limpio || !/[A-Za-zÁÉÍÓÚÑáéíóúñ0-9]/.test(limpio)) return texto;
    const en = traducirFrase(limpio);
    if (en == null || en === limpio) return texto;
    const ini = texto.match(/^\s*/)[0], fin = texto.match(/\s*$/)[0];
    return ini + en + fin;
  }

  // ---------- aplicar a la página ----------
  const ATRIBUTOS = ["aria-label", "title", "placeholder", "data-globo", "data-texto", "alt"];
  const origTexto = new Map();      // nodo de texto -> texto original en español
  const origAttr = new Map();       // elemento -> { atributo: original }
  const puestos = new WeakMap();    // nodo/elemento -> lo último que escribimos (para no repetir)
  let idioma = "es";
  let pausado = false;

  const saltar = (el) => !el || el.closest?.("script, style, [data-sin-traducir]");

  function traducirTexto(nodo) {
    if (saltar(nodo.parentElement)) return;
    const actual = nodo.nodeValue;
    if (puestos.get(nodo) === actual) return;           // ya es nuestra traducción
    const en = traducir(actual);
    origTexto.set(nodo, actual);
    if (en !== actual) { puestos.set(nodo, en); nodo.nodeValue = en; } else puestos.set(nodo, actual);
  }
  function traducirAtributos(el) {
    if (saltar(el)) return;
    for (const a of ATRIBUTOS) {
      if (!el.hasAttribute(a)) continue;
      const v = el.getAttribute(a), pp = puestos.get(el) || {};
      if (pp[a] === v) continue;
      const en = traducir(v);
      const o = origAttr.get(el) || {}; o[a] = v; origAttr.set(el, o);
      pp[a] = en; puestos.set(el, pp);
      if (en !== v) el.setAttribute(a, en);
    }
  }
  function recorrer(raiz) {
    if (raiz.nodeType === 3) { traducirTexto(raiz); return; }
    if (raiz.nodeType !== 1) return;
    traducirAtributos(raiz);
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let x;
    while ((x = w.nextNode())) (x.nodeType === 3 ? traducirTexto(x) : traducirAtributos(x));
  }
  function restaurar() {
    pausado = true;
    for (const [nodo, t] of origTexto) if (nodo.isConnected && nodo.nodeValue !== t) nodo.nodeValue = t;
    for (const [el, o] of origAttr) if (el.isConnected) for (const [a, v] of Object.entries(o)) el.setAttribute(a, v);
    origTexto.clear(); origAttr.clear();
    pausado = false;
  }
  const tituloES = document.title;
  function ponerIdioma(l) {
    idioma = l === "en" ? "en" : "es";
    try { localStorage.setItem("sovr-idioma", idioma); } catch { /* sin almacenamiento */ }
    document.documentElement.lang = idioma;
    pausado = true;
    if (idioma === "en") recorrer(document.body); else restaurar();
    document.title = idioma === "en" ? (traducirFrase(tituloES) || tituloES) : tituloES;
    pausado = false;
    document.querySelectorAll(".idioma button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === idioma)));
  }
  const obs = new MutationObserver((cambios) => {
    if (idioma !== "en" || pausado) return;
    pausado = true;
    for (const c of cambios) {
      if (c.type === "childList") c.addedNodes.forEach(recorrer);
      else if (c.type === "characterData") traducirTexto(c.target);
      else if (c.type === "attributes") traducirAtributos(c.target);
    }
    // limpia nodos que ya no están en la página
    if (origTexto.size > 20000) for (const k of origTexto.keys()) if (!k.isConnected) origTexto.delete(k);
    pausado = false;
  });

  function iniciar() {
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATRIBUTOS });
    document.querySelectorAll(".idioma button").forEach((b) => b.addEventListener("click", () => ponerIdioma(b.dataset.lang)));
    let guardado = "es";
    try { guardado = new URLSearchParams(location.search).get("lang") || localStorage.getItem("sovr-idioma") || "es"; } catch { /* sin almacenamiento */ }
    ponerIdioma(guardado);
  }
  window.SovrIdioma = { poner: ponerIdioma, traducir: (t) => traducirFrase(t), actual: () => idioma };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
