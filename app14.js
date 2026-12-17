// Navegación de la versión 26: seis módulos (Coyuntura · Mercados y finanzas · Empresas · Econometría · Microdatos EPH ·
// Modelos y simulación). Reubica en los registros de cada sección las vistas que cambiaron de lugar, arma el menú de
// econometría con una explicación por modelo y agrega a los selectores de series un buscador y la forma de mostrar la serie.
{
const A = window.APP, { E, $, esc, SR } = A;
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/* ---------- 1. vistas que cambiaron de sección ---------- */
// Coyuntura: el PIB va dentro del tablero; Series se unificó con el Explorador; carry pasa a Mercados y la deuda a Modelos
const carRun = A.OBR.car, deuRun = A.OBR.deu;
for (const k of ["car", "deu", "ser", "pib"]) delete A.OBB[k];
for (const k of ["car", "deu", "ser"]) delete A.OBR[k];
// Mercados y finanzas: coyuntura financiera primero, carry y conversor con la calculadora de bonos
const boRun = A.FINR.bo, ctRun = A.FINR.tas, teor = { pf: A.FINR.pf, dd: A.FINR.dd, st: A.FINR.st };
for (const k of ["bo", "pf", "dd", "st"]) { delete A.FINR[k]; delete A.FINB[k]; }
// v27 (UX-32): carry, conversor y calculadora de bonos quedan en «Estrategias y calculadoras», con un selector interno
delete A.FINR.tas; delete A.FINB.tas;
const EST = { car: ["estCar", carRun], ct: ["estCt", ctRun], bo: ["estBo", boRun] };
const estRun = () => { const b = $("estSeg").querySelector('[aria-pressed="true"]'), k = b ? b.dataset.e : "car"; for (const x in EST) $(EST[x][0]).hidden = x !== k; EST[k][1](); };
$("estSeg").addEventListener("click", e => { const b = e.target.closest("button[data-e]"); if (!b) return; $("estSeg").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); estRun(); });
Object.assign(A.FINR, { est: estRun }); Object.assign(A.FINB, { est: "finEst" });
A.MODS.finanzas = () => { const b = $("finSub").querySelector('[aria-pressed="true"]'); A.FINR[b ? b.dataset.v : "cur"](); };
// Modelos y simulación: simulador de políticas, deuda y finanzas teóricas
const siRun = A.MODS.simulador; delete A.MODS.simulador;
Object.assign(A.MODR, { sim: siRun, deu: deuRun }, teor);
A.setMod("sim"); $("mod-sim").hidden = false;
// enlaces viejos a #simulador
const viejo = () => { if (location.hash === "#simulador") { history.replaceState(null, "", "#modelos"); A.route(); $("modGrp").querySelector('[data-g="sim"]').click(); $("modSub").querySelector('[data-v="sim"]').click(); } };
window.addEventListener("hashchange", viejo); viejo();

/* ---------- 2. econometría: menú con explicación ---------- */
// v27 (UX-38): agrupado por objetivo; datos propios y ejercicios son modos de trabajo, no modelos
const ECO_G = [
  ["Regresión", ["ts"]],
  ["Pronósticos", ["fc", "ari", "now", "mc"]],
  ["Dinámica multivariada", ["var", "coi"]],
  ["Evaluación de impacto", ["did", "stg", "rd", "iv"]],
  ["Panel", ["pan"]],
  ["Respuesta limitada", ["bin"]],
  ["Diseño de investigación", ["exp"]],
  ["Modos de trabajo", ["csv", "ej"]]];
const ECO_D = {
  fc: "Proyecta una serie con un modelo autorregresivo simple y muestra el rango probable de valores (intervalos de 80% y 95%). Es la forma más rápida de ver hacia dónde va una variable si sigue su propia dinámica.",
  ari: "Pronósticos estadísticos más completos (ARIMA y SARIMA, con estacionalidad), comparados contra un pronóstico ingenuo y contra el REM. Los modelos publicados se recalculan en cada actualización; con el motor local podés estimar cualquier serie.",
  ts: "Regresión entre series mensuales con rezagos, por ejemplo cuánto del aumento del dólar pasa a la inflación y en cuántos meses. Muestra los coeficientes, su precisión y si los residuos cumplen los supuestos.",
  var: "Analiza la dinámica conjunta de varias series: cómo responde cada una a lo largo del tiempo cuando otra recibe un shock (funciones de impulso-respuesta con identificación de Cholesky).",
  coi: "Prueba si dos o más series se mueven juntas en el largo plazo, como el CCL y el MEP, y cómo corrigen los desvíos (contraste de Johansen y VECM).",
  now: "Estima la inflación o la actividad del período en curso con datos que ya se conocen y compara el error con el que tuvo el REM.",
  mc: "Simula miles de trayectorias de inflación a partir de la depreciación esperada y su incertidumbre, y calcula la probabilidad de superar un umbral.",
  did: "Estima un efecto causal bajo supuestos de identificación (tendencias paralelas), comparando cómo cambió un grupo afectado contra uno que no lo fue, antes y después. Con datos reales de la EPH o simulados con el efecto verdadero conocido.",
  stg: "Diferencias en diferencias cuando la política empieza en distintos momentos según el grupo, con el estimador que corrige el sesgo del método tradicional. Usa datos simulados.",
  rd: "Aprovecha un umbral para medir un efecto: compara a quienes quedan justo de cada lado de la edad jubilatoria con los microdatos de la EPH.",
  iv: "Muestra cuándo un instrumento permite estimar un efecto causal y cuándo un instrumento débil engaña (simulación de Monte Carlo); también acepta tu CSV.",
  exp: "Para diseñar un experimento: cuántas observaciones hacen falta para detectar un efecto (potencia) y si los grupos quedaron balanceados.",
  bin: "Explica una situación de sí o no, como estar ocupado o tener un empleo sin aportes, a partir de las características de las personas en la EPH (probit y logit).",
  pan: "Usa los aglomerados de la EPH observados trimestre a trimestre para controlar lo que no cambia de cada uno (efectos fijos y aleatorios).",
  csv: "Datos propios: cargá un CSV y estimá regresiones con los mismos diagnósticos. Procesamiento local en el navegador: el archivo no se envía.",
  ej: "Casos paso a paso para aprender a usar las herramientas e interpretar los resultados."
};
const ecoBtn = v => $("ecoSub").querySelector(`button[data-v="${v}"]`);
$("ecoMenu").innerHTML = ECO_G.map(([g, ks]) => `<optgroup label="${esc(g)}">` + ks.filter(ecoBtn).map(k => `<option value="${k}">${esc(ecoBtn(k).textContent)}</option>`).join("") + "</optgroup>").join("");
const ecoSel = v => { $("ecoMenu").value = v; $("ecoDesc").textContent = ECO_D[v] || ""; };
$("ecoMenu").addEventListener("change", () => { const v = $("ecoMenu").value; ecoSel(v); ecoBtn(v).click(); });
$("ecoSub").addEventListener("click", e => { const b = e.target.closest("button"); if (b) ecoSel(b.dataset.v); });
A.irEconometria = v => { location.hash = "#econometria"; ecoBtn(v).click(); };
ecoSel(($("ecoSub").querySelector('[aria-pressed="true"]') || ecoBtn("ts")).dataset.v);

/* ---------- 3. microdatos: una línea por vista ---------- */
const MD_D = {
  ev: "Cómo cambiaron empleo, desocupación, informalidad e ingresos entre 2016 y 2026, trimestre a trimestre.",
  tr: "Todos los indicadores de un trimestre elegido, por región, sexo, edad y nivel educativo.",
  pob: "Pobreza e indigencia por ingresos, con canastas y simulaciones de cambios en los ingresos.",
  ml: "Cómo se reparte la población entre ocupados, desocupados e inactivos y qué la explica.",
  trn: "Movimientos entre empleo, desempleo e inactividad de las mismas personas de un trimestre al siguiente.",
  dur: "Cuánto tiempo tardan los desocupados en conseguir empleo.",
  dec: "Descompone brechas salariales (por ejemplo entre varones y mujeres) en la parte que explican las características y la que no.",
  hk: "Corrige el sesgo de estimar salarios solo con quienes trabajan (Heckman) y trata datos censurados (Tobit)."
};
const mdDesc = () => { const b = $("mdSub").querySelector('[aria-pressed="true"]'); $("mdDesc").textContent = b ? MD_D[b.dataset.v] || "" : ""; };
$("mdSub").addEventListener("click", () => setTimeout(mdDesc, 0)); mdDesc();

/* ---------- 4. selectores de series con buscador y forma de mostrar ---------- */
const CATREG = new Map(E.catalogoSeries(SR, window.ECO_DATA, window.ECO_CAT).filter(r => r.key).map(r => [r.key, r]));
const TRV = { "": "Como se publica", vp: "Variación % contra el período anterior", vi: "Variación % interanual", log: "Logaritmo", dif: "Diferencia contra el período anterior" };
const enNivel = k => { const s = SR.S[k] || {}; return !/%|pp|puntos/.test(s.u || "") && (CATREG.get(k) || {}).tipo !== "tasa"; };
function virtual(k, tr) {
  const id = k + "__" + tr; if (SR.S[id]) return id;
  const s = SR.S[k], f = s.f === "T" ? "T" : "M";
  SR.S[id] = { n: s.n + ", " + TRV[tr].toLowerCase(), u: tr === "log" ? "logaritmo" : tr === "dif" ? s.u : "%", v: E.transformar(s.v, tr, f), src: s.src, f: s.f, dep: s.dep || s.raw || k, deriv: true, tipo: tr === "log" ? s.tipo : "tasa", virtual: { base: k, tr } };
  return id;
}
A.serieVirtual = virtual;
// categoría de cada serie; las fórmulas propias que se crean después van a «Mis fórmulas»
const catDe = k => (CATREG.get(k) || {}).categoria || SR.S[k].categoria || (/^fx_/.test(k) || SR.S[k].formula ? "Mis fórmulas" : "Otras");
const fteDe = k => (CATREG.get(k) || {}).fuente || "";
const todas = () => Object.keys(SR.S).filter(k => !SR.S[k].virtual && SR.S[k].v && SR.S[k].v.some(v => v != null) && (CATREG.has(k) || SR.S[k].masiva || /^fx_/.test(k) || SR.S[k].formula || SR.S[k].ephAgregado))
  .sort((a, b) => catDe(a).localeCompare(catDe(b)) || SR.S[a].n.localeCompare(SR.S[b].n));
function picker(id, sinTr) {
  const orig = $(id); if (!orig || orig.dataset.pk) return; orig.dataset.pk = "1";
  const extra = [...orig.options].filter(o => !SR.S[o.value]).map(o => [o.value, o.textContent]);
  const box = document.createElement("span"); box.className = "pk";
  box.innerHTML = `<input type="search" placeholder="Buscar serie (nombre, organismo o tema)" aria-label="Buscar serie"><select aria-label="Serie"></select><select aria-label="Mostrar como">${Object.entries(TRV).map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select><small class="mute"></small>`;
  orig.after(box); orig.style.display = "none";
  const [q, base, tr, aviso] = box.children; q.id=id+"Buscar"; box.dataset.efimero = "1";
  if (sinTr) tr.hidden = true;  // v27 (155): la variable ya tiene su propio selector de transformación; no se transforma dos veces
  const actual = () => { const v = orig.value, s = SR.S[v]; return s && s.virtual ? [s.virtual.base, s.virtual.tr] : [v, ""]; };
  const pintar = () => {
    const [b0] = actual(), toks = norm(q.value).split(/\s+/).filter(Boolean);
    const ks = todas();
    const g = new Map(); ks.forEach(k => { const c = catDe(k); if (!g.has(c)) g.set(c, []); g.get(c).push(k); });
    base.innerHTML = extra.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("") + [...g].map(([c, l]) => `<optgroup label="${esc(c)}">` + l.map(k => `<option value="${esc(k)}">${esc(SR.S[k].n)}</option>`).join("") + "</optgroup>").join("");
    base.value = b0; aviso.textContent = "";
  };
  const aplicar = () => {
    const b = base.value, t = SR.S[b] ? tr.value : "", v = t ? virtual(b, t) : b;
    if (![...orig.options].some(o => o.value === v)) orig.add(new Option(SR.S[v] ? SR.S[v].n : v, v));
    orig.value = v; orig.dispatchEvent(new Event("change", { bubbles: true }));
    aviso.textContent = SR.S[b] && !t && enNivel(b) ? "Está en nivel: para estimar o pronosticar suele convenir una variación." : "";
  };
  E.sugerencias(q,()=>todas().map(k=>({key:k,nombre:SR.S[k].n,unidad:SR.S[k].u,fuente:fteDe(k)||SR.S[k].src?.fuente,categoria:catDe(k),detalle:[SR.S[k].f==="T"?"Trimestral":"Mensual",SR.S[k].u,fteDe(k)||SR.S[k].src?.fuente].filter(Boolean).join(" · ")})),x=>{pintar();base.value=x.key;aplicar();}); base.addEventListener("change", aplicar); tr.addEventListener("change", aplicar); base.addEventListener("focus", () => { if (!q.value) pintar(); });
  const [, t0] = actual(); tr.value = t0; pintar();
  orig.addEventListener("change", () => { const [, t] = actual(); if (tr.value !== t) tr.value = t; if (base.value !== actual()[0]) pintar(); });
}
["fS", "vV1", "vV2", "vV3", "vV4"].forEach(id => picker(id)); picker("tsY", true);

}
