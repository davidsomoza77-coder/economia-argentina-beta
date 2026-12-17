// Exportación reproducible (script de Python que replica la regresión) y proyectos guardados en el navegador.
{
const A = window.APP, { E, SR, $, esc } = A;
const VERSION = "v30 experimental Rev25";
const DATOS = () => "series hasta " + E.lab(SR.idx[SR.idx.length - 1]) + "; EPH hasta " + window.EPH_POB.q[window.EPH_POB.q.length - 1] + "; mercado del " + window.ECO_MERC.fechaFut;

function download(name, text, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type: type + ";charset=utf-8" })), a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500);
}
const pyNum = v => v == null || !isFinite(v) ? "nan" : (Math.abs(v) < 1e-300 ? "0" : String(+v.toPrecision(15)));
const pyStr = s => JSON.stringify(String(s));

/* ---------- Script de Python que replica una regresión lineal (el generador está en core2.js) ---------- */
A.reproScript = spec => E.reproScript(Object.assign({ version: VERSION, datos: DATOS(), fecha: new Date().toISOString().slice(0, 10) }, spec));
// Agrega (o actualiza) un botón de exportación debajo del elemento indicado
A.reproBtn = function (afterId, file, specFn) {
  const host = $(afterId); if (!host) return; let b = $(afterId + "Repro");
  if (!b) { host.insertAdjacentHTML("afterend", `<p style="margin:10px 0"><button class="btn alt" id="${afterId}Repro">Exportar script de Python que replica esta regresión</button></p>`); b = $(afterId + "Repro"); }
  b.onclick = () => { const s = specFn(); if (!s) return; download(file, A.reproScript(s), "text/x-python"); };
};

/* ---------- Proyectos: guardar y recuperar la configuración de la plataforma ---------- */
// Esquema versionado. Se guardan la vista, las subpestañas y todos los controles de la vista (también los que se crean
// dinámicamente, como las listas de regresores), más un resumen de los resultados para verificar la restauración.
// No se guardan los datos del usuario: de un CSV se registran solo el nombre y una huella para pedir que se vuelva a cargar.
const KEY = "ecoarg-beta.proyectos.v1", SCHEMA = 2;
const lsGet = () => { try { const x=JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(x)?x:null; } catch (e) { return null; } };
const lsSet = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); return true; } catch (e) { return false; } };
// Revisión 15 (177): una lista de proyectos dañada no se pisa al guardar: se aparta una copia para poder recuperarla
try { const crudo = localStorage.getItem(KEY); if (crudo != null && lsGet() == null) { localStorage.setItem(KEY + ".danado." + Date.now(), crudo); localStorage.removeItem(KEY); } } catch (e) { /* sin almacenamiento */ }
let memo = []; // si el navegador no permite guardar, los proyectos viven mientras la página esté abierta
const ctlKey = el => el.id ? el.id : (() => { const c = el.parentElement && el.parentElement.closest("[id]"); return c ? c.id + "::" + (el.name || el.value) : null; })();
const ctlsIn = root => [...root.querySelectorAll("input, select, textarea")].filter(el => el.type !== "file" && !el.closest("[data-efimero]") && ctlKey(el));
const section = () => document.querySelector("main section.on") || document.querySelector("main section");
const resumen = () => { const sec = section(); if (!sec) return ""; const vis = [...sec.querySelectorAll(".tiles, table")].filter(el => el.offsetParent !== null && !el.closest("[data-privado]")); return vis.map(el => el.innerText.replace(/\s+/g, " ").trim()).join(" | ").slice(0, 4000); };
function snapshot(nombre) {
  const sec = section(), ctl = {};
  ctlsIn(sec).forEach(el => { if (el.type === "checkbox" && /^fx_/.test(el.value) && !el.checked) return; ctl[ctlKey(el)] = el.type === "checkbox" || el.type === "radio" ? el.checked : el.value; });
  const subs = {}; sec.querySelectorAll(".sub[id]").forEach(nv => { const b = nv.querySelector('button[aria-pressed="true"]'); if (b) subs[nv.id] = b.dataset.v; });
  const csv = A.csvInfo ? A.csvInfo() : null;
  // La versión del código y la de los datos se guardan por separado; la de los datos es una huella de todas las observaciones.
  const espec = sec.id === "econometria" && A.especActiva && ctl.tsY && /^esp\d+$/.test(ctl.tsY) ? A.especActiva() : null;
  // fórmulas propias que usa el proyecto, con sus dependencias (las del explorador quedan dentro del archivo)
  const usados = new Set(); Object.entries(ctl).forEach(([k, v]) => { if (typeof v === "string" && /^fx_/.test(v)) usados.add(v); const m = /::(fx_[A-Za-z0-9_]+)$/.exec(k); if (m && v === true) usados.add(m[1]); });
  if (espec) espec.series.forEach(z => { const k = typeof z === "string" ? z : z.k; if (/^fx_/.test(k)) usados.add(k); });
  const expl = sec.id === "observatorio" && A.xpEstado ? A.xpEstado() : null;  // revisión 14: el análisis del explorador, con su transformación por serie
  if (expl) expl.series.forEach(z => { if (/^fx_/.test(z.k)) usados.add(z.k); });
  const formulas = A.fxDefs && usados.size ? A.fxDefs([...usados]) : [];
  const resultado=sec.id==="econometria"&&ctl.ecoMenu==="ts"?A.tsResultado:sec.id==="microdatos"&&subs.mdSub==="micro"?A.microResultado:null;
  return { resultado:resultado?JSON.parse(JSON.stringify(resultado)):null, schema: SCHEMA, nombre, fecha: new Date().toISOString(), version: VERSION, datos: DATOS(), idDatos: E.dataId(), hash: "#" + sec.id, subs, ctl, csv, espec, expl, formulas, res: resumen() };
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const loading = () => [...document.querySelectorAll('main section.on [id$="Load"]')].some(el => !el.hidden && el.offsetParent !== null && /Cargando/.test(el.textContent));
function apply(p, kinds) {
  let n = 0, miss = 0;
  for (const [key, v] of Object.entries(p.ctl)) {
    const el = key.includes("::") ? [...document.querySelectorAll("#" + CSS.escape(key.split("::")[0]) + " input, #" + CSS.escape(key.split("::")[0]) + " select")].find(x => (x.name || x.value) === key.split("::").slice(1).join("::")) : $(key);
    if (!el) { if (!(key.includes("::fx_") && v === false)) miss++; continue; }
    const kind = el.tagName === "SELECT" ? "select" : el.type === "checkbox" || el.type === "radio" ? "check" : "input";
    if (!kinds.includes(kind)) continue;
    if (kind === "check") { if (el.checked !== v) { el.checked = !!v; el.dispatchEvent(new Event("change", { bubbles: true })); n++; } }
    else if (el.value !== String(v)) {
      // v26: una serie transformada desde el selector (serie__vi, etc.) se vuelve a crear antes de elegirla
      if (kind === "select" && /__(vp|vi|log|dif)$/.test(String(v)) && A.serieVirtual && ![...el.options].some(o => o.value === String(v))) { const [b, t] = String(v).split("__"); if (A.SR.S[b]) el.add(new Option("", A.serieVirtual(b, t))); }
      el.value = String(v); el.dispatchEvent(new Event(kind === "select" ? "change" : "input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); n++; }
  }
  return { n, miss };
}
async function restore(p) {
  $("pjMsg").textContent = "Restaurando…";
  if (location.hash !== p.hash) { location.hash = p.hash; await wait(150); }
  // Las fórmulas propias del proyecto se importan primero (en orden de dependencias y sin sobrescribir las locales)
  let importadas = 0;
  if (p.formulas && p.formulas.length) { try { importadas = A.fxImportar(p.formulas).nuevas; } catch (e) { $("pjMsg").textContent = "No se pudo restaurar el proyecto: " + e.message + "."; return { same: false, miss: 1, error: e.message }; } }
  // Una especificación del explorador se vuelve a armar antes de aplicar los controles, para que existan sus variables
  if (p.espec && A.aplicarEspecUI && !A.aplicarEspecUI(p.espec)) $("pjMsg").textContent = "La especificación del explorador usa series que no existen en esta versión.";
  for (const [nv, v] of Object.entries(p.subs || {})) { const b = document.querySelector(`#${CSS.escape(nv)} button[data-v="${CSS.escape(v)}"]`); if (b && b.getAttribute("aria-pressed") !== "true") { b.click(); await wait(120); } }
  // Las casillas de fórmulas no usadas pueden existir solo en el perfil destino.
  for (const el of ctlsIn(section())) if (el.type === "checkbox" && /^fx_/.test(el.value) && !(ctlKey(el) in p.ctl) && el.checked) { el.checked = false; el.dispatchEvent(new Event("change", {bubbles:true})); }
  // Orden determinista: primero los desplegables (que pueden rehacer listas), después los campos y al final las casillas.
  // Se repite cuando terminan las cargas asíncronas de microdatos, porque algunas listas se arman después de cargar.
  let last = { miss: 0 };
  const microGuardado = /^eph-(mco|logit|probit|cuantil)-v1$/.test(p.resultado?.tipo||"") && A.microRestaurar;
  for (let pass = 0; !microGuardado && pass < 3; pass++) {
    apply(p, ["select"]); await wait(80); apply(p, ["input"]); await wait(80); last = apply(p, ["check"]);
    for (let i = 0; i < 80 && loading(); i++) await wait(100);
    await wait(250);
  }
  if (p.expl && A.xpRestaurar && !A.xpRestaurar(p.expl)) $("pjMsg").textContent = "El análisis del explorador usa series que no existen en esta versión.";
  const msgs = [];
  if (importadas) msgs.push(`Se importaron ${importadas} fórmula${importadas > 1 ? "s" : ""} propia${importadas > 1 ? "s" : ""} del proyecto.`);
  if (p.csv && p.csv.hash) { const cur = A.csvInfo ? A.csvInfo() : null; if (!cur || cur.hash !== p.csv.hash) msgs.push(`Este proyecto usa el archivo «${p.csv.nombre}»: volvé a cargarlo en Tus datos para recuperar la estimación (los datos propios no se guardan en el proyecto).`); }
  if (p.datos !== DATOS()) msgs.push(`Se guardó con otros datos (${p.datos}).`);
  if (p.idDatos) {
    const cur = E.dataId(), dif = Object.keys(p.idDatos.partes || {}).filter(k => cur.partes[k] !== p.idDatos.partes[k]);
    // 1) manifiesto canónico: compara los archivos publicados aunque no estén cargados
    if (p.idDatos.canon && cur.canon && p.idDatos.canon !== cur.canon) {
      const fa = p.idDatos.archivos || {}, fb = cur.archivos || {}, cambios = Object.keys({ ...fa, ...fb }).filter(f => fa[f] !== fb[f]);
      msgs.push(`Los datos publicados cambiaron desde que se guardó el proyecto (${cambios.length} archivos: ${cambios.slice(0, 6).join(", ")}${cambios.length > 6 ? "…" : ""}).`);
    }
    // 2) bloques cargados en memoria (también detecta datos modificados sin volver a publicar)
    const qDif = ["eph", "hog"].flatMap(b => Object.keys(p.idDatos[b] || {}).filter(q => cur[b] && cur[b][q] && cur[b][q] !== p.idDatos[b][q]).map(q => (b === "hog" ? "hogares " : "personas ") + q));
    const qFalta = ["eph", "hog"].flatMap(b => Object.keys(p.idDatos[b] || {}).filter(q => !(cur[b] && cur[b][q])).map(q => (b === "hog" ? "hogares " : "personas ") + q));
    if (dif.length) msgs.push(`Los datos cambiaron desde que se guardó el proyecto aunque la cobertura sea la misma (bloques: ${dif.join(", ")}; identificador ${p.idDatos.id} → ${cur.id}).`);
    if (qDif.length) msgs.push(`Cambiaron los microdatos de ${qDif.join(", ")}.`);
    if (qFalta.length) msgs.push(`El proyecto usaba microdatos de ${qFalta.join(", ")}, que no están cargados ahora.`);
  } else msgs.push("El proyecto es de una versión anterior y no tiene identificador de datos: no se puede comprobar si cambiaron las observaciones.");
  if (p.version && p.version !== VERSION) msgs.push(`Se guardó con la versión ${p.version} del código; esta es la ${VERSION}.`);
  if (last.miss) msgs.push(`${last.miss} controles del proyecto no existen en esta versión: la restauración es parcial.`);
  if(microGuardado) { await A.microRestaurar(p.resultado.spec); if(!A.microResultado) { last.miss++; msgs.push("No se completó la reestimación del constructor EPH; revisá su mensaje."); } }
  const now = resumen(), same = !last.miss && p.res && now === p.res;
  if (!same && p.res) msgs.push("Resumen guardado: " + p.res.slice(0, 300) + (p.res.length > 300 ? "…" : ""));
  msgs.unshift(same ? "Proyecto restaurado: los resultados coinciden con los guardados." : last.miss || (p.csv && p.csv.hash) ? "Restauración parcial." : "Configuración restaurada, pero los resultados no coinciden con los guardados (cambiaron los datos o la versión).");
  $("pjMsg").textContent = msgs.join(" ");
  return { same, miss: last.miss };
}
A.pjSnapshot = snapshot; A.pjRestore = restore;
function valid(p) {
  if (!p || typeof p !== "object" || typeof p.hash !== "string" || !/^#[a-z]+$/.test(p.hash) || !p.ctl || typeof p.ctl !== "object") return false;
  for (const [k, v] of Object.entries(p.ctl)) if (typeof k !== "string" || k.length > 200 || !(typeof v === "string" || typeof v === "boolean") || (typeof v === "string" && v.length > 2000)) return false;
  if (p.subs && (typeof p.subs !== "object" || Object.values(p.subs).some(v => typeof v !== "string"))) return false;
  if (p.formulas != null && (!Array.isArray(p.formulas) || p.formulas.length > 50 || p.formulas.some(d => !d || typeof d.key !== "string" || !/^fx_[A-Za-z0-9_]{1,60}$/.test(d.key) || typeof d.expr !== "string" || d.expr.length > 4000 || typeof d.nombre !== "string"))) return false;
  if(p.resultado!=null){const r=p.resultado;if(!r||typeof r!=="object"||!Number.isInteger(r.n)||r.n<1||!(r.r2===null||Number.isFinite(r.r2))||typeof r.nombre!=="string"||r.nombre.length>400||!Array.isArray(r.coeficientes)||r.coeficientes.length>100||r.coeficientes.some(c=>!c||typeof c.nombre!=="string"||!Number.isFinite(c.b)))return false;
    if(r.tipo==="series-mco-v1"){if(!Array.isArray(r.muestra)||r.muestra.length>10000||!r.muestra.every(Number.isInteger)||!Array.isArray(r.regresores)||r.regresores.length>30||r.regresores.some(z=>!z||typeof z.id!=="string"||typeof z.tr!=="string"||!Number.isInteger(z.L))||![r.dependiente,r.transformacion,r.frecuencia,r.unidad,r.errores].every(v=>typeof v==="string"))return false;}
    else if(/^eph-(mco|logit|probit|cuantil)-v1$/.test(r.tipo)){const s=r.spec;if(!s||!Array.isArray(s.x)||!s.x.length||s.x.length>7||!s.x.every(k=>typeof k==="string")||!Array.isArray(s.q)||!s.q.length||s.q.length>9||!s.q.every(k=>/^202[4-6]T[1-4]$/.test(k))||r.tipo!=="eph-"+(s.metodo||"mco")+"-v1")return false;}
    else return false;
  }
  const serieOk = z => typeof z === "string" ? z.length <= 60 : z && typeof z === "object" && typeof z.k === "string" && z.k.length <= 60 && typeof z.tr === "string" && z.tr.length <= 10;
  if (p.espec != null && (typeof p.espec !== "object" || !Array.isArray(p.espec.series) || p.espec.series.length > 8 || !p.espec.series.every(serieOk) || typeof p.espec.transformacion !== "string")) return false;
  if (p.expl != null && (typeof p.expl !== "object" || !Array.isArray(p.expl.series) || p.expl.series.length > 8 || !p.expl.series.every(serieOk))) return false;
  return true;
}
function list() {
  const L = lsGet() ?? memo, ok = lsGet() != null;
  $("pjList").innerHTML = L.length ? L.map((p, i) => `<li><b>${esc(p.nombre)}</b> <span class="small mute">${esc(String(p.fecha).slice(0, 16).replace("T", " "))} · ${esc(p.hash)}</span> <button class="btn alt" data-pj="${i}" data-a="abrir">Abrir</button> <button class="btn alt" data-pj="${i}" data-a="bajar">Exportar</button> <button class="btn alt" data-pj="${i}" data-a="borrar">Borrar</button></li>`).join("") : '<li class="small mute">Todavía no hay proyectos guardados.</li>';
  $("pjNote").textContent = ok ? "Se guardan en este navegador. Para pasarlos a otra computadora, exportalos como archivo. No incluyen tus datos propios." : "Este navegador no permite guardar datos de la página: los proyectos duran mientras esté abierta. Exportalos como archivo para conservarlos.";
}
const save = L => { const ok = lsSet(L); if (ok || lsGet()==null) memo = L; list(); return ok; };
A.pjList = () => list();
A.pjTrabajos=()=>lsGet()??memo;
A.pjRenombrar=(i,n)=>{const L=A.pjTrabajos();if(!L[i]||!n.trim())return false;L[i].nombre=n.trim().slice(0,120);return save(L);};
A.pjExportar=i=>{const p=A.pjTrabajos()[i];if(p)download("analisis_"+(i+1)+".json",JSON.stringify(p,null,2),"application/json");};
document.body.insertAdjacentHTML("beforeend", `<dialog id="pjDlg" style="max-width:640px;width:92vw;border:1px solid var(--line);border-radius:14px;background:var(--card,var(--bg));color:var(--ink);padding:18px">
  <h3 style="margin:0 0 6px">Proyectos</h3><p class="small mute" style="margin:0 0 12px">Guarda la pestaña abierta, todos sus controles (variables, regresores, períodos, parámetros) y un resumen de los resultados. Al abrirlo se recalcula con los datos cargados y se avisa si los resultados no coinciden. No guarda tus archivos: de un CSV solo registra el nombre y una huella.</p>
  <div style="display:flex;gap:8px;flex-wrap:wrap"><input id="pjName" placeholder="Nombre del proyecto" style="flex:1;min-width:200px;min-height:40px"><button class="btn" id="pjSave">Guardar</button><label class="btn alt" style="cursor:pointer">Importar archivo<input type="file" id="pjFile" accept=".json" hidden></label></div>
  <ul id="pjList" style="padding-left:18px;margin:14px 0;display:grid;gap:8px"></ul><p class="note" id="pjNote"></p><p class="msg" id="pjMsg" style="min-height:1em"></p>
  <p style="text-align:right;margin:0"><button class="btn alt" id="pjClose">Cerrar</button></p></dialog>`);
const top = document.querySelector("header .top");
if (top) top.insertAdjacentHTML("beforeend", `<div style="display:flex;gap:10px;align-items:center"><p class="small" style="margin:0">Alfa 0.1 · datos hasta ${esc(E.lab(SR.idx[SR.idx.length - 1]))}</p><button class="btn alt" id="pjOpen">Proyectos</button></div>`);
const old = top && [...top.querySelectorAll("p.small")].find(p => /Prototipo/.test(p.textContent)); if (old) old.remove();
$("pjOpen").onclick = () => { $("pjSave").disabled=section()?.id==="proyectos"; list(); $("pjMsg").textContent = ""; $("pjDlg").showModal ? $("pjDlg").showModal() : $("pjDlg").setAttribute("open", ""); };
$("pjClose").onclick = () => $("pjDlg").close ? $("pjDlg").close() : $("pjDlg").removeAttribute("open");
$("pjSave").onclick = () => { const n = $("pjName").value.trim() || "Proyecto " + new Date().toLocaleString("es-AR"); const L = (lsGet() ?? memo).concat([snapshot(n)]); const ok = save(L); $("pjName").value = ""; $("pjMsg").textContent = ok ? "Guardado en este navegador." : "No se pudo guardar de forma persistente (sin espacio o sin permiso). Verificá la lista y liberá espacio antes de reintentar."; };
$("pjList").addEventListener("click", e => { const b = e.target.closest("button[data-pj]"); if (!b) return; const L = lsGet() ?? memo, p = L[+b.dataset.pj]; if (!p) return;
  if (b.dataset.a === "abrir") { restore(p); } else if (b.dataset.a === "bajar") download(p.nombre.replace(/[^\p{L}\p{N} ._-]/gu, "").trim() + ".json", JSON.stringify(p, null, 1), "application/json"); else { L.splice(+b.dataset.pj, 1); save(L); } });
$("pjFile").addEventListener("change", e => { const f = e.target.files[0]; if (!f) return; if(f.size>20*1024*1024){$("pjMsg").textContent="Archivo demasiado grande (máximo 20 MB).";e.target.value="";return;} const rd = new FileReader(); rd.onload = () => { try { const p = JSON.parse(String(rd.result)); if (!valid(p)) throw new Error("formato"); p.nombre = String(p.nombre || f.name).slice(0, 120); const ok=save((lsGet() ?? memo).concat([p])); $("pjMsg").textContent = ok ? "Proyecto importado." : "No se importó: no se pudo escribir en el navegador. El archivo original y los proyectos previos se conservan."; } catch (err) { $("pjMsg").textContent = "El archivo no es un proyecto de ECONOMÍA Argentina."; } }; rd.readAsText(f); e.target.value = ""; });
}
