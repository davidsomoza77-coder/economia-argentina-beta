// Asistente (revisión 13, puntos 135 a 137). La interfaz arma el contexto con las mismas series de la página, pide
// confirmación para lo que calcula o escribe, muestra la respuesta (texto plano, cada cifra con su cita [evN]) y las
// evidencias, y ofrece descargar el informe que haya armado. El historial de la conversación queda solo en memoria.
{
const A = window.APP, { E, $, esc } = A;
let ultimo = null, cancelado = false;
const rutas=document.createElement("div");rutas.id="asRutas";rutas.className="rev18-actions";$("asOut").after(rutas);
function mostrarRutas(r){rutas.replaceChildren();for(const e of r.evidencias||[]){if(e.error)continue;const dst=e.salida?.destino||({acumular_ipc:"observatorio",convertir_tna:"finanzas",simular_solow:"solow",estimar_mco:"econometria",generar_informe:"informes"})[e.herramienta];if(!dst)continue;const b=document.createElement("button");b.type="button";b.className="btn alt";b.textContent="Abrir "+({empresas:"Empresas",eph:"constructor EPH",solow:"Solow",ramsey:"Ramsey",observatorio:"Coyuntura",finanzas:"Mercados y finanzas",econometria:"Econometría",informes:"Informes"})[dst];b.onclick=()=>{if(A.asAbrir)A.asAbrir(dst,e);};rutas.append(b);}}

const salida = (t, warn) => { const el = $("asOut"); el.hidden = !t; el.className = "msg" + (warn ? " warn" : " ok"); el.textContent = t || ""; };
async function preguntar() {
  const q = $("asQ").value.trim();
  if (!q) { salida("Escribí una consulta.", true); return; }
  cancelado = false; rutas.replaceChildren(); $("asIr").disabled = true; $("asCan").hidden = false; $("asInf").hidden = true; $("asEvBox").hidden = true;
  salida("Planificando y ejecutando con las herramientas de la plataforma…");
  try {
    const X = Object.assign(A.informeCtx(), { registro: E.registro, motorLocal: E.motorLocal, incluir_propios: false });
    // Cotizaciones ya disponibles: no se dispara una nueva consulta sin la política del módulo de mercado.
    const V=A.dolarVivo; X.dolarDiario={};
    for(const k of ["oficial","mayorista","bolsa","contadoconliqui","blue"]){const x=E.ultimoDolar(window.ECO_COT,k,V?.datos?.[k]);if(x)X.dolarDiario[k]={...x,fuente:x.origen==="cierre"?"ArgentinaDatos":V.origen==="foto"?"DolarApi (respaldo de la actualización)":"DolarApi (última respuesta)"};}
    let consentimiento = false;
    if ($("asModo").value === "proveedor") {  // 157: aviso y consentimiento antes de cada envío, con el texto que va a salir
      const priv = Object.entries(X.SR.S).filter(([, s]) => s && (s.propia || s.csv)).flatMap(([k, s]) => [k, s.n]), red = E.redactarConsulta(q, priv);
      consentimiento = window.confirm("Modo conectado: este texto se va a enviar al proveedor de IA configurado en el motor local de tu computadora. No se envían series, resultados ni archivos." + (red.omitidos ? " Se omitieron " + red.omitidos + " datos (correos, números, montos o nombres de tus series)." : "") + "\n\n«" + red.texto + "»\n\n¿Enviar?");
      if (!consentimiento) { salida("No se envió nada. Podés usar el modo local.", true); return; }
    }
    const r = await E.asistente(q, X, { modo: $("asModo").value, consentimiento, confirmar: async p => {
      if (cancelado) return false;
      const desc = { estimar_mco: "estimar una regresión y guardarla en el registro", estimar_arima: "estimar un ARIMA con el motor local y guardarlo", estimar_vecm: "estimar un VECM con el motor local y guardarlo",
                     generar_informe: "armar un informe", guardar_proyecto: "guardar un proyecto en este navegador" }[p.herramienta] || p.herramienta;
      return window.confirm("El asistente va a " + desc + " con estos argumentos:\n\n" + JSON.stringify(p.argumentos, null, 1) + "\n\n¿Confirmás?");
    } });
    salida((r.aviso ? "Aviso: " + r.aviso + "\n\n" : "") + r.texto, r.estado === "error" || r.estado === "rechazo");
    mostrarRutas(r);
    $("asEv").textContent = JSON.stringify({ planificador: r.modo, plan: r.plan, evidencias: r.evidencias }, null, 1);
    $("asEvBox").hidden = !(r.evidencias || []).length && !(r.plan || {}).pasos;
    ultimo = (r.informes || [])[r.informes ? r.informes.length - 1 : 0] || null;
    $("asInf").hidden = !ultimo;
    if ((r.registros || []).length && A.pintarRegistro) A.pintarRegistro();
  } catch (e) { salida("No se pudo completar la consulta: " + e.message, true); }
  finally { $("asIr").disabled = false; $("asCan").hidden = true; }
}
$("asIr").addEventListener("click", preguntar);
$("asQ").addEventListener("keydown", e => { if (e.key === "Enter") preguntar(); });
$("asCan").addEventListener("click", () => { cancelado = true; salida("Cancelado: no se ejecutan más pasos.", true); });
$("asEj").addEventListener("click", e => { const b = e.target.closest("[data-q]"); if (b) { $("asQ").value = b.dataset.q; $("asQ").focus(); } });
for (const [id, f] of [["asPdf", "pdf"], ["asXls", "xlsx"], ["asVer", "vista"]]) $(id).addEventListener("click", () => { if (ultimo) A.bajarInforme(ultimo.modelo, ultimo.especificacion, f); });
void esc;
}
