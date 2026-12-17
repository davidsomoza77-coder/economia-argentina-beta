// v30 · Mercados: dólar en vivo e histórico, soberanos en dólares y acciones (pedido del usuario sobre la versión 29).
// La cotización en vivo se consulta a DolarApi desde el navegador al abrir la página y con «Actualizar» (sin consultas en bucle,
// como pide la fuente); si no responde, se muestra la foto de la última actualización automática con su hora. El histórico
// diario, la TIR diaria de los soberanos y los cierres de acciones están en cotizaciones.js, que se carga al entrar a Mercados.
{
const A = window.APP, { E, $, esc, nf, chart, ds, tile } = A;
const MK = () => window.ECO_MERC || {};
const sg = (v, d = 1) => v == null || !isFinite(v) ? "–" : (v > 0 ? "+" : "") + nf(v, d);
const fdt = f => f ? String(f).slice(0, 10).split("-").reverse().join("/") : "–";
const CASAS = E.COT_CASAS, CL = CASAS.map(c => c.k);
const VIVO_URL = "https://dolarapi.com/v1/dolares", CLAVE = "ecoarg-beta_dolar_vivo_v1", VIGENCIA = 5 * 60e3, MIN_REFRESCO = 60e3;

/* ---------- consulta en vivo con caché corta y respaldo ---------- */
const V = { datos: null, hora: null, origen: null, error: null, consultando: false, oyentes: [] };
A.dolarVivo = V;
const avisar = () => V.oyentes.forEach(f => { try { f(); } catch (e) { /* una vista que falla no corta a las demás */ } });
const respaldo = () => { const h = MK().dolarHoy; if (h && h.casas) { V.datos = E.vivoDolar(h.casas); V.hora = h.descarga; V.origen = "foto"; } };
V.cargar = async function (forzar) {
  const ahora = Date.now();
  if (!forzar) {
    try { const c = JSON.parse(localStorage.getItem(CLAVE) || "null"); if (c && ahora - c.t < VIGENCIA && Array.isArray(c.lista)) { V.datos = E.vivoDolar(c.lista); V.hora = new Date(c.t).toISOString(); V.origen = "vivo"; V.error = null; avisar(); return; } } catch (e) { /* almacenamiento no disponible */ }
  }
  if (V.consultando || (V.ultimaConsulta && ahora - V.ultimaConsulta < MIN_REFRESCO && V.origen === "vivo")) return;
  V.consultando = true; V.ultimaConsulta = ahora; avisar();
  try {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(VIVO_URL, { signal: ctl.signal, cache: "no-store", credentials:"omit", referrerPolicy:"no-referrer", redirect:"error" }); clearTimeout(to);
    if (!r.ok) throw new Error("respuesta " + r.status);
    const lista = await r.json(), d = E.vivoDolar(lista);
    if (Object.keys(d).length < 4) throw new Error("respuesta incompleta");
    V.datos = d; V.hora = new Date().toISOString(); V.origen = "vivo"; V.error = null;
    try { localStorage.setItem(CLAVE, JSON.stringify({ t: Date.now(), lista })); } catch (e) { /* sin almacenamiento */ }
  } catch (e) {
    V.error = e.name === "AbortError" ? "la fuente no respondió en 8 segundos" : String(e.message || e);
    if (!V.datos || V.origen !== "vivo") respaldo(); else V.origen="ultimo";
  } finally { V.consultando = false; avisar(); }
};
respaldo();

/* ---------- carga diferida de cotizaciones.js ---------- */
let promCot = null;
A.cargarCot = () => promCot || (promCot = new Promise((ok, mal) => {
  if (window.ECO_COT) return ok(window.ECO_COT);
  const s = document.createElement("script"), h = ((window.ECO_MANIF || {}).archivos || {})["cotizaciones.js"];
  s.src = "cotizaciones.js" + (h ? "?v=" + String(h).slice(0, 10) : ""); s.async = true;
  s.onload = () => window.ECO_COT ? ok(window.ECO_COT) : mal(new Error("archivo vacío"));
  s.onerror = () => { promCot = null; mal(new Error("no se pudo cargar cotizaciones.js")); };
  document.head.appendChild(s);
}));
const COT = () => window.ECO_COT || null;

const lineaEstado = () => {
  const h = V.hora ? E.horaAR(V.hora) : null;
  if (V.consultando) return "Consultando cotizaciones…";
  if (V.origen === "vivo") return `Última consulta a DolarApi, a las ${esc(E.horaAR(V.hora, false))} (hora de Argentina). Cada valor muestra la hora en que lo informó la fuente.`;
  if (V.origen === "ultimo") return `<b>Consulta fallida.</b> Se conservan los últimos valores recibidos. ${esc(V.error||"")}`;
  if (V.origen === "foto") return `<b>${V.error ? "No se pudo consultar en vivo (" + esc(V.error) + ")." : "Cotización de respaldo; todavía no se consultó en vivo."}</b> Se muestra la foto de la actualización automática del ${esc(h || "–")}.`;
  return "Sin cotizaciones disponibles.";
};
const dato = k => { const d = V.datos && V.datos[k]; return E.ultimoDolar(COT(), k, d); };
const brechaCon = (k, ref) => { const a = dato(k), b = dato(ref); return E.brechaComparable(a,b); };

/* ---------- Panorama: franja con el dólar del momento ---------- */
function pintarFranja() {
  const box = $("coyDolar"); if (!box) return;
  const it = ["oficial", "bolsa", "contadoconliqui", "blue", "mayorista"].map(k => {
    const d = dato(k); if (!d) return "";
    const nom = k === "oficial" ? "Oficial BNA" : k === "bolsa" ? "MEP" : k === "contadoconliqui" ? "CCL" : E.COT_NOMBRE(k);
    const br = k === "mayorista" || k === "oficial" ? null : brechaCon(k, "mayorista");
    return `<span class="dch"><span class="l">${esc(nom)}</span><b>$${nf(d.venta, d.venta < 100 ? 2 : 0)}</b>${br != null ? `<small>brecha ${sg(br, 1)}%</small>` : ""}</span>`;
  }).join("");
  const h = V.origen === "vivo" ? "consulta " + E.horaAR(V.hora, false) + " h; ver fechas" : V.origen === "foto" ? "foto del " + (E.horaAR(V.hora) || "–") : "";
  box.innerHTML = it ? `<div class="dbar"><span class="dt">Dólar hoy <small>${esc(h)}</small></span>${it}<button class="lnk" id="coyDolarIr">Cotizaciones y gráfico histórico</button></div>` : "";
  const b = $("coyDolarIr"); if (b) b.onclick = () => A.irFinanzas("cot");
}
A.irFinanzas = v => { location.hash = "#finanzas"; setTimeout(() => { const b = document.querySelector(`#finSub button[data-v="${v}"]`); if (b) b.click(); }, 30); };

/* ---------- Mercados > Dólar hoy ---------- */
const RANGOS = ["1M", "3M", "6M", "1A", "2A", "5A", "MAX"];
const DC = { rango: "1A", modo: "niv", casas: new Set(["oficial", "bolsa", "contadoconliqui", "blue"]) };
function tarjetasDolar() {
  const C0 = COT();
  return CASAS.map(c => {
    const d = dato(c.k); if (!d) return tile(esc(c.n), "No disponible", "");
    const vd = E.variacionDia(C0, c.k, d);
    const br = c.k === "mayorista" ? null : brechaCon(c.k, "mayorista");
    const hora = E.estadoCotizacion(d) + " · " + (d.origen === "vivo" && d.hora ? "Informado " + E.horaAR(d.hora) : fdt(d.fecha));
    const det = [d.compra ? "Compra $" + nf(d.compra, 2) : null, vd ? `${sg(vd.var, 2)}% contra el cierre del ${fdt(vd.fechaPrevio)}` : null, br != null ? `Brecha con el mayorista ${sg(br, 1)}%` : null, hora].filter(Boolean).map(esc).join("<br>");
    return tile(esc(c.n), "$" + nf(d.venta, 2), det, c.k === "oficial");
  }).join("");
}
function datosGrafico() {
  const C0 = COT(); if (!C0 || !C0.dolar) return null;
  const casas = CL.filter(k => DC.casas.has(k) || (DC.modo === "brecha" && k === "mayorista"));
  const ult = CL.map(k => { const s = E.serieDolar(C0, k); return s.f[s.f.length - 1]; }).filter(Boolean).sort().pop();
  const al = E.alinearDolar(C0, casas, E.rangoDesde(ult, DC.rango));
  // el valor en vivo de una fecha posterior al último cierre se agrega como último punto, rotulado
  const vivoF = V.origen === "vivo" ? Object.values(V.datos || {}).map(d => d.fecha).filter(Boolean).sort().pop() : null;
  if(V.origen==="vivo"){const maps=Object.fromEntries(casas.map(k=>[k,new Map(al.fechas.map((f,i)=>[f,al.valores[k][i]]))]));const nuevas=new Set(al.fechas);for(const k of casas){const d=V.datos[k];const s=E.serieDolar(C0,k);if(d&&d.fecha&&d.fecha>(s.f.at(-1)||"")&&d.fecha>=(E.rangoDesde(ult,DC.rango)||"")){maps[k].set(d.fecha,d.venta);nuevas.add(d.fecha);}}al.fechas=[...nuevas].sort();casas.forEach(k=>al.valores[k]=al.fechas.map(f=>maps[k].get(f)??null));al.vivo=vivoF;}
  return { al, casas };
}
function pintarGrafico() {
  const z = datosGrafico(); if (!z) return;
  const { al } = z, labs = al.fechas.map(f => fdt(f) + (f === al.vivo ? " (consulta a la API)" : ""));
  const vis = CL.filter(k => DC.casas.has(k) && (DC.modo !== "brecha" || k !== "mayorista"));
  const serie = k => DC.modo === "brecha" ? E.brechaSerie(al.valores[k], al.valores.mayorista) : DC.modo === "b100" ? E.indiceBase100(al.valores[k]) : al.valores[k];
  const yt = DC.modo === "brecha" ? "Brecha con el mayorista (%)" : DC.modo === "b100" ? "Índice, inicio del rango = 100" : "Pesos por dólar (venta)";
  chart("dvC1", { type: "line", data: { labels: labs, datasets: vis.map(k => ds(E.COT_NOMBRE(k), serie(k), CL.indexOf(k))) },
    options: { scales: { x: { ticks: { maxTicksLimit: 8, autoSkip: true } }, y: { title: { display: true, text: yt } } } } });
  $("dvNota").textContent = `${al.fechas.length} días, del ${fdt(al.fechas[0])} al ${fdt(al.fechas[al.fechas.length - 1])}. Fuente del histórico: ArgentinaDatos (cotización de venta de cada día)${al.vivo ? "; incluye valores informados por DolarApi (ver fecha de cada observación)" : ""}. Los días sin operaciones (feriados, fines de semana) no tienen punto.`;
}
function pintarCot() {
  $("dvEstado").innerHTML = lineaEstado();
  $("dvTiles").innerHTML = tarjetasDolar();
  $("dvAct").disabled = V.consultando;
  if (!COT()) { $("dvNota").textContent = "Cargando el histórico diario…"; return; }
  pintarGrafico();
}
function filasExport() {
  const z = datosGrafico(); if (!z) return null;
  const vis = CL.filter(k => DC.casas.has(k) && (DC.modo !== "brecha" || k !== "mayorista")), al=z.al;
  const valores=Object.fromEntries(vis.map(k=>[k, DC.modo==="brecha"?E.brechaSerie(al.valores[k],al.valores.mayorista):DC.modo==="b100"?E.indiceBase100(al.valores[k]):al.valores[k]]));
  const unidad=DC.modo==="brecha"?"brecha mayorista (%)":DC.modo==="b100"?"índice base 100":"venta ARS/USD";
  const cab=["Fecha"].concat(vis.map(k=>E.COT_NOMBRE(k)+" ("+unidad+")"));
  const filas=al.fechas.map((f,i)=>[f,...vis.map(k=>valores[k][i]??null)]);
  return { cab, filas, al };
}
const bajar = (contenido, tipo, nombre) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([contenido], { type: tipo })); a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
const num = (v, d) => v == null || !isFinite(v) ? "" : String(+v.toFixed(d)).replace(".", ",");
function csvDolar() {
  const x = filasExport(); if (!x) return;
  const lin = ["# ECONOMÍA Argentina · dólar diario · fuente: ArgentinaDatos (histórico) y DolarApi (en vivo) · descargado " + new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC", x.cab.join(";")]
    .concat(x.filas.map(r => [fdt(r[0])].concat(r.slice(1).map(v => num(v, 4))).join(";")));
  bajar("﻿" + lin.join("\n"), "text/csv", "dolar_diario.csv");
}
function xlsDolar() {
  const x = filasExport(); if (!x || !E.libroXlsx || !E.hojaXlsx) return;
  const datos = [x.cab].concat(x.filas.map(r => [{ d: E.serieExcel(r[0]) }].concat(r.slice(1).map(v => v == null ? null : +v.toFixed(6)))));
  const meta = [["Serie", "Descripción", "Fuente"]].concat(CASAS.map(c => [c.n, c.c, c.k === "oficial" ? "DolarApi y ArgentinaDatos (Ámbito)" : "ArgentinaDatos"]))
    .concat([[], ["Brecha", "Cotización de venta dividida por la del mayorista del mismo día, menos 1", ""], ["Días faltantes", "Sin operaciones ese día: la celda queda vacía, no en cero", ""],
      ["Generado", new Date().toISOString(), "release " + ((window.ECO_META || {}).release || "")]]);
  bajar(E.libroXlsx([["Datos", E.hojaXlsx(datos, 12)], ["Metadatos", E.hojaXlsx(meta, 28)]]), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "dolar_diario.xlsx");
}
// PNG con título, rango y fuente sobre fondo blanco
A.pngGrafico = function (idCanvas, titulo, pie, nombre) {
  const c = $(idCanvas); if (!c) return;
  const W = c.width, H = c.height, k = Math.max(1, W / 900), o = document.createElement("canvas"); o.width = W; o.height = H + Math.round(90 * k);
  const g = o.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, o.width, o.height);
  g.fillStyle = "#111"; g.font = `bold ${Math.round(18 * k)}px Manrope, sans-serif`; g.fillText(titulo, 14 * k, 28 * k);
  g.drawImage(c, 0, Math.round(42 * k));
  g.fillStyle = "#555"; g.font = `${Math.round(11 * k)}px Manrope, sans-serif`; g.fillText(pie, 14 * k, H + Math.round(70 * k));
  o.toBlob(b => bajar(b, "image/png", nombre));
};

/* ---------- Renta fija: soberanos en dólares ---------- */
const SOB = { sel: new Set(["GD30", "GD35", "GD41", "AL30"]) };
function pintarSoberanos() {
  const S = MK().soberanos, box = $("rfSob"); if (!box) return;
  if (!S || !S.filas) { box.innerHTML = '<p class="msg aviso">Todavía no hay una rueda de soberanos procesada automáticamente.</p>'; return; }
  const F = S.filas, gd = F.filter(r => r[1] === "Nueva York"), al = F.filter(r => r[1] !== "Nueva York");
  const prom = a => a.length ? a.reduce((s, r) => s + r[3], 0) / a.length : null;
  $("rfSobTiles").innerHTML = [tile("TIR promedio de los Globales", nf(prom(gd), 1) + "%", "Ley Nueva York, " + gd.length + " bonos"),
    tile("TIR promedio de los Bonares", nf(prom(al), 1) + "%", "Ley argentina, " + al.length + " bonos"),
    tile("Diferencia por legislación", sg(prom(al) - prom(gd), 1) + " pp", "Bonares menos Globales (incluye liquidez y tenedores)"),
    tile("Rueda", fdt(S.rueda), "Cierre en dólares MEP; liquidación T+1")].join("");
  $("rfSobTab").tBodies[0].innerHTML = F.map(r => `<tr><td style="text-align:left"><label class="row" style="gap:6px"><input type="checkbox" data-sob="${esc(r[0])}"${SOB.sel.has(r[0]) ? " checked" : ""}> ${esc(r[0])}</label></td><td style="text-align:left">${esc(r[1])}</td><td>${nf(r[2], 2)}</td><td>${nf(r[3], 2)}</td><td>${nf(r[4], 2)}</td><td>${nf(r[5], 1)}</td><td>${nf(r[6], 2)}</td><td>${nf(r[7], 2)}</td><td>${fdt(r[8])}</td><td>${fdt(r[9])}</td></tr>`).join("");
  $("rfSobFuente").textContent = "Fuente: " + S.fuente + ". Flujos por cada 100 de valor nominal original (cupones por tramo y amortizaciones del canje 2020); la paridad es el precio sobre el valor técnico (residual más interés corrido). Los bonos AO27, AO28, AO29 y AN29 siguen en la foto manual del gráfico de abajo.";
  const pts = l => l.map(r => ({ x: r[4], y: r[3], t: r[0] }));
  chart("rfSobC1", { type: "scatter", data: { datasets: [ds("Globales (ley Nueva York)", pts(gd), 0, { pointRadius: 5 }), ds("Bonares (ley argentina)", pts(al), 1, { pointRadius: 5 })] },
    options: { plugins: { tooltip: { callbacks: { label: c => c.raw.t + ": TIR " + nf(c.raw.y, 2) + "% · duration " + nf(c.raw.x, 2) } } }, scales: { x: { title: { display: true, text: "Duration modificada (años)" } }, y: { title: { display: true, text: "TIR (%)" } } } } });
  pintarSobHist();
}
function pintarSobHist() {
  const C0 = COT(); if (!C0 || !C0.soberanos) { $("rfSobHistNota").textContent = "Cargando la TIR diaria…"; return; }
  const sel = [...SOB.sel].filter(t => C0.soberanos[t]);
  const S = sel.map(t => E.serieCompacta(C0.base, C0.soberanos[t])), fechas = [...new Set(S.flatMap(s => s.f))].sort();
  const al = S.map(s => { const m = new Map(s.f.map((f, i) => [f, s.v[i]])); return fechas.map(f => m.has(f) ? m.get(f) : null); });
  chart("rfSobC2", { type: "line", data: { labels: fechas.map(fdt), datasets: sel.map((t, i) => ds(t, al[i], i)) }, options: { scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { title: { display: true, text: "TIR (%)" } } } } });
  $("rfSobHistNota").textContent = fechas.length ? `TIR diaria calculada con el cierre de cada rueda, del ${fdt(fechas[0])} al ${fdt(fechas[fechas.length - 1])}. Marcá bonos en la tabla para compararlos.` : "Marcá al menos un bono en la tabla.";
}

/* ---------- Mercados > Acciones ---------- */
const AC = { sel: "GGAL", rango: "1A", usd: false, orden: null };
function pintarAcciones() {
  const Ac = MK().acciones, Ad = MK().adrs;
  if (!Ac || !Ac.filas) { $("acTiles").innerHTML = ""; $("acMsg").innerHTML = '<p class="msg aviso">Todavía no hay una rueda de acciones procesada automáticamente.</p>'; return; }
  const R = E.resumenPanel(Ac.filas);
  $("acMsg").innerHTML = `<p class="msg info">Panel líder de BYMA: <b>cierre de la rueda del ${fdt(Ac.rueda)}</b>. No son cotizaciones en tiempo real. Fuente: ${esc(Ac.fuente.replace(/^cierre de la rueda del [0-9/]+ /, ""))}.</p>`;
  const EV = Ac.eventos || [], aj = EV.filter(e => e[2] != null), sin = EV.filter(e => e[2] == null);
  $("acEventos").textContent = (aj.length ? "Precios ajustados por cambios en la cantidad de acciones: " + aj.map(e => `${e[0]} ${e[2] > 0 ? e[2] + " a 1" : "1 a " + -e[2]} el ${fdt(e[1])}`).join("; ") + ". " : "")
    + (sin.length ? "Saltos de precio sin ajustar (posible evento corporativo; la variación anual los incluye): " + sin.map(e => `${e[0]} ${sg(e[3], 1)}% el ${fdt(e[1])}`).join("; ") + ". " : "") + "No se ajustan dividendos.";
  $("acTiles").innerHTML = R ? [tile("Suben / bajan", R.suben + " / " + R.bajan, R.iguales ? R.iguales + " sin cambios" : "De " + Ac.filas.length + " acciones del panel líder"),
    tile("Mayor suba", R.mejor[0] + " " + sg(R.mejor[2], 2) + "%", "$" + nf(R.mejor[1], 2)), tile("Mayor baja", R.peor[0] + " " + sg(R.peor[2], 2) + "%", "$" + nf(R.peor[1], 2)),
    tile("Variación mediana", sg(R.mediana, 2) + "%", "Mitad del panel por encima, mitad por debajo")].join("") : "";
  const F = Ac.filas.slice();
  if (AC.orden) F.sort((a, b) => ((a[AC.orden.k] == null) - (b[AC.orden.k] == null)) || (a[AC.orden.k] < b[AC.orden.k] ? -1 : a[AC.orden.k] > b[AC.orden.k] ? 1 : 0) * AC.orden.d);
  $("acTab").tBodies[0].innerHTML = F.map(r => `<tr${r[0] === AC.sel ? ' class="sel"' : ""}><td style="text-align:left"><button class="lnk" data-acc="${esc(r[0])}">${esc(r[0])}</button></td><td>${nf(r[1], 2)}</td><td class="${r[2] > 0 ? "up" : r[2] < 0 ? "dn" : ""}">${sg(r[2], 2)}</td><td>${sg(r[3], 1)}</td><td>${nf(r[4], 2)}</td></tr>`).join("");
  $("acAdr").tBodies[0].innerHTML = Ad && Ad.filas ? Ad.filas.map(r => `<tr><td style="text-align:left">${esc(r[0])}</td><td style="text-align:left">${esc(r[1])}</td><td>${nf(r[2], 2)}</td><td class="${r[3] > 0 ? "up" : r[3] < 0 ? "dn" : ""}">${sg(r[3], 2)}</td></tr>`).join("") : '<tr><td colspan="4">Sin datos</td></tr>';
  $("acAdrNota").textContent = Ad ? Ad.fuente + "." : "";
  pintarAccionHist();
}
function pintarAccionHist() {
  const C0 = COT(); if (!C0 || !C0.acciones) { $("acHistNota").textContent = "Cargando cierres históricos…"; return; }
  const s = E.serieCompacta(C0.base, C0.acciones[AC.sel]); if (!s.f.length) return;
  const ccl = AC.usd ? E.serieDolar(C0, "contadoconliqui") : null, x = E.serieAccion(s, E.rangoDesde(s.f[s.f.length - 1], AC.rango), ccl);
  chart("acC1", { type: "line", data: { labels: x.f.map(fdt), datasets: [ds(AC.sel + (AC.usd ? " en dólares CCL" : " en pesos"), x.v, AC.usd ? 2 : 0)] },
    options: { scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { title: { display: true, text: AC.usd ? "Dólares por acción (CCL)" : "Pesos por acción" } } } } });
  const v0 = x.v.find(v => v != null), v1 = [...x.v].reverse().find(v => v != null);
  $("acHistNota").textContent = `${AC.sel}: ${x.f.length} ruedas del ${fdt(x.f[0])} al ${fdt(x.f[x.f.length - 1])}; variación en el rango ${sg((v1 / v0 - 1) * 100, 1)}%${AC.usd ? " en dólares (cada cierre dividido por el CCL del mismo día; sin CCL ese día no hay punto)" : " en pesos"}. Fuente: data912.com${AC.usd ? " y ArgentinaDatos" : ""}. Histórico de precios: los ajustes archivados requieren verificación; nuevos saltos sin confirmación no se ajustan. No incluye dividendos.`;
}

/* ---------- conexiones ---------- */
const enRF = () => !$("finRf").hidden, enCot = () => !$("finCot").hidden, enAcc = () => !$("finAcc").hidden;
V.oyentes.push(pintarFranja, () => { if ($("finCot") && enCot()) pintarCot(); });
const conCot = f => () => { f(); A.cargarCot().then(f).catch(e => { const n = $("dvNota"); if (n) n.textContent = "No se pudo cargar el histórico: " + e.message; }); };
const runCot = conCot(pintarCot), runAcc = conCot(pintarAcciones);
const rfOrig = A.FINR.rf;
A.FINR.rf = () => { rfOrig(); pintarSoberanos(); A.cargarCot().then(pintarSobHist).catch(() => {}); };
Object.assign(A.FINR, { cot: () => { runCot(); if (auto()) V.cargar(false); }, acc: runAcc }); Object.assign(A.FINB, { cot: "finCot", acc: "finAcc" });
$("dvAct").addEventListener("click", () => V.cargar(true));
$("dvRangos").innerHTML = RANGOS.map(r => `<button aria-pressed="${r === DC.rango}" data-r="${r}">${r === "MAX" ? "Máx" : r}</button>`).join("");
$("dvRangos").addEventListener("click", e => { const b = e.target.closest("button[data-r]"); if (!b) return; DC.rango = b.dataset.r; $("dvRangos").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); pintarGrafico(); });
$("dvCasas").innerHTML = CASAS.map((c, i) => `<label class="row" style="gap:6px"><input type="checkbox" data-casa="${c.k}"${DC.casas.has(c.k) ? " checked" : ""}> <span style="color:${A.PAL[i % A.PAL.length]}">■</span> ${esc(c.n)}</label>`).join("");
$("dvCasas").addEventListener("change", e => { const k = e.target.dataset.casa; if (!k) return; e.target.checked ? DC.casas.add(k) : DC.casas.delete(k); pintarGrafico(); });
$("dvModo").addEventListener("change", e => { DC.modo = e.target.value; pintarGrafico(); });
$("dvCsv").addEventListener("click", csvDolar); $("dvXls").addEventListener("click", xlsDolar);
$("dvPng").addEventListener("click", () => { const z = datosGrafico(); A.pngGrafico("dvC1", "Dólar en Argentina · " + ($("dvModo").selectedOptions[0] || {}).textContent, z ? `Del ${fdt(z.al.fechas[0])} al ${fdt(z.al.fechas[z.al.fechas.length - 1])}. Fuente: ArgentinaDatos y DolarApi. ECONOMÍA Argentina.` : "", "dolar.png"); });
$("rfSobTab").addEventListener("change", e => { const t = e.target.dataset.sob; if (!t) return; e.target.checked ? SOB.sel.add(t) : SOB.sel.delete(t); pintarSobHist(); });
$("acTab").addEventListener("click", e => { const b = e.target.closest("[data-acc]"); if (b) { AC.sel = b.dataset.acc; $("acSel").value = AC.sel; pintarAcciones(); return; } const th = e.target.closest("th[data-ord]"); if (!th) return; const k = +th.dataset.ord; AC.orden = AC.orden && AC.orden.k === k ? (AC.orden.d > 0 ? { k, d: -1 } : null) : { k, d: k ? -1 : 1 }; pintarAcciones(); });
$("acSel").innerHTML = ((MK().acciones || {}).filas || []).map(r => `<option>${esc(r[0])}</option>`).join(""); $("acSel").value = AC.sel;
$("acSel").addEventListener("change", e => { AC.sel = e.target.value; pintarAcciones(); });
$("acRangos").innerHTML = ["3M", "6M", "1A", "2A", "MAX"].map(r => `<button aria-pressed="${r === AC.rango}" data-r="${r}">${r === "MAX" ? "Máx" : r}</button>`).join("");
$("acRangos").addEventListener("click", e => { const b = e.target.closest("button[data-r]"); if (!b) return; AC.rango = b.dataset.r; $("acRangos").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); pintarAccionHist(); });
$("acUsd").addEventListener("change", e => { AC.usd = e.target.checked; pintarAccionHist(); });
$("acCsv").addEventListener("click", () => {
  const Ac = MK().acciones; if (!Ac) return;
  const lin = ["# ECONOMÍA Argentina · panel líder · " + Ac.fuente, "Acción;Precio (ARS);Variación del día (%);Variación en un año (%);Precio en dólares CCL"].concat(Ac.filas.map(r => [r[0], num(r[1], 2), num(r[2], 2), num(r[3], 1), num(r[4], 4)].join(";")));
  bajar("﻿" + lin.join("\n"), "text/csv", "panel_lider_" + Ac.rueda + ".csv");
});
$("acPng").addEventListener("click", () => A.pngGrafico("acC1", AC.sel + (AC.usd ? " en dólares CCL" : " en pesos"), $("acHistNota").textContent, AC.sel + ".png"));
// la franja del Panorama y la consulta en vivo arrancan al abrir la página (una sola consulta; luego, a pedido). La consulta
// automática se puede desactivar: queda la foto de la última actualización hasta que se toque «Actualizar»
const AUTO = "ecoarg-beta_dolar_vivo_auto", auto = () => { try { return localStorage.getItem(AUTO) !== "no"; } catch (e) { return true; } };
$("dvAuto").checked = auto();
$("dvAuto").addEventListener("change", e => { try { localStorage.setItem(AUTO, e.target.checked ? "si" : "no"); } catch (x) { /* sin almacenamiento */ } if (e.target.checked) V.cargar(false); });
pintarFranja(); if (auto()) V.cargar(false);
// Revisión 16 (E1 de la auditoría): el pie toma la fecha del release cargado en lugar de una fecha fija
{ const g = (window.ECO_META || {}).generado, h = g && E.horaAR(g); if (h && $("pieFecha")) $("pieFecha").textContent = ", actualizadas por última vez el " + h + " (hora de Argentina)"; }
}
