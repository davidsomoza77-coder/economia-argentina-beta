// v27 · estructura de trabajo (UX-27, UX-45 a UX-47): menú lateral agrupado, buscador global, asistente como panel lateral,
// Proyectos y Metodología y ayuda como secciones propias. No calcula nada: ordena lo que ya hacen los demás módulos.
{
const A = window.APP, { E, $, esc, SR } = A;
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const movil = () => matchMedia("(max-width:900px)").matches;

/* ---------- menú lateral ---------- */
const estadoMenu = () => $("menuBtn").setAttribute("aria-expanded", String(movil() ? document.body.classList.contains("menuabierto") : !document.body.classList.contains("sinmenu")));
$("menuBtn").addEventListener("click", () => {
  const c = movil() ? "menuabierto" : "sinmenu"; document.body.classList.toggle(c);
  estadoMenu();
});
$("nav").addEventListener("click", e => { if (e.target.closest("a") && movil()) { document.body.classList.remove("menuabierto"); estadoMenu(); } });
matchMedia("(max-width:900px)").addEventListener("change", estadoMenu); estadoMenu();

/* ---------- barra: proyectos y fecha de los datos ---------- */
const bp = $("pjOpen"); if (bp) bp.textContent = "Guardar análisis";


/* ---------- asistente como panel lateral (UX-46) ---------- */
const asAbrir = v => { $("asDrawer").hidden = !v; $("asBtn").setAttribute("aria-expanded", String(!!v)); if (v) setTimeout(() => $("asQ").focus(), 0); };
$("asBtn").addEventListener("click", () => asAbrir($("asDrawer").hidden));
$("asCerrar").addEventListener("click", () => asAbrir(false));
document.addEventListener("keydown", e => { if (e.key === "Escape") { if (!$("asDrawer").hidden) asAbrir(false); $("gqRes").hidden = true; } });
A.abrirAsistente = asAbrir;

/* ---------- buscador global ---------- */
const VISTAS = [];
A.registrarVistaGlobal = v => { if(v && typeof v.t === "string" && typeof v.ir === "function" && !VISTAS.some(x=>x.t===v.t)) VISTAS.push(v); };
for (const [sec, sub] of [["observatorio", "obsSub"], ["finanzas", "finSub"], ["microdatos", "mdSub"]]) {
  const secN = document.querySelector(`#nav a[href="#${sec}"]`).textContent;
  $(sub).querySelectorAll("button[data-v]").forEach(b => VISTAS.push({ t: b.textContent, alias: sec==="finanzas"&&b.dataset.v==="rf"?"lecap letras capitalizables renta fija": "", d: secN, ir: () => { location.hash = "#" + sec; b.click(); } }));
}
document.querySelectorAll("#ecoMenu option").forEach(o => VISTAS.push({ t: o.textContent, d: "Econometría", ir: () => { location.hash = "#econometria"; $("ecoMenu").value = o.value; $("ecoMenu").dispatchEvent(new Event("change")); } }));
document.querySelectorAll("#modSub button[data-v]").forEach(b => VISTAS.push({ t: b.textContent, alias:b.dataset.v==="sim"?"taylor regla monetaria": "", d: "Modelos y simulación", ir: () => { location.hash = "#modelos"; if (A.abrirModelo) A.abrirModelo(b.dataset.v); else { document.querySelector(`#modGrp [data-g="${b.dataset.g}"]`).click(); b.click(); } } }));
for (const [h, t] of [["empresas", "Empresas"], ["informes", "Informes"], ["proyectos", "Proyectos"], ["ayuda", "Metodología y ayuda"]]) VISTAS.push({ t, d: "Sección", ir: () => { location.hash = "#" + h; } });
// Revisión 15 (168): el índice global se reconstruye cuando cambia el catálogo (fórmulas creadas, importadas o borradas)
let SERIES = E.catalogoSeries(SR, window.ECO_DATA, window.ECO_CAT).filter(r => r.key);
if (A.catalogo) A.catalogo.suscribir(() => { SERIES = E.catalogoSeries(SR, window.ECO_DATA, window.ECO_CAT).filter(r => r.key); if ($("gq") && $("gq").value.trim()) pintarRes(); });
const abrirSerie = k => {
  location.hash = "#observatorio"; document.querySelector('#obsSub [data-v="cat"]').click();
  for(const id of ["xpCat","xpF","xpO"]) $(id).value=""; $("xpFav").checked=false;
  const r = SERIES.find(x => x.key === k); $("xpQ").value = k; $("xpQ").dispatchEvent(new Event("input"));
  setTimeout(() => { const c = document.querySelector(`#xpTab [data-fi="${CSS.escape(k)}"]`); if (c) c.click(); }, 50);
};
A.abrirSerie = abrirSerie;
let res = [], sel = -1, consultaMasiva=0;
const pintarRes = () => {
  const q = norm($("gq").value).split(/\s+/).filter(Boolean);
  if (!q.length) { $("gqRes").hidden = true; return; }
  const ok = txt => q.every(w => norm(txt).includes(w));
  const v = E.buscar(VISTAS,$("gq").value,6), s = E.buscar(SERIES.filter(r=>!window.ECO_CAT?.series?.[r.raw||r.key]?.cuentas_nacionales),$("gq").value,10);
  const cuentas=Object.entries(window.ECO_CAT?.series||{}).filter(([k,c])=>c.cuentas_nacionales&&window.ECO_DATA?.[k]?.v?.some(Number.isFinite))
    .map(([key,c])=>({...c,key,desde:window.ECO_DATA[key].start}));
  const oficiales=E.buscar(cuentas,$("gq").value,7);
  res = v.map(x => x.ir).concat(oficiales.map(r=>()=>A.masivo.abrir("original:"+r.key)),s.map(r => () => abrirSerie(r.key))); sel = res.length ? 0 : -1;
  $("gqRes").innerHTML = (v.length ? '<div class="gt">Vistas y modelos</div>' + v.map((x, i) => `<button role="option" data-i="${i}">${esc(x.t)}<small>${esc(x.d)}</small></button>`).join("") : "")
    + (oficiales.length ? '<div class="gt">Cuentas nacionales · INDEC</div>' + oficiales.map((r,i)=>`<button role="option" data-i="${v.length+i}">${esc(r.nombre)}<small>${esc(r.desde)} a ${esc(r.ultimo_periodo||"")} · ${esc(r.unidad)}</small></button>`).join("") : "")
    + (s.length ? '<div class="gt">Series</div>'  + s.map((r, i) => `<button role="option" data-i="${v.length + oficiales.length + i}">${esc(r.nombre)}<small>${esc(r.unidad || "")} · ${esc(r.categoria)}</small></button>`).join("") : "")
    + (!v.length && !s.length && !oficiales.length ? '<p class="small mute" style="margin:8px 10px">Sin resultados.</p>' : "");
  $("gqRes").hidden = false; marcar();
  // El índice remoto se consulta sólo cuando el usuario busca; las respuestas viejas no pisan la búsqueda nueva.
  const consulta=$("gq").value;
  if(consulta.trim().length>=3 && A.masivo){
    const gen=++consultaMasiva;
    Promise.all([A.masivo.api.buscar(consulta,{limit:8}),A.masivo.api.armonizacion()]).then(([r,ar])=>{
      if(gen!==consultaMasiva||$("gq").value!==consulta||$("gqRes").hidden||!ar)return;
      for(const [j,item] of s.entries()){
        const k=item.key,id=ar.detalle.find(p=>p.clave===k&&p.estado==="piloto_habilitado")?.id||"original:"+k;
        const c=A.masivo.api.cobertura(id),node=$("gqRes").querySelector('button[data-i="'+(v.length+oficiales.length+j)+'"] small');
        if(c&&node)node.textContent+=" · "+window.ECO_VIGENCIA.periodo(c.fin,window.ECO_CAT.series[k].f==="T"?"R/P3M":"R/P1M")+" · "+window.ECO_VIGENCIA.texto({fin:c.fin,frecuencia:window.ECO_CAT.series[k].f==="T"?"R/P3M":"R/P1M"},c);
      }
      if(!r.items.length)return;
      $("gqRes").querySelector("p.mute")?.remove();
      const title=document.createElement("div");title.className="gt";title.textContent="Catálogo ampliado";$("gqRes").append(title);
      for(const m of r.items){const i=res.length;res.push(()=>A.masivo.abrir(m.id));const b=document.createElement("button");b.setAttribute("role","option");b.dataset.i=i;b.textContent=m.titulo||m.id;const d=document.createElement("small");const c=A.masivo.api.cobertura(m.id);const status=ar.canonicas[m.id]?"Armonizada hasta "+window.ECO_VIGENCIA.periodo(c.fin,m.frecuencia):window.ECO_VIGENCIA.texto(m,c);d.textContent=[m.unidad,m.frecuencia,m.catalogo,window.ECO_VIGENCIA.periodo(m.fin,m.frecuencia),status].filter(Boolean).join(" · ");b.append(d);$("gqRes").append(b);}
      if(sel<0)sel=0;marcar();
    }).catch(()=>{});
  }
};
const marcar = () => $("gqRes").querySelectorAll("button").forEach(b => b.classList.toggle("on", +b.dataset.i === sel));
const ir = i => { if (res[i]) { $("gqRes").hidden = true; $("gq").value = ""; res[i](); } };
$("gq").addEventListener("input", pintarRes);
$("gq").addEventListener("keydown", e => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, Math.min(res.length - 1, sel + (e.key === "ArrowDown" ? 1 : -1))); marcar(); }
  else if (e.key === "Enter") { e.preventDefault(); ir(sel); }
});
$("gqRes").addEventListener("click", e => { const b = e.target.closest("button[data-i]"); if (b) ir(+b.dataset.i); });
document.addEventListener("click", e => { if (!e.target.closest(".gq")) $("gqRes").hidden = true; });

/* ---------- Proyectos: espacio de trabajo (UX-47) ---------- */
function espacio() {
  const L = A.pjTrabajos?A.pjTrabajos():(()=>{try{return JSON.parse(localStorage.getItem("ecoarg-beta.proyectos.v1")||"[]")}catch(e){return []}})();
  const MOD = { "#observatorio": "Coyuntura", "#finanzas": "Mercados y finanzas", "#econometria": "Econometría", "#microdatos": "Microdatos EPH", "#modelos": "Modelos y simulación", "#empresas": "Empresas" };
  $("wsPj").innerHTML = L.length ? L.map((p, i) => `<li><span><b>${esc(p.nombre)}</b> <span class="small mute">${esc(MOD[p.hash] || p.hash || "")} · ${esc(String(p.fecha).slice(0, 16).replace("T", " "))}</span></span><button class="btn alt" data-ws="${i}">Abrir</button></li>`).join("") : '<li class="mute small">Todavía no guardaste análisis.</li>';
  const emp = A.empresasGuardadas ? A.empresasGuardadas() : [];
  $("wsEmp").innerHTML = emp.length ? emp.map(x => `<li><span><b>${esc(x.nombre)}</b> <span class="small mute">${esc(x.meses[0])} a ${esc(x.meses[x.meses.length - 1])}</span></span><button class="btn alt" type="button" data-wsemp="${esc(x.id)}">Abrir presupuesto</button></li>`).join("") : '<li class="mute small">No hay presupuestos guardados.</li>';
  const inf = (() => { try { return JSON.parse(localStorage.getItem("ecoarg-beta.informe.v1") || "null"); } catch (e) { return null; } })();
  $("wsInf").textContent = inf && (inf.secciones || inf.indicadores) ? "Hay un informe personalizado guardado: «" + (inf.titulo || "sin título") + "»." : "No hay informes personalizados guardados.";
}
$("wsPj").addEventListener("click", e => {
  const b = e.target.closest("[data-ws]"); if (!b) return;
  const L=A.pjTrabajos?A.pjTrabajos():[];const p=L[+b.dataset.ws];if(p&&A.pjRestore){A.pjRestore(p).then(()=>{const aviso=document.createElement("p");aviso.className="msg";aviso.setAttribute("role","status");aviso.textContent=$("pjMsg").textContent;const sec=document.querySelector("main section:not([hidden])")||document.getElementById(location.hash.slice(1));if(sec){sec.querySelector(".aviso-restauracion")?.remove();aviso.classList.add("aviso-restauracion");sec.prepend(aviso);}}).catch(e=>alert("No se pudo abrir el análisis: "+e.message));}
});
$("wsEmp").addEventListener("click",e=>{const b=e.target.closest("[data-wsemp]");if(b&&A.abrirPresupuesto)A.abrirPresupuesto(b.dataset.wsemp);});
$("wsPjAbrir").addEventListener("click", () => $("pjOpen").click());
const pm = A.MODS.proyectos; A.MODS.proyectos = () => { if (pm) pm(); espacio(); };

/* ---------- Metodología y ayuda ---------- */
const META = window.ECO_META || {}, MK = window.ECO_MERC || {}, f = d => d ? String(d).slice(0, 10).split("-").reverse().join("/") : "No disponible";
$("ayudaCont").innerHTML = `
<div class="card" id="ayEstadoCard" style="margin-bottom:16px"><h3>Estado de los datos y de la publicación</h3><div id="ayEstado"></div></div>
<div class="two">
  <div class="card"><h3>Cómo está organizada</h3>
    <p class="small"><b>Análisis profesional.</b> Coyuntura (panorama, explorador de series y vistas por tema), Mercados y finanzas (precios diarios de renta fija, dólar y calculadoras) y Empresas (presupuesto bajo escenarios).</p>
    <p class="small"><b>Investigación.</b> Econometría (regresión, pronósticos, dinámica multivariada y evaluación de impacto), Microdatos EPH (empleo, ingresos, pobreza y microsimulación) y Modelos y simulación (simulación de políticas y biblioteca de modelos).</p>
    <p class="small"><b>Espacio de trabajo.</b> Informes, Proyectos y el Asistente económico (botón de la barra superior), disponibles desde cualquier pantalla.</p></div>
  <div class="card"><h3>Cómo leer cada cifra</h3>
    <p class="small">Cada recuadro muestra el dato con su período y su fuente; debajo, una interpretación breve; y la metodología completa queda en «Metodología», que se despliega a pedido.</p>
    <p class="small"><b>Estados del dato:</b> <b>Publicado</b> (valor de la fuente identificada), <b>Calculado</b> (transformación reproducible de series publicadas; hereda sus estimaciones y faltantes), <b>Estimado</b> (modelo o aproximación no observada, con su método), <b>Simulado</b> (condicional a parámetros y escenario), <b>Parcial</b> (mes en curso con datos incompletos) y <b>No disponible</b> (sin dato válido para el período, con la causa).</p>
    <p class="small"><b>Fechas:</b> el encabezado muestra el release de datos (cuándo se armó el paquete). Cada indicador muestra su propio período observado: un IPC de octubre y unas reservas de noviembre pueden convivir en el mismo release.</p>
    <p class="small"><b>Formatos:</b> ARS 1.567; USD 47.434 millones; +2,7% (variación); +0,24 pp (diferencia de tasas); 450 pb (riesgo país); trimestres como 2T2026; un dato que falta figura como «No disponible».</p></div>
</div>
<div class="card" style="margin-top:16px"><h3>Estado de los datos</h3><div class="scroll"><table class="stack"><thead><tr><th style="text-align:left">Conjunto</th><th style="text-align:left">Fecha</th><th style="text-align:left">Origen</th></tr></thead><tbody>
  <tr><td>Series oficiales</td><td style="text-align:left">${META.generado ? "actualización del " + f(META.generado) : "carga del 11 y 12/12/2026"}</td><td style="text-align:left">datos.gob.ar, BCRA, ArgentinaDatos y FRED, con auditoría por release</td></tr>
  <tr><td>Tasa fija en pesos</td><td style="text-align:left">rueda del ${f(MK.fechaBonos)}</td><td style="text-align:left">${esc(MK.fijaAuto ? "actualización automática" : "carga manual")}; TIR con liquidación T+1 hábil y calendario de feriados ${esc(MK.calendario && MK.calendario.provisionales && MK.calendario.provisionales.length ? "(provisional para " + MK.calendario.provisionales.join(", ") + ")" : "")}</td></tr>
  <tr><td>Curva CER</td><td style="text-align:left">${f(MK.fechaManual || MK.fechaBonos)}</td><td style="text-align:left">carga manual</td></tr>
  <tr><td>Soberanos en dólares (Bonares y Globales)</td><td style="text-align:left">${MK.soberanos ? "rueda del " + f(MK.soberanos.rueda) : f(MK.fechaManual)}</td><td style="text-align:left">${MK.soberanos ? "actualización automática (data912, flujos del canje 2020)" : "carga manual"}</td></tr>
  <tr><td>Acciones del panel líder y ADR</td><td style="text-align:left">${MK.acciones ? "rueda del " + f(MK.acciones.rueda) : "No disponible"}</td><td style="text-align:left">actualización automática (data912)</td></tr>
  <tr><td>Dólar oficial, MEP, CCL y blue</td><td style="text-align:left">en vivo al abrir la página; histórico diario desde 2017</td><td style="text-align:left">DolarApi (en vivo) y ArgentinaDatos (histórico)</td></tr>
  <tr><td>Dólar futuro</td><td style="text-align:left">rueda del ${f(MK.fechaFut)}</td><td style="text-align:left">A3 Mercados</td></tr>
  <tr><td>Microdatos</td><td style="text-align:left">2T2016 a 2T2026</td><td style="text-align:left">EPH del INDEC (aglomerados urbanos)</td></tr>
</tbody></table></div></div>
<div class="card" style="margin-top:16px"><h3>Fuentes y derechos de uso</h3><p class="note">Matriz de cada fuente con su licencia y lo que permite. «A verificar» significa que no encontramos términos publicados que autoricen la redistribución comercial: hasta verificarlo, esos datos se muestran solo como referencia y no se redistribuyen.</p>
<div class="scroll"><table class="stack"><thead><tr><th style="text-align:left">Fuente</th><th style="text-align:left">Qué aporta</th><th style="text-align:left">Licencia o términos</th><th style="text-align:left">Redistribución comercial</th></tr></thead><tbody>
  <tr><td>datos.gob.ar (API de Series de Tiempo)</td><td style="text-align:left">INDEC, Ministerio de Economía y BCRA</td><td style="text-align:left">CC BY 4.0, citando la fuente</td><td style="text-align:left">Permitida con atribución</td></tr>
  <tr><td>BCRA (API de estadísticas)</td><td style="text-align:left">Variables monetarias y cambiarias, A3500</td><td style="text-align:left">Datos públicos, citando la fuente</td><td style="text-align:left">Permitida con atribución</td></tr>
  <tr><td>EPH del INDEC</td><td style="text-align:left">Microdatos de hogares</td><td style="text-align:left">Datos públicos, citando la fuente</td><td style="text-align:left">Permitida con atribución</td></tr>
  <tr><td>FRED (Reserva Federal de St. Louis)</td><td style="text-align:left">Tasa de la Fed e inflación de EE. UU.</td><td style="text-align:left">Términos de FRED; algunas series tienen derechos de terceros</td><td style="text-align:left">Permitida para las series usadas, con atribución</td></tr>
  <tr><td>ArgentinaDatos</td><td style="text-align:left">Riesgo país y cotizaciones diarias del dólar</td><td style="text-align:left">API abierta; el riesgo país es un índice de JP Morgan</td><td style="text-align:left">A verificar</td></tr>
  <tr><td>DolarApi</td><td style="text-align:left">Cotización del dólar en vivo</td><td style="text-align:left">Permite usar y publicar los datos citando el servicio (dolarapi.com); pide no consultar en bucle</td><td style="text-align:left">Permitida citando la fuente; las series de terceros conservan su licencia</td></tr>
  <tr><td>data912.com</td><td style="text-align:left">Cierres de LECAP, BONCAP, Bonares, Globales, acciones y ADR</td><td style="text-align:left">Sin términos formales; el sitio declara uso libre de los datos con fines educativos</td><td style="text-align:left">A verificar</td></tr>
  <tr><td>A3 Mercados</td><td style="text-align:left">Precios de ajuste del dólar futuro</td><td style="text-align:left">Servicio público de su visor de precios, sin licencia publicada</td><td style="text-align:left">A verificar</td></tr>
  <tr><td>Precios relevados a mano (BYMA)</td><td style="text-align:left">Curvas CER y en dólares</td><td style="text-align:left">Cotizaciones de mercado</td><td style="text-align:left">A verificar</td></tr>
</tbody></table></div></div>
<div class="card" style="margin-top:16px"><h3>Glosario</h3><div class="scroll"><table class="stack"><tbody>
  ${[["TNA y TEA", "Tasa nominal anual y tasa efectiva anual (con capitalización)."], ["pp y pb", "Puntos porcentuales (diferencia entre dos tasas) y puntos básicos (centésimas de punto porcentual)."], ["Valores reales", "Montos descontada la inflación con el IPC; se indica la base de precios."], ["Riesgo país (EMBI)", "Sobretasa de los bonos soberanos en dólares sobre los del Tesoro de EE. UU. (JP Morgan)."], ["Reservas brutas", "Activos externos del BCRA sin descontar swap, encajes ni repos."], ["REM", "Relevamiento de Expectativas de Mercado del BCRA (mediana de los participantes)."], ["Inflación implícita", "La que surge de comparar la tasa fija con la tasa real de un bono CER al mismo plazo; incluye primas."], ["Resultado primario y financiero", "Ingresos menos gastos sin intereses de la deuda, y después de pagarlos."], ["Escenario condicional", "Lo que pasaría si se cumplen ciertos supuestos; no es un pronóstico ni un efecto causal."], ["Pseudo fuera de muestra", "Evaluación de un pronóstico con datos revisados, como si se hubiera hecho en el pasado."]].map(([a, b]) => `<tr><td style="text-align:left;width:220px"><b>${a}</b></td><td style="text-align:left">${b}</td></tr>`).join("")}
</tbody></table></div></div>`;
/* Revisión 15 (178): centro de estado público. Distingue la integridad del paquete de la vigencia de cada fuente, las pruebas
   archivadas de una ejecución actual y la carga manual de la automática. Lee el estado que genera la publicación
   (estado_publico.js, fuera del sello) y lo cruza con lo que la página tiene cargado; no anuncia actualización en vivo. */
const fechaHora = t => t ? String(t).slice(0, 16).replace("T", " ").replace(/^(\d{4})-(\d{2})-(\d{2})/, "$3/$2/$1") : "No disponible";
const sello = (t, cls) => `<span class="sello ${cls}">${esc(t)}</span>`;
const cortesEPH=window.EPH_SERIES?.q||[],ampliadas=window.ECO_ESTADO?.eph?.bases||[];
const coberturaEPH=cortesEPH.length?cortesEPH.length+" trimestres de "+cortesEPH[0]+" a "+cortesEPH.at(-1)+(ampliadas.length?" · "+ampliadas.length+" bases recientes ampliadas.":"."):"Cobertura sin verificar.";
if($("coberturaEphBeta"))$("coberturaEphBeta").textContent=coberturaEPH;
function pintarEstado() {
  const EST = window.ECO_ESTADO || null, M = window.ECO_MANIF || {}, EM = (MK.estadoMercado || {}).partes || {}, EPHQ = (EST && EST.eph && EST.eph.bases) || [];
  const coincide = EST ? EST.datos === M.id : null;
  const parte = (nom, k, fuente) => { const p = EM[k]; if (!p) return `<tr><td>${nom}</td><td>${fuente}</td><td>${sello("Sin registro de estado", "supuesto")}</td><td>–</td><td style="text-align:left">Estos datos de mercado son anteriores al registro de estado por parte.</td></tr>`;
    const cls = p.codigo === 0 ? "ok" : p.codigo === 1 ? "supuesto" : "aviso";
    return `<tr><td>${nom}</td><td>${fuente}</td><td>${sello(p.estado, cls)}</td><td>${esc(f(p.ultimo_valido))}</td><td style="text-align:left">${esc(p.motivo || "")}${p.metodo_fecha ? " · fecha " + esc(p.metodo_fecha) : ""}</td></tr>`; };
  const mods = EST ? Object.entries(EST.modelos || {}).map(([k, v]) => `${k.toUpperCase()} ${esc(v.motor || "")} (${esc(v.clasificacion || "sin clasificar") + (v.misma_base===false?" · versión de datos distinta":"")})`).join(" · ") : "ARIMA y VECM precalculados con el release";
  const motor = window.ECO && window.ECO.motorLocal && window.ECO.motorLocal.conectado ? sello("Servicio local conectado", "ok") : sello("Servicio local no conectado", "supuesto");
  const inc = EST && EST.incidente, perfil=EST?.catalogo_ampliado?.calidad;
  const corrida=EST?.publicacion?.corrida,control=EST?.vigencia;
  const enlace=/^[0-9]+$/.test(corrida)?`<a href="https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/${corrida}" target="_blank" rel="noopener noreferrer">Ver controles de la publicación</a>`:"Sin ejecución asociada";
  const num=n=>Number.isFinite(n)?n.toLocaleString("es-AR"):"–";
  $("ayEstado").innerHTML = `<p class="small">${EST ? "Estado generado al publicar el " + esc(fechaHora(EST.generado)) + " UTC. " : "Esta copia no trae el registro de publicación (solo existe en el sitio publicado): se muestra lo que la página tiene cargado. "}Las series se publican por corridas del actualizador; el dólar en vivo se consulta por separado. Una consulta exitosa no significa que haya un nuevo período publicado.</p>
  ${EST?.actualizacion_beta ? `<p class="small">${sello("Estado de actualización beta", "supuesto")} ${["macro","mercado","riesgo","masivo"].map(k=>{const v=EST.actualizacion_beta[k];return esc(k+": "+(v?.fecha?fechaHora(v.fecha)+" UTC · "+v.estado:"sin corrida integral verificada"));}).join(" · ")}. <a href="https://github.com/davidsomoza77-coder/economia-argentina-beta/actions" target="_blank" rel="noopener noreferrer">Ver ejecuciones del actualizador</a>. Los microdatos EPH y las curvas de carga manual requieren procesos separados.</p>` : ""}
  ${EST ? `<p class="small">${coincide ? sello("El estado corresponde a los datos cargados", "ok") : sello("El estado no corresponde a los datos cargados", "aviso")} datos ${esc(M.id || "")}${coincide ? "" : " frente a " + esc(EST.datos || "")}.</p>` : ""}
  <div class="scroll"><table class="stack" id="ayEstTab"><thead><tr><th style="text-align:left">Componente</th><th style="text-align:left">Fuente</th><th style="text-align:left">Estado</th><th>Último válido</th><th style="text-align:left">Detalle</th></tr></thead><tbody>
    <tr><td>Macroeconomía</td><td>datos.gob.ar, BCRA, ArgentinaDatos, FRED</td><td>${sello("Series del actualizador", "supuesto")}</td><td>${esc(META.release || EST?.release || "–")}</td><td style="text-align:left">${num(EST?.macro?.series?.actualizador)} series con metadatos de actualización. Consultá el período y el origen de cada indicador.</td></tr>
    ${perfil?`<tr id="estadoCatalogoMasivo"><td>Catálogo ampliado</td><td>Datos Argentina</td><td>${num(perfil.auditadas)} series</td><td>${esc(perfil.fecha)}</td><td style="text-align:left">${num(perfil.vigencia.reciente)} recientes · ${num(perfil.vigencia.historica)} históricas · ${num(perfil.vigencia.no_evaluable)} sin clasificación. El rezago se calcula según la frecuencia. La fecha identifica el análisis de cobertura.</td></tr>`:""}
    ${control?`<tr id="estadoVigenciaIntegrada"><td>Vigencia de las series</td><td>Catálogo integrado</td><td>${num(control.total)} series</td><td>${esc(control.fecha)}</td><td style="text-align:left">${num(control.estados.confirmada||0)} al día con la fuente consultada · ${num(control.ampliables)} con ampliación opcional · ${num(control.estados.revision||0)} en revisión. <a id="irVigencia" href="#observatorio/cat">Ver fechas y fuentes por serie</a></td></tr>`:""}
    ${parte("Mercado · tasa fija", "tasa_fija", "data912 (BYMA)")}
    ${parte("Mercado · futuros", "futuros", "A3 Mercados")}
    ${parte("Mercado · spot", "spot", "BCRA (A3500)")}
    ${parte("Mercado · soberanos en dólares", "soberanos", "data912 (BYMA)")}
    ${parte("Mercado · acciones", "acciones", "data912 (BYMA)")}
    ${parte("Mercado · ADR", "adrs", "data912 (Nueva York)")}
    ${parte("Dólar · histórico diario", "dolar_historico", "ArgentinaDatos")}
    ${parte("Dólar · foto de respaldo", "dolar_hoy", "DolarApi")}
    <tr><td>Mercado · curva CER</td><td>relevamiento manual</td><td>${sello("Carga manual", "supuesto")}</td><td>${esc(f(MK.fechaManual || MK.fechaBonos))}</td><td style="text-align:left">No se actualiza automáticamente.</td></tr>
    <tr><td>Econometría</td><td>motores de la plataforma</td><td>${motor}</td><td>${esc(META.release || "")}</td><td style="text-align:left">${mods}. Las estimaciones propias en Python requieren el servicio local.</td></tr>
    <tr><td>Microdatos EPH</td><td>INDEC</td><td>${sello(cortesEPH.length?"Cortes disponibles":"Sin cortes",cortesEPH.length?"ok":"aviso")}</td><td>${esc(cortesEPH.at(-1)||"–")}</td><td style="text-align:left">${esc(coberturaEPH)} La encuesta cubre aglomerados urbanos.</td></tr>
    <tr><td>Publicación</td><td>GitHub Pages</td><td>${enlace}</td><td>${esc(EST?.publicacion?.commit?.slice(0,10)||"–")}</td><td style="text-align:left">La ejecución registra las verificaciones del paquete y del sitio desplegado. La vigencia se evalúa por indicador.</td></tr>
    <tr><td>Incidentes</td><td>registro de corridas</td><td>${inc ? sello(inc.estado, inc.estado === "fallo" ? "aviso" : "supuesto") : sello("Sin registro de incidentes disponible", "supuesto")}</td><td>${inc ? esc(fechaHora(inc.fecha)) : "–"}</td><td style="text-align:left">${inc ? esc(Object.entries(inc.causas || {}).map(([k, v]) => k + ": " + v).join("; ")) + ". Se conservó el último resultado válido." : ""}</td></tr>
  </tbody></table></div>
  <p class="small mute">${EST?.pruebas?.alcance ? "Pruebas: "+esc(EST.pruebas.alcance)+". Sin certificación integral. "+(EST.pruebas.suites_no_ejecutadas!=null?esc("Suites omitidas: "+EST.pruebas.suites_no_ejecutadas+"; interrumpidas: "+EST.pruebas.suites_interrumpidas+"; bloqueadas: "+EST.pruebas.suites_bloqueadas)+".":"") : ""}</p>`;
  $("irVigencia")?.addEventListener("click",event=>{
    if(event.button||event.ctrlKey||event.shiftKey||event.altKey||event.metaKey||event.defaultPrevented)return;
    window.addEventListener("hashchange",()=>{
      if(location.hash!=="#observatorio/cat")return;
      const panel=$("vigPanel");
      if(!panel)return;
      panel.open=true;
      $("vigTexto")?.focus({preventScroll:true});
      panel.scrollIntoView({block:"start"});
    },{once:true});
  });
}
A.pintarEstadoPublico = pintarEstado;
A.MODS.ayuda = () => pintarEstado();

// ruteo final, con todos los módulos registrados (antes, abrir la página directo en una sección podía correr una vista vieja)
A.route();
}
