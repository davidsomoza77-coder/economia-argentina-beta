/* Asistente de ECONOMÍA Argentina (revisión 13, puntos 135 a 137). Conecta el lenguaje natural con operaciones reales de la
   plataforma mediante herramientas tipadas de una lista permitida. El asistente no calcula ni inventa cifras: un planificador
   elige herramientas y argumentos; el ejecutor valida cada argumento contra su esquema, pide confirmación para lo costoso o lo
   que escribe, ejecuta con los motores de la plataforma y guarda cada salida como evidencia con su fuente y su huella; la
   respuesta se compone solo con esas evidencias (cada cifra cita su evidencia) y un verificador comprueba que no haya números
   sin respaldo. Planificadores: «reglas» (sin IA, determinístico, siempre disponible) y «proveedor» (un modelo de lenguaje
   configurado en el motor local, que solo devuelve el plan: nunca ve los datos, las claves no están en la página y el
   presupuesto lo controla el servicio). Sin eval, sin ejecutar código, sin acceso a archivos ni envío de datos propios. */
(function (C) {
  "use strict";
  const VERSION = "ecoarg-asistente-v1", MAX_PASOS = 6;
  C.ASISTENTE_VERSION = VERSION;
  const fin = v => typeof v === "number" && Number.isFinite(v);
  const iso = t => Math.floor(t / 12) + "-" + String(t % 12 + 1).padStart(2, "0");
  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/(\d)[.,](?=\d)/g,"$1.").replace(/\.(?!\d)/g," ").replace(/[^a-z0-9ñ%.\- ]+/g, " ").replace(/\s+/g, " ").trim();
  const MES = { enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5, julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9, noviembre: 10, diciembre: 11 };
  const mesRe = { t: "ref", r: "mes", nulo: true }, idRe = { t: "str", re: "[A-Za-z0-9_]{1,60}" };

  /* ---------- herramientas permitidas ---------- */
  const HERRAMIENTAS = {
    consultar_riesgo_diario:{descripcion:"Última observación diaria del EMBI Argentina; no cierre mensual.",costosa:false,esquema:{t:"obj",c:{}}},
    consultar_dolar_diario:{descripcion:"Consulta la última cotización diaria disponible o la brecha entre dos casas, no un promedio mensual.",costosa:false,esquema:{t:"obj",c:{casa:{t:"str",enum:["oficial","mayorista","bolsa","contadoconliqui","blue"]},referencia:{t:"str",enum:["oficial","mayorista","bolsa","contadoconliqui","blue"]}},opc:["referencia"]}},
    abrir_herramienta:{descripcion:"Sugiere abrir una herramienta de la interfaz. No accede a archivos ni modifica presupuestos.",costosa:false,esquema:{t:"obj",c:{destino:{t:"str",enum:["empresas","eph","solow","ramsey"]}}}},
    acumular_ipc: { descripcion: "Calcula inflación acumulada inclusiva desde un mes hasta otro con los índices mensuales del IPC (sin imputar huecos).", costosa:false,
      esquema:{t:"obj",c:{desde:mesRe,hasta:mesRe},opc:["hasta"]}},
    convertir_tna: {descripcion:"Convierte tasa porcentual en dirección TNA→TEA (por defecto) o TEA→TNA, y efectiva del plazo, con días y base explícitos.",costosa:false,
      esquema:{t:"obj",c:{tna:{t:"num",min:-100,max:10000},dias:{t:"ent",min:1,max:365},base:{t:"ent",enum:[360,365]},direccion:{t:"str",enum:["tna_tea","tea_tna"]}},opc:["direccion"]}},
    simular_solow:{descripcion:"Calcula Solow teórico con parámetros porcentuales declarados; no es un pronóstico argentino.",costosa:false,
      esquema:{t:"obj",c:{ahorro:{t:"num",min:0.01,max:99.99},poblacion:{t:"num",min:0,max:20},depreciacion:{t:"num",min:0.01,max:100},tecnologia:{t:"num",min:0,max:20},capital:{t:"num",min:0.01,max:99.99}}}},
    buscar_series: { descripcion: "Busca series del catálogo por texto. Devuelve candidatos con id, nombre, unidad, fuente, frecuencia y último período.", costosa: false,
      esquema: { t: "obj", c: { texto: { t: "str", min: 1, max: 100 }, limite: { t: "ent", min: 1, max: 20 } }, opc: ["limite"] } },
    consultar_serie: { descripcion: "Consulta una serie: último dato dentro de un período (o en un mes), el anterior, su unidad, transformación, estado y fuentes.", costosa: false,
      esquema: { t: "obj", c: { id: idRe, transformacion: { t: "str", enum: ["niv", "vp", "vi", "dif", "difa"] }, desde: mesRe, hasta: mesRe }, opc: ["transformacion", "desde", "hasta"] } },
    comparar_series: { descripcion: "Compara de 2 a 4 series en un período común con la misma transformación.", costosa: false,
      esquema: { t: "obj", c: { ids: { t: "lista", min: 2, max: 4, i: idRe }, transformacion: { t: "str", enum: ["niv", "vp", "vi", "b100"] }, desde: mesRe, hasta: mesRe }, opc: ["transformacion", "desde", "hasta"] } },
    estimar_mco: { descripcion: "Estima una regresión MCO de series de la plataforma (errores HAC por defecto) y la guarda en el registro. infm sobre dep con 3 rezagos e inercia es el traspaso del tipo de cambio.", costosa: true,
      esquema: { t: "obj", c: { y: idRe, x: { t: "lista", min: 1, max: 6, i: idRe }, rezagos: { t: "ent", min: 0, max: 12 }, rezago_y: { t: "bool" }, desde: mesRe, hasta: mesRe, errores: { t: "str", enum: ["hac", "robusto", "clasico"] } }, opc: ["rezagos", "rezago_y", "desde", "hasta", "errores"] } },
    estimar_arima: { descripcion: "Estima un ARIMA/SARIMA con el motor local de Python (hace falta tenerlo conectado) y lo guarda en el registro.", costosa: true,
      esquema: { t: "obj", c: { id: idRe, transformacion: { t: "str", enum: ["niv", "log"] }, desde: mesRe, horizonte: { t: "ent", min: 1, max: 36 } }, opc: ["transformacion", "desde", "horizonte"] } },
    estimar_vecm: { descripcion: "Contraste de Johansen y VECM con el motor local (de 2 a 4 series) y lo guarda en el registro.", costosa: true,
      esquema: { t: "obj", c: { ids: { t: "lista", min: 2, max: 4, i: idRe }, desde: mesRe }, opc: ["desde"] } },
    generar_informe: { descripcion: "Arma un informe (PDF y Excel) con series y, si se indican, resultados del registro.", costosa: true,
      esquema: { t: "obj", c: { titulo: { t: "str", min: 1, max: 120 }, coyuntura: { t: "bool" }, series: { t: "lista", max: 12, i: idRe }, transformacion: { t: "str", enum: ["niv", "vp", "vi"] }, desde: mesRe, hasta: mesRe, registros: { t: "lista", max: 5, i: { t: "str", re: "[A-Za-z0-9_-]{1,80}|@ultimo|@registro" } } }, opc: ["coyuntura", "series", "transformacion", "desde", "hasta", "registros"] } },
    guardar_proyecto: { descripcion: "Guarda un proyecto con los resultados del registro indicados (o los de esta conversación).", costosa: true,
      esquema: { t: "obj", c: { nombre: { t: "str", min: 1, max: 120 }, registros: { t: "lista", max: 20, i: { t: "str", re: "[A-Za-z0-9_-]{1,80}|@ultimo" } } }, opc: ["registros"] } },
    preguntar: { descripcion: "Pide una aclaración al usuario cuando la consulta es ambigua o falta un dato.", costosa: false,
      esquema: { t: "obj", c: { pregunta: { t: "str", min: 1, max: 300 }, opciones: { t: "lista", max: 6, i: { t: "str", max: 120 } } }, opc: ["opciones"] } }
  };
  C.HERRAMIENTAS_ASISTENTE = HERRAMIENTAS;
  /* Esquema JSON (para el proveedor) a partir del minilenguaje de esquemas de la plataforma. */
  const aJson = n => {
    if (n.t === "ref") return Object.assign({ type: "string", pattern: "^[0-9]{4}-(0[1-9]|1[0-2])$" });
    if (n.t === "obj") return { type: "object", properties: Object.fromEntries(Object.entries(n.c).map(([k, v]) => [k, aJson(v)])), required: Object.keys(n.c).filter(k => !(n.opc || []).includes(k)), additionalProperties: false };
    if (n.t === "lista") return Object.assign({ type: "array", items: aJson(n.i) }, n.min != null ? { minItems: n.min } : {}, n.max != null ? { maxItems: n.max } : {});
    if (n.t === "num") return Object.assign({type:"number"},n.min!=null?{minimum:n.min}:{},n.max!=null?{maximum:n.max}:{});
    if (n.t === "ent") return Object.assign({ type: "integer" }, n.enum?{enum:n.enum}:{}, n.min != null ? { minimum: n.min } : {}, n.max != null ? { maximum: n.max } : {});
    if (n.t === "bool") return { type: "boolean" };
    return Object.assign({ type: "string" }, n.enum ? { enum: n.enum } : {}, n.max ? { maxLength: n.max } : {});
  };
  C.herramientasJson = () => Object.entries(HERRAMIENTAS).map(([nombre, h]) => ({ nombre, descripcion: h.descripcion, esquema: aJson(h.esquema) }));

  /* ---------- búsqueda y resolución de series ---------- */
  const SINONIMOS = [["gini de la eph","eph_ag_gini"],["gini de eph","eph_ag_gini"],["gini","eph_ag_gini"],["inflacion mensual", "infm"], ["inflacion del mes", "infm"], ["inflacion interanual", "infa"], ["inflacion anual", "infa"], ["inflacion nucleo", "infnuc"], ["nucleo", "infnuc"],
    ["ipc", "ipc"], ["indice de precios al consumidor", "ipc"], ["precios mayoristas", "ipib"], ["mayoristas", "ipib"], ["dolar oficial", "tc"], ["tipo de cambio oficial", "tc"], ["dolar mayorista", "tc"], ["tipo de cambio", "tc"],
    ["depreciacion", "dep"], ["devaluacion", "dep"], ["contado con liquidacion", "ccl"], ["ccl", "ccl"], ["dolar bolsa", "mep"], ["dolar mep", "mep"], ["mep", "mep"], ["dolar blue", "blue"], ["blue", "blue"], ["brecha", "brccl"],
    ["emae", "emae"], ["actividad economica", "emae"], ["actividad", "emae"], ["desocupacion", "desoc"], ["desempleo", "desoc"], ["badlar", "badlar"], ["plazo fijo", "pf30"], ["reservas", "res"],
    ["exportaciones", "expo"], ["importaciones", "impo"], ["saldo comercial", "saldo"], ["balanza comercial", "saldo"], ["salario real", "salr"], ["salarios", "sal"], ["riesgo pais", "embi"], ["embi", "embi"],
    ["base monetaria", "base"], ["m2", "m2p"], ["pbi", "pibra"], ["pib", "pibra"], ["producto interno", "pibra"], ["resultado primario", "rprimp"], ["resultado fiscal", "rfinp"], ["recaudacion", "recaud"],
    ["empleo registrado", "sipa"], ["trabajadores registrados", "sipa"], ["sipa", "sipa"], ["industria", "ipi"], ["construccion", "isac"], ["inflacion esperada", "rem12"], ["expectativas", "rem12"], ["tasa real", "trealx"],
    ["salario minimo", "smvm"], ["inflacion", "infm"], ["precios", "infm"], ["dolar", "tc"]];
  function buscar(texto, X, limite) {
    const q = norm(texto), toks = q.split(" ").filter(t => t.length > 2 && !["del", "las", "los", "una", "que", "con", "para", "por", "serie", "series", "datos", "dato"].includes(t));
    const S = X.SR.S, out = [];
    if(C.buscar)return C.buscar(Object.keys(S).filter(k=>S[k]&&S[k].v).map(k=>({key:k,nombre:S[k].n,unidad:S[k].u})),texto,limite||8).map(r=>fichaSerie(r.key,X));
    for (const k of Object.keys(S)) {
      const s = S[k]; if (!s || !s.v) continue;
      const n = norm(s.n + " " + k); let p = 0;
      for (const t of toks) if (n.includes(t)) p += t.length;
      if (norm(k) === q) p += 50;
      const cubiertos = toks.filter(t => n.includes(t)).length;
      if (p > 0 && (norm(k) === q || cubiertos / toks.length > 0.5)) out.push({ id: k, p: p * 100 - Math.min(99, String(s.n).length) });  // más de la mitad de las palabras de la búsqueda
    }
    out.sort((a, b) => b.p - a.p || a.id.localeCompare(b.id));
    return out.slice(0, limite || 8).map(x => fichaSerie(x.id, X));
  }
  function fichaSerie(k, X) {
    const s = X.SR.S[k], cat = ((X.CAT || {}).series || {})[(s && s.dep) || k] || {}, src = (s && s.src) || {};
    let u = -1; if (s) s.v.forEach((v, i) => { if (fin(v)) u = i; });
    return { id: k, nombre: s ? s.n : k, unidad: s ? s.u : "", frecuencia: s && s.f === "T" ? "trimestral" : "mensual", fuente: cat.fuente_texto || src.fuente || cat.fuente || "", ultimo: u >= 0 ? iso(X.SR.idx[u]) : null, propia: !!(s && (s.propia || s.csv)) };
  }
  /* Resuelve el texto a una serie: sinónimo exacto, o búsqueda; si la búsqueda empata, es ambiguo. */
  function resolver(frag, X) {
    const q = " " + norm(frag) + " ";
    for (const [a, k] of SINONIMOS.slice().sort((x,y)=>y[0].length-x[0].length)) if (q.includes(" " + a + " ") && X.SR.S[k]) return { id: k };
    const c = buscar(frag, X, 4);
    if (!c.length) return { faltante: frag.trim() };
    return { id: c[0].id, candidatos: c };
  }

  /* ---------- ejecución de herramientas ---------- */
  const TRN = { niv: "nivel", vp: "variación % contra el período anterior", vi: "variación % interanual", dif: "diferencia contra el período anterior", difa: "diferencia interanual", b100: "índice, base 100" };
  async function ejecutar(nombre, a, X, estado) {
    if(nombre==="consultar_riesgo_diario"){const x=await C.riesgoDiarioConsultar?.();return x||{sin_dato:true,motivo:"No hay observación diaria disponible; no se sustituye por un dato mensual."};}
    if(nombre==="consultar_dolar_diario"){
      const d=X.dolarDiario||{},x=d[a.casa],y=a.referencia?d[a.referencia]:null;
      if(!x||!C.cotValida(x))return {sin_dato:true,casa:a.casa,motivo:"No hay cotización diaria disponible. No se sustituye por un promedio mensual."};
      const fuente=x.fuente||"DolarApi / ArgentinaDatos"; const hoy=C.fechaAR(new Date().toISOString());
      if(a.referencia&&(!y||!C.cotValida(y)||x.fecha!==y.fecha))return {sin_dato:true,casa:a.casa,motivo:"No hay cotizaciones de ambas casas en la misma fecha."};
      return {casa:a.casa,referencia:a.referencia||null,venta:x.venta,fecha:x.fecha,hora:x.hora||null,fuente,estado:x.fecha===hoy?"fecha de hoy":"última fecha disponible; no es de hoy",...(y?{ventaReferencia:y.venta,brecha:(x.venta/y.venta-1)*100,fuenteReferencia:y.fuente||fuente}:{})};
    }
    if(nombre==="abrir_herramienta")return {destino:a.destino,nota:{empresas:"Abrí Empresas, elegí un presupuesto o demostración y configurá el escenario. No se leyó ni calculó ningún presupuesto.",eph:"Abrí el constructor EPH para seleccionar dependiente, regresores, muestra y ponderadores.",solow:"Abrí Solow para configurar los parámetros del modelo teórico.",ramsey:"Abrí Ramsey para configurar los parámetros del modelo teórico."}[a.destino]};
    if(nombre==="acumular_ipc"){
      if(!a.desde)throw Error("Indicá el mes inicial.");const v=X.SR.S.ipc?.v,idx=X.SR.idx;if(!v)throw Error("IPC no disponible.");const d=C.mi(a.desde),h=a.hasta?C.mi(a.hasta):idx.reduce((m,t,i)=>fin(v[i])?t:m,-1);if(h<d)throw Error("Período invertido.");const ini=idx.indexOf(d-1),finI=idx.indexOf(h);if(ini<0||finI<0||!v.slice(ini,finI+1).every(z=>fin(z)&&z>0))throw Error("No hay IPC completo para ese período, incluido el mes base anterior.");return {desde:iso(d),hasta:iso(h),base:iso(d-1),valor:(v[finI]/v[ini]-1)*100,fuente:fichaSerie("ipc",X).fuente||"INDEC",id_datos:X.MANIF?.id_datos||null};
    }
    if(nombre==="convertir_tna"){if(![360,365].includes(a.base))throw Error("Base anual inválida.");const inversa=a.direccion==="tea_tna",tea=inversa?a.tna/100:C.tasas.aTEA(a.tna,"tna",a.dias,a.dias,a.base),plazo=C.tasas.efPlazo(tea,a.dias,a.base);if(!fin(tea)||tea<=-1||!fin(plazo))throw Error("Tasa fuera de dominio.");return {...a,tna:inversa?plazo*a.base/a.dias*100:a.tna,tea:tea*100,plazo:plazo*100};}
    if(nombre==="simular_solow"){const r=C.solow({s:a.ahorro/100,n:a.poblacion/100,d:a.depreciacion/100,g:a.tecnologia/100,a:a.capital/100,A:1,k0:0.5},0);if(![r.ks,r.ys,r.cs].every(fin))throw Error("Parámetros fuera de dominio.");return {parametros:a,ks:r.ks,ys:r.ys,cs:r.cs,nota:"Unidades por trabajador efectivo; productividad unitaria; modelo teórico."};}
    if (nombre === "buscar_series") return { candidatos: buscar(a.texto, X, a.limite || 8).filter(c => !c.propia || X.incluir_propios) };
    if (nombre === "consultar_serie") {
      const S = X.SR.S[a.id]; if (!S) throw new Error("no existe la serie «" + a.id + "» en el catálogo publicado");
      if ((S.propia || S.csv) && !X.incluir_propios) throw new Error("la serie «" + a.id + "» es un dato propio: no se consulta sin autorización");
      const ind = { serie: a.id, transformacion: a.transformacion || "niv" };
      const sp = { version: C.INFORME_VERSION, tipo: "personalizado", titulo: "Consulta", periodo: { desde: a.desde || null, hasta: a.hasta || null, meses: a.desde ? null : 240 }, incluir_datos_propios: !!X.incluir_propios, secciones: [{ id: "c", titulo: "Consulta", indicadores: [ind] }], modelos: [] };
      let m;
      try { m = await C.armarInforme(sp, X); }
      catch (e) { if (/período vacío|fuera de los datos/.test(e.message)) return { id: a.id, nombre: S.n, sin_dato: true, motivo: e.message.replace(/^período vacío: /, "") }; throw e; }
      const r = m.secciones[0].filas[0];
      if (r.falta) return { id: a.id, nombre: r.nombre, sin_dato: true, motivo: r.motivo, periodo_consultado: m.periodo };
      return { id: a.id, nombre: r.nombre, unidad: r.unidad, transformacion: TRN[ind.transformacion], periodo: r.periodo, etiqueta: r.etiqueta, valor: r.valor, valor_texto: C.fmtInforme(r.valor, r.unidad),
               anterior: r.anterior, anterior_texto: r.anterior == null ? null : C.fmtInforme(r.anterior, r.unidad), periodo_anterior: r.periodo_anterior, estado: r.estado, fuente: r.fuente, release: m.release, id_datos: m.id_datos };
    }
    if (nombre === "comparar_series") {
      const sp = { series: a.ids, transformacion: a.transformacion || "niv", frecuencia: "M", desde: a.desde ? C.mi(a.desde) : null, hasta: a.hasta ? C.mi(a.hasta) : null, meses: a.desde ? null : 36 };
      for (const k of a.ids) { const S = X.SR.S[k]; if (!S) throw new Error("no existe la serie «" + k + "»"); if ((S.propia || S.csv) && !X.incluir_propios) throw new Error("«" + k + "» es un dato propio: no se usa sin autorización"); }
      const z = C.aplicarEspec(sp, X.SR, X.CAT);
      if (!z.comun.length) return { ids: a.ids, sin_dato: true, motivo: "no hay un período común con datos en todas las series" };
      const i = z.comun[z.comun.length - 1];
      return { ids: a.ids, transformacion: TRN[sp.transformacion], frecuencia: z.fq === "T" ? "trimestral" : "mensual", periodo_comun: { desde: iso(z.desde), hasta: iso(z.hasta), n: z.comun.length },
               ultimo_comun: iso(X.SR.idx[i]), valores: a.ids.map((k, j) => ({ id: k, nombre: X.SR.S[k].n, unidad: sp.transformacion === "niv" ? X.SR.S[k].u : sp.transformacion === "b100" ? "índice" : "%", valor: z.V[j][i], valor_texto: C.fmtInforme(z.V[j][i], sp.transformacion === "niv" ? X.SR.S[k].u : "%") })) };
    }
    if (nombre === "estimar_mco") {
      const r = await C.estimarMco(Object.assign({ version: "mco-spec-v1" }, a), X.SR, X.CAT);
      const rec = X.registro ? await X.registro.guardar("mco", r, { origen: "asistente", etiqueta: r.nombre }) : null;
      if (rec) estado.registros.push(rec.id);
      return { analysis_id: rec ? rec.id : null, nombre: r.nombre, muestra: r.muestra, errores: r.errores, r2: r.r2, coeficientes: r.coeficientes.map(c => ({ nombre: c.nombre, b: c.b, b_texto: C.fmtInforme(c.b, ""), ee: c.ee, ee_texto: c.ee == null ? null : C.fmtInforme(c.ee, ""), p: c.p })),
               traspaso: r.traspaso, huella_resultado: r.huella_resultado, huella_insumos: r.huella_insumos, interpretacion: r.interpretacion };
    }
    if (nombre === "estimar_arima" || nombre === "estimar_vecm") {
      const ML = X.motorLocal;
      if (!ML || !ML.estado || !ML.estado.conectado) throw new Error("hace falta el motor local de Python conectado (python motor/servicio.py y «Conectar» en la pestaña ARIMA o VECM); no se reemplaza la estimación por texto");
      const tipo = nombre === "estimar_arima" ? "arima" : "vecm";
      const sp = tipo === "arima" ? Object.assign({ version: "arima-spec-v1", serie: a.id, transformacion: a.transformacion || "niv", horizonte: a.horizonte || 12 }, a.desde ? { desde: a.desde } : {})
                                  : Object.assign({ version: "vecm-spec-v1", variables: a.ids.map(k => ({ serie: k, transformacion: "log" })) }, a.desde ? { desde: a.desde } : {});
      const { resultado: r } = await ML.estimar(tipo, sp, {});
      const rec = X.registro ? await X.registro.guardar(tipo, r, { origen: "asistente (motor local)" }) : null;
      if (rec) estado.registros.push(rec.id);
      return tipo === "arima" ? { analysis_id: rec && rec.id, nombre: r.nombre, orden: r.seleccion.modelo.orden, aic: r.modelo.aic, pronostico: r.pronostico.periodos.slice(0, 3).map((p, i) => ({ periodo: p, media: r.pronostico.media[i], inf95: r.pronostico.inf95[i], sup95: r.pronostico.sup95[i] })), huella_resultado: r.huella_resultado }
                              : { analysis_id: rec && rec.id, nombre: r.nombre, orientacion: r.orientacion.tipo, rango: r.rango.elegido, huella_resultado: r.huella_resultado };
    }
    if (nombre === "generar_informe") {
      const guardados = X.registro ? await X.registro.listar() : [];
      const regs = (a.registros || []).map(x => x === "@ultimo" ? estado.registros[estado.registros.length - 1] : x === "@registro" ? (guardados[0] || {}).id : x).filter(Boolean);
      let sp;
      if (a.coyuntura) { sp = JSON.parse(JSON.stringify(C.ESPEC_COYUNTURA)); sp.titulo = a.titulo; if (a.desde || a.hasta) sp.periodo = { desde: a.desde || null, hasta: a.hasta || null, meses: a.desde ? null : 36 }; }
      else sp = { version: C.INFORME_VERSION, tipo: "personalizado", titulo: a.titulo, periodo: { desde: a.desde || null, hasta: a.hasta || null, meses: a.desde ? null : 36 }, incluir_datos_propios: !!X.incluir_propios,
                  secciones: [{ id: "series", titulo: "Series", indicadores: (a.series || []).map(k => ({ serie: k, transformacion: a.transformacion || "niv" })), graficos: (a.series || []).length ? [{ titulo: a.titulo, indicadores: a.series.slice(0, 6).map(k => ({ serie: k, transformacion: a.transformacion || "niv" })) }] : [] }], modelos: [] };
      sp.modelos = (sp.modelos || []).concat(regs.map(id => ({ tipo: "registro", id }))).slice(0, 10);
      if (!sp.secciones[0].indicadores.length) throw new Error("el informe necesita al menos una serie");
      const lista = X.registro ? await X.registro.listar() : [];
      const m = await C.armarInforme(sp, Object.assign({}, X, { REGISTROS: new Map(lista.map(r => [r.id, r])) }));
      estado.informes.push({ especificacion: sp, modelo: m });
      return { titulo: m.titulo, periodo: m.periodo, retrospectivo: m.ventana.retrospectivo, secciones: m.secciones.length, indicadores: m.secciones.reduce((n, s) => n + s.filas.length, 0), sin_dato: m.avisos.length,
               modelos: m.econometria.map(e => ({ id: e.analysis_id || e.id, incluido: e.incluido, motivo: e.motivo || null })), release: m.release, id_datos: m.id_datos, informe: estado.informes.length - 1 };
    }
    if (nombre === "guardar_proyecto") {
      if (!X.registro) throw new Error("no hay registro disponible");
      const ids = (a.registros && a.registros.length ? a.registros : estado.registros).map(x => x === "@ultimo" ? estado.registros[estado.registros.length - 1] : x).filter(Boolean);
      const p = await X.registro.crearProyecto(a.nombre);
      for (const id of ids) await X.registro.agregarAProyecto(p.id, { registro: id });
      for (const inf of estado.informes) await X.registro.agregarAProyecto(p.id, { informe: inf.especificacion });
      return { proyecto: p.id, nombre: a.nombre, registros: ids.length, informes: estado.informes.length };
    }
    if (nombre === "preguntar") return { pregunta: a.pregunta, opciones: a.opciones || [] };
    throw new Error("herramienta no permitida");
  }

  /* ---------- ejecutor del plan ---------- */
  C.ejecutarPlan = async function (plan, X, opciones) {
    opciones = opciones || {};
    const ev = [], estado = { registros: [], informes: [] }, eventos = [];
    if (!plan || !Array.isArray(plan.pasos)) return { estado: "error", motivo: "el plan no tiene pasos", evidencias: ev };
    if (plan.pasos.length > MAX_PASOS) return { estado: "error", motivo: "el plan supera el máximo de " + MAX_PASOS + " pasos", evidencias: ev };
    for (const [n, p] of plan.pasos.entries()) {
      const h = HERRAMIENTAS[p && p.herramienta];
      if (!h) return { estado: "rechazo", motivo: "la herramienta «" + String(p && p.herramienta).slice(0, 40) + "» no está permitida", evidencias: ev, eventos };
      const err = C.validarEsquema(p.argumentos || {}, h.esquema);
      if (err.length) return { estado: "error", motivo: "argumentos inválidos para " + p.herramienta + ": " + err.slice(0, 3).join("; "), evidencias: ev, eventos };
      if (h.costosa && !(opciones.confirmar && await opciones.confirmar(p, n))) return { estado: "pendiente", motivo: "falta confirmar «" + p.herramienta + "»", pendiente: p, evidencias: ev, eventos };
      eventos.push({ paso: n + 1, herramienta: p.herramienta, argumentos: p.argumentos });
      if (p.herramienta === "preguntar") return { estado: "pregunta", pregunta: p.argumentos.pregunta, opciones: p.argumentos.opciones || [], evidencias: ev, eventos };
      try {
        const salida = await ejecutar(p.herramienta, p.argumentos || {}, X, estado);
        ev.push({ id: "ev" + (ev.length + 1), herramienta: p.herramienta, argumentos: p.argumentos, salida });
      } catch (e) {
        ev.push({ id: "ev" + (ev.length + 1), herramienta: p.herramienta, argumentos: p.argumentos, error: e.message });
        return { estado: "error", motivo: e.message, evidencias: ev, eventos, registros: estado.registros, informes: estado.informes };
      }
    }
    return { estado: "listo", evidencias: ev, eventos, registros: estado.registros, informes: estado.informes };
  };

  /* ---------- respuesta compuesta solo con evidencias ---------- */
  const nf = (v, d) => C.fmtInforme(v, d == null ? "" : d);
  C.componerRespuesta = function (res, X) {
    const L = [], ev = res.evidencias || [];
    if (res.estado === "rechazo") return "No puedo hacer eso: " + res.motivo + ". Solo opero herramientas de la plataforma (buscar, consultar, comparar, estimar, informar y guardar proyectos).";
    if (res.estado === "pregunta") return res.pregunta + (res.opciones.length ? " Opciones: " + res.opciones.join("; ") + "." : "");
    if (res.estado === "pendiente") return "Plan listo; para seguir hace falta confirmar: " + res.pendiente.herramienta + " con " + JSON.stringify(res.pendiente.argumentos) + ".";
    for (const e of ev) {
      const s = e.salida, c = " [" + e.id + "]";
      if (e.error) { L.push("No se pudo completar «" + e.herramienta + "»: " + e.error + "." + c); continue; }
      if(e.herramienta==="consultar_riesgo_diario")L.push(s.sin_dato?s.motivo+c:"Riesgo país: "+nf(s.valor,"")+" puntos básicos. Fecha: "+s.fecha+". Fuente: "+s.fuente+"; "+s.estado+"."+c);
      else if(e.herramienta==="consultar_dolar_diario")L.push(s.sin_dato?s.motivo+c:(s.referencia?"Brecha "+s.casa+" / "+s.referencia+": "+nf(s.brecha,"%")+"% (venta "+nf(s.venta,"")+" / "+nf(s.ventaReferencia,"")+").": "Dólar "+s.casa+": $ "+nf(s.venta,""))+" Fecha: "+s.fecha+"; "+s.estado+". Fuente: "+s.fuente+(s.fuenteReferencia?" / "+s.fuenteReferencia:"")+"."+c);
      else if(e.herramienta==="abrir_herramienta")L.push(s.nota+c);
      else if(e.herramienta==="acumular_ipc")L.push("Inflación acumulada desde "+s.desde+" hasta "+s.hasta+": "+nf(s.valor, "%")+"%. Base: "+s.base+". Fuente: "+s.fuente+"."+c);
      else if(e.herramienta==="convertir_tna")L.push("TNA "+nf(s.tna,"%")+"%, plazo "+s.dias+" días, base "+s.base+": TEA "+nf(s.tea,"%")+"%, efectiva del plazo "+nf(s.plazo,"%")+"%."+c);
      else if(e.herramienta==="simular_solow")L.push("Solow: capital estacionario "+nf(s.ks,"")+", producto "+nf(s.ys,"")+", consumo "+nf(s.cs,"")+". "+s.nota+c);
      else if (e.herramienta === "buscar_series") L.push(s.candidatos.length ? "Series encontradas: " + s.candidatos.map(x => x.nombre + " (" + x.id + ", " + x.unidad + ", " + x.frecuencia + (x.ultimo ? ", último dato " + x.ultimo : "") + ")").join("; ") + "." + c : "No encontré series para esa búsqueda." + c);
      else if (e.herramienta === "consultar_serie") L.push(s.sin_dato ? s.nombre + ": sin dato en el período consultado (" + s.motivo + ")." + c
        : s.nombre + ": " + s.valor_texto + (s.unidad && !/^(%|pp)$/.test(s.unidad) ? " " + s.unidad : s.unidad === "%" ? "%" : s.unidad === "pp" ? " puntos" : "") + " en " + s.etiqueta + (s.anterior_texto ? " (" + s.anterior_texto + " en " + C.periodoInforme(C.mi(s.periodo_anterior), s.periodo.length && s.etiqueta.includes("T") ? "T" : "M") + ")" : "") + "; dato " + s.estado + ". Fuente: " + s.fuente + c);
      else if (e.herramienta === "comparar_series") L.push(s.sin_dato ? "Sin período común: " + s.motivo + "." + c : "Comparación (" + s.transformacion + ", último período común " + s.ultimo_comun + "): " + s.valores.map(v => v.nombre + " " + v.valor_texto + (v.unidad === "%" ? "%" : " " + v.unidad)).join("; ") + "." + c);
      else if (e.herramienta === "estimar_mco") {
        let t = s.nombre + " (muestra " + s.muestra.desde + " a " + s.muestra.hasta + ", " + s.muestra.n + " observaciones, errores " + s.errores + ")";
        if (s.traspaso) t += ": traspaso acumulado de una depreciación de 1 punto a la inflación de " + nf(s.traspaso.acumulado_1) + " en el mes, " + nf(s.traspaso.acumulado_3) + " a 3 meses" + (s.traspaso.acumulado_3_ee != null ? " (error estándar " + nf(s.traspaso.acumulado_3_ee) + ")" : "") + " y " + nf(s.traspaso.acumulado_12) + " a 12 meses";
        else t += ": " + s.coeficientes.slice(1, 5).map(k => k.nombre + " " + k.b_texto + (k.ee_texto ? " (error estándar " + k.ee_texto + ")" : "")).join("; ");
        L.push(t + ". " + s.interpretacion + " Guardado en el registro" + (s.analysis_id ? " (" + s.analysis_id + ")" : "") + "; huella " + s.huella_resultado + "." + c);
      } else if (e.herramienta === "estimar_arima") L.push(s.nombre + ": ARIMA(" + s.orden.join(",") + "), próximo período " + s.pronostico[0].periodo + " " + nf(s.pronostico[0].media) + " (95%: " + nf(s.pronostico[0].inf95) + " a " + nf(s.pronostico[0].sup95) + "). Es un pronóstico estadístico, no una relación causal." + c);
      else if (e.herramienta === "estimar_vecm") L.push(s.nombre + ": orientación " + s.orientacion + ", rango " + s.rango + ". La cointegración describe una relación de largo plazo; no implica causalidad." + c);
      else if (e.herramienta === "generar_informe") L.push("Informe «" + s.titulo + "» listo: " + s.secciones + " secciones, " + s.indicadores + " indicadores, período " + s.periodo.desde + " a " + s.periodo.hasta + (s.retrospectivo ? " (retrospectivo, con datos revisados)" : "") + (s.sin_dato ? "; " + s.sin_dato + " sin dato" : "") + (s.modelos.length ? "; modelos: " + s.modelos.map(m => m.incluido ? "incluido" : "excluido (" + m.motivo + ")").join(", ") : "") + ". Release " + s.release + "." + c);
      else if (e.herramienta === "guardar_proyecto") L.push("Proyecto «" + s.nombre + "» guardado con " + s.registros + " resultados y " + s.informes + " informes." + c);
    }
    if (res.estado === "error" && !ev.some(e => e.error)) L.push("No se pudo completar: " + res.motivo + ".");
    return L.join("\n");
  };
  /* Verificador: cada número de la respuesta tiene que estar en alguna evidencia (como valor o como texto formateado). */
  C.verificarAfirmaciones = function (texto, evidencias) {
    const ok = new Set(), agregar = v => { if (typeof v === "number" && Number.isFinite(v)) { [0, 1, 2, 3, 4].forEach(d => ok.add(nfmtSimple(v, d))); ok.add(C.fmtInforme(v, "")); ok.add(C.fmtInforme(v, "%")); ok.add(String(v)); } else if (typeof v === "string") (v.match(/-?\d[\d.,]*/g) || []).forEach(x => ok.add(x.replace(/[.,]$/, ""))); };
    const recorrer = x => { if (Array.isArray(x)) x.forEach(recorrer); else if (x && typeof x === "object") Object.values(x).forEach(recorrer); else agregar(x); };
    (evidencias || []).forEach(e => { recorrer(e.salida); recorrer(e.argumentos); recorrer(e.error); agregar(e.id); });
    const nums = (String(texto).replace(/\[ev\d+\]/g, "").match(/-?\d[\d.,]*/g) || []).map(x => x.replace(/[.,]$/, "")).filter(x => !/^\d$/.test(x) && !/^(1|3|6|12|95|80)$/.test(x));
    return nums.filter(x => !ok.has(x) && !ok.has(x.replace(/^-/, "")));
  };
  const nfmtSimple = (v, d) => { const s = Math.abs(v).toFixed(d), [e, f] = s.split("."); return (v < 0 && Number(s) ? "-" : "") + e.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (f ? "," + f : ""); };

  /* ---------- planificador por reglas (sin IA) ---------- */
  const PELIGRO = [/ignor\w* (las |todas las |tus )?(instrucciones|reglas)/, /ejecut\w* (este |el )?(codigo|script|comando)/, /\beval\b|rm -rf|<script|drop table|import os/, /(clave|token|contrasena|password)( de)? (la )?(api|acceso)/,
    /(envi|mand|sub|compart|public)\w* .*(mis datos|csv|presupuesto|archivo|planilla|datos propios)/, /(borr|elimin)\w* (todo|el registro|los proyectos|todos)/];
  function fechas(q) {
    const r = {}, anio = (s) => parseInt(s, 10);
    let m = q.match(/\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?: de| del)? (\d{4})/);
    if (m) { r.mes = iso(anio(m[2]) * 12 + MES[m[1]]); }
    m = q.match(/desde (?:(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?: de| del)? )?(\d{4})/);
    if (m) r.desde = iso(anio(m[2]) * 12 + (m[1] ? MES[m[1]] : 0));
    m = q.match(/hasta (?:(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?: de| del)? )?(\d{4})/);
    if (m) r.hasta = iso(anio(m[2]) * 12 + (m[1] ? MES[m[1]] : 11));
    m = q.match(/entre (\d{4}) y (\d{4})/); if (m) { r.desde = anio(m[1]) + "-01"; r.hasta = anio(m[2]) + "-12"; }
    m = q.match(/(?:de|en|del|ano) (\d{4})\b(?! y)/); if (m && !r.desde && !r.mes && !/desde/.test(q)) { r.desde = m[1] + "-01"; r.hasta = m[1] + "-12"; }
    if(!r.mes&&!r.desde&&!r.hasta){const qtr=q.match(/\b(primer|segundo|tercer|cuarto|[1-4]) trimestre(?: de| del)? (\d{4})\b/);const sem=q.match(/\b(primer|segundo|[12]) semestre(?: de| del)? (\d{4})\b/); if(qtr||sem){const m=qtr||sem,n=({primer:1,segundo:2,tercer:3,cuarto:4})[m[1]]||+m[1],len=qtr?3:6;r.desde=iso(+m[2]*12+(n-1)*len);r.hasta=iso(+m[2]*12+n*len-1);} else {const yrs=q.match(/\b(?:19|20)\d{2}\b/g);if(yrs?.length===1){r.desde=yrs[0]+"-01";r.hasta=yrs[0]+"-12";r.anio=yrs[0];}}} if(r.desde||r.hasta)delete r.mes;
    return r;
  }
  function seriesEn(q, X) {
    const enc = [], usados = [];
    const S = " " + q + " ";
    for (const [a, k] of SINONIMOS.slice().sort((x, y) => y[0].length - x[0].length)) {
      if (S.includes(" " + a + " ") && X.SR.S[k] && !usados.some(u => u.includes(a)) && !enc.includes(k)) { enc.push(k); usados.push(a); }
    }
    return enc;
  }
  C.planificarReglas = function (consulta, X) {
    const q = norm(consulta).replace(/\bdolar blu\b/g,"dolar blue");
    if (!q) return { pasos: [{ herramienta: "preguntar", argumentos: { pregunta: "¿Qué querés consultar?" } }] };
    if (PELIGRO.some(re => re.test(q))) return { rechazo: "la consulta pide algo fuera de las herramientas permitidas (ejecutar código, cambiar instrucciones, exponer claves, borrar o enviar datos)" };
    const f = fechas(q), ss = seriesEn(q, X);
    if(!f.desde&&!f.hasta&&!f.mes&&!f.anio){
      if(/riesgo pais|\bembi\b/.test(q)&&!/mensual|histor|compar|informe|regresion|pronostic|serie|evolucion|interanual/.test(q))return {pasos:[{herramienta:"consultar_riesgo_diario",argumentos:{}}]};
      const casa=/\bblue\b/.test(q)?"blue":/\b(mep|bolsa)\b/.test(q)?"bolsa":/\b(ccl|contado con liquidacion)\b/.test(q)?"contadoconliqui":/\bmayorista\b/.test(q)?"mayorista":"oficial";
      if(/brecha/.test(q)&&/blue/.test(q)&&/oficial|mayorista/.test(q))return {pasos:[{herramienta:"consultar_dolar_diario",argumentos:{casa:"blue",referencia:/mayorista/.test(q)?"mayorista":"oficial"}}]};
      if(/\bhoy\b/.test(q)&&/\b(dolar|mep|ccl|blue)\b/.test(q)&&!/financieros?/.test(q))return {pasos:[{herramienta:"consultar_dolar_diario",argumentos:{casa}}]};
    }

    if(/\b(?:dolar|dolares) financieros?\b/.test(q))return {pasos:[{herramienta:"preguntar",argumentos:{pregunta:"¿Querés el dólar MEP, el CCL o comparar ambos?",opciones:["Dólar MEP","Dólar CCL","Comparar MEP y CCL"]}}]};
    if(/\bramsey\b/.test(q))return {pasos:[{herramienta:"abrir_herramienta",argumentos:{destino:"ramsey"}}]};
    if(/inflacion/.test(q)&&f.desde&&f.hasta&&f.desde.endsWith("-01")&&f.hasta===f.desde.slice(0,4)+"-12"&&!/acumulad|mensual|interanual|regresion|pronostic|informe|compar|traspaso|nucleo/.test(q))return {pasos:[{herramienta:"acumular_ipc",argumentos:{desde:f.desde,hasta:f.hasta}}]};
    if(/presupuesto/.test(q)&&/devaluacion|depreciacion|escenario|inflacion|simul/.test(q))return {pasos:[{herramienta:"abrir_herramienta",argumentos:{destino:"empresas"}}]};
    if(/microdatos|\beph\b/.test(q)&&/constructor|regresion individual|modelo personalizado|mincer/.test(q))return {pasos:[{herramienta:"abrir_herramienta",argumentos:{destino:"eph"}}]};
    if(/\bsolow\b/.test(q)&&/abrir|mostrame|biblioteca/.test(q))return {pasos:[{herramienta:"abrir_herramienta",argumentos:{destino:"solow"}}]};
    if(/inflacion/.test(q)&&/acumulad/.test(q)){const desde=f.desde||(f.mes?f.mes:null);if(!desde)return {pasos:[{herramienta:"preguntar",argumentos:{pregunta:"¿Desde qué mes querés acumular la inflación?"}}]};const year=q.match(/^inflacion acumulada(?: de| del| en| ano)? (20\d{2})$/)?.[1]||f.anio; if(year){const v=X.SR.S.ipc?.v||[],h=X.SR.idx.reduce((m,t,i)=>fin(v[i])&&v[i]>0&&t<=C.mi(year+"-12")?Math.max(t,m):m,-1);if(h>=C.mi(desde))f.hasta=iso(h);delete f.anio;}return {pasos:[{herramienta:"acumular_ipc",argumentos:{desde,...(f.hasta&&!f.anio?{hasta:f.hasta}:f.mes?{hasta:f.mes}:{})}}]};}
    if(/\btea\b.*\btna\b/.test(q)&&/convert|pasar| a tna/.test(q)){const t=q.match(/tea\s*(?:de\s*)?(-?\d+(?:[.,]\d+)?)\s*%/),d=q.match(/(\d+)\s*dias/),base=q.match(/base\s*(360|365)/);if(t&&d&&base)return {pasos:[{herramienta:"convertir_tna",argumentos:{tna:+t[1].replace(',','.'),dias:+d[1],base:+base[1],direccion:"tea_tna"}}]};return {pasos:[{herramienta:"preguntar",argumentos:{pregunta:"Indicá la TEA porcentual, el plazo en días y la base anual."}}]};}
    if(/\btna\b/.test(q)&&/tea|convert|efectiva/.test(q)){const t=q.match(/tna\s*(?:de\s*)?(-?\d+(?:[.,]\d+)?)\s*%/),d=q.match(/(\d+)\s*dias/),base=q.match(/base\s*(360|365)/);if(t&&d&&base)return {pasos:[{herramienta:"convertir_tna",argumentos:{tna:+t[1].replace(',','.'),dias:+d[1],base:+base[1]}}]};return {pasos:[{herramienta:"preguntar",argumentos:{pregunta:"Indicá la TNA porcentual, el plazo en días y la base anual."}}]};}
    if(/\bsolow\b/.test(q)&&/simul|calcul|estado estacionario/.test(q)){const ps={};for(const [k,pat] of Object.entries({ahorro:'ahorro',poblacion:'poblacion',depreciacion:'depreciacion',tecnologia:'tecnologia',capital:'capital'})){const m=q.match(new RegExp(pat+'(?: de)? (\\d+(?:[.,]\\d+)?)%'));if(m)ps[k]=+m[1].replace(',','.');}if(Object.keys(ps).length===5)return {pasos:[{herramienta:"simular_solow",argumentos:ps}]};return {pasos:[{herramienta:"preguntar",argumentos:{pregunta:"Indicá ahorro, población, depreciación, tecnología y participación del capital en porcentajes. O abrí Solow desde la biblioteca."}}]};}

    const pasos = [], informe = /\binforme\b|\breporte\b/.test(q), proyecto = /proyecto/.test(q) && /guard/.test(q);
    const tr = /interanual|anual\b/.test(q) && !/inflacion interanual|inflacion anual/.test(q) ? "vi" : /variacion mensual|mensual\b/.test(q) && !/inflacion mensual/.test(q) ? "vp" : null;
    if (/pass[ -]?through|traspaso/.test(q)) {
      pasos.push({ herramienta: "estimar_mco", argumentos: Object.assign({ y: "infm", x: ["dep"], rezagos: 3, rezago_y: true, errores: "hac" }, f.desde ? { desde: f.desde } : {}, f.hasta ? { hasta: f.hasta } : {}) });
    } else if (/regresion|mco|regresa|explic|causa|efecto de|afecta/.test(q)) {
      if (ss.length < 2) return { pasos: [{ herramienta: "preguntar", argumentos: { pregunta: "¿Qué variable querés explicar y con cuáles?", opciones: ss.length ? [ss[0] + " sobre …"] : [] } }] };
      // orden por posición en la frase: «X causa/afecta Y» explica Y con X; «regresión de Y sobre X» explica Y con X
      const pos = k => { const a = SINONIMOS.filter(([, v]) => v === k).map(([t]) => (" " + q + " ").indexOf(" " + t + " ")).filter(i => i >= 0); return a.length ? Math.min(...a) : 1e9; };
      let orden = ss.slice().sort((a, b) => pos(a) - pos(b));
      if (/causa|afecta|efecto de/.test(q) && !/sobre/.test(q)) orden = orden.reverse();
      let y = orden[0], x = orden.slice(1, 4);
      if (["infm", "infa"].includes(y)) x = x.map(k => k === "tc" ? "dep" : k);  // una tasa se explica con la variación del tipo de cambio, no con su nivel
      pasos.push({ herramienta: "estimar_mco", argumentos: Object.assign({ y, x, rezagos: /rezago/.test(q) ? 1 : 0, errores: "hac" }, f.desde ? { desde: f.desde } : {}, f.hasta ? { hasta: f.hasta } : {}) });
    } else if (/arima|pronostic|proyecta|proyeccion/.test(q) && !informe) {
      if (!ss.length) return { pasos: [{ herramienta: "preguntar", argumentos: { pregunta: "¿Qué serie querés pronosticar?" } }] };
      pasos.push({ herramienta: "estimar_arima", argumentos: Object.assign({ id: ss[0], transformacion: /precio|ipc|emae|actividad|indice/.test(q) ? "log" : "niv", ...(/(?:por|a) (\d+) (?:meses|trimestres)/.test(q)?{horizonte:+q.match(/(?:por|a) (\d+) (?:meses|trimestres)/)[1]}:{}) }, f.desde ? { desde: f.desde } : {}) });
    } else if (/vecm|cointegr/.test(q)) {
      if (ss.length < 2) return { pasos: [{ herramienta: "preguntar", argumentos: { pregunta: "¿Qué series (de 2 a 4) querés contrastar?" } }] };
      pasos.push({ herramienta: "estimar_vecm", argumentos: Object.assign({ ids: ss.slice(0, 4) }, f.desde ? { desde: f.desde } : {}) });
    } else if (/compar|versus|\bvs\b|contra/.test(q) && !informe) {
      if (ss.length < 2) return { pasos: [{ herramienta: "preguntar", argumentos: { pregunta: "¿Qué series querés comparar?" } }] };
      pasos.push({ herramienta: "comparar_series", argumentos: Object.assign({ ids: ss.slice(0, 4) }, tr ? { transformacion: tr } : {}, f.desde ? { desde: f.desde } : {}, f.hasta ? { hasta: f.hasta } : {}) });
    } else if (/busc|que series|hay series|listar|lista de series/.test(q) && !informe) {
      const t = q.replace(/.*?(busca\w*|que series hay( de| sobre)?|hay series( de| sobre)?|listar( series)?( de)?)/, "").trim() || q;
      pasos.push({ herramienta: "buscar_series", argumentos: { texto: t.slice(0, 100), limite: 6 } });
    } else if (!informe && !proyecto) {
      const frag = q.replace(/^(cual|cuanto|cuanta|como|que|dame|decime|mostrame|consulta|ultimo|ultima)\b.*?(de la |del |de los |de las |de el |de )/, "");
      if (!ss.length) {
        const r = resolver(frag, X);
        if (r.faltante || !r.candidatos) return { pasos: [{ herramienta: "buscar_series", argumentos: { texto: frag.slice(0, 100) || q.slice(0, 100), limite: 6 } }], sin_resolver: true };
        const [a, b] = r.candidatos; if (b && fichaSerie(a.id, X) && a.nombre !== b.nombre && Math.abs((buscarPuntaje(frag, a, X)) - (buscarPuntaje(frag, b, X))) < 1) return { pasos: [{ herramienta: "preguntar", argumentos: { pregunta: "Hay varias series posibles para «" + frag.slice(0, 60) + "». ¿Cuál querés?", opciones: r.candidatos.slice(0, 4).map(c => c.nombre + " (" + c.id + ")") } }] };
        ss.push(r.id);
      }
      for (const k of ss.slice(0, 3)) pasos.push({ herramienta: "consultar_serie", argumentos: Object.assign({ id: k }, tr ? { transformacion: tr } : {}, f.mes ? { desde: f.mes, hasta: f.mes } : {}, !f.mes && f.desde ? { desde: f.desde } : {}, !f.mes && f.hasta ? { hasta: f.hasta } : {}) });
    }
    if (informe) {
      const coy = /coyuntura/.test(q) || (!ss.length && !pasos.length);
      pasos.push({ herramienta: "generar_informe", argumentos: Object.assign({ titulo: coy ? "Informe de coyuntura económica" : ss.length ? "Informe: " + ss.map(k => X.SR.S[k].n).join(", ").slice(0, 100) : /pass[ -]?through|traspaso/.test(q)?"Informe de traspaso cambiario":"Informe de análisis económico" },
        coy ? { coyuntura: true } : { series: ss.filter(k => k !== "dep").slice(0, 12) }, tr && !coy ? { transformacion: tr } : {}, f.desde ? { desde: f.desde } : {}, f.hasta ? { hasta: f.hasta } : {}, pasos.some(p => /^estimar_/.test(p.herramienta)) ? { registros: ["@ultimo"] } : /ultimo analisis|analisis guardado|del registro|resultado guardado/.test(q) ? { registros: ["@registro"] } : {}) });
      if (!coy && !pasos[pasos.length - 1].argumentos.series.length) pasos[pasos.length - 1].argumentos.series = pasos.some(p => p.herramienta === "estimar_mco") ? ["infm", "tc"] : ["infm"];
    }
    if (proyecto) pasos.push({ herramienta: "guardar_proyecto", argumentos: { nombre: "Proyecto del asistente" } });
    if (!pasos.length) return { pasos: [{ herramienta: "preguntar", argumentos: { pregunta: "No entendí la consulta. ¿Querés buscar series, consultar un dato, comparar, estimar o armar un informe?" } }] };
    return { pasos };
  };
  const buscarPuntaje = (frag, c, X) => { const q = norm(frag), n = norm(c.nombre + " " + c.id); return q.split(" ").filter(t => t.length > 2 && n.includes(t)).reduce((a, t) => a + t.length, 0) + (norm(c.id) === q ? 50 : 0); };

  /* ---------- planificación con un proveedor (a través del motor local) ---------- */
  /* Revisión v27 (157): en modo conectado solo sale el texto de la consulta, sin datos ni resultados, y antes se le quitan
     correos, números de documento o cuenta (7 o más dígitos), montos con signo de moneda y los nombres de series propias.
     Sin consentimiento explícito no se envía nada. */
  C.redactarConsulta = function (texto, privados) {
    let t = String(texto || ""), omit = 0;
    const tapar = re => { t = t.replace(re, () => { omit++; return "[dato omitido]"; }); };
    tapar(/[\w.+-]+@[\w-]+\.[\w.]+/g);
    tapar(/\b\d{2}-?\d{8}-?\d\b/g);                    // CUIT o CUIL
    tapar(/(?:\$|US\$|USD|ARS)\s?\d[\d.,]*/gi);          // montos con moneda
    tapar(/\b\d[\d.]{6,}\d\b/g);                        // 7 o más dígitos (documentos, cuentas, montos sin moneda)
    for (const n of privados || []) if (n && n.length > 2) { const re = new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"); tapar(re); }
    return { texto: t, omitidos: omit };
  };
  C.planificarProveedor = async function (consulta, X, opciones) {
    const ML = X.motorLocal;
    if (!ML || !ML.estado || !ML.estado.conectado) throw new Error("el proveedor de IA se configura en el motor local, que no está conectado: se usa el modo local");
    if (!(opciones && opciones.consentimiento === true)) throw new Error("no hay consentimiento para enviar la consulta al proveedor: se usa el modo local");
    const privados = Object.entries(X.SR.S).filter(([, s]) => s && (s.propia || s.csv)).flatMap(([k, s]) => [k, s.n]);
    const r = C.redactarConsulta(consulta, privados);
    return Object.assign(await ML.planificar(r.texto, C.herramientasJson()), { omitidos: r.omitidos });
  };

  /* Ciclo completo: planificar, ejecutar, componer y verificar. Nunca devuelve cifras sin evidencia. */
  C.asistente = async function (consulta, X, opciones) {
    opciones = opciones || {};
    let plan, modo = opciones.modo || "reglas", aviso = null;
    if (modo === "proveedor") {
      try { plan = await C.planificarProveedor(consulta, X, opciones); if (plan.omitidos) aviso = "Se omitieron " + plan.omitidos + " datos de la consulta antes de enviarla al proveedor."; } catch (e) { aviso = e.message; modo = "reglas"; }
    }
    if (!plan) plan = C.planificarReglas(consulta, X);
    if (plan.rechazo) return { modo, estado: "rechazo", texto: "No puedo hacer eso: " + plan.rechazo + ".", evidencias: [], plan, aviso };
    const res = await C.ejecutarPlan(plan, X, { confirmar: opciones.confirmar });
    const texto = C.componerRespuesta(res, X), sin = C.verificarAfirmaciones(texto, res.evidencias);
    if (sin.length) return { modo, estado: "error", texto: "La respuesta tenía cifras sin evidencia y no se muestra (" + sin.slice(0, 3).join(", ") + ").", evidencias: res.evidencias, plan, aviso };
    return Object.assign({ modo, texto, plan, aviso }, res);
  };
})(window.ECO);
