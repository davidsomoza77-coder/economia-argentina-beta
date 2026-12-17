/* Registro de resultados y proyectos (revisión 13, punto 131). Un ResultRecord guarda una estimación (ARIMA, VECM o MCO) con su
   especificación, sus insumos y su resultado tal como salió del motor, más metadatos editables (etiqueta y notas) separados del
   contenido científico. El contenido es inmutable: lo protege una huella; si cambia, el registro deja de ser íntegro. La
   vigencia (si los insumos siguen coincidiendo con los datos publicados) se calcula cada vez que se lee y no se guarda: un
   insumo modificado advierte la obsolescencia sin borrar el registro. La autenticidad queda separada: un resultado importado
   es íntegro pero no autenticado. Un proyecto reúne referencias a registros e informes, con historial y exportación portable;
   los análisis que dependen de datos propios solo se exportan con consentimiento explícito. Todo queda en este navegador
   (IndexedDB) y no se envía a ningún servidor. */
(function (C) {
  "use strict";
  const VERSION = "ecoarg-registro-v1", PROYECTO = "ecoarg-proyecto-v1", PAQUETE = "ecoarg-paquete-proyecto-v1";
  C.REGISTRO_VERSION = VERSION;
  const uuid = () => (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const ahora = () => new Date().toISOString().slice(0, 19);
  const ESTADO = { estimacion:r=>"instantánea "+r.naturaleza+" ("+r.metodo+"); vigencia no certificada", eph:r=>"asociación microeconométrica exploratoria ("+r.metodo+")", arima: r => "pronóstico estadístico", vecm: r => r.modelo ? "estimación (VECM)" : "exploratorio", mco: r => "asociación estadística (MCO)", escenario: r => r.tipo === "causal" ? "impacto causal identificado" : r.tipo === "pronostico" ? "trayectoria estadística" : "escenario condicional (" + r.clase + ")" };

  /* ---------- MCO: primer adaptador nuevo del registro, con el motor de regresión de la plataforma ---------- */
  C.estimarMco = async function (sp, SR, CAT) {
    const err = [];
    if (!sp || sp.version !== "mco-spec-v1") err.push("version: se espera mco-spec-v1");
    if (!sp.y || !SR.S[sp.y]) err.push("y: no existe la serie " + sp.y);
    (sp.x || []).forEach((k, i) => { if (!SR.S[k]) err.push(`x[${i}]: no existe la serie ${k}`); });
    if (!Array.isArray(sp.x) || !sp.x.length || sp.x.length > 6) err.push("x: de 1 a 6 regresores");
    const L = sp.rezagos == null ? 0 : sp.rezagos;
    if (!Number.isInteger(L) || L < 0 || L > 12) err.push("rezagos: entero de 0 a 12");
    if (sp.desde && sp.hasta && sp.desde > sp.hasta) err.push("desde: posterior a hasta");
    if (err.length) throw new Error(err.join("; "));
    const from = sp.desde ? C.mi(sp.desde) : -Infinity, to = sp.hasta ? C.mi(sp.hasta) : Infinity, se = sp.errores || "hac";
    const pt = sp.y === "infm" && sp.x.length === 1 && sp.x[0] === "dep" && L === 3 && sp.rezago_y;
    const r = pt ? C.passThrough(SR, sp.desde ? from : undefined, sp.hasta ? to : undefined) : C.tsReg(SR, { y: sp.y, x: sp.x, lags: L, ylag: !!sp.rezago_y, from, to, se });
    if (!r || r.err) throw new Error((r && r.err) || C.olsErr || "no se pudo estimar");
    const f = r.step === 3 ? "T" : "M", iso = t => Math.floor(t / 12) + "-" + String(t % 12 + 1).padStart(2, "0");
    const textos = [sp.y].concat(sp.x).map(k => { const q = { serie: k, desde: sp.desde || null, hasta: sp.hasta || null }, z = C.insumoModelo(q, SR, CAT); return C.textoInsumos(z.id, z.s, SR.idx, q, "core-js"); });
    const hi = await C.sha32(textos.join("\n") + "\nmco:" + JSON.stringify([sp.x, L, !!sp.rezago_y, se]));
    const fin = v => typeof v === "number" && Number.isFinite(v) ? v : null;
    const out = {
      contrato: "ecoarg-resultado-mco-v1", id: sp.id || "mco_" + hi.slice(0, 10), nombre: sp.nombre || (pt ? "Traspaso del tipo de cambio a la inflación mensual" : "MCO: " + SR.S[sp.y].n + " sobre " + sp.x.map(k => SR.S[k].n).join(", ")),
      especificacion: Object.assign({ version: "mco-spec-v1", y: sp.y, x: sp.x.slice(), rezagos: L, rezago_y: !!sp.rezago_y, errores: se }, sp.desde ? { desde: sp.desde } : {}, sp.hasta ? { hasta: sp.hasta } : {}),
      frecuencia: f, muestra: { desde: iso(r.lab[0]), hasta: iso(r.lab[r.lab.length - 1]), n: r.n },
      coeficientes: r.names.map((nm, i) => ({ nombre: nm, b: r.b[i], ee: fin(r.se[i]), t: fin(r.t[i]), p: fin(r.p[i]) })), r2: fin(r.r2), errores: String(r.tipo || se), avisos: (r.warn || []).map(String),
      traspaso: pt ? { acumulado_1: r.c1, acumulado_3: r.c3, acumulado_6: r.c6, acumulado_12: r.c12, largo_plazo: fin(r.lr), acumulado_3_ee: fin(r.cum3se), persistencia: r.rho } : null,
      huella_insumos: hi, version_motor: "core-js (" + (C.VERSION_MOTOR_JS || "1") + ")",
      interpretacion: "Asociación estadística condicionada a la especificación y la muestra; no identifica un efecto causal salvo que el diseño lo justifique.",
      estado_publicacion: "propio", calculado: ahora().replace("T", " ").slice(0, 16)
    };
    out.huella_resultado = await C.huellaContrato(out, "mco");
    return out;
  };
  C.vigenciaMco = async function (r, SR, CAT) {
    try {
      const sp = r.especificacion, L = sp.rezagos || 0, se = sp.errores || "hac";
      const textos = [sp.y].concat(sp.x).map(k => { const q = { serie: k, desde: sp.desde || null, hasta: sp.hasta || null }, z = C.insumoModelo(q, SR, CAT); return C.textoInsumos(z.id, z.s, SR.idx, q, "core-js"); });
      const h = await C.sha32(textos.join("\n") + "\nmco:" + JSON.stringify([sp.x, L, !!sp.rezago_y, se]));
      return h === r.huella_insumos ? { estado: "vigente", texto: "Los insumos coinciden con los datos publicados (huella " + h.slice(0, 12) + ")." } : { estado: "obsoleto", texto: "Los datos de alguna serie cambiaron desde la estimación." };
    } catch (e) { return { estado: "no verificable", texto: "No se pudo verificar: " + e.message }; }
  };
  C.vigenciaResultado = function (tipo, r, SR, CAT, extra) {
    if(tipo==="estimacion")return Promise.resolve({estado:"no verificable",texto:"Instantánea íntegra; falta recalcular la huella de insumos para acreditar vigencia."});
    if(tipo==="eph")return Promise.resolve(r.datos===window.ECO_MANIF?.id?{estado:"vigente",texto:"Coincide la identidad canónica del paquete de datos. No certifica diseño muestral."}:{estado:"obsoleto",texto:"Identidad de datos EPH distinta o no disponible."});
    if (tipo === "escenario") return Promise.resolve({ estado: "vigente", texto: "Escenario de empresa: no depende de los datos publicados (presupuesto " + String((r.presupuesto || {}).huella || "").slice(0, 12) + ")." });
    return tipo === "arima" ? C.vigenciaArima(r, SR, CAT, r.version_motor || ((extra || {}).LAB || {}).version_motor || "") : tipo === "vecm" ? C.vigenciaVecm(r, SR, CAT, (extra || {}).COINT || window.ECO_COINT || {}) : C.vigenciaMco(r, SR, CAT);
  };

  /* ---------- almacenamiento: IndexedDB en el navegador, memoria en las pruebas ---------- */
  function memoria() {
    const tablas = { registros: new Map(), proyectos: new Map() };
    return { tipo: "memoria", async poner(t, v) { tablas[t].set(v.id, JSON.parse(JSON.stringify(v))); }, async leer(t, id) { const v = tablas[t].get(id); return v ? JSON.parse(JSON.stringify(v)) : null; },
             async todos(t) { return Array.from(tablas[t].values()).map(v => JSON.parse(JSON.stringify(v))); }, async borrar(t, id) { tablas[t].delete(id); }, async lote(regs,p){const nuevos=regs.map(v=>JSON.parse(JSON.stringify(v))), proyecto=JSON.parse(JSON.stringify(p));if(nuevos.some(v=>tablas.registros.has(v.id))||tablas.proyectos.has(p.id))throw Error("conflicto concurrente");nuevos.forEach(v=>tablas.registros.set(v.id,v));tablas.proyectos.set(p.id,proyecto);}, tablas };
  }
  function indexedDB_() {
    let db = null;
    const abrir = () => db || (db = new Promise((ok, mal) => { const q = indexedDB.open("ecoarg-beta", 1); q.onupgradeneeded = () => { const d = q.result; ["registros", "proyectos"].forEach(n => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: "id" }); }); }; q.onsuccess = () => ok(q.result); q.onerror = () => mal(q.error); }));
    const op = (t, modo, f) => abrir().then(d => new Promise((ok, mal) => { const tx = d.transaction(t, modo), s = tx.objectStore(t), q = f(s); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => mal(tx.error); tx.onabort = () => mal(tx.error || Error("transacción abortada")); }));
    const lote=(regs,p)=>abrir().then(d=>new Promise((ok,mal)=>{const tx=d.transaction(["registros","proyectos"],"readwrite");tx.oncomplete=()=>ok();tx.onabort=()=>mal(tx.error||Error("importación abortada"));try{for(const r of regs)tx.objectStore("registros").add(r);tx.objectStore("proyectos").add(p);}catch(e){tx.abort();mal(e);}}));
    return { tipo: "indexeddb", lote, poner: (t, v) => op(t, "readwrite", s => s.put(v)), leer: (t, id) => op(t, "readonly", s => s.get(id)).then(v => v || null), todos: t => op(t, "readonly", s => s.getAll()), borrar: (t, id) => op(t, "readwrite", s => s.delete(id)) };
  }

  const huellaRegistro = rec => C.sha32(C.canon({ registro: rec.registro, id: rec.id, tipo: rec.tipo, creado: rec.creado, contenido: rec.contenido }));
  /* Integridad (huella del registro), contrato y vigencia frente a los datos que se pasan. Separados: un registro puede ser
     íntegro y estar desactualizado. */
  C.verificarRegistro = async function (rec, SR, CAT, extra) {
    const integro = !!rec && rec.registro === VERSION && (await huellaRegistro(rec)) === rec.huella_registro;
    if (!integro) return { integro: false, contrato: [], vigencia: { estado: "no verificable", texto: "el registro fue modificado: su huella no coincide" } };
    const contrato = await C.verificarContrato(rec.contenido.resultado, rec.tipo, true);
    const vigencia = contrato.length ? { estado: "no verificable", texto: "no cumple su contrato" } : await C.vigenciaResultado(rec.tipo, rec.contenido.resultado, SR, CAT, extra);
    return { integro, contrato, vigencia };
  };
  C.crearRegistro = function (backend) {
    const B = backend || ((typeof indexedDB !== "undefined") ? indexedDB_() : memoria());
    const privadoEn = (rec, SR) => {
      const sp = rec.contenido.especificacion || {}, res = rec.contenido.resultado || {}, ks = [].concat(sp.serie || [], res.serie || [], sp.y || [], sp.x || [], (sp.variables || []).map(v => v.serie));
      const fx = sp.formula ? (String(sp.formula).match(/[A-Za-z_][A-Za-z0-9_]*/g) || []) : [];
      if (rec.tipo === "escenario" || res.privado === true) return true;  // el presupuesto de una empresa es privado
      return res.privado === true || ks.concat(fx).some(k => { const S = SR && SR.S[k]; return (S && (S.propia || S.csv)) || /^csv[:_]/.test(k); });
    };
    const R = {
      backend: B.tipo,
      /* Guarda un resultado que cumple su contrato y su huella. Devuelve el registro. */
      async guardar(tipo, resultado, extra) {
        extra = extra || {};
        const mot = await C.verificarContrato(resultado, tipo, true);
        if (mot.length) throw new Error("no se guarda: el resultado no cumple su contrato (" + mot.slice(0, 2).join("; ") + ")");
        const rec = { registro: VERSION, id: uuid(), tipo, creado: ahora(),
          contenido: { ...(C.resultadoComun ? { comun:C.resultadoComun(tipo,resultado) } : {}), especificacion: resultado.especificacion || resultado.spec || resultado.escenario || null, resultado, huella_insumos: resultado.huella_insumos || (resultado.presupuesto && resultado.presupuesto.huella) || null, huella_resultado: resultado.huella_resultado,
                       version_motor: resultado.version_motor || (resultado.versiones && "statsmodels " + resultado.versiones.statsmodels) || null,
                       datos: { id_datos: extra.id_datos || ((typeof window !== "undefined" && window.ECO_MANIF) || {}).id || null, release: extra.release || ((typeof window !== "undefined" && window.ECO_META) || {}).release || null },
                       origen: extra.origen || "importado", autenticacion: "no autenticado: la huella prueba que el contenido no cambió, no quién lo calculó",
                       estado_cientifico: (ESTADO[tipo] || (() => "resultado"))(resultado), supuestos: resultado.interpretacion || resultado.nota || null },
          meta: { etiqueta: extra.etiqueta || resultado.nombre || tipo, notas: extra.notas || "", editado: ahora() } };
        rec.huella_registro = await huellaRegistro(rec);
        await B.poner("registros", rec);
        return rec;
      },
      obtener: id => B.leer("registros", id),
      listar: () => B.todos("registros").then(l => l.sort((a, b) => a.creado < b.creado ? 1 : -1)),
      /* Solo cambian los metadatos editables; el contenido científico queda igual. */
      async editar(id, cambios) {
        const rec = await B.leer("registros", id); if (!rec) throw new Error("no existe el registro");
        rec.meta = Object.assign({}, rec.meta, { etiqueta: cambios.etiqueta != null ? String(cambios.etiqueta).slice(0, 200) : rec.meta.etiqueta, notas: cambios.notas != null ? String(cambios.notas).slice(0, 4000) : rec.meta.notas, editado: ahora() });
        await B.poner("registros", rec); return rec;
      },
      borrar: id => B.borrar("registros", id),
      verificar: (rec, SR, CAT, extra) => C.verificarRegistro(rec, SR, CAT, extra),
      /* ---------- proyectos ---------- */
      async crearProyecto(nombre, notas) {
        const p = { proyecto: PROYECTO, id: uuid(), nombre: String(nombre || "Proyecto").slice(0, 200), notas: notas || "", registros: [], informes: [], creado: ahora(), actualizado: ahora(), historial: [{ fecha: ahora(), accion: "creado" }] };
        await B.poner("proyectos", p); return p;
      },
      obtenerProyecto: id => B.leer("proyectos", id),
      listarProyectos: () => B.todos("proyectos"),
      async agregarAProyecto(pid, { registro, informe }) {
        const p = await B.leer("proyectos", pid); if (!p) throw new Error("no existe el proyecto");
        if (registro && !p.registros.includes(registro)) { p.registros.push(registro); p.historial.push({ fecha: ahora(), accion: "registro agregado", id: registro }); }
        if (informe) { p.informes.push(informe); p.historial.push({ fecha: ahora(), accion: "informe agregado", titulo: informe.titulo }); }
        p.actualizado = ahora(); await B.poner("proyectos", p); return p;
      },
      /* Paquete portable: el proyecto, sus registros completos y la referencia a los datos (release e identidad). */
      async exportarProyecto(pid, opciones) {
        opciones = opciones || {};
        const p = await B.leer("proyectos", pid); if (!p) throw new Error("no existe el proyecto");
        const regs = [], omitidos = [];
        for (const id of p.registros) { const r = await B.leer("registros", id); if (!r) continue; if (privadoEn(r, opciones.SR) && !opciones.incluirPrivados) omitidos.push(id); else regs.push(r); }
        return { paquete: PAQUETE, exportado: ahora(), proyecto: p, registros: regs, omitidos_por_datos_propios: omitidos, privados_incluidos: !!opciones.incluirPrivados,
                 datos_referencia: { id_datos: ((typeof window !== "undefined" && window.ECO_MANIF) || {}).id || null, release: ((typeof window !== "undefined" && window.ECO_META) || {}).release || null } };
      },
      /* Importa un paquete: cada registro tiene que ser íntegro y cumplir su contrato; un id existente con otro contenido no se
         sobrescribe. */
      async importarProyecto(paq) {
        const idOk=id=>typeof id==='string'&&id.length>0&&id.length<=200;
        if (!paq || paq.paquete !== PAQUETE || !paq.proyecto || paq.proyecto.proyecto !== PROYECTO || !idOk(paq.proyecto.id) || typeof paq.proyecto.nombre!=='string' || !Array.isArray(paq.proyecto.registros) || !paq.proyecto.registros.every(idOk) || !Array.isArray(paq.registros) || (paq.proyecto.historial!=null&&!Array.isArray(paq.proyecto.historial)) || (paq.proyecto.informes!=null&&!Array.isArray(paq.proyecto.informes))) throw new Error("no es un paquete de proyecto válido");
        const informe = { importados: [], repetidos: [], rechazados: [], conflictos: [] }, pendientes=[], vistos=new Set(), permitidos=new Set(), refs=new Set(paq.proyecto.registros);
        for (const rec of paq.registros) {
          let ok=false;try{ok=rec&&idOk(rec.id)&&refs.has(rec.id)&&!vistos.has(rec.id)&&rec.registro===VERSION&&rec.contenido&&(await huellaRegistro(rec))===rec.huella_registro&&!(await C.verificarContrato(rec.contenido.resultado,rec.tipo,true)).length;}catch(e){}
          if(!ok){informe.rechazados.push(rec?.id??null);continue;}vistos.add(rec.id);
          const ya=await B.leer("registros",rec.id);
          if(ya&&ya.huella_registro===rec.huella_registro){informe.repetidos.push(rec.id);permitidos.add(rec.id);continue;}
          if(ya){informe.conflictos.push(rec.id);continue;}pendientes.push(rec);permitidos.add(rec.id);
        }
        const p=Object.assign({},paq.proyecto,{registros:[...refs].filter(id=>permitidos.has(id)),historial:(paq.proyecto.historial||[]).concat([{fecha:ahora(),accion:"importado"}])});
        if(await B.leer("proyectos",p.id))p.id=uuid();
        if(typeof B.lote!=="function")throw Error("el almacenamiento no admite importaciones atómicas");
        await B.lote(pendientes,p);informe.importados=pendientes.map(r=>r.id);
        return Object.assign(informe,{proyecto:p.id});
      }
    };
    return R;
  };
  C.registroMemoria = () => C.crearRegistro(memoria());
  if (typeof window !== "undefined" && typeof indexedDB !== "undefined" && !C.registro) {
    try { C.registro = C.crearRegistro(); } catch (e) { C.registro = C.crearRegistro(memoria()); }
  }
})(window.ECO);
