/* Empresas (revisión 13, puntos 141 y 142). Presupuesto mensual de una empresa bajo escenarios macro explícitos.

   Separación (141): un escenario (ScenarioSpec, «ecoarg-escenario-v1») declara su tipo (pronóstico, escenario condicional o
   impacto causal) y su clase (identidad contable, supuesto de usuario, trayectoria estadística, escenario estructural o
   estimación causal identificada), el mecanismo y la fuente. Un escenario manual no lleva probabilidad; un impacto causal exige
   el diseño de identificación. Los resultados se guardan con su propio contrato, separados de los pronósticos.

   Motor (142), en millones de pesos y sin IVA:
   · tipo de cambio: f_m = 1 + desvío % contra el tipo de cambio del presupuesto (camino declarado más escalones de shocks);
   · inflación: I_m = índice del escenario / índice del presupuesto (solo si el escenario declara otra inflación);
   · costo o gasto: base × (1 + e·(f − 1) + x·(I − 1)), con e = parte dolarizada y x = parte indexada (e + x ≤ 1: el IPC y el
     dólar no se aplican acumulativamente al mismo componente), evaluados con el rezago de ajuste de la cuenta;
   · ingreso: precio p = 1 + t·(f − 1) + x·(I − 1) (t = traspaso al precio), cantidad q = máx(0, 1 + ε·(p − 1)), valor base × p × q;
   · EBITDA = ingresos − costos − gastos; cobros y pagos: parte contado en el mes y el resto con el rezago declarado;
   · deuda: interés = saldo anterior × tasa mensual; financiamiento = desembolsos − amortizaciones − intereses;
   · caja final = caja inicial + cobros − pagos + financiamiento (se verifica mes a mes); cuentas por cobrar y por pagar cierran
     con su flujo. Resultados nominales, descontada la inflación del escenario y en dólares.
   Es una herramienta de escenarios con supuestos explícitos: no pronostica ni identifica efectos causales. Los datos del
   presupuesto son privados: se procesan en este navegador y no se envían a ningún lado. */
(function (C) {
  "use strict";
  const PRES = "ecoarg-presupuesto-v1", ESC = "ecoarg-escenario-v1", RES = "ecoarg-resultado-escenario-v1";
  C.PRESUPUESTO_VERSION = PRES; C.ESCENARIO_VERSION = ESC;
  const fin = v => typeof v === "number" && Number.isFinite(v);
  const mesOk = s => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
  const mi = s => { const [a, m] = s.split("-").map(Number); return a * 12 + m - 1; };
  const r6 = v => Math.round(v * 1e9) / 1e9;
  const TIPOS_CUENTA = ["ingreso", "costo", "gasto"];
  const CLASES = ["identidad contable", "supuesto de usuario", "referencia de expectativas o mercado", "trayectoria estadística", "escenario estructural", "estimación causal identificada"];

  C.escalaARS = u => {const s=String(u||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();return /^(pesos|ars|\$)$/.test(s)?1:/^miles(?: de)? (pesos|ars|\$)$/.test(s)?1000:/^millones(?: de)? (pesos|ars|\$)$/.test(s)?1000000:null;};
  /* ---------- validación del presupuesto (saldos, unidades, rangos) ---------- */
  C.validarPresupuesto = function (p) {
    const e = [], ruta = (r, m) => e.push(r + ": " + m);
    if (!p || typeof p !== "object") return ["presupuesto: no es un objeto"];
    if (p.version !== PRES) ruta("version", "se espera " + PRES);
    if (typeof p.nombre !== "string" || !p.nombre.trim()) ruta("nombre", "falta");
    if (p.moneda !== "ARS") ruta("moneda", "el presupuesto se carga en pesos (ARS)");
    if (typeof p.unidad !== "string" || !p.unidad) ruta("unidad", "falta (por ejemplo, millones de pesos)");
    const M = Array.isArray(p.meses) ? p.meses.length : 0;
    if (!M || M > 36) ruta("meses", "de 1 a 36 meses");
    else p.meses.forEach((m, i) => { if (!mesOk(m)) ruta("meses[" + i + "]", "no es un mes AAAA-MM"); else if (i && mi(m) !== mi(p.meses[i - 1]) + 1) ruta("meses[" + i + "]", "los meses tienen que ser consecutivos"); });
    for (const k of ["caja_inicial", "cxc_inicial", "cxp_inicial"]) if (p[k] != null && !fin(p[k])) ruta(k, "no es un número");
    for (const k of ["cxc_inicial", "cxp_inicial"]) if (fin(p[k]) && p[k] < 0) ruta(k, "no puede ser negativo");
    const serie = (k, cond, msg) => { if (!Array.isArray(p[k]) || p[k].length !== M) ruta(k, "tiene que tener un valor por mes (" + M + ")"); else p[k].forEach((v, i) => { if (!fin(v) || !cond(v)) ruta(k + "[" + i + "]", msg); }); };
    serie("tipo_cambio", v => v > 0, "tipo de cambio del presupuesto en pesos por dólar, mayor que cero");
    serie("inflacion", v => v > -5 && v < 50, "inflación mensual del presupuesto en %, entre −5 y 50");
    if (p.deuda != null) {
      const d = p.deuda;
      if (!fin(d.saldo_inicial) || d.saldo_inicial < 0) ruta("deuda.saldo_inicial", "número no negativo");
      if (!fin(d.tasa_mensual) || d.tasa_mensual < 0 || d.tasa_mensual > 20) ruta("deuda.tasa_mensual", "tasa mensual en %, entre 0 y 20 (una tasa negativa queda fuera de dominio)");
      for (const k of ["amortizacion", "desembolsos"]) if (!Array.isArray(d[k]) || d[k].length !== M || d[k].some(v => !fin(v) || v < 0)) ruta("deuda." + k, "un monto no negativo por mes");
      if (!e.length) { let s = d.saldo_inicial; d.amortizacion.forEach((a, i) => { s += d.desembolsos[i] - a; if (s < -1e-9) ruta("deuda.amortizacion[" + i + "]", "amortiza más que el saldo de la deuda"); }); }
    }
    if (!Array.isArray(p.cuentas) || !p.cuentas.length || p.cuentas.length > 200) ruta("cuentas", "de 1 a 200 cuentas");
    else {
      const ids = new Set();
      p.cuentas.forEach((c, j) => {
        const R = "cuentas[" + j + "]" + (c && c.id ? " (" + c.id + ")" : ""), q = (k, m) => ruta(R + "." + k, m);
        if (!c || typeof c !== "object") { ruta(R, "no es un objeto"); return; }
        if (typeof c.id !== "string" || !/^[A-Za-z0-9_]{1,40}$/.test(c.id)) q("id", "letras, números y _ (hasta 40)"); else if (ids.has(c.id)) q("id", "repetido"); else ids.add(c.id);
        if (!TIPOS_CUENTA.includes(c.tipo)) q("tipo", "ingreso, costo o gasto");
        const vals = Array.isArray(c.valores) ? c.valores : Array.isArray(c.cantidades) && Array.isArray(c.precios) ? null : undefined;
        if (vals === undefined) q("valores", "faltan los valores o las cantidades y precios");
        else if (vals) { if (vals.length !== M || vals.some(v => !fin(v) || v < 0)) q("valores", "un monto no negativo por mes"); }
        else if (c.cantidades.length !== M || c.precios.length !== M || c.cantidades.concat(c.precios).some(v => !fin(v) || v < 0)) q("cantidades", "cantidades y precios no negativos, uno por mes");
        const frac = (k, def) => { const v = c[k] == null ? def : c[k]; if (!fin(v) || v < 0 || v > 1) q(k, "entre 0 y 1"); return v; };
        const ex = frac("exposicion_fx", 0), ix = frac("indexacion", 0);
        if (fin(ex) && fin(ix) && ex + ix > 1 + 1e-12) q("indexacion", "la parte dolarizada más la indexada supera 1: el IPC y el tipo de cambio no se aplican acumulativamente al mismo componente");
        if (c.tipo === "ingreso") { frac("traspaso_fx", 0); if (c.elasticidad != null && (!fin(c.elasticidad) || c.elasticidad > 0 || c.elasticidad < -5)) q("elasticidad", "elasticidad precio de la demanda entre −5 y 0"); if (c.exposicion_fx) q("exposicion_fx", "en un ingreso el efecto del dólar se declara con traspaso_fx"); }
        else if (c.traspaso_fx != null || c.elasticidad != null) q("traspaso_fx", "solo para ingresos");
        const ent = (k, mx) => { const v = c[k] == null ? 0 : c[k]; if (!Number.isInteger(v) || v < 0 || v > mx) q(k, "entero entre 0 y " + mx); return v; };
        ent("rezago_ajuste", 6);
        const cp = c.cobro_pago || { contado: 1, rezago: 0 };
        if (!fin(cp.contado) || cp.contado < 0 || cp.contado > 1) q("cobro_pago.contado", "entre 0 y 1");
        if (!Number.isInteger(cp.rezago) || cp.rezago < 0 || cp.rezago > 6) q("cobro_pago.rezago", "entero entre 0 y 6");
        else if (cp.rezago === 0 && cp.contado < 1) q("cobro_pago", "si no se cobra o paga todo en el mes, el resto necesita un rezago de 1 a 6 meses");
      });
    }
    return e;
  };

  /* ---------- ScenarioSpec ---------- */
  C.validarEscenario = function (s, p) {
    const e = [], ruta = (r, m) => e.push(r + ": " + m), M = p && Array.isArray(p.meses) ? p.meses.length : 0;
    if (!s || typeof s !== "object") return ["escenario: no es un objeto"];
    if (s.version !== ESC) ruta("version", "se espera " + ESC);
    if (typeof s.nombre !== "string" || !s.nombre.trim()) ruta("nombre", "falta");
    if (!["escenario", "pronostico", "causal"].includes(s.tipo)) ruta("tipo", "escenario, pronostico o causal");
    if (!CLASES.includes(s.clase)) ruta("clase", CLASES.join(", "));
    if (typeof s.mecanismo !== "string" || !s.mecanismo.trim()) ruta("mecanismo", "falta: cómo se transmite el supuesto");
    if (typeof s.fuente !== "string" || !s.fuente.trim()) ruta("fuente", "falta: de dónde sale el supuesto");
    if (s.probabilidad != null) {
      if (s.clase !== "trayectoria estadística") ruta("probabilidad", "un escenario manual o estructural no lleva probabilidad");
      else if (!fin(s.probabilidad) || s.probabilidad < 0 || s.probabilidad > 1) ruta("probabilidad", "entre 0 y 1");
    }
    if (s.tipo === "causal" && (s.clase !== "estimación causal identificada" || typeof s.identificacion !== "string" || !s.identificacion.trim())) ruta("identificacion", "un impacto causal exige la clase «estimación causal identificada» y el diseño de identificación");
    if (s.tipo !== "causal" && s.clase === "estimación causal identificada") ruta("clase", "una estimación causal se declara con tipo causal");
    for (const [k, lo, hi, u] of [["tc", -90, 300, "desvío % del tipo de cambio contra el presupuesto, entre −90 y 300"], ["inflacion", -5, 50, "inflación mensual en %, entre −5 y 50"]])
      if (s[k] != null && (!Array.isArray(s[k]) || s[k].length !== M || s[k].some(v => !fin(v) || v < lo || v > hi))) ruta(k, u + ", un valor por mes");
    if (s.shocks != null) {
      if (!Array.isArray(s.shocks) || s.shocks.length > 12) ruta("shocks", "hasta 12");
      else s.shocks.forEach((h, i) => {
        if (!h || !["tc", "inflacion"].includes(h.variable)) ruta("shocks[" + i + "].variable", "tc o inflacion");
        if (!h || !mesOk(h.desde) || !p.meses.includes(h.desde)) ruta("shocks[" + i + "].desde", "un mes del presupuesto");
        if (!h || !fin(h.magnitud)) ruta("shocks[" + i + "].magnitud", "número");
        else if (h.variable === "tc" && (h.magnitud < -90 || h.magnitud > 300)) ruta("shocks[" + i + "].magnitud", "shock extremo: el desvío del tipo de cambio va de −90% a 300%");
        else if (h.variable === "inflacion" && (h.magnitud < -10 || h.magnitud > 30)) ruta("shocks[" + i + "].magnitud", "shock extremo: la inflación mensual se mueve entre −10 y 30 puntos");
      });
    }
    const pa = s.parametros || {};
    if (pa.traspaso_fx != null && (!fin(pa.traspaso_fx) || pa.traspaso_fx < 0 || pa.traspaso_fx > 1)) ruta("parametros.traspaso_fx", "entre 0 y 1");
    if (pa.rezago_ajuste != null && (!Number.isInteger(pa.rezago_ajuste) || pa.rezago_ajuste < 0 || pa.rezago_ajuste > 6)) ruta("parametros.rezago_ajuste", "entero entre 0 y 6");
    if (!e.length && M) {  // caminos completos dentro de dominio
      const { fx, inf } = caminos(p, s);
      fx.forEach((v, i) => { if (v < 0.1 - 1e-12 || v > 4 + 1e-12) ruta("tc", "el desvío acumulado en " + p.meses[i] + " queda fuera de −90% a 300%"); });
      inf.forEach((v, i) => { if (v <= -10 || v >= 60) ruta("inflacion", "la inflación de " + p.meses[i] + " queda fuera de dominio"); });
    }
    return [...new Set(e)];
  };
  function caminos(p, s) {
    const M = p.meses.length, fx = [], inf = [];
    for (let m = 0; m < M; m++) {
      let d = s.tc ? s.tc[m] : 0, i = s.inflacion ? s.inflacion[m] : p.inflacion[m];
      for (const h of s.shocks || []) if (mi(p.meses[m]) >= mi(h.desde)) { if (h.variable === "tc") d += h.magnitud; else i += h.magnitud; }
      fx.push(1 + d / 100); inf.push(i);
    }
    return { fx, inf };
  }

  /* ---------- motor ---------- */
  const valoresBase = c => c.valores ? c.valores.slice() : c.cantidades.map((q, i) => q * c.precios[i]);
  C.calcularEscenario = async function (p, s) {
    const ep = C.validarPresupuesto(p); if (ep.length) throw new Error("presupuesto inválido: " + ep.slice(0, 4).join("; "));
    const es = C.validarEscenario(s, p); if (es.length) throw new Error("escenario inválido: " + es.slice(0, 4).join("; "));
    const M = p.meses.length, { fx, inf } = caminos(p, s), pa = s.parametros || {};
    const Pes = [], Ipr = []; let a = 1, b = 1;
    for (let m = 0; m < M; m++) { a *= 1 + inf[m] / 100; b *= 1 + p.inflacion[m] / 100; Pes.push(a); Ipr.push(a / b); }
    const z = () => Array(M).fill(0), F = { ingresos: z(), costos: z(), gastos: z(), cobros: z(), pagos: z() }, cuentas = [];
    for (const c of p.cuentas) {
      const base = valoresBase(c), r = pa.rezago_ajuste != null ? pa.rezago_ajuste : c.rezago_ajuste || 0, e = c.exposicion_fx || 0, x = c.indexacion || 0;
      const t = c.tipo === "ingreso" ? (pa.traspaso_fx != null ? pa.traspaso_fx : c.traspaso_fx || 0) : 0, el = c.elasticidad || 0;
      const v = base.map((bv, m) => {
        const fl = m - r >= 0 ? fx[m - r] : 1, il = m - r >= 0 ? Ipr[m - r] : 1;
        if (c.tipo !== "ingreso") return bv * (1 + e * (fl - 1) + x * (il - 1));
        const pr = 1 + t * (fl - 1) + x * (il - 1), q = Math.max(0, 1 + el * (pr - 1));
        return bv * pr * q;
      });
      const cp = c.cobro_pago || { contado: 1, rezago: 0 };
      const flujo = v.map((vm, m) => cp.contado * vm + (cp.rezago >= 1 && m - cp.rezago >= 0 ? (1 - cp.contado) * v[m - cp.rezago] : 0));
      const k = c.tipo === "ingreso" ? "ingresos" : c.tipo === "costo" ? "costos" : "gastos";
      v.forEach((vm, m) => { F[k][m] += vm; F[c.tipo === "ingreso" ? "cobros" : "pagos"][m] += flujo[m]; });
      cuentas.push({ id: c.id, nombre: c.nombre || c.id, tipo: c.tipo, base: base.map(r6), valores: v.map(r6), flujo: flujo.map(r6), rezago_ajuste: r, exposicion_fx: e, indexacion: x, traspaso_fx: t, elasticidad: el, cobro_pago: cp });
    }
    F.cobros[0] += p.cxc_inicial || 0; F.pagos[0] += p.cxp_inicial || 0;
    const d = p.deuda || { saldo_inicial: 0, tasa_mensual: 0, amortizacion: z(), desembolsos: z() };
    const R = { ebitda: [], margen: [], caja_operativa: [], intereses: [], financiamiento: [], resultado: [], caja_final: [], cxc: [], cxp: [], deuda: [] };
    let caja = p.caja_inicial || 0, cxc = p.cxc_inicial || 0, cxp = p.cxp_inicial || 0, deu = d.saldo_inicial, err = 0;
    for (let m = 0; m < M; m++) {
      const eb = F.ingresos[m] - F.costos[m] - F.gastos[m], it = deu * d.tasa_mensual / 100, fi = d.desembolsos[m] - d.amortizacion[m] - it;
      const c0 = caja; caja = caja + F.cobros[m] - F.pagos[m] + fi;
      cxc = cxc + F.ingresos[m] - F.cobros[m]; cxp = cxp + F.costos[m] + F.gastos[m] - F.pagos[m]; deu = deu + d.desembolsos[m] - d.amortizacion[m];
      err = Math.max(err, Math.abs(caja - (c0 + F.cobros[m] - F.pagos[m] + fi)));
      R.ebitda.push(eb); R.margen.push(F.ingresos[m] ? eb / F.ingresos[m] : null); R.caja_operativa.push(F.cobros[m] - F.pagos[m]); R.intereses.push(it); R.financiamiento.push(fi);
      R.resultado.push(eb - it); R.caja_final.push(caja); R.cxc.push(cxc); R.cxp.push(cxp); R.deuda.push(deu);
    }
    // identidades: caja acumulada y saldos de cuentas por cobrar y por pagar contra sus flujos totales
    const sum = a_ => a_.reduce((x, y) => x + y, 0), tol = 1e-7 * Math.max(1, sum(F.ingresos));
    const idCaja = Math.abs(R.caja_final[M - 1] - ((p.caja_inicial || 0) + sum(F.cobros) - sum(F.pagos) + sum(R.financiamiento))) < tol && err < tol;
    const idCxc = Math.abs(R.cxc[M - 1] - ((p.cxc_inicial || 0) + sum(F.ingresos) - sum(F.cobros))) < tol;
    const idCxp = Math.abs(R.cxp[M - 1] - ((p.cxp_inicial || 0) + sum(F.costos) + sum(F.gastos) - sum(F.pagos))) < tol;
    const real = a_ => a_.map((v, m) => r6(v / Pes[m])), usd = a_ => a_.map((v, m) => r6(v / (p.tipo_cambio[m] * fx[m])));
    const filas = {}; for (const k of Object.keys(F)) filas[k] = F[k].map(r6); for (const k of Object.keys(R)) filas[k] = R[k].map(v => v == null ? null : r6(v));
    const huellaP = await C.sha32(C.canon ? C.canon(p) : JSON.stringify(p));
    const supuestos = [
      "Tipo de cambio: desvío contra el presupuesto " + (s.tc ? "declarado mes a mes" : "nulo") + ((s.shocks || []).filter(h => h.variable === "tc").map(h => "; escalón de " + String(h.magnitud).replace(".", ",") + "% desde " + h.desde).join("")) + ".",
      "Inflación: " + (s.inflacion ? "camino propio del escenario" : "la del presupuesto") + ((s.shocks || []).filter(h => h.variable === "inflacion").map(h => "; " + (h.magnitud >= 0 ? "suma " : "resta ") + String(Math.abs(h.magnitud)).replace(".", ",") + " puntos mensuales desde " + h.desde).join("")) + ".",
      pa.traspaso_fx != null ? "Traspaso del tipo de cambio a los precios de venta: " + String(pa.traspaso_fx).replace(".", ",") + " para todos los ingresos (parámetro del escenario)." : "Traspaso a precios de venta: el declarado en cada cuenta de ingresos.",
      pa.rezago_ajuste != null ? "Rezago de ajuste de " + pa.rezago_ajuste + " meses para todas las cuentas (parámetro del escenario)." : "Rezago de ajuste: el declarado en cada cuenta.",
      "Clase: " + s.clase + ". Mecanismo: " + s.mecanismo + " Fuente: " + s.fuente + "."
    ];
    const out = {
      contrato: RES, id: "esc_" + huellaP.slice(0, 8) + "_" + (await C.sha32(JSON.stringify(s))).slice(0, 8), nombre: s.nombre, tipo: s.tipo, clase: s.clase,
      escenario: JSON.parse(JSON.stringify(s)), presupuesto: { nombre: p.nombre, unidad: p.unidad, huella: huellaP },
      meses: p.meses.slice(), camino: { tc: fx.map(v => r6((v - 1) * 100)), inflacion: inf.map(r6) }, filas,
      reales: { ebitda: real(R.ebitda), caja_final: real(R.caja_final) }, dolares: { ingresos: usd(F.ingresos), ebitda: usd(R.ebitda), caja_final: usd(R.caja_final) },
      cuentas, totales: { ingresos: r6(sum(F.ingresos)), ebitda: r6(sum(R.ebitda)), resultado: r6(sum(R.resultado)), caja_operativa: r6(sum(R.caja_operativa)), caja_final: r6(R.caja_final[M - 1]), cxc_final: r6(R.cxc[M - 1]), cxp_final: r6(R.cxp[M - 1]), margen: sum(F.ingresos) ? r6(sum(R.ebitda) / sum(F.ingresos)) : null },
      identidades: { caja: idCaja, cxc: idCxc, cxp: idCxp }, supuestos,
      interpretacion: s.tipo === "causal" ? "Impacto con identificación declarada: " + s.identificacion : s.tipo === "pronostico" ? "Trayectoria estadística: no describe qué pasa si cambia una variable." : "Escenario condicional: muestra qué pasa con la empresa si se cumplen estos supuestos; no es un pronóstico ni un efecto causal y no lleva probabilidad.",
      privado: true, calculado: new Date().toISOString().slice(0, 16).replace("T", " ")
    };
    if (!idCaja || !idCxc || !idCxp) throw new Error("las identidades contables no cierran: revisar el presupuesto");
    out.huella_resultado = await C.huellaContrato(out, "escenario");
    return out;
  };

  C.sensibilidadEmpresa = async function (p, s, ejes) {
    const T = ejes.traspaso || [0, 0.5, 1], L = ejes.rezago || [0, 1, 2], filas = [];
    for (const t of T) { const f = []; for (const r of L) { const x = await C.calcularEscenario(p, Object.assign({}, s, { parametros: Object.assign({}, s.parametros, { traspaso_fx: t, rezago_ajuste: r }) })); f.push({ ebitda: x.totales.ebitda, caja_final: x.totales.caja_final }); } filas.push(f); }
    return { traspaso: T, rezago: L, filas, nota: "Sensibilidad del escenario «" + s.nombre + "» al traspaso del tipo de cambio a los precios de venta y al rezago de ajuste. No es causal: cambia con los supuestos." };
  };

  /* Tres escenarios de partida (supuestos de usuario, sin probabilidad; se editan en la página). */
  C.escenariosDePartida = p => {
    const m4 = p.meses[Math.min(3, p.meses.length - 1)];
    const e = (nombre, tc, inf, mec) => ({ version: ESC, nombre, tipo: "escenario", clase: "supuesto de usuario", mecanismo: mec, fuente: "supuesto del usuario, editable", probabilidad: null, shocks: [].concat(tc ? [{ variable: "tc", desde: m4, magnitud: tc }] : [], inf ? [{ variable: "inflacion", desde: m4, magnitud: inf }] : []), parametros: {} });
    return [e("Base", 0, 0, "Sin desvíos: replica el presupuesto."), e("Adverso", 30, 2, "Salto del tipo de cambio de 30% y 2 puntos más de inflación mensual desde " + m4 + "; se trasladan según la exposición, la indexación y el traspaso de cada cuenta."),
            e("Favorable", -5, -0.5, "Tipo de cambio 5% por debajo del presupuesto y medio punto menos de inflación mensual desde " + m4 + ".")];
  };

  /* Empresa sintética de 12 meses (ejemplo de prueba, no una empresa real): replica el caso de la revisión en cada mes. */
  C.presupuestoEjemplo = () => {
    const meses = Array.from({ length: 12 }, (_, i) => "2027-" + String(i + 1).padStart(2, "0")), k = v => Array(12).fill(v);
    return { version: PRES, nombre: "Empresa de ejemplo (sintética)", moneda: "ARS", unidad: "millones de pesos", meses, caja_inicial: 50, cxc_inicial: 0, cxp_inicial: 0,
      tipo_cambio: k(1500), inflacion: k(2), deuda: { saldo_inicial: 120, tasa_mensual: 3, amortizacion: k(5), desembolsos: k(0) },
      cuentas: [
        { id: "ventas", nombre: "Ventas", tipo: "ingreso", valores: k(100), traspaso_fx: 0, elasticidad: 0, indexacion: 0, rezago_ajuste: 0, cobro_pago: { contado: 0.8, rezago: 1 } },
        { id: "costo_local", nombre: "Costo local", tipo: "costo", valores: k(40), exposicion_fx: 0, indexacion: 0, rezago_ajuste: 0, cobro_pago: { contado: 1, rezago: 0 } },
        { id: "costo_usd", nombre: "Costo dolarizado", tipo: "costo", valores: k(20), exposicion_fx: 1, indexacion: 0, rezago_ajuste: 0, cobro_pago: { contado: 1, rezago: 0 } },
        { id: "gastos", nombre: "Gastos", tipo: "gasto", valores: k(15), exposicion_fx: 0, indexacion: 0, rezago_ajuste: 0, cobro_pago: { contado: 1, rezago: 0 } }] };
  };

  /* CSV de presupuesto: una fila por cuenta (id, nombre, tipo, parámetros y un valor por mes) y filas de parámetros con
     tipo = parametro (caja_inicial, cxc_inicial, cxp_inicial, tipo_cambio, inflacion, deuda_saldo, deuda_tasa, deuda_amortizacion,
     deuda_desembolsos). Separador coma o punto y coma; decimales con punto o coma. */
  C.presupuestoDesdeCsv = function (txt, nombre, formato) {
    const filas = String(txt).replace(/^﻿/, "").split(/\r?\n/).filter(l => l.trim());
    if (filas.length < 2) throw new Error("el CSV no tiene filas");
    const sep = (filas[0].match(/;/g) || []).length > (filas[0].match(/,/g) || []).length ? ";" : ",";
    const cab = filas[0].split(sep).map(x => x.trim().toLowerCase()), meses = cab.filter(mesOk);
    if (!meses.length) throw new Error("el encabezado no tiene columnas de mes AAAA-MM");
    const fmt = formato || C.formatoDeSeparador(sep), num = x => { const r = C.leerNumero(x, fmt); return r.error ? NaN : r.v; };
    const p = { version: PRES, nombre: nombre || "Presupuesto importado", moneda: "ARS", unidad: "millones de pesos", meses, caja_inicial: 0, cxc_inicial: 0, cxp_inicial: 0, cuentas: [] }, deuda = {};
    for (const l of filas.slice(1)) {
      const c = l.split(sep), o = {}; cab.forEach((h, i) => { o[h] = c[i] == null ? "" : c[i].trim(); });
      const serie = () => meses.map(m => num(o[m]));
      if (o.tipo === "parametro") {
        if (["caja_inicial", "cxc_inicial", "cxp_inicial"].includes(o.id)) p[o.id] = num(o[meses[0]]);
        else if (o.id === "tipo_cambio" || o.id === "inflacion") p[o.id] = serie();
        else if (o.id === "deuda_saldo") deuda.saldo_inicial = num(o[meses[0]]); else if (o.id === "deuda_tasa") deuda.tasa_mensual = num(o[meses[0]]);
        else if (o.id === "deuda_amortizacion") deuda.amortizacion = serie(); else if (o.id === "deuda_desembolsos") deuda.desembolsos = serie();
        else if (o.id === "unidad") p.unidad = o.nombre || p.unidad;
        continue;
      }
      const cu = { id: o.id, nombre: o.nombre || o.id, tipo: o.tipo, valores: serie(), rezago_ajuste: num(o.rezago_ajuste) || 0, cobro_pago: { contado: o.contado === "" || o.contado == null ? 1 : num(o.contado), rezago: num(o.rezago_cobro_pago) || 0 } };
      if (o.tipo === "ingreso") { cu.traspaso_fx = num(o.traspaso_fx) || 0; cu.elasticidad = num(o.elasticidad) || 0; cu.indexacion = num(o.indexacion) || 0; }
      else { cu.exposicion_fx = num(o.exposicion_fx) || 0; cu.indexacion = num(o.indexacion) || 0; }
      p.cuentas.push(cu);
    }
    if (Object.keys(deuda).length) p.deuda = Object.assign({ saldo_inicial: 0, tasa_mensual: 0, amortizacion: Array(meses.length).fill(0), desembolsos: Array(meses.length).fill(0) }, deuda);
    const e = C.validarPresupuesto(p); if (e.length) throw new Error(e.slice(0, 5).join("; "));
    return p;
  };

  /* ---------- Revisión 14 (141 y 142): escenarios de referencia con su linaje ----------
     Adaptadores explícitos que arman un ScenarioSpec a partir del REM o de los futuros de dólar. Cada uno declara fuente, fecha,
     horizonte, transformación y la extensión supuesta. Si el presupuesto va más allá del horizonte de la fuente, el adaptador no
     extrapola: devuelve qué supuesto falta y solo arma el escenario cuando el usuario lo da. No son pronósticos ciertos: el REM es
     una encuesta (mediana de los participantes) y los futuros incluyen primas de riesgo y de cobertura. */
  const mesSum = (s, k) => { const t = mi(s) + k; return Math.floor(t / 12) + "-" + String(t % 12 + 1).padStart(2, "0"); };
  const dmy = iso => iso ? iso.slice(0, 10).split("-").reverse().join("/") : "sin fecha";
  // camino de tipo de cambio por interpolación geométrica entre puntos {mes, v}; null fuera de [primer, último]
  /* Revisión 15 (172 a 175). Cada punto de la fuente conserva su tipo y su fecha: «spot» (mayorista de una rueda), «futuro» (precio
     de ajuste del contrato que vence el último día hábil del mes) y «rem» (mediana del REM para el mes). Los meses del presupuesto
     se miden en posición de fin de mes; el spot se ubica en su día dentro del mes. Un nodo explícito del mes (futuro o REM) tiene
     precedencia sobre un spot del mismo mes; dos nodos explícitos para el mismo mes son un error. Entre nodos válidos se
     interpola en forma geométrica; nunca se reemplaza una observación. Fuera del último nodo solo se extiende con un supuesto
     explícito del usuario, anclado a ese último nodo y contando meses de calendario. */
  const okMes = m => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
  const posSpot = f => { const d = new Date(f + "T00:00:00Z"), dim = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); return mi(f.slice(0, 7)) - 1 + d.getUTCDate() / dim; };
  C.nodosReferencia = function (R, tipo) {
    const out = [], err = [], ver = (x, t) => { if (!fin(x.v) || !(x.v > 0)) err.push(t + " " + (x.mes || x.fecha || "?") + ": valor no positivo o no finito"); };
    if (R.spot && R.spot.v != null) { const f = R.spot.fecha; if (typeof f !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(f)) err.push("spot sin fecha válida"); else { ver(R.spot, "spot"); out.push({ tipo: "spot", mes: f.slice(0, 7), fecha: f, pos: posSpot(f), v: R.spot.v }); } }
    const expl = tipo === "rem" ? (R.tc || []).map(z => ({ tipo: "rem", mes: z.mes, v: z.v })) : (R.fut || []).map(z => ({ tipo: "futuro", mes: z.mes, v: z.v }));
    const vistos = {};
    for (const z of expl) {
      if (!okMes(z.mes)) { err.push("nodo con mes inválido: " + z.mes); continue; } ver(z, z.tipo);
      if (vistos[z.mes] != null) { if (vistos[z.mes] !== z.v) err.push("dos valores para " + z.mes + " (" + vistos[z.mes] + " y " + z.v + ")"); continue; }
      vistos[z.mes] = z.v; out.push(Object.assign({ pos: mi(z.mes) }, z));
    }
    // un spot que cae en la misma posición (último día del mes) que un nodo explícito cede ante el nodo
    const nodos = out.filter(n => !(n.tipo === "spot" && vistos[n.mes] != null && n.pos >= mi(n.mes))).sort((a, b) => a.pos - b.pos);
    return { nodos, errores: err };
  };
  function caminoTC(nodos, meses) {
    return meses.map(m => {
      const t = mi(m); if (!nodos.length || t < nodos[0].pos || t > nodos[nodos.length - 1].pos) return null;
      for (let j = 0; j < nodos.length - 1; j++) { const a = nodos[j], b = nodos[j + 1]; if (t >= a.pos && t <= b.pos) return t === b.pos ? b.v : t === a.pos ? a.v : a.v * Math.pow(b.v / a.v, (t - a.pos) / (b.pos - a.pos)); }
      return nodos[nodos.length - 1].v;
    });
  }
  C.caminoTC = (nodos, meses) => caminoTC(nodos, meses);
  // inflación mensual del REM: ventana de los 12 meses posteriores al mes de la encuesta; se conservan los meses publicados que caen
  // en la ventana y el resto se completa con la tasa residual geométrica [(1+π12)/Π(1+πj)]^(1/(12−k)) − 1
  C.inflacionRem = function (R) {
    const enc = R.enc, ini = mesSum(enc, 1), fin12 = mesSum(enc, 12), explic = {};
    (R.m || []).forEach((v, k) => { if (fin(v)) explic[mesSum(enc, k)] = v; });
    const dentro = Object.keys(explic).filter(m => mi(m) >= mi(ini) && mi(m) <= mi(fin12)), k = dentro.length;
    const prod = dentro.reduce((a, m) => a * (1 + explic[m] / 100), 1), base = (1 + R.e12 / 100) / prod;
    let residual = null, aviso = null;
    if (k < 12) { if (!(base > 0)) aviso = "los meses publicados no son conciliables con la expectativa a 12 meses"; else residual = (Math.pow(base, 1 / (12 - k)) - 1) * 100; }
    else if (Math.abs(base - 1) > 5e-4) aviso = "los 12 meses publicados acumulan " + nf2((prod - 1) * 100) + "%, distinto del " + nf2(R.e12) + "% esperado";
    const mes = m => { if (explic[m] != null) return explic[m]; const t = mi(m); return t >= mi(ini) && t <= mi(fin12) ? residual : null; };
    return { ini, fin12, explic, dentro, residual, aviso, mes };
  };
  C.escenarioReferencia = function (p, tipo, R, opc) {
    opc = opc || {}; const M = p.meses, faltan = [], notas = [];
    if (!Array.isArray(M) || !M.length || !M.every(okMes)) return { escenario: null, faltan: [{ variable: "inicio", texto: "El presupuesto no tiene meses válidos." }], linaje: null };
    let tcAbs, inf = null, fuente, linaje;
    const { nodos, errores } = C.nodosReferencia(R, tipo);
    if (errores.length || !nodos.some(n => n.tipo !== "spot")) return { escenario: null, faltan: [{ variable: "inicio", texto: "La fuente no tiene nodos válidos: " + (errores.join("; ") || "no hay valores del mes") + "." }], linaje: null };
    const listaNodos = nodos.map(n => (n.tipo === "spot" ? "spot " + dmy(n.fecha) : n.mes) + " " + nf2(n.v)).join(", ");
    if (tipo === "rem") {
      const I = C.inflacionRem(R);
      if (I.aviso) return { escenario: null, faltan: [{ variable: "inicio", texto: "El REM no es consistente: " + I.aviso + "." }], linaje: null };
      inf = M.map((m, i) => mi(m) < mi(R.enc) ? p.inflacion[i] : I.mes(m));
      const fueraInf = M.filter((m, i) => inf[i] == null);
      if (fueraInf.length) { if (fin(opc.infDespues)) { inf = inf.map(v => v == null ? opc.infDespues : v); notas.push("inflación de " + fueraInf[0] + " en adelante: " + nf2(opc.infDespues) + "% mensual, supuesto del usuario (fuera del horizonte del REM)"); }
        else faltan.push({ variable: "infDespues", texto: "El REM cubre la inflación hasta " + I.fin12 + ". Indicá la inflación mensual que suponés de " + fueraInf[0] + " en adelante." }); }
      if (M.some(m => mi(m) < mi(R.enc))) notas.push("meses anteriores a la encuesta: inflación del presupuesto");
      tcAbs = caminoTC(nodos, M);
      fuente = "REM del BCRA, encuesta de " + R.encTexto + " (mediana)";
      linaje = { fuente, fecha: R.encTexto, horizonte: "inflación hasta " + I.fin12 + "; tipo de cambio hasta " + nodos[nodos.length - 1].mes, nodos: listaNodos,
        transformacion: "inflación: meses publicados " + Object.keys(I.explic).map(m => m + " " + nf2(I.explic[m]) + "%").join(", ") + "; los demás meses de la ventana " + I.ini + " a " + I.fin12 + " con la tasa residual " + (I.residual == null ? "–" : nf2(I.residual) + "% mensual") + ", que junto con los meses publicados acumula el " + nf2(R.e12) + "% esperado a 12 meses. Tipo de cambio: los nodos del REM (promedio mensual esperado) se usan tal cual y entre nodos se interpola en forma geométrica; el spot del " + dmy(R.spot && R.spot.fecha) + " solo cuenta si su mes no tiene nodo" };
    } else if (tipo === "mercado") {
      tcAbs = caminoTC(nodos, M);
      fuente = "A3 Mercados, precios de ajuste del dólar futuro de la rueda del " + dmy(R.fecha);
      linaje = { fuente, fecha: dmy(R.fecha), horizonte: "último contrato: " + nodos[nodos.length - 1].mes, nodos: listaNodos,
        transformacion: "cada mes toma el precio de ajuste del contrato que vence ese mes (cierre del mes); el spot del " + dmy(R.spot && R.spot.fecha) + " solo cuenta en los meses sin contrato y entre nodos se interpola en forma geométrica. La inflación es la del presupuesto." };
    } else throw new Error("tipo de referencia desconocido: " + tipo);
    const primero = nodos[0], ultimo = nodos[nodos.length - 1];
    const antes = M.filter(m => mi(m) < primero.pos);
    if (antes.length) faltan.push({ variable: "inicio", texto: "El presupuesto empieza en " + antes[0] + ", antes del primer dato de la fuente (" + (primero.tipo === "spot" ? dmy(primero.fecha) : primero.mes) + "): la referencia sirve desde " + primero.mes + "." });
    const despues = M.filter(m => mi(m) > ultimo.pos);
    if (despues.length && !antes.length) {
      if (fin(opc.devDespues) && opc.devDespues > -100) { M.forEach((m, i) => { if (mi(m) > ultimo.pos) tcAbs[i] = ultimo.v * Math.pow(1 + opc.devDespues / 100, mi(m) - mi(ultimo.mes)); }); notas.push("tipo de cambio de " + despues[0] + " en adelante: " + nf2(opc.devDespues) + "% mensual desde el último nodo (" + ultimo.mes + ", " + nf2(ultimo.v) + "), supuesto del usuario"); }
      else faltan.push({ variable: "devDespues", texto: "La fuente cubre el tipo de cambio hasta " + ultimo.mes + ". Indicá la devaluación mensual que suponés de " + despues[0] + " en adelante." });
    }
    if (faltan.length) return { escenario: null, faltan, linaje };
    if (tcAbs.some(v => !fin(v) || !(v > 0)) || (inf && inf.some(v => !fin(v)))) return { escenario: null, faltan: [{ variable: "inicio", texto: "La referencia produjo valores no finitos; revisá la fuente y los supuestos." }], linaje };
    const tc = tcAbs.map((v, i) => Math.round((v / p.tipo_cambio[i] - 1) * 1e6) / 1e4);
    linaje.extension = notas.length ? notas.join("; ") : "ninguna: todo el presupuesto queda dentro del horizonte de la fuente";
    linaje.trayectoria = M.map((m, i) => ({ mes: m, tc: Math.round(tcAbs[i] * 1e4) / 1e4, inflacion: inf ? Math.round(inf[i] * 1e4) / 1e4 : null }));
    const mec = ("Referencia " + (tipo === "rem" ? "de expectativas (REM)" : "de mercado (futuros)") + ". " + linaje.transformacion + ". Extensión supuesta: " + linaje.extension + ".").slice(0, 600);
    const esc = { version: ESC, nombre: tipo === "rem" ? "REM " + R.encTexto : "Futuros del " + dmy(R.fecha), tipo: "escenario", clase: "referencia de expectativas o mercado", mecanismo: mec, fuente: fuente.slice(0, 200), probabilidad: null, shocks: [], tc };
    if (inf) esc.inflacion = inf.map(v => Math.round(v * 1e4) / 1e4);
    return { escenario: esc, faltan: [], linaje, tcAbs };
  };
  const nf2 = v => String(Math.round(v * 100) / 100).replace(".", ",");

  /* ---------- Revisión v27 (UX-35): importador guiado de XLSX y CSV ----------
     Lee la primera hoja de un .xlsx (o un CSV), reconoce las columnas por su nombre aunque estén escritas a mano, valida fila
     por fila y arma el presupuesto. Todo ocurre en el navegador: ningún dato del archivo se envía. */
  const u16 = (b, i) => b[i] | b[i + 1] << 8, u32 = (b, i) => (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0;
  async function inflar(d) {
    if (typeof DecompressionStream === "undefined") throw new Error("este navegador no puede descomprimir XLSX: exportá la hoja como CSV");
    const flujo = new Blob([d]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(flujo).arrayBuffer());
  }
  C.leerZip = function (bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let e = b.length - 22; while (e >= 0 && u32(b, e) !== 0x06054b50) e--;
    if (e < 0) throw new Error("el archivo no es un XLSX válido");
    const n = u16(b, e + 10), ent = {}; let o = u32(b, e + 16);
    for (let k = 0; k < n; k++) {
      if (u32(b, o) !== 0x02014b50) throw new Error("el índice del XLSX está dañado");
      const met = u16(b, o + 10), csz = u32(b, o + 20), nl = u16(b, o + 28), xl = u16(b, o + 30), cl = u16(b, o + 32), lo = u32(b, o + 42);
      const nom = new TextDecoder().decode(b.subarray(o + 46, o + 46 + nl)); o += 46 + nl + xl + cl;
      const ini = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28); ent[nom] = { met, dat: b.subarray(ini, ini + csz) };
    }
    return { nombres: Object.keys(ent), leer: async nom => { const f = ent[nom]; if (!f) return null; if (f.met !== 0 && f.met !== 8) throw new Error("compresión del XLSX no soportada"); return new TextDecoder().decode(f.met === 8 ? await inflar(f.dat) : f.dat); } };
  };
  const desxml = t => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&amp;/g, "&");
  const colIdx = ref => { let n = 0; for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  /* Revisión 14 (161): se listan las hojas visibles del libro y se lee la que elige el usuario. Las celdas con fórmula sin valor
     guardado y las celdas con error de Excel se marcan para que la validación las informe; nunca se ejecutan fórmulas, macros
     ni vínculos externos (el lector solo mira los valores guardados en el XML de la hoja). */
  async function libro(bytes) {
    const z = C.leerZip(bytes), wb = await z.leer("xl/workbook.xml"); if (!wb) throw new Error("el XLSX no tiene libro");
    const rels = (await z.leer("xl/_rels/workbook.xml.rels")) || "";
    const hojas = (wb.match(/<sheet\b[^>]*>/g) || []).map(tag => {
      const at = k => (tag.match(new RegExp("\\b" + k + '="([^"]*)"')) || [])[1];
      const rid = at("r:id"), tgt = ((rels.match(new RegExp('<Relationship\\b[^>]*Id="' + rid + '"[^>]*>')) || [""])[0].match(/Target="([^"]+)"/) || [])[1];
      return { nombre: desxml(at("name") || ""), visible: !at("state") || at("state") === "visible", ruta: tgt ? (tgt.startsWith("/") ? tgt.slice(1) : "xl/" + tgt.replace(/^\.\//, "")) : null };
    }).filter(h => h.ruta);
    return { z, hojas };
  }
  C.hojasXlsx = async function (bytes) { return (await libro(bytes)).hojas.filter(h => h.visible).map(h => h.nombre); };
  C.FORMULA_SIN_VALOR = "⚠ fórmula sin valor guardado";
  C.filasDeXlsx = async function (bytes, nombreHoja) {
    const { z, hojas } = await libro(bytes), vis = hojas.filter(h => h.visible);
    const h = nombreHoja != null ? vis.find(x => x.nombre === nombreHoja) : vis[0];
    if (!h) throw new Error(nombreHoja != null ? "el libro no tiene una hoja visible llamada «" + nombreHoja + "»" : "el libro no tiene hojas visibles");
    const hojaXml = await z.leer(h.ruta); if (!hojaXml) throw new Error("no se encontró la hoja «" + h.nombre + "»");
    const ss = ((await z.leer("xl/sharedStrings.xml")) || "").match(/<si>[\s\S]*?<\/si>/g) || [];
    const comp = ss.map(si => desxml((si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || []).map(t => t.replace(/<[^>]+>/g, "")).join("")));
    const filas = [];
    for (const fx of hojaXml.match(/<row\b[\s\S]*?<\/row>|<row\b[^>]*\/>/g) || []) {
      const fila = [], rn = +((fx.match(/<row\b[^>]*\br="(\d+)"/) || [])[1] || filas.length + 1);
      for (const cx of fx.match(/<c\b[^>]*\/>|<c\b[^>]*>[\s\S]*?<\/c>/g) || []) {
        const ref = (cx.match(/\br="([A-Z]+\d+)"/) || [])[1], t = (cx.match(/\bt="(\w+)"/) || [])[1], v = (cx.match(/<v>([\s\S]*?)<\/v>/) || [])[1], is = cx.match(/<is>([\s\S]*?)<\/is>/), f = /<f\b/.test(cx);
        const j = ref ? colIdx(ref) : fila.length;
        fila[j] = f && (v == null || v === "") ? C.FORMULA_SIN_VALOR : t === "e" ? "⚠ error de Excel " + desxml(v || "") : t === "s" ? comp[+v] : t === "inlineStr" && is ? desxml(is[1].replace(/<[^>]+>/g, "")) : t === "str" || t === "b" ? desxml(v || "") : v == null ? "" : Number(v);
      }
      while (filas.length < rn - 1) filas.push([]);  // filas vacías que Excel no escribe: se conserva la numeración real
      filas.push(Array.from(fila, x => x == null ? "" : x));
    }
    filas.hoja = h.nombre; filas.hojas = vis.map(x => x.nombre);
    return filas;
  };
  // fila de encabezados: la primera fila que tiene al menos una columna de mes reconocible (o la que elija el usuario)
  C.filaEncabezado = function (filas) {
    for (let i = 0; i < Math.min(filas.length, 30); i++) if ((filas[i] || []).filter(x => C.mesDeEncabezado(x)).length >= 1) return i;
    return 0;
  };
  C.filasDeCsv = function (txt) {
    const L = String(txt).replace(/^﻿/, "").split(/\r?\n/).filter(l => l.trim()); if (!L.length) return [];
    const sep = (L[0].match(/;/g) || []).length > (L[0].match(/,/g) || []).length ? ";" : L[0].includes("\t") ? "\t" : ",";
    const partir = l => { const out = []; let cur = "", q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map(x => x.trim()); };
    const F = L.map(partir); F.sep = sep; return F;
  };
  const MESES_ES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const sinAcento = s => String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  C.mesDeEncabezado = function (x) {
    if (typeof x === "number" && x > 20000 && x < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + x * 864e5); return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0"); }
    const t = sinAcento(x); let m;
    if ((m = t.match(/^(\d{4})[-/.](\d{1,2})$/))) return m[1] + "-" + m[2].padStart(2, "0");
    if ((m = t.match(/^(\d{1,2})[-/.](\d{4})$/))) return m[2] + "-" + m[1].padStart(2, "0");
    if ((m = t.match(/^([a-z]{3})[a-z]*[\s\-/.]*(\d{2}|\d{4})$/)) && MESES_ES.includes(m[1].replace("set", "sep"))) return (m[2].length === 2 ? "20" + m[2] : m[2]) + "-" + String(MESES_ES.indexOf(m[1].replace("set", "sep")) + 1).padStart(2, "0");
    return null;
  };
  const SINON = {
    id: ["id", "codigo", "cod", "clave"], nombre: ["nombre", "cuenta", "concepto", "descripcion", "rubro"], tipo: ["tipo", "clase"],
    exposicion_fx: ["exposicion_fx", "parte en dolares", "exposicion al dolar", "dolarizada", "% en dolares", "parte dolarizada"], indexacion: ["indexacion", "parte indexada", "indexada"],
    traspaso_fx: ["traspaso_fx", "traspaso"], elasticidad: ["elasticidad"], rezago_ajuste: ["rezago_ajuste", "rezago de ajuste"], contado: ["contado", "parte al contado", "parte cobrada o pagada en el mes"],
    rezago_cobro_pago: ["rezago_cobro_pago", "rezago de cobro", "rezago de cobro o pago", "meses de cobro o pago"], moneda: ["moneda", "divisa"]
  };
  C.CAMPOS_IMPORTACION = Object.keys(SINON);
  C.mapearColumnas = function (cab) {
    const campos = {}, meses = [], dup = [];
    (cab || []).forEach((h, i) => {
      const mes = C.mesDeEncabezado(h); if (mes) { if (meses.some(m => m.mes === mes)) dup.push(mes); else meses.push({ i, mes }); return; }
      const t = sinAcento(h).replace(/\(.*?\)/g, "").trim();
      for (const [k, sin] of Object.entries(SINON)) if (sin.some(w => t === w || t.startsWith(w + " "))) { if (campos[k] == null) campos[k] = i; else dup.push(String(h)); break; }
    });
    return { campos, meses, duplicados: dup };
  };
  // Revisión 15 (171): un único intérprete estricto de números para el editor y los importadores. El formato del texto se declara
  // («es-AR»: 1.234,56; «punto»: 1,234.56). Las celdas numéricas de Excel llegan como número y no se reconvierten. Lo ambiguo o
  // inválido se rechaza con el valor original; nunca se convierte en cero ni se multiplica en silencio por una potencia de diez.
  const PATRON = { "es-AR": /^[+-]?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/, punto: /^[+-]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/ };
  C.FORMATOS_NUMERO = { "es-AR": "1.234,56 (coma decimal)", punto: "1,234.56 (punto decimal)" };
  C.leerNumero = function (x, formato, opc) {
    const o = opc || {}, f = PATRON[formato] ? formato : "es-AR";
    if (x == null) return { v: null };
    if (typeof x === "number") return Number.isFinite(x) ? { v: x } : { error: "valor no finito", original: x };
    if (typeof x === "boolean") return { error: "valor lógico (VERDADERO/FALSO) donde se espera un número", original: x };
    let t = String(x).trim();
    if (t === "" || (o.guionVacio && t === "-")) return { v: null };
    t = t.replace(/[\s\u00a0\u202f]/g, "").replace(/^\$/, "").replace(/^([+-])\$/, "$1");
    if (/%$/.test(t)) { if (!o.porcentaje) return { error: "porcentaje donde se espera un importe", original: x }; t = t.slice(0, -1); }
    if (!PATRON[f].test(t)) return { error: "«" + x + "» no es un número válido en formato " + C.FORMATOS_NUMERO[f], original: x };
    const v = Number(f === "es-AR" ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, ""));
    return Number.isFinite(v) ? { v } : { error: "«" + x + "» no es un número finito", original: x };
  };
  C.formatoDeSeparador = sep => sep === ";" ? "es-AR" : "punto";
  const numTexto = (x, fmt) => { const r = C.leerNumero(x, fmt, { guionVacio: true, porcentaje: true }); return r.error ? NaN : r.v; };
  const TIPO_TXT = t => { t = sinAcento(t); return /^ingreso|^venta/.test(t) ? "ingreso" : /^costo/.test(t) ? "costo" : /^gasto/.test(t) ? "gasto" : /^parametro/.test(t) ? "parametro" : null; };
  const slug = s => sinAcento(s).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "cuenta";
  // valida fila por fila: devuelve [{fila, id, nombre, tipo, estado: "ok" | "error" | "parámetro" | "vacía", errores: []}]
  C.validarFilas = function (filas, mapa, sep, desde, formato) {
    const fmt = formato || C.formatoDeSeparador(sep), { campos: K, meses: M } = mapa, out = [], ids = new Set(), g = (f, k) => K[k] == null ? "" : f[K[k]], f0 = (desde || 0) + 1;
    if (mapa.duplicados && mapa.duplicados.length) return [{ fila: f0, estado: "error", errores: ["encabezados repetidos: " + [...new Set(mapa.duplicados)].join(", ")] }];
    if (!M.length) return [{ fila: f0, estado: "error", errores: ["el encabezado no tiene columnas de mes (por ejemplo 2027-01 o ene-27)"] }];
    if (K.nombre == null && K.id == null) return [{ fila: f0, estado: "error", errores: ["falta una columna con el nombre de la cuenta"] }];
    if (K.tipo == null) return [{ fila: f0, estado: "error", errores: ["falta la columna tipo (ingreso, costo o gasto)"] }];
    filas.slice(1).forEach((f, j) => {
      const r = { fila: j + 1 + f0, errores: [] };
      if (!f.some(x => String(x).trim() !== "")) { r.estado = "vacía"; out.push(r); return; }
      r.tipo = TIPO_TXT(g(f, "tipo")); r.nombre = String(g(f, "nombre") || g(f, "id") || "").trim();
      r.id = String(g(f, "id") || "").trim() || slug(r.nombre);
      if (!r.tipo) r.errores.push("tipo «" + g(f, "tipo") + "» no reconocido (ingreso, costo, gasto o parámetro)");
      if (r.tipo === "parametro") { r.estado = "parámetro"; const v = numTexto(f[M[0].i], fmt); if (!Number.isFinite(v)) r.errores.push("el parámetro no tiene un valor numérico en el primer mes"); if (r.errores.length) r.estado = "error"; out.push(r); return; }
      if (!r.nombre) r.errores.push("falta el nombre de la cuenta");
      const mon = sinAcento(g(f, "moneda")); if (mon && !/^(ars|\$|pesos?|\$ ?ar)$/.test(mon)) r.errores.push("moneda «" + g(f, "moneda") + "»: el presupuesto se carga en pesos; para una cuenta en dólares cargá su valor en pesos y su parte en dólares");
      const formulas = M.filter(m => typeof f[m.i] === "string" && f[m.i].startsWith("⚠")).map(m => m.mes);
      if (formulas.length) r.errores.push("celdas con fórmula sin valor guardado o con error en " + (formulas.length > 3 ? formulas.length + " meses" : formulas.join(", ")) + ": abrí el archivo en Excel, guardalo y volvé a importarlo");
      if (!/^[A-Za-z0-9_]{1,40}$/.test(r.id)) r.errores.push("código «" + r.id + "» con caracteres no válidos");
      else if (ids.has(r.id)) r.errores.push("código «" + r.id + "» repetido"); else ids.add(r.id);
      const malos = M.filter(m => !(typeof f[m.i] === "string" && f[m.i].startsWith("⚠"))).filter(m => { const v = numTexto(f[m.i], fmt); return v === null || !Number.isFinite(v); });
      if (malos.length) r.errores.push("sin un número válido en " + malos.slice(0, 3).map(m => m.mes + (String(f[m.i] == null ? "" : f[m.i]).trim() === "" ? " (vacía)" : " («" + f[m.i] + "»)")).join(", ") + (malos.length > 3 ? " y " + (malos.length - 3) + " meses más" : "") + "; formato declarado " + C.FORMATOS_NUMERO[fmt]);
      const rango = (k, lo, hi, nom) => { const v = numTexto(g(f, k), fmt); if (v != null && !(v >= lo && v <= hi)) r.errores.push(nom + " fuera de " + String(lo).replace(".", ",") + " a " + String(hi).replace(".", ",")); return v || 0; };
      const fx = rango("exposicion_fx", 0, 1, "parte en dólares"), ix = rango("indexacion", 0, 1, "parte indexada"); rango("traspaso_fx", 0, 1, "traspaso"); rango("elasticidad", -5, 0, "elasticidad"); rango("rezago_ajuste", 0, 6, "rezago de ajuste"); rango("contado", 0, 1, "parte al contado"); rango("rezago_cobro_pago", 0, 6, "rezago de cobro o pago");
      if (fx <= 1 && ix <= 1 && fx + ix > 1 + 1e-9) r.errores.push("parte en dólares más parte indexada supera 1");
      r.estado = r.errores.length ? "error" : "ok"; out.push(r);
    });
    return out;
  };
  // arma el presupuesto desde filas ya mapeadas; «supuestos» completa el tipo de cambio y la inflación si el archivo no los trae
  C.presupuestoDesdeFilas = function (filas, mapa, nombre, supuestos, sep, desde, formato) {
    const fmt = formato || C.formatoDeSeparador(sep), V = C.validarFilas(filas, mapa, sep, desde, fmt), mal = V.filter(r => r.estado === "error");
    if (mal.length) throw new Error(mal.slice(0, 3).map(r => "fila " + r.fila + ": " + r.errores.join("; ")).join(" · "));
    const { campos: K, meses: M } = mapa, coma = v => v == null ? "" : String(+(+v).toFixed(10)).replace(".", ",");
    const cols = ["id", "nombre", "tipo", "exposicion_fx", "indexacion", "traspaso_fx", "elasticidad", "rezago_ajuste", "contado", "rezago_cobro_pago"];
    const L = [cols.concat(M.map(m => m.mes)).join(";")], vistos = new Set();
    filas.slice(1).forEach((f, j) => {
      const r = V[j]; if (!r || r.estado === "vacía") return;
      const id = r.tipo === "parametro" ? sinAcento(String(f[K.id != null ? K.id : K.nombre])).replace(/\s+/g, "_") : r.id; if (r.tipo === "parametro") vistos.add(id);
      const g = k => K[k] == null ? "" : coma(numTexto(f[K[k]], fmt));
      L.push([id, String(f[K.nombre] != null ? f[K.nombre] : id).replace(/;/g, ","), r.tipo, g("exposicion_fx"), g("indexacion"), g("traspaso_fx"), g("elasticidad"), g("rezago_ajuste"), g("contado"), g("rezago_cobro_pago")].concat(M.map(m => coma(numTexto(f[m.i], fmt)))).join(";"));
    });
    const S = supuestos || {}, vacio = Array(M.length - 1).fill("");
    if (!vistos.has("tipo_cambio")) { if (!(S.tipo_cambio > 0)) throw new Error("el archivo no trae la fila tipo_cambio: indicá el tipo de cambio del presupuesto"); L.push(["tipo_cambio", "", "parametro", "", "", "", "", "", "", ""].concat(M.map(() => coma(S.tipo_cambio))).join(";")); }
    if (!vistos.has("inflacion")) { if (!Number.isFinite(S.inflacion)) throw new Error("el archivo no trae la fila inflacion: indicá la inflación mensual del presupuesto"); L.push(["inflacion", "", "parametro", "", "", "", "", "", "", ""].concat(M.map(() => coma(S.inflacion))).join(";")); }
    if (!vistos.has("caja_inicial") && Number.isFinite(S.caja_inicial)) L.push(["caja_inicial", "", "parametro", "", "", "", "", "", "", "", coma(S.caja_inicial)].concat(vacio).join(";"));
    return C.presupuestoDesdeCsv(L.join("\n"), nombre, "es-AR");
  };
  // plantilla .xlsx legible: encabezados en castellano, una hoja de instrucciones y la empresa de ejemplo como modelo
  C.plantillaXlsx = function () {
    const P = C.presupuestoEjemplo(), cab = ["Código", "Cuenta", "Tipo", "Parte en dólares", "Parte indexada", "Traspaso", "Elasticidad", "Rezago de ajuste", "Parte al contado", "Rezago de cobro o pago"].concat(P.meses);
    const par = (id, n, vals) => [id, n, "parámetro", "", "", "", "", "", "", ""].concat(vals);
    const F = [cab.map(t => ({ t, s: 2 }))].concat(P.cuentas.map(c => { const cp = c.cobro_pago || { contado: 1, rezago: 0 }; return [c.id, c.nombre, c.tipo, c.exposicion_fx || 0, c.indexacion || 0, c.traspaso_fx || 0, c.elasticidad || 0, c.rezago_ajuste || 0, cp.contado, cp.rezago].concat(c.valores); }),
      [par("tipo_cambio", "Tipo de cambio del presupuesto (ARS por USD)", P.tipo_cambio), par("inflacion", "Inflación mensual del presupuesto (%)", P.inflacion), par("caja_inicial", "Caja inicial", [P.caja_inicial])]);
    const I = [["Cómo completar la plantilla"], ["Una fila por cuenta y una columna por mes (de 1 a 36 meses seguidos). Montos sin IVA, en la unidad que elijas (por ejemplo, millones de pesos)."], ["Tipo: ingreso, costo o gasto. Las filas «parámetro» cargan el tipo de cambio y la inflación del presupuesto y la caja inicial."], ["Parte en dólares y parte indexada: proporción entre 0 y 1 de cada costo o gasto que sigue al dólar o a la inflación; sumadas no pueden pasar de 1."], ["Traspaso y elasticidad (ingresos): cuánto de la suba del dólar va al precio (0 a 1) y cuánto caen las ventas si sube el precio (0 o negativa)."], ["Rezagos: meses que tarda en ajustarse la cuenta y en cobrarse o pagarse la parte que no es al contado (0 a 6)."], ["Las filas de ejemplo son de una empresa ficticia: reemplazalas por las tuyas. El archivo se lee en tu navegador y no se envía."]].map(r => [{ t: r[0], s: 2 }]);
    return libroXlsx([["Presupuesto", hoja(F, 26)], ["Instrucciones", hoja(I, 120)]]);
  };

  /* ---------- Excel con fórmulas ---------- */
  const xe = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const col = n => { let t = ""; n++; while (n) { const r = (n - 1) % 26; t = String.fromCharCode(65 + r) + t; n = Math.floor((n - 1) / 26); } return t; };
  function hoja(filas, anchos) {
    const rows = filas.map((f, i) => '<row r="' + (i + 1) + '">' + f.map((c, j) => {
      if (c == null || c === "") return "";
      const ref = col(j) + (i + 1);
      // Revisión 16 (197): fecha real de Excel (número de serie con formato dd/mm/aaaa)
      if (typeof c === "object" && c.d != null) return '<c r="' + ref + '" s="3"><v>' + c.d + "</v></c>";
      if (typeof c === "object" && c.f) return '<c r="' + ref + '"' + (c.s ? ' s="' + c.s + '"' : ' s="1"') + "><f>" + xe(c.f) + "</f>" + (fin(c.v) ? "<v>" + c.v + "</v>" : "") + "</c>";
      if (typeof c === "object" && c.t != null) return '<c r="' + ref + '" t="inlineStr" s="' + (c.s || 2) + '"><is><t>' + xe(c.t) + "</t></is></c>";
      if (typeof c === "number") return '<c r="' + ref + '" s="1"><v>' + c + "</v></c>";
      return '<c r="' + ref + '" t="inlineStr"><is><t>' + xe(c) + "</t></is></c>";
    }).join("") + "</row>").join("");
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="' + (anchos || 34) + '" customWidth="1"/><col min="2" max="60" width="12" customWidth="1"/></cols><sheetData>' + rows + "</sheetData></worksheet>";
  }
  function libroXlsx(Hs) {   // [[nombre de hoja, xml de la hoja]] → libro .xlsx
    const enc = u => new TextEncoder().encode(u);
    const wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + Hs.map((h, i) => '<sheet name="' + h[0] + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join("") + '</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>';
    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + Hs.map((h, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join("") + '<Relationship Id="rId' + (Hs.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    const st = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><i/><sz val="9"/><color rgb="FF555555"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf numFmtId="164" applyNumberFormat="1"/><xf fontId="1" applyFont="1"/><xf numFmtId="165" applyNumberFormat="1"/></cellXfs></styleSheet>';
    const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + Hs.map((h, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("") + "</Types>";
    const root = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    return C.zipAlmacenado([["[Content_Types].xml", enc(ct)], ["_rels/.rels", enc(root)], ["xl/workbook.xml", enc(wb)], ["xl/_rels/workbook.xml.rels", enc(rels)], ["xl/styles.xml", enc(st)]].concat(Hs.map((h, i) => ["xl/worksheets/sheet" + (i + 1) + ".xml", enc(h[1])])));
  }
  C.libroXlsx = libroXlsx;
  C.hojaXlsx = hoja;
  // Número de serie de Excel para una fecha AAAA-MM-DD (días desde el 30/12/1899)
  C.serieExcel = f => Math.round((Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +(f.slice(8, 10) || 1)) - Date.UTC(1899, 11, 30)) / 864e5);
  C.xlsxEmpresa = function (p, resultados) {
    const M = p.meses.length, enc = u => new TextEncoder().encode(u), Hs = [];
    // Presupuesto: parámetros de cada cuenta (columnas B a H) y valores base por mes (desde la columna I)
    const C0 = 8, mc = m => col(C0 + m);
    const P = [["Cuenta", "Tipo", "Parte dolarizada", "Parte indexada", "Traspaso al precio", "Elasticidad", "Contado", "Rezago cobro o pago"].concat(p.meses)];
    p.cuentas.forEach(c => { const cp = c.cobro_pago || { contado: 1, rezago: 0 }; P.push([c.nombre || c.id, c.tipo, c.exposicion_fx || 0, c.indexacion || 0, c.traspaso_fx || 0, c.elasticidad || 0, cp.contado, cp.rezago].concat(valoresBase(c))); });
    const fp = P.length + 2; P.push([], ["Tipo de cambio del presupuesto ($/US$)", "", "", "", "", "", "", ""].concat(p.tipo_cambio), ["Inflación del presupuesto (% mensual)", "", "", "", "", "", "", ""].concat(p.inflacion),
      ["Caja inicial", "", p.caja_inicial || 0], ["Cuentas por cobrar iniciales", "", p.cxc_inicial || 0], ["Cuentas por pagar iniciales", "", p.cxp_inicial || 0]);
    const d = p.deuda || { saldo_inicial: 0, tasa_mensual: 0, amortizacion: Array(M).fill(0), desembolsos: Array(M).fill(0) };
    P.push(["Deuda: saldo inicial", "", d.saldo_inicial], ["Deuda: tasa mensual (%)", "", d.tasa_mensual], ["Deuda: amortización", "", "", "", "", "", "", ""].concat(d.amortizacion), ["Deuda: desembolsos", "", "", "", "", "", "", ""].concat(d.desembolsos));
    P.push([], [{ t: "Unidad: " + p.unidad + ", sin IVA. Los datos del presupuesto son privados: este archivo se armó en el navegador.", s: 2 }]);
    const fTC = fp, fInf = fp + 1, fCaja = fp + 2, fCxc = fp + 3, fCxp = fp + 4, fDs = fp + 5, fDt = fp + 6, fDa = fp + 7, fDd = fp + 8;
    Hs.push(["Presupuesto", hoja(P, 38)]);
    // una hoja por escenario, con fórmulas que leen el presupuesto y la fila de supuestos del propio escenario
    resultados.forEach((r, k) => {
      const s = r.escenario, pa = s.parametros || {}, F = [["Concepto"].concat(p.meses)], nombreH = "Esc" + (k + 1), cm = m => col(1 + m), B = "Presupuesto!";
      F.push(["Desvío del tipo de cambio (%)"].concat(r.camino.tc)); F.push(["Inflación del escenario (% mensual)"].concat(r.camino.inflacion));
      F.push(["Factor del tipo de cambio"].concat(p.meses.map((_, m) => ({ f: "1+" + cm(m) + "2/100", v: 1 + r.camino.tc[m] / 100 }))));
      let ir = 1; const irs = p.meses.map((_, m) => (ir *= (1 + r.camino.inflacion[m] / 100) / (1 + p.inflacion[m] / 100)));
      F.push(["Índice relativo de precios"].concat(p.meses.map((_, m) => ({ f: (m ? cm(m - 1) + "5*" : "") + "(1+" + cm(m) + "3/100)/(1+" + B + mc(m) + fInf + "/100)", v: irs[m] }))));
      const fila = { fx: 4, ip: 5 }, filaCuenta = {};
      p.cuentas.forEach((c, j) => {
        const rp = j + 2, cc = r.cuentas[j], rz = cc.rezago_ajuste, i = F.length + 1; filaCuenta[c.id] = i;
        const tras = pa.traspaso_fx != null ? String(pa.traspaso_fx) : B + "E" + rp;
        F.push([(c.nombre || c.id) + " (" + c.tipo + ")"].concat(p.meses.map((_, m) => {
          const fl = m - rz >= 0 ? cm(m - rz) + "$" + fila.fx : "1", il = m - rz >= 0 ? cm(m - rz) + "$" + fila.ip : "1", base = B + mc(m) + rp;
          if (c.tipo !== "ingreso") return { f: base + "*(1+" + B + "C" + rp + "*(" + fl + "-1)+" + B + "D" + rp + "*(" + il + "-1))", v: cc.valores[m] };
          const pr = "(1+" + tras + "*(" + fl + "-1)+" + B + "D" + rp + "*(" + il + "-1))";
          return { f: base + "*" + pr + "*MAX(0,1+" + B + "F" + rp + "*(" + pr + "-1))", v: cc.valores[m] };
        })));
      });
      const suma = (tipo, k_) => p.meses.map((_, m) => ({ f: p.cuentas.filter(c => c.tipo === tipo).map(c => cm(m) + filaCuenta[c.id]).join("+") || "0", v: r.filas[k_][m] }));
      const fI = F.length + 1; F.push(["Ingresos"].concat(suma("ingreso", "ingresos"))); F.push(["Costos"].concat(suma("costo", "costos"))); F.push(["Gastos"].concat(suma("gasto", "gastos")));
      const fE = F.length + 1; F.push(["EBITDA"].concat(p.meses.map((_, m) => ({ f: cm(m) + fI + "-" + cm(m) + (fI + 1) + "-" + cm(m) + (fI + 2), v: r.filas.ebitda[m] }))));
      F.push(["Margen EBITDA"].concat(p.meses.map((_, m) => ({ f: "IF(" + cm(m) + fI + "=0,0," + cm(m) + fE + "/" + cm(m) + fI + ")", v: r.filas.margen[m] == null ? 0 : r.filas.margen[m] }))));
      const flujo = (tipos, ini, k_) => p.meses.map((_, m) => ({ f: p.cuentas.filter(c => tipos.includes(c.tipo)).map((c, _j) => { const j = p.cuentas.indexOf(c), rp = j + 2, cp = c.cobro_pago || { contado: 1, rezago: 0 }, rf = filaCuenta[c.id]; return B + "G" + rp + "*" + cm(m) + rf + (cp.rezago >= 1 && m - cp.rezago >= 0 ? "+(1-" + B + "G" + rp + ")*" + cm(m - cp.rezago) + rf : ""); }).join("+") + (m === 0 ? "+" + B + "C" + ini : ""), v: r.filas[k_][m] }));
      const fCo = F.length + 1; F.push(["Cobros"].concat(flujo(["ingreso"], fCxc, "cobros"))); F.push(["Pagos"].concat(flujo(["costo", "gasto"], fCxp, "pagos")));
      const fCO = F.length + 1; F.push(["Caja operativa"].concat(p.meses.map((_, m) => ({ f: cm(m) + fCo + "-" + cm(m) + (fCo + 1), v: r.filas.caja_operativa[m] }))));
      const fDe = F.length + 1; F.push(["Deuda al cierre"].concat(p.meses.map((_, m) => ({ f: (m ? cm(m - 1) + fDe : B + "C" + fDs) + "+" + B + mc(m) + fDd + "-" + B + mc(m) + fDa, v: r.filas.deuda[m] }))));
      const fIn = F.length + 1; F.push(["Intereses"].concat(p.meses.map((_, m) => ({ f: (m ? cm(m - 1) + fDe : B + "C" + fDs) + "*" + B + "C" + fDt + "/100", v: r.filas.intereses[m] }))));
      const fFi = F.length + 1; F.push(["Financiamiento neto"].concat(p.meses.map((_, m) => ({ f: B + mc(m) + fDd + "-" + B + mc(m) + fDa + "-" + cm(m) + fIn, v: r.filas.financiamiento[m] }))));
      F.push(["Resultado después de intereses"].concat(p.meses.map((_, m) => ({ f: cm(m) + fE + "-" + cm(m) + fIn, v: r.filas.resultado[m] }))));
      const fCF = F.length + 1; F.push(["Caja final"].concat(p.meses.map((_, m) => ({ f: (m ? cm(m - 1) + fCF : B + "C" + fCaja) + "+" + cm(m) + fCO + "+" + cm(m) + fFi, v: r.filas.caja_final[m] }))));
      const fXC = F.length + 1; F.push(["Cuentas por cobrar"].concat(p.meses.map((_, m) => ({ f: (m ? cm(m - 1) + fXC : B + "C" + fCxc) + "+" + cm(m) + fI + "-" + cm(m) + fCo, v: r.filas.cxc[m] }))));
      F.push(["Cuentas por pagar"].concat(p.meses.map((_, m) => ({ f: (m ? cm(m - 1) + (fXC + 1) : B + "C" + fCxp) + "+" + cm(m) + (fI + 1) + "+" + cm(m) + (fI + 2) + "-" + cm(m) + (fCo + 1), v: r.filas.cxp[m] }))));
      F.push(["Caja final en dólares"].concat(p.meses.map((_, m) => ({ f: cm(m) + fCF + "/(" + B + mc(m) + fTC + "*" + cm(m) + "4)", v: r.dolares.caja_final[m] }))));
      F.push([], [{ t: r.nombre + " · " + s.tipo + " · " + s.clase, s: 2 }].concat([]));
      for (const t of r.supuestos) F.push([{ t, s: 2 }]);
      F.push([{ t: r.interpretacion, s: 2 }]);
      Hs.push([nombreH, hoja(F, 38)]);
      r._filasXlsx = { ebitda: fE, caja: fCF, cxc: fXC, hoja: nombreH };
    });
    const Cmp = [["Escenario", "Tipo", "Clase", "EBITDA total", "Caja final", "Cuentas por cobrar al cierre", "Margen EBITDA"]];
    resultados.forEach(r => { const h = r._filasXlsx, ult = col(M); Cmp.push([r.nombre, r.tipo, r.clase, { f: "SUM(" + h.hoja + "!B" + h.ebitda + ":" + ult + h.ebitda + ")", v: r.totales.ebitda }, { f: h.hoja + "!" + ult + h.caja, v: r.totales.caja_final }, { f: h.hoja + "!" + ult + h.cxc, v: r.totales.cxc_final }, { f: "IF(SUM(" + h.hoja + "!B" + (h.ebitda - 3) + ":" + ult + (h.ebitda - 3) + ")=0,0,D" + (Cmp.length + 1) + "/SUM(" + h.hoja + "!B" + (h.ebitda - 3) + ":" + ult + (h.ebitda - 3) + "))", v: r.totales.margen }]); delete r._filasXlsx; });
    Cmp.push([], [{ t: "Escenarios condicionales con supuestos explícitos: no son pronósticos ni efectos causales y no llevan probabilidad. Las fórmulas leen la hoja Presupuesto; los rezagos de cobro, pago y ajuste quedan fijos en las fórmulas.", s: 2 }]);
    Hs.unshift(["Comparación", hoja(Cmp, 30)]);
    return libroXlsx(Hs);
  };

  /* PDF con supuestos y comparación de escenarios */
  C.pdfEmpresa = function (p, resultados, sens) {
    const n = v => v == null ? "–" : C.fmtInforme(v, ""), pct = v => v == null ? "–" : C.fmtInforme(v * 100, "%") + "%";
    const bloques = [{ h: "Comparación de escenarios" }, { tabla: { cols: ["Escenario", "EBITDA total", "Margen", "Caja final", "Por cobrar", "Por pagar"], anchos: [143, 70, 60, 70, 80, 80], filas: resultados.map(r => [r.nombre, n(r.totales.ebitda), pct(r.totales.margen), n(r.totales.caja_final), n(r.totales.cxc_final), n(r.totales.cxp_final)]) } },
      { p: "Montos en " + p.unidad + ", sin IVA. Las identidades contables (caja, cuentas por cobrar y por pagar) cierran en todos los escenarios." }];
    for (const r of resultados) {
      bloques.push({ h: r.nombre + " · " + r.tipo + " · " + r.clase }, { vinetas: r.supuestos }, { p: r.interpretacion });
      const idx = r.meses.map((_, i) => i).filter(i => r.meses.length <= 12 || i % 3 === 2 || i === r.meses.length - 1);
      const corto = m => ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][Number(m.slice(5)) - 1] + "-" + m.slice(2, 4);
      bloques.push({ tabla: { cols: ["Concepto"].concat(idx.map(i => corto(r.meses[i]))), filas: [["Ingresos", "ingresos"], ["EBITDA", "ebitda"], ["Caja operativa", "caja_operativa"], ["Caja final", "caja_final"], ["Por cobrar", "cxc"]].map(([t, k]) => [t].concat(idx.map(i => n(r.filas[k][i])))) } });
    }
    if (sens) bloques.push({ h: "Sensibilidad" }, { p: sens.nota + " EBITDA total según el traspaso (filas) y el rezago en meses (columnas)." }, { tabla: { cols: ["Traspaso"].concat(sens.rezago.map(r => r + " meses")), filas: sens.filas.map((f, i) => [n(sens.traspaso[i])].concat(f.map(x => n(x.ebitda)))) } });
    bloques.push({ h: "Alcance" }, { p: "Escenarios condicionales con supuestos explícitos: no pronostican ni identifican efectos causales y no llevan probabilidad. Impuestos no incluidos (montos sin IVA). Los datos del presupuesto se procesaron en el navegador y no se enviaron a ningún servidor." });
    return C.pdfSimple({ titulo: "Escenarios de " + p.nombre, subtitulo: p.meses[0] + " a " + p.meses[p.meses.length - 1] + " · " + resultados.length + " escenarios · presupuesto " + (resultados[0] ? resultados[0].presupuesto.huella : ""), pie: "Escenarios de empresa · " + PRES + " · " + ESC, bloques });
  };
})(window.ECO);
