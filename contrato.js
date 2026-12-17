/* Contratos de resultados (revisión 11, puntos 113 a 115). Mismas reglas que motor/contrato.py, con el mismo esquema
   (window.ECO_ESQUEMAS, generado de motor/esquemas.json): serialización canónica de todo el resultado, esquema estricto con la
   ruta de cada error y reglas de coherencia. Las pruebas comparan las dos implementaciones con vectores y mutaciones comunes.
   Una huella que coincide prueba que el contenido no cambió desde que se calculó; no autentica a quien lo calculó. */
(function (C) {
  "use strict";
  const ESQ = () => window.ECO_ESQUEMAS;
  const TOL = 1e-9;
  const esNum = v => typeof v === "number";
  const fin = v => esNum(v) && Number.isFinite(v);
  const bits = v => { const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, v === 0 ? 0 : v); let h = ""; for (let i = 0; i < 8; i++) h += b.getUint8(i).toString(16).padStart(2, "0"); return h; };
  const bytesUtf8 = s => new TextEncoder().encode(s).length;
  const cmpCP = (a, b) => { const A = Array.from(a), B = Array.from(b); for (let i = 0; i < Math.min(A.length, B.length); i++) { const x = A[i].codePointAt(0), y = B[i].codePointAt(0); if (x !== y) return x - y; } return A.length - B.length; };
  const esObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const tiene = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  C.canon = function canon(v) {
    if (v === null) return "n";
    if (v === true) return "t";
    if (v === false) return "f";
    if (esNum(v)) { if (!Number.isFinite(v)) throw new Error("número no finito en un resultado"); return "d" + bits(v); }
    if (typeof v === "string") return "s" + bytesUtf8(v) + ":" + v;
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    if (esObj(v)) return "{" + Object.keys(v).sort(cmpCP).map(k => canon(k) + ":" + canon(v[k])).join(",") + "}";
    throw new Error("tipo no serializable: " + typeof v);
  };
  C.textoCanonico = function (res, tipo) {
    const ex = new Set(ESQ().excluidos_huella[tipo]), o = {};
    Object.keys(res).forEach(k => { if (!ex.has(k)) o[k] = res[k]; });
    return ESQ().contratos[tipo] + "|" + C.canon(o);
  };
  C.huellaContrato = async function (res, tipo) {
    if (!(window.crypto && crypto.subtle)) throw new Error("este navegador no permite calcular huellas en esta página");
    const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(C.textoCanonico(res, tipo)));
    return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
  };

  /* ---------- esquema ---------- */
  const ruta = (r, k) => typeof k === "number" ? `${r}[${k}]` : (r ? `${r}.${k}` : String(k));
  const fmt = v => String(v);
  function vesq(v, n, r, err) {
    const t = n.t, R = r || "resultado";
    if (t === "ref") return (v === null || v === undefined) && n.nulo ? err : vesq(v, ESQ().defs[n.r], r, err);
    if (t === "o") {
      let mejor = null;
      for (const a of n.alt) { const e = vesq(v, a, r, []); if (!e.length) return err; if (mejor === null || e.length < mejor.length) mejor = e; }
      mejor.forEach(x => err.push(x)); return err;
    }
    if (v === null || v === undefined) { if (!n.nulo && t !== "cualq") err.push(`${R}: falta el valor (null)`); return err; }
    if (t === "cualq") return err;
    if (t === "num" || t === "ent") {
      if (!fin(v)) { err.push(`${R}: tiene que ser un número finito`); return err; }
      if (t === "ent" && !Number.isInteger(v)) { err.push(`${R}: tiene que ser un entero`); return err; }
      if ("min" in n && v < n.min) err.push(`${R}: menor que el mínimo ${fmt(n.min)}`);
      if ("max" in n && v > n.max) err.push(`${R}: mayor que el máximo ${fmt(n.max)}`);
      if ("enum" in n && !n.enum.includes(v)) err.push(`${R}: valor no admitido`);
      return err;
    }
    if (t === "str") {
      if (typeof v !== "string") { err.push(`${R}: tiene que ser texto`); return err; }
      if ("enum" in n && !n.enum.includes(v)) err.push(`${R}: valor no admitido (${Array.from(v).slice(0, 40).join("")})`);
      if ("re" in n && !new RegExp("^(?:" + n.re + ")$").test(v)) err.push(`${R}: formato inválido`);
      if (v.length < (n.min || 0)) err.push(`${R}: texto vacío`);
      if ("max" in n && v.length > n.max) err.push(`${R}: texto demasiado largo (máximo ${n.max} caracteres)`);
      return err;
    }
    if (t === "bool") { if (typeof v !== "boolean") err.push(`${R}: tiene que ser verdadero o falso`); return err; }
    if (t === "lista") {
      if (!Array.isArray(v)) { err.push(`${R}: tiene que ser una lista`); return err; }
      if (v.length < (n.min || 0)) err.push(`${R}: tiene ${v.length} elementos (mínimo ${n.min})`);
      if ("max" in n && v.length > n.max) err.push(`${R}: tiene ${v.length} elementos (máximo ${n.max})`);
      v.forEach((x, i) => vesq(x, n.i, ruta(r, i), err)); return err;
    }
    if (t === "tupla") {
      if (!Array.isArray(v) || v.length !== n.i.length) { err.push(`${R}: tiene que ser una lista de ${n.i.length} elementos`); return err; }
      v.forEach((x, i) => vesq(x, n.i[i], ruta(r, i), err)); return err;
    }
    if (t === "obj") {
      if (!esObj(v)) { err.push(`${R}: tiene que ser un objeto`); return err; }
      const opc = new Set(n.opc || []);
      Object.keys(n.c).forEach(k => { if (tiene(v, k)) vesq(v[k], n.c[k], ruta(r, k), err); else if (!opc.has(k)) err.push(`${ruta(r, k)}: falta el campo obligatorio`); });
      Object.keys(v).forEach(k => { if (!tiene(n.c, k)) { if (n.libre) vesq(v[k], n.libre, ruta(r, k), err); else err.push(`${ruta(r, k)}: campo no previsto en el contrato`); } });
      return err;
    }
    if (t === "segun") {
      if (!esObj(v) || !tiene(n.casos, v[n.campo])) { err.push(`${ruta(r, n.campo)}: estado desconocido`); return err; }
      return vesq(v, n.casos[v[n.campo]], r, err);
    }
    throw new Error("nodo de esquema desconocido: " + t);
  }
  C.validarEsquema = (v, nodo) => vesq(v, nodo, "", []);

  /* ---------- coherencia ---------- */
  const per = t => { let m = /^([0-9]{4})-([0-9]{2})$/.exec(t); if (m) return ["M", +m[1] * 12 + +m[2] - 1]; m = /^([0-9]{4})Q([1-4])$/.exec(t); return m ? ["T", +m[1] * 4 + +m[2] - 1] : null; };
  const igualP = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  function consecutivos(ps, r, err, despues) {
    const pp = ps.map(per); if (pp.some(p => !p)) return;
    for (let i = 0; i < pp.length - 1; i++) if (!igualP(pp[i + 1], [pp[i][0], pp[i][1] + 1])) { err.push(`${r}: los períodos no son consecutivos o están repetidos`); break; }
    const d = despues ? per(despues) : null;
    if (d && pp.length && !igualP(pp[0], [d[0], d[1] + 1])) err.push(`${r}[0]: el pronóstico no empieza en el período siguiente al último dato (${despues})`);
  }
  const cerca = (a, b) => Math.abs(a - b) <= TOL * Math.max(1, Math.abs(a), Math.abs(b));
  const suma = a => a.reduce((s, x) => s + x, 0);

  function coherenciaArima(r) {
    const err = [], M = r.muestra, P = r.pronostico, S = r.seleccion.modelo;
    if (M.faltantes !== M.periodos_calendario - M.n) err.push("muestra.faltantes: no es la diferencia entre períodos del calendario y observaciones");
    const H = P.periodos.length;
    for (const c of ["media", "inf80", "sup80", "inf95", "sup95"]) if (P[c].length !== H) err.push(`pronostico.${c}: tiene ${P[c].length} valores y hay ${H} períodos`);
    consecutivos(P.periodos, "pronostico.periodos", err, M.hasta);
    if ((per(P.periodos[0]) || [""])[0] !== r.frecuencia) err.push("pronostico.periodos: la frecuencia no coincide con la de la serie");
    const hz = (r.especificacion || {}).horizonte;
    if (hz !== undefined && hz !== null && hz !== H) err.push(`especificacion.horizonte: declara ${hz} y el pronóstico tiene ${H} períodos`);
    if (!err.length) for (let i = 0; i < H; i++) if (!(P.inf95[i] <= P.inf80[i] && P.inf80[i] <= P.media[i] && P.media[i] <= P.sup80[i] && P.sup80[i] <= P.sup95[i])) { err.push(`pronostico[${i}]: intervalos no anidados (se exige L95 ≤ L80 ≤ pronóstico ≤ U80 ≤ U95)`); break; }
    const Hh = r.historia;
    if (Hh.periodos.length !== Hh.valores.length) err.push("historia: períodos y valores tienen distinto largo");
    else { consecutivos(Hh.periodos, "historia.periodos", err); if (Hh.periodos.length && Hh.periodos[Hh.periodos.length - 1] !== M.hasta) err.push("historia.periodos: no termina en el último dato de la muestra"); }
    const [p, , q] = S.orden, [P_, , Q_] = (S.estacional || [0, 0, 0, 0]).slice(0, 3), nombres = r.modelo.parametros.map(z => z.nombre);
    const cuenta = rx => nombres.filter(n => rx.test(n)).length;
    if (cuenta(/^ar\.L[0-9]+$/) !== p || cuenta(/^ma\.L[0-9]+$/) !== q || cuenta(/^ar\.S\.L[0-9]+$/) !== P_ || cuenta(/^ma\.S\.L[0-9]+$/) !== Q_) err.push(`modelo.parametros: no corresponden al orden declarado (p=${p}, q=${q}, P=${P_}, Q=${Q_})`);
    if (new Set(nombres).size !== nombres.length) err.push("modelo.parametros: hay nombres repetidos");
    for (const c of ["aic", "bic"]) if (S[c] === null || S[c] === undefined || !cerca(S[c], r.modelo[c])) err.push(`modelo.${c}: no coincide con el del modelo seleccionado`);
    if (r.modelo.convergio !== true || S.convergio !== true) err.push("modelo.convergio: el modelo publicado tiene que haber convergido");
    const gl = p + q + P_ + Q_;
    r.diagnostico.ljung_box.forEach((z, i) => {
      if (z.model_df !== gl) err.push(`diagnostico.ljung_box[${i}].model_df: no es p + q + P + Q (${gl})`);
      if (z.estado === "calculado" && z.gl !== z.rezagos - z.model_df) err.push(`diagnostico.ljung_box[${i}].gl: no es rezagos − (p + q + P + Q)`);
    });
    const ev = r.evaluacion, hs = ev.horizontes;
    if (ev.columnas_registros.join("|") !== "origen|objetivo|h|estado|real|modelo|ingenuo|estacional") err.push("evaluacion.columnas_registros: columnas inesperadas");
    const log = ev.escala === "logaritmo";
    if (log !== (r.transformacion === "log")) err.push("evaluacion.escala: no coincide con la transformación");
    for (const tipo of ["expansiva", "movil"]) {
      const E = ev[tipo], base = "evaluacion." + tipo;
      if (E.horizontes.map(h => h.h).join(",") !== hs.join(",")) { err.push(`${base}.horizontes: no coinciden con evaluacion.horizontes`); continue; }
      const regs = E.registros;
      if (regs.some(g => !hs.includes(g[2]))) err.push(`${base}.registros: hay horizontes no declarados`);
      const orig = new Set(regs.map(g => g[0]));
      if (orig.size > E.origenes) err.push(`${base}.origenes: hay más orígenes en los registros (${orig.size}) que los declarados`);
      if (new Set(regs.filter(g => g[3] === "fallo de ajuste").map(g => g[0])).size !== E.fallos_de_ajuste) err.push(`${base}.fallos_de_ajuste: no coincide con los registros`);
      E.horizontes.forEach((f, i) => {
        const R = regs.filter(g => g[2] === f.h), rb = `${base}.horizontes[${i}]`;
        if (f.registros !== R.length) err.push(`${rb}.registros: declara ${f.registros} y hay ${R.length}`);
        for (const e of ["ok", "fallo de ajuste", "objetivo faltante"]) if (f.por_estado[e] !== R.filter(g => g[3] === e).length) err.push(`${rb}.por_estado.${e}: no coincide con los registros`);
        for (const [j, ref] of [[6, "ingenuo"], [7, "estacional"]]) {
          const c = f.comparaciones[ref], cb = `${rb}.comparaciones.${ref}`;
          const V = R.filter(g => g[3] === "ok" && fin(g[4]) && fin(g[5]) && fin(g[j]));
          if (c.n !== V.length) { err.push(`${cb}.n: declara ${c.n} y los registros dan ${V.length}`); continue; }
          if (c.sin_referencia !== R.filter(g => g[3] === "ok" && !fin(g[j])).length) err.push(`${cb}.sin_referencia: no coincide con los registros`);
          if (c.dm.n !== V.length) err.push(`${cb}.dm.n: no coincide con la muestra común`);
          if (!V.length) continue;
          const em = V.map(g => g[4] - g[5]), er = V.map(g => g[4] - g[j]), n = V.length;
          const calc = { rmse_modelo: Math.sqrt(suma(em.map(x => x * x)) / n), rmse_referencia: Math.sqrt(suma(er.map(x => x * x)) / n), mae_modelo: suma(em.map(Math.abs)) / n, mae_referencia: suma(er.map(Math.abs)) / n };
          if (log) {
            const en = V.map(g => Math.exp(g[4]) - Math.exp(g[5])), rn = V.map(g => Math.exp(g[4]) - Math.exp(g[j]));
            calc.rmse_modelo_nivel = Math.sqrt(suma(en.map(x => x * x)) / n); calc.rmse_referencia_nivel = Math.sqrt(suma(rn.map(x => x * x)) / n);
          } else if (tiene(c, "rmse_modelo_nivel") || tiene(c, "rmse_referencia_nivel")) err.push(`${cb}: métricas en nivel en un modelo sin logaritmo`);
          for (const k of Object.keys(calc)) { if (!tiene(c, k)) err.push(`${cb}.${k}: falta la métrica`); else if (!cerca(c[k], calc[k])) err.push(`${cb}.${k}: no coincide con la que se calcula de los registros`); }
          if (c.desde !== V[0][1] || c.hasta !== V[V.length - 1][1]) err.push(`${cb}.desde/hasta: no coinciden con la muestra común`);
        }
      });
    }
    return err;
  }

  function coherenciaVecm(r) {
    const err = [], K = r.variables.length, ser = r.variables.map(v => v.serie), setEq = (a, b) => a.length === b.length && a.every(x => b.includes(x));
    if (new Set(ser).size !== K) err.push("variables: hay series repetidas");
    if (!setEq(Object.keys(r.integracion), ser)) err.push("integracion: no cubre exactamente las variables");
    if (!setEq(Object.keys(r.deriva_t), ser)) err.push("deriva_t: no cubre exactamente las variables");
    const M = r.muestra, Rg = r.rango;
    if (M.con_dato_en_todas < M.n) err.push("muestra.n: el tramo continuo no puede superar a los períodos con dato en todas las variables");
    if (Rg.tabla.map(f => f.r0).join(",") !== Array.from({ length: K }, (_, i) => i).join(",")) err.push(`rango.tabla: tiene que tener una fila por r0 = 0 a ${K - 1}`);
    for (const c of ["traza_5", "max_autovalor_5", "elegido"]) if (!(Rg[c] >= 0 && Rg[c] <= K)) err.push(`rango.${c}: fuera de 0 a ${K}`);
    const o = r.orientacion, mod = tiene(r, "modelo") ? r.modelo : null;
    if (o.vecm !== (mod !== null)) err.push("orientacion.vecm: no coincide con la presencia del modelo estimado");
    if (o.vecm && !(Rg.elegido > 0 && Rg.elegido < K)) err.push("rango.elegido: un VECM exige 0 < r < K");
    const est = ["diagnostico", "pronostico", "impulso_respuesta"];
    if (mod === null) { est.forEach(c => { if (tiene(r, c)) err.push(`${c}: un resultado sin modelo estimado no puede traer estimaciones`); }); return err; }
    est.forEach(c => { if (!tiene(r, c)) err.push(`${c}: falta en un resultado con modelo estimado`); });
    if (err.length) return err;
    const rk = Rg.elegido, p = r.rezagos.k_ar_diff;
    const dims = (nom, f, c) => { const A = mod[nom]; if (A.length !== f || A.some(x => x.length !== c)) err.push(`modelo.${nom}: dimensión ${A.length}×${A.length ? A[0].length : 0}, se espera ${f}×${c}`); };
    ["alpha", "alpha_ee", "beta", "beta_ee"].forEach(c => dims(c, K, rk)); dims("gamma", K, K * p);
    if (mod.relacion.length !== rk) err.push("modelo.relacion: una relación por vector de cointegración");
    const ndet = { n: 0, co: K, lo: 2 * K }[r.deterministico_clave];
    if (mod.constante !== null && mod.constante.length !== ndet) err.push(`modelo.constante: ${mod.constante.length} coeficientes, se esperan ${ndet}`);
    if (mod.reconstruccion_max_error > 1e-8) err.push("modelo.reconstruccion_max_error: los ajustados más los residuos no reconstruyen los datos");
    if (mod.alpha_ee.concat(mod.beta_ee).some(f => f.some(x => x < 0))) err.push("modelo: error estándar negativo");
    const P = r.pronostico, H = P.periodos.length;
    consecutivos(P.periodos, "pronostico.periodos", err, M.hasta);
    if (!setEq(Object.keys(P.series), ser)) err.push("pronostico.series: no cubre exactamente las variables");
    else for (const c of ser) {
      const z = P.series[c];
      for (const k of ["media", "inf95", "sup95"]) if (z[k].length !== H) err.push(`pronostico.series.${c}.${k}: tiene ${z[k].length} valores y hay ${H} períodos`);
      if (["media", "inf95", "sup95"].every(k => z[k].length === H)) for (let i = 0; i < H; i++) if (!(z.inf95[i] <= z.media[i] && z.media[i] <= z.sup95[i])) { err.push(`pronostico.series.${c}[${i}]: límites invertidos (se exige L95 ≤ pronóstico ≤ U95)`); break; }
    }
    const Hh = P.historia;
    consecutivos(Hh.periodos, "pronostico.historia.periodos", err);
    if (!setEq(Object.keys(Hh.series), ser) || Object.values(Hh.series).some(v => v.length !== Hh.periodos.length)) err.push("pronostico.historia: series o largos inconsistentes");
    if (Hh.periodos.length && Hh.periodos[Hh.periodos.length - 1] !== M.hasta) err.push("pronostico.historia.periodos: no termina en el último dato");
    const ir = r.impulso_respuesta, esp = [];
    ser.forEach(a => ser.forEach(b => esp.push(a + "←" + b)));
    if (!setEq(Object.keys(ir.respuestas), esp)) err.push("impulso_respuesta.respuestas: tiene que haber una respuesta por par de variables");
    else if (Object.values(ir.respuestas).some(v => v.length !== ir.periodos)) err.push("impulso_respuesta.respuestas: largo distinto de impulso_respuesta.periodos");
    return err;
  }

  /* Validación síncrona (esquema + coherencia). La huella del resultado se compara aparte con verificarContrato (asíncrona). */
  /* Revisión 13, punto 131: coherencia mínima del resultado MCO (regresión de series de la plataforma). */
  function coherenciaMco(r) {
    const err = [], k = r.coeficientes.length;
    if (r.muestra.n <= k) err.push("muestra.n: tiene que superar la cantidad de coeficientes");
    if (r.muestra.desde > r.muestra.hasta) err.push("muestra: desde posterior a hasta");
    r.coeficientes.forEach((c, i) => { if (c.ee != null && c.ee < 0) err.push(`coeficientes[${i}].ee: negativo`); if (c.p != null && (c.p < 0 || c.p > 1)) err.push(`coeficientes[${i}].p: fuera de [0, 1]`); });
    if (r.r2 != null && r.r2 > 1 + 1e-9) err.push("r2: mayor que 1");
    return err;
  }
  /* Revisión 13, punto 142: las identidades contables del resultado de un escenario de empresa cierran mes a mes. */
  function coherenciaEscenario(r) {
    const err = [], f = r.filas, M = r.meses.length;
    for (const k of ["ingresos", "costos", "gastos", "ebitda", "cobros", "pagos", "financiamiento", "caja_final", "cxc", "cxp"]) if (!Array.isArray(f[k]) || f[k].length !== M) { err.push(`filas.${k}: tiene que tener un valor por mes`); return err; }
    const tol = 1e-6 * Math.max(1, f.ingresos.reduce((a, v) => a + Math.abs(v), 0));
    for (let m = 0; m < M; m++) {
      if (Math.abs(f.ebitda[m] - (f.ingresos[m] - f.costos[m] - f.gastos[m])) > tol) err.push(`filas.ebitda[${m}]: no es ingresos menos costos y gastos`);
      if (m && Math.abs(f.caja_final[m] - (f.caja_final[m - 1] + f.cobros[m] - f.pagos[m] + f.financiamiento[m])) > tol) err.push(`filas.caja_final[${m}]: la identidad de caja no cierra`);
      if (m && Math.abs(f.cxc[m] - (f.cxc[m - 1] + f.ingresos[m] - f.cobros[m])) > tol) err.push(`filas.cxc[${m}]: las cuentas por cobrar no cierran con su flujo`);
    }
    if (!Object.values(r.identidades).every(Boolean)) err.push("identidades: alguna identidad contable no cierra");
    if (r.privado !== true) err.push("privado: un resultado con datos de una empresa es privado");
    return err;
  }
  C.validarContrato = function (res, tipo) {
    if(tipo==='estimacion')return C.validarComun(res);
    if(tipo==='eph'){const errors=[];if(!res||res.contrato!=='ecoarg-resultado-eph-v1'||!/^eph-(mco|logit|probit|cuantil)-v1$/.test(res.tipo||'')||!res.spec||!Array.isArray(res.spec.q)||!res.spec.q.length||!res.spec.q.every(q=>/^20\d{2}T[1-4]$/.test(q))||!Number.isInteger(res.n)||res.n<30||!Array.isArray(res.coeficientes)||!res.coeficientes.length||!res.coeficientes.every(c=>typeof c.nombre==='string'&&Number.isFinite(c.b)&&(c.ee===null||Number.isFinite(c.ee)&&c.ee>=0)&&(c.p===null||Number.isFinite(c.p)&&c.p>=0&&c.p<=1))||!Array.isArray(res.warnings)||!res.warnings.every(w=>typeof w==='string')||typeof res.datos!=='string'||!Array.isArray(res.trimestres)||res.trimestres.reduce((n,c)=>n+c.efectivo,0)!==res.n||res.spec.q.length>1&&res.inferencia)errors.push('Contrato EPH: estructura o muestra inválida');return errors;}

    if (!esObj(res)) return ["resultado: no es un objeto"];
    const esperado = ESQ().contratos[tipo];
    if (res.contrato !== esperado) {
      const c = res.contrato;
      return [`contrato: ${c === undefined || c === null ? "falta (resultado de un contrato anterior, cuya huella no cubría todo el contenido)" : "desconocido (" + Array.from(String(c)).slice(0, 40).join("") + ")"}; se espera ${esperado}: hay que volver a calcularlo`];
    }
    let err = C.validarEsquema(res, ESQ().defs[tipo]);
    if (err.length) return Array.from(new Set(err));
    err = tipo === "arima" ? coherenciaArima(res) : tipo === "vecm" ? coherenciaVecm(res) : tipo === "escenario" ? coherenciaEscenario(res) : coherenciaMco(res);
    return Array.from(new Set(err));
  };
  C.verificarContrato = async function (res, tipo, exigirHuella) {
    if(tipo==='estimacion')return C.verificarComun(res);
    if(tipo==='eph'){const e=C.validarContrato(res,tipo);if(e.length)return e;const {huella_resultado,...rest}=res;if(typeof huella_resultado!=='string'||huella_resultado!==await C.sha32(C.canon(rest)))return ['Huella EPH no coincide'];return [];}

    const err = C.validarContrato(res, tipo);
    if (err.length) return err;
    if (!tiene(res, "huella_resultado")) return exigirHuella ? ["huella_resultado: falta; un resultado publicado o importado tiene que traer su huella"] : [];
    if (await C.huellaContrato(res, tipo) !== res.huella_resultado) return ["huella_resultado: no coincide con el contenido (el resultado cambió después de calcularse)"];
    return [];
  };
})(window.ECO);
