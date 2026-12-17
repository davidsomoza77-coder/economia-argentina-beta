// ECONOMÍA Argentina · motor común de períodos, transformaciones, agregación y fórmulas (revisión 06, puntos 62 a 65).
// Todas las series viven en la malla mensual de buildSeries. Una serie trimestral ocupa solo los cierres (marzo, junio,
// septiembre y diciembre). Los rezagos se cuentan en períodos de la frecuencia de la serie: 1 posición para mensuales,
// 3 para trimestrales y 12 para la variación interanual de cualquiera de las dos. Ningún cálculo crea valores entre cierres.
(function (C) {
  "use strict";
  const fin = x => typeof x === "number" && Number.isFinite(x);
  const frec = s => (s && s.f === "T" ? "T" : "M");
  C.paso = f => (f === "T" ? 3 : 1);
  // ¿la posición i de la malla es un cierre de trimestre? Sin malla explícita se supone que empieza en enero.
  const cierre = (idx, i) => (idx ? ((idx[i] % 12) + 12) % 12 % 3 === 2 : i % 3 === 2);

  /* ---------- Transformaciones con el paso de la frecuencia (63) ---------- */
  C.transformar = function (v, tr, f, opt) {
    const p = C.paso(f), out = v.map(() => null);
    for (let i = 0; i < v.length; i++) {
      const x = v[i]; if (!fin(x)) continue;
      let r = null;
      if (tr === "niv") r = x;
      else if (tr === "log") r = x > 0 ? Math.log(x) : null;
      else if (tr === "vp" || tr === "vi") { const j = i - (tr === "vi" ? 12 : p), a = v[j]; r = j >= 0 && fin(a) && a !== 0 ? (x / a - 1) * 100 : null; }
      else if (tr === "dif") { const a = v[i - p]; r = i - p >= 0 && fin(a) ? x - a : null; }
      else if (tr === "difa") { const a = v[i - 12]; r = i - 12 >= 0 && fin(a) ? x - a : null; }  // diferencia interanual (para tasas: puntos porcentuales)
      else if (tr === "sm12" || tr === "pm12" || tr === "pm3") {
        const meses = tr === "pm3" ? 3 : 12, n = Math.max(1, Math.round(meses / p)); let acc = 0, ok = i - (n - 1) * p >= 0;
        for (let j = 0; ok && j < n; j++) { const z = v[i - j * p]; if (!fin(z)) ok = false; else acc += z; }
        r = ok ? (tr === "sm12" ? acc : acc / n) : null;
      }
      else if (tr === "b100") { const b = opt && opt.base != null ? v[opt.base] : null; r = fin(b) && b !== 0 ? (x / b) * 100 : null; }
      out[i] = fin(r) ? r : null;
    }
    return out;
  };

  /* ---------- Reglas de agregación por serie (64) ---------- */
  // Derivadas cuyo significado no surge del tipo de la serie de origen
  const COMP = ["infm", "dep", "emaem", "cclm", "mepm", "infnuc", "infreg", "infest", "reme"];
  const SUMA = ["resd", "saldo", "remerr"];
  const FIN = ["rprim12", "rfin12", "int12", "bandsup", "bandinf", "embi"];
  const REC = { infa: "ipc", emaea: "emae", ipia: "ipi", isaca: "isac", salra: "salr", sipaa: "sipa", expoa: "expo", impoa: "impo", salnra: "salnrr", usinf: "uscpi" };
  const ETQ = {
    ya: "serie trimestral",
    comp: "variación acumulada en el trimestre (se componen las tasas mensuales)",
    suma: "suma de los 3 meses",
    fin: "cierre del trimestre (último mes)",
    prom: "promedio de los 3 meses",
    promi: "promedio de las variaciones interanuales de los 3 meses (aproximación)"
  };
  ETQ.sinregla = "sin regla de agregación declarada (declarala al crear la fórmula); no se pasa a trimestral";
  ETQ.cociente = "cociente de los agregados trimestrales del numerador y del denominador";
  C.reglaAgreg = function (k, SR, CAT) {
    const s = SR.S[k]; if (!s) return null;
    if (s.f === "T") return { regla: "ya", etiqueta: ETQ.ya };
    if (s.agg) {
      if (s.agg === "rec" && s.recBase) return { regla: "rec", etiqueta: "variación interanual recalculada desde la expresión de base (" + (ETQ[s.recBase.agg] || s.recBase.agg) + ")" };
      if (s.agg === "cociente" && s.coc) return { regla: "cociente", etiqueta: ETQ.cociente + " (numerador: " + ETQ[s.coc.a.agg] + "; denominador: " + ETQ[s.coc.b.agg] + ")" };
      return { regla: s.agg, etiqueta: ETQ[s.agg] || s.agg };
    }
    if (COMP.includes(k) || /% mensual/.test(s.u || "")) return { regla: "comp", etiqueta: ETQ.comp };
    if (SUMA.includes(k)) return { regla: "suma", etiqueta: ETQ.suma };
    if (FIN.includes(k)) return { regla: "fin", etiqueta: ETQ.fin };
    if (REC[k] && SR.S[REC[k]]) { const b = C.reglaAgreg(REC[k], SR, CAT); return { regla: "rec", base: REC[k], etiqueta: "variación interanual recalculada desde " + (/índice/.test(SR.S[REC[k]].u || "") ? "el índice" : "el nivel") + " (" + b.etiqueta + ")" }; }
    const cat = CAT && CAT.series ? CAT.series[s.raw || k] : null, tipo = s.deriv && !s.auto ? null : (cat && cat.tipo) || s.tipo;
    if (tipo === "stock") return { regla: "fin", etiqueta: ETQ.fin };
    if (tipo === "flujo") return { regla: "suma", etiqueta: ETQ.suma };
    if (/variación interanual/i.test(s.n || "")) return { regla: "promi", etiqueta: ETQ.promi };
    return { regla: "prom", etiqueta: ETQ.prom };
  };
  const agrupar = (v, idx, regla) => {
    const out = v.map(() => null);
    if (!["suma", "fin", "comp", "prom", "promi"].includes(regla)) return out;
    for (let i = 2; i < v.length; i++) {
      if (!cierre(idx, i)) continue;
      const w = [v[i - 2], v[i - 1], v[i]]; if (!w.every(fin)) continue;
      const r = regla === "suma" ? w[0] + w[1] + w[2] : regla === "fin" ? w[2] : regla === "comp" ? ((1 + w[0] / 100) * (1 + w[1] / 100) * (1 + w[2] / 100) - 1) * 100 : (w[0] + w[1] + w[2]) / 3;
      out[i] = fin(r) ? r : null;
    }
    return out;
  };
  C.aTrimestral = function (k, SR, CAT) {
    const s = SR?.S?.[k], R = s ? C.reglaAgreg(k, SR, CAT) : null;
    if(!s || !R) return {v:(SR?.idx||[]).map(()=>null),regla:"sinregla",etiqueta:"Serie no disponible",error:"serie_desconocida"};
    if (R.regla === "ya") return { v: s.v.slice(), ...R };
    if (R.regla === "sinregla") return { v: s.v.map(() => null), ...R };
    if (R.regla === "cociente") { const a = agrupar(s.coc.a.v, SR.idx, s.coc.a.agg), b = agrupar(s.coc.b.v, SR.idx, s.coc.b.agg); return { v: a.map((x, i) => (fin(x) && fin(b[i]) && b[i] !== 0 ? x / b[i] : null)), ...R }; }
    if (R.regla === "rec" && s.recBase) return { v: C.transformar(agrupar(s.recBase.v, SR.idx, s.recBase.agg), "vi", "T"), ...R };
    if (R.regla === "rec") { const b = C.aTrimestral(R.base, SR, CAT); return { v: C.transformar(b.v, "vi", "T"), ...R }; }
    const positiva = /^(infm|infnuc|infreg|infest|dep|emaem|cclm|mepm)$/.test(k) || /% mensual/.test(s.u||"") && /inflaci[oó]n|precio|variaci[oó]n/i.test(s.n||"");
    const invalida=R.regla==="comp"&&positiva&&s.v.some(x=>fin(x)&&x<=-100);
    return { v: agrupar(invalida?s.v.map(x=>fin(x)&&x<=-100?null:x):s.v, SR.idx, R.regla === "promi" ? "prom" : R.regla), ...R, ...(invalida?{error:"variacion_fuera_de_dominio"}:{}) };
  };

  /* ---------- Álgebra de unidades (revisión 07, punto 75) ---------- */
  // Una unidad es un mapa de dimensiones con exponentes y una escala: "$ miles" = {ARS: 1} × 10³, "$/US$" = {ARS: 1, USD: −1}.
  // Los porcentajes, puntos, índices y logaritmos son dimensiones propias de cada tipo (no se suman entre sí).
  const ESC = [[1e12, "billones"], [1e9, "miles de millones"], [1e6, "millones"], [1e3, "miles"]];
  const CUR = { ARS: "$", USD: "US$" };
  C.unidad = function (txt) {
    let s = String(txt || "").trim().replace(/^ARS(?: corrientes)?$/i,"pesos").replace(/^USD$/i,"US$"); const d = {}; let e = 1;
    if (!s) return { d, e };
    const tag = x => ({ d: { [x]: 1 }, e: 1 });
    if (/^%/.test(s) || s === "pp" || s === "puntos básicos" || s === "logaritmo" || /^índice/.test(s) || /^\d{4}=100$/.test(s)) return tag(s === "puntos básicos" ? "pb" : s);
    if (/^(\$|US\$)\s*(\/|por)\s*(US\$|\$)$/.test(s)) { const [a, b] = s.split(/\s*(?:\/|por)\s*/); return { d: { [a === "US$" ? "USD" : "ARS"]: 1, [b === "US$" ? "USD" : "ARS"]: -1 }, e: 1 }; }
    let m = /^(miles de millones|billones|millones|miles) de\s+/.exec(s); if (m) { e = ESC.find(z => z[1] === m[1])[0]; s = s.slice(m[0].length); }
    m = /\s+(miles de millones|millones|miles)\b/.exec(s); if (m) { e *= ESC.find(z => z[1] === m[1])[0]; s = s.replace(m[0], ""); }
    m = /\s+por\s+(mes|habitante|año)$/.exec(s); if (m) { d[m[1]] = -1; s = s.slice(0, m.index); }
    if (/\(anualizado\)/.test(s)) { d.anualizado = 1; s = s.replace(/\s*\(anualizado\)/, ""); }
    s = s.trim();
    m = /^(US\$|\$|pesos)(\s+de\s+(.+))?$/.exec(s);
    if (m) { const c = m[1] === "US$" ? "USD" : "ARS"; d[m[3] ? c + " de " + m[3] : c] = 1; return { d, e }; }
    if (s === "" || s === "miles") { d.unidades = 1; return { d, e: s === "miles" ? e * 1e3 : e }; }
    if (s === "personas") { d.personas = 1; return { d, e }; }
    d[s] = (d[s] || 0) + 1; return { d, e };
  };
  const limpiar = d => { const o = {}; Object.keys(d).sort().forEach(k => { if (d[k]) o[k] = d[k]; }); return o; };
  const igualesD = (a, b) => JSON.stringify(limpiar(a)) === JSON.stringify(limpiar(b));
  C.unidadTexto = function (u) {
    const d = limpiar(u.d), ks = Object.keys(d); if (!ks.length) return u.e === 1 ? "" : "×" + u.e;
    const nom = k => { const m = /^(ARS|USD)( de .+)?$/.exec(k); return m ? CUR[m[1]] + (m[2] || "") : k; };
    const pot = (k, x) => nom(k) + (Math.abs(x) === 1 ? "" : "^" + Math.abs(x));
    const anu = d.anualizado === 1; if (anu) { delete d.anualizado; ks.splice(ks.indexOf("anualizado"), 1); }
    const num = ks.filter(k => d[k] > 0).map(k => pot(k, d[k])), den = ks.filter(k => d[k] < 0).map(k => pot(k, d[k]));
    const w = (ESC.find(z => Math.abs(z[0] - u.e) < 1e-9 * u.e) || [])[1];
    let t = (num.length ? num.join("×") : "1") + (u.e === 1 ? "" : w ? " " + w : " ×" + u.e);
    if (den.length) t += "/" + (den.length > 1 ? "(" + den.join("×") + ")" : den[0]);
    return anu ? t + " (anualizado)" : t;
  };
  const combinar = (a, b, sgn) => { const d = Object.assign({}, a.d); Object.keys(b.d).forEach(k => { d[k] = (d[k] || 0) + sgn * b.d[k]; }); return { d: limpiar(d), e: sgn > 0 ? a.e * b.e : a.e / b.e }; };
  const TASA = /^(%|pp|pb)/;

  /* ---------- Fórmulas: intérprete tipado y seguro (62 y 65) ---------- */
  // Gramática (la potencia liga más fuerte que el signo y asocia a la derecha):
  //   expr := term (("+" | "-") term)* ; term := un (("*" | "/") un)* ; un := "-" un | pot ; pot := prim ("^" un)?
  //   prim := número | serie | función "(" expr ("," expr)* ")" | "(" expr ")"
  // Nunca se usa eval ni Function: el texto se convierte en un árbol y el árbol se evalúa con operaciones aritméticas.
  const MAXTOK = 400, MAXPROF = 40, own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const FN = { log: 1, exp: 1, abs: 1, lag: 2, dif: 1, vp: 1, via: 1, prom: 2, idx100: [1, 2], trim: 1, trims: 1, trimf: 1, trimp: 1, trimc: 1 };
  function tokens(src) {
    const out = []; let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      const num = /^(\d+(\.\d+)?|\.\d+)([eE][-+]?\d+)?/.exec(src.slice(i));
      if (num) { out.push({ t: "num", v: Number(num[0]) }); i += num[0].length; continue; }
      const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      if (id) { out.push({ t: "id", v: id[0] }); i += id[0].length; continue; }
      if ("+-*/^(),".includes(c)) { out.push({ t: c }); i++; continue; }
      throw new Error("carácter no permitido: «" + c + "»");
    }
    if (out.length > MAXTOK) throw new Error("la fórmula es demasiado larga (más de " + MAXTOK + " símbolos)");
    return out;
  }
  function parse(src, S) {
    const T = tokens(String(src)); let p = 0, prof = 0;
    const peek = () => T[p], eat = t => { if (!T[p] || T[p].t !== t) throw new Error("se esperaba «" + t + "»"); return T[p++]; };
    const hondo = f => () => { if (++prof > MAXPROF) throw new Error("la fórmula tiene demasiados niveles anidados (más de " + MAXPROF + " de profundidad)"); try { return f(); } finally { prof--; } };
    const expr = hondo(() => { let n = term(); while (peek() && (peek().t === "+" || peek().t === "-")) { const o = T[p++].t; n = { op: o, a: n, b: term() }; } return n; });
    const term = () => { let n = un(); while (peek() && (peek().t === "*" || peek().t === "/")) { const o = T[p++].t; n = { op: o, a: n, b: un() }; } return n; };
    const un = hondo(() => { if (peek() && peek().t === "-") { p++; return { op: "neg", a: un() }; } return pot(); });
    const pot = () => { const n = prim(); if (peek() && peek().t === "^") { p++; return { op: "^", a: n, b: un() }; } return n; };
    const prim = () => {
      const k = peek(); if (!k) throw new Error("la fórmula termina antes de tiempo");
      if (k.t === "num") { p++; return { num: k.v }; }
      if (k.t === "(") { p++; const n = expr(); eat(")"); return n; }
      if (k.t === "id") {
        p++;
        if (peek() && peek().t === "(") {
          if (!own(FN, k.v)) throw new Error("función desconocida: " + k.v);
          p++; const args = [expr()]; while (peek() && peek().t === ",") { p++; args.push(expr()); } eat(")");
          const ar = Array.isArray(FN[k.v]) ? FN[k.v] : [FN[k.v]];
          if (!ar.includes(args.length)) throw new Error(k.v + " lleva " + ar.join(" o ") + " argumento" + (Math.max(...ar) > 1 ? "s" : ""));
          if (k.v === "idx100" && args[1] && !(args[1].num != null && Number.isInteger(args[1].num) && args[1].num >= 190001 && args[1].num <= 210012)) throw new Error("el segundo argumento de idx100 es la fecha base en formato AAAAMM (por ejemplo 202001)");
          if (FN[k.v] === 2 && !(args[1].num != null && Number.isInteger(args[1].num) && args[1].num > 0 && args[1].num < 240)) throw new Error("el segundo argumento de " + k.v + " tiene que ser un entero positivo");
          if (k.v === "trim" && !args[0].ser) throw new Error("trim() se aplica a una serie; para una expresión usá trims, trimf, trimp o trimc");
          return { fn: k.v, args };
        }
        if (!own(S, k.v) || !S[k.v] || !Array.isArray(S[k.v].v)) throw new Error("no existe la serie «" + k.v + "»");
        return { ser: k.v };
      }
      throw new Error("símbolo inesperado «" + k.t + "»");
    };
    const n = expr(); if (p < T.length) throw new Error("sobra «" + (T[p].v ?? T[p].t) + "»"); return n;
  }
  const NOMF = { M: "mensual", T: "trimestral" };
  const NOMA = { comp: "variación mensual", rec: "variación interanual", promi: "variación interanual", prom: "promedio del período", fin: "dato de cierre", suma: "flujo del período" };
  // Evalúa el árbol y devuelve { v, f, u, unidad, agg, recBase, coc, deps, invalidos, avisos }.
  // agg es la regla para pasar a trimestral que surge de la semántica de la expresión (punto 73): null si no se puede deducir.
  // Una fila inválida es la que tenía todos sus datos pero da un resultado no finito.
  function evaluar(ast, S, L, opt) {
    opt = opt || {};
    const idx = opt.idx || null, avisos = [], SRl = { idx, S };
    const ev = n => {
      if (n.num != null) return { v: Array(L).fill(n.num), bad: Array(L).fill(!fin(n.num)), f: null, un: { d: {}, e: 1 }, deps: [], agg: null, cte: true };
      if (n.ser) {
        const s = S[n.ser], R = C.reglaAgreg(n.ser, SRl, opt.CAT) || { regla: null }, out = { v: s.v.slice(0, L).map(x => (fin(x) ? x : null)), bad: Array(L).fill(false), f: frec(s), un: C.unidad(s.u), deps: [n.ser], agg: R.regla === "ya" ? "ya" : R.regla === "sinregla" ? null : R.regla };
        if (R.regla === "rec") out.recBase = s.recBase || (R.base ? { v: S[R.base].v.slice(0, L), agg: C.reglaAgreg(R.base, SRl, opt.CAT).regla } : null);
        if (R.regla === "rec" && !out.recBase) out.agg = null;
        if (R.regla === "cociente") out.coc = s.coc;
        return out;
      }
      const mk = (a, vals, f, un, deps, agg) => { const v = Array(L).fill(null), bad = Array(L).fill(false); for (let i = 0; i < L; i++) { const r = vals(i); if (r === undefined || r === null) { bad[i] = a.some(z => z.bad[i]); continue; } if (fin(r)) v[i] = r; else bad[i] = true; } return { v, bad, f, un, deps, agg: agg === undefined ? null : agg }; };
      const LIN = ["prom", "fin", "suma"];
      if (n.fn) {
        const a = ev(n.args[0]), k = n.args[1] ? n.args[1].num : 1, p = C.paso(a.f), x = a.v, sin = { d: {}, e: 1 };
        const pt = (g, un, agg) => mk([a], i => (x[i] == null ? null : g(x[i])), a.f, un, a.deps, agg);
        if (n.fn === "log") return pt(z => Math.log(z), { d: { logaritmo: 1 }, e: 1 }, a.agg === "fin" ? "fin" : null);
        if (n.fn === "exp") return pt(z => Math.exp(z), sin, null);
        if (n.fn === "abs") return pt(z => Math.abs(z), a.un, a.agg === "fin" ? "fin" : null);
        if (n.fn === "idx100") {
          // Revisión 08, punto 85: un índice normalizado lleva su fecha base en la unidad; solo se combina con otro de la misma base
          let bi = null;
          if (n.args[1]) {
            const ym = n.args[1].num, y = Math.floor(ym / 100), m = ym % 100, t = y * 12 + m - 1;
            if (!idx) throw new Error("idx100 con fecha base necesita el calendario de la plataforma");
            bi = idx.indexOf(t);
            if (m < 1 || m > 12 || bi < 0 || !fin(x[bi]) || x[bi] === 0) throw new Error("idx100: la fecha base " + ym + " no tiene un valor válido de la serie (usá AAAAMM, por ejemplo 202001)");
          } else for (let i = 0; i < L; i++) if (fin(x[i]) && x[i] !== 0) { bi = i; break; }
          const b = bi == null ? null : x[bi], et = bi == null ? "?" : idx ? C.lab(idx[bi]) : "período " + bi;
          const r = mk([a], i => (x[i] == null || b == null ? null : x[i] / b * 100), a.f, { d: { ["índice base " + et + "=100"]: 1 }, e: 1 }, a.deps, ["prom", "fin", "suma"].includes(a.agg) ? a.agg : null);
          r.norm = true; r.base = et; return r;
        }
        if (n.fn === "lag") {
          // Revisión 08, punto 83: el rezago desplaza el valor y todo su linaje (base de la interanual y componentes del cociente),
          // así el agregado trimestral de una expresión rezagada es el agregado rezagado. Nunca se reutilizan metadatos sin desplazar.
          const d = k * p, mover = w => w.map((_, i) => (i - d >= 0 && w[i - d] != null ? w[i - d] : null));
          const r = mk([a], i => (i - d >= 0 && x[i - d] != null ? x[i - d] : null), a.f, a.un, a.deps, a.agg);
          if (a.recBase) r.recBase = { v: mover(a.recBase.v), agg: a.recBase.agg };
          if (a.coc) r.coc = { a: { v: mover(a.coc.a.v), agg: a.coc.a.agg }, b: { v: mover(a.coc.b.v), agg: a.coc.b.agg } };
          r.norm = a.norm; r.base = a.base; r.peso = a.peso;
          if (a.f !== "T" && d % 3 && a.agg && a.agg !== "ya") avisos.push("rezago de " + d + " mes" + (d > 1 ? "es" : "") + ": al pasar a trimestral se agregan ventanas de 3 meses desplazadas " + d + " mes" + (d > 1 ? "es" : "") + ", que no equivalen a rezagar la serie trimestral");
          return r;
        }
        if (n.fn === "dif") return mk([a], i => (x[i] != null && i - p >= 0 && x[i - p] != null ? x[i] - x[i - p] : null), a.f, a.un, a.deps, a.agg === "fin" ? "suma" : null);
        if (n.fn === "vp") return mk([a], i => (x[i] != null && i - p >= 0 && x[i - p] != null ? (x[i] / x[i - p] - 1) * 100 : null), a.f, { d: { "%": 1 }, e: 1 }, a.deps, "comp");
        if (n.fn === "via") { const r = mk([a], i => (x[i] != null && i - 12 >= 0 && x[i - 12] != null ? (x[i] / x[i - 12] - 1) * 100 : null), a.f, { d: { "%": 1 }, e: 1 }, a.deps, LIN.includes(a.agg) ? "rec" : null); if (r.agg) r.recBase = { v: x.slice(), agg: a.agg }; return r; }
        if (n.fn === "prom") return mk([a], i => { if (i - (k - 1) * p < 0) return null; let s = 0; for (let j = 0; j < k; j++) { const z = x[i - j * p]; if (z == null) return null; s += z; } return s / k; }, a.f, a.un, a.deps, a.agg === "prom" ? "prom" : null);
        // pasar de mensual a trimestral con una regla declarada
        if (a.f === "T") throw new Error(n.fn + "() pasa una serie mensual a trimestral y esta ya es trimestral");
        let regla = { trims: "suma", trimf: "fin", trimp: "prom", trimc: "comp" }[n.fn], un = n.fn === "trimc" ? { d: { "%": 1 }, e: 1 } : a.un;
        // Revisión 08, punto 84: trimc compone tasas; solo acepta tasas de variación del período expresadas en %
        if (n.fn === "trimc" && !(a.agg === "comp" && a.un.d["%"] === 1 && Object.keys(a.un.d).length === 1)) throw new Error("trimc() compone tasas de variación del período (por ejemplo vp(x) o la inflación mensual) expresadas en %; " + (a.agg === "rec" || a.agg === "promi" ? "una tasa interanual no se compone: usá trimf o recalculala desde el índice" : /TNA|TEA/.test(C.unidadTexto(a.un)) || a.agg === "prom" && a.un.d["%"] ? "una tasa de interés anual no es una tasa de variación del período: convertila antes o usá trimp" : "esta serie no es una tasa de variación"));
        if (n.fn === "trims" && a.agg && a.agg !== "suma") avisos.push("trims suma los 3 meses de una serie que no es un flujo" + (a.agg === "fin" ? " (es un stock: sumar saldos no tiene interpretación económica)" : "") + "; revisá la regla");
        if (n.fn === "trimf" && a.agg === "suma") avisos.push("trimf toma el último mes de un flujo: deja afuera los otros dos meses del trimestre");
        if (n.fn === "trimp" && a.agg === "comp") avisos.push("trimp promedia tasas de variación mensual: para la variación del trimestre corresponde trimc");
        if (n.fn === "trim") {
          const r = C.aTrimestral(n.args[0].ser, opt.SR || SRl, opt.CAT);
          if (r.regla === "sinregla") throw new Error("la serie «" + n.args[0].ser + "» no tiene regla de agregación declarada; usá trims, trimf, trimp o trimc");
          return { v: r.v.slice(0, L), bad: Array(L).fill(false), f: "T", un: r.regla === "rec" || r.regla === "comp" ? { d: { "%": 1 }, e: 1 } : a.un, deps: a.deps, agg: "ya", regla: r.etiqueta };
        }
        return { v: agrupar(x, idx, regla), bad: Array(L).fill(false), f: "T", un, deps: a.deps, agg: "ya", regla: ETQ[regla] };
      }
      if (n.op === "neg") { const a = ev(n.a); return mk([a], i => (a.v[i] == null ? null : -a.v[i]), a.f, a.un, a.deps, LIN.includes(a.agg) ? a.agg : null); }
      const a = ev(n.a), b = ev(n.b);
      if (a.f && b.f && a.f !== b.f) throw new Error("las series tienen frecuencias distintas (" + NOMF[a.f] + " y " + NOMF[b.f] + "). Pasá la mensual a trimestral con trim(serie), trims (suma), trimf (cierre), trimp (promedio) o trimc (tasas compuestas)");
      const f = a.f || b.f, deps = [...new Set(a.deps.concat(b.deps))];
      let un, agg = null, fb = 1;
      if (n.op === "+" || n.op === "-") {
        const da = Object.keys(a.un.d).length, db = Object.keys(b.un.d).length;
        if (da && db && !igualesD(a.un.d, b.un.d)) throw new Error("unidades incompatibles: no se puede " + (n.op === "+" ? "sumar" : "restar") + " «" + C.unidadTexto(a.un) + "» con «" + C.unidadTexto(b.un) + "». Si querés comparar trayectorias, normalizá cada serie con idx100(x)");
        if (da && db && Object.keys(a.un.d).some(k => TASA.test(k)) && a.agg && b.agg && a.agg !== b.agg && !(a.cte || b.cte)) throw new Error("tasas de distinta naturaleza: no se puede " + (n.op === "+" ? "sumar" : "restar") + " una tasa de tipo «" + (NOMA[a.agg] || a.agg) + "» con una de tipo «" + (NOMA[b.agg] || b.agg) + "»; llevá las dos a la misma base antes de combinarlas");
        if (a.agg && b.agg && [a.agg, b.agg].sort().join() === "fin,suma") avisos.push("se combina un stock (saldo a una fecha) con un flujo (movimiento del período); revisá que la operación tenga sentido económico");
        if (da && db && a.un.e !== b.un.e) { fb = b.un.e / a.un.e; avisos.push("se convirtió «" + C.unidadTexto(b.un) + "» a «" + C.unidadTexto(a.un) + "» (factor " + fb + ")"); }
        if (a.norm && b.norm) { const fm = z => String(+(z == null ? 1 : z).toPrecision(6)).replace(".", ","); avisos.push("indicador compuesto de índices con base " + (a.base || b.base) + "=100: pesos " + fm(a.peso) + " y " + fm(n.op === "-" ? -(b.peso == null ? 1 : b.peso) : b.peso) + " (revisá que sumen lo que buscás)"); }
        un = da ? a.un : b.un;
        agg = a.cte ? (["prom", "fin"].includes(b.agg) ? b.agg : null) : b.cte ? (["prom", "fin"].includes(a.agg) ? a.agg : null) : (a.agg === b.agg && LIN.includes(a.agg) ? a.agg : null);
      } else if (n.op === "*" || n.op === "/") {
        un = combinar(a.un, b.un, n.op === "*" ? 1 : -1);
        if (a.cte || b.cte) { const o = a.cte ? b : a; agg = LIN.includes(o.agg) && !(n.op === "/" && a.cte) ? o.agg : null; }
        else if (n.op === "/" && LIN.includes(a.agg) && LIN.includes(b.agg)) agg = "cociente"; // solo cocientes de niveles (flujos, stocks, promedios); un cociente de tasas pide regla
      } else {
        const ex = n.b.num;
        if (Object.keys(a.un.d).length && !(ex != null && Number.isInteger(ex))) throw new Error("solo se puede elevar una magnitud con unidad a un exponente entero constante");
        un = ex != null && Number.isInteger(ex) ? { d: limpiar(Object.fromEntries(Object.entries(a.un.d).map(([k, x]) => [k, x * ex]))), e: Math.pow(a.un.e, ex) } : { d: {}, e: 1 };
        agg = ex === 1 ? a.agg : null;
      }
      const r = mk([a, b], i => { const x = a.v[i], y = b.v[i] == null ? null : b.v[i] * fb; if (x == null || y == null) return null; return n.op === "+" ? x + y : n.op === "-" ? x - y : n.op === "*" ? x * y : n.op === "/" ? (y === 0 ? NaN : x / y) : Math.pow(x, y); }, f, un, deps, agg);
      if (agg === "cociente") r.coc = { a: { v: a.v.slice(), agg: a.agg }, b: { v: b.v.slice(), agg: b.agg } };
      r.norm = a.norm || b.norm; r.cte = a.cte && b.cte; r.base = a.base || b.base;
      if ((n.op === "*" || n.op === "/") && (a.cte || b.cte) && (a.norm || b.norm)) { const c = a.cte ? a.v.find(fin) : b.v.find(fin), o = a.cte ? b : a; r.peso = (o.peso == null ? 1 : o.peso) * (n.op === "/" && b.cte ? 1 / c : c); }
      return r;
    };
    const r = ev(ast);
    const agg = r.f === "T" ? "ya" : r.agg || null;
    return { v: r.v, f: r.f || "M", u: C.unidadTexto(r.un), unidad: r.un, agg, recBase: agg === "rec" ? r.recBase : null, coc: agg === "cociente" ? r.coc : null, deps: r.deps, invalidos: r.bad.filter(Boolean).length, regla: r.regla || (agg && agg !== "ya" ? (agg === "cociente" ? ETQ.cociente : ETQ[agg]) : null), avisos: [...new Set(avisos)] };
  }
  const deps = n => (n.ser ? [n.ser] : n.fn ? n.args.flatMap(deps) : n.op ? deps(n.a).concat(n.b ? deps(n.b) : []) : []);
  // Crea una serie a partir de una fórmula; rechaza una fórmula que no deja ningún valor finito.
  function crear(src, S, L, opt) {
    const ast = parse(src, S), r = evaluar(ast, S, L, opt);
    if (!r.v.some(fin)) throw new Error("la fórmula no da ningún valor finito válido" + (r.invalidos ? " (" + r.invalidos + " períodos fuera del dominio de las operaciones)" : " (revisá que las series tengan períodos en común)"));
    return Object.assign(r, { formula: String(src), motor: 1 });
  }
  // Campos que se guardan en la serie creada a partir de una fórmula
  const serie = r => ({ v: r.v, f: r.f === "T" ? "T" : undefined, u: r.u, agg: r.f === "T" ? undefined : r.agg || "sinregla", recBase: r.recBase || undefined, coc: r.coc || undefined, dep: r.deps.join(", ") });
  // Portabilidad (revisión 07, punto 77): orden topológico de un conjunto de fórmulas que pueden depender unas de otras.
  // Devuelve las definiciones en un orden en que cada una se puede crear después de sus dependencias; avisa ciclos.
  function ordenar(defs) {
    const K = new Map(defs.map(d => [d.key, d])), out = [], est = {};
    const refs = d => { const T = tokens(d.expr); return T.filter((z, i) => z.t === "id" && !(T[i + 1] && T[i + 1].t === "(")).map(z => z.v).filter(v => K.has(v)); };
    const visita = (d, camino) => {
      if (est[d.key] === 2) return; if (est[d.key] === 1) throw new Error("las fórmulas tienen una dependencia circular: " + camino.concat(d.key).join(" → "));
      est[d.key] = 1; refs(d).forEach(r => visita(K.get(r), camino.concat(d.key))); est[d.key] = 2; out.push(d);
    };
    defs.forEach(d => visita(d, []));
    return out;
  }
  const huella = d => C.hashStr ? C.hashStr([d.expr, d.unidad || "", d.regla || "auto", d.motor || 1].join("|")) : null;
  C.formula = { parse, evaluar, crear, deps, FN, tokens, serie, ordenar, huella };

  /* ---------- Especificación de un análisis (68) ---------- */
  // Un objeto versionado describe lo que se ve en el comparador y se usa igual para el gráfico, la exportación y la regresión.
  /* Revisión 14 (UX-29 y UX-30): AnalysisSpec versión 2. Cada serie lleva su propia transformación y su eje; la versión 1
     (lista de identificadores con una transformación común) se migra sin pérdida. Orden económico: primero se lleva cada serie
     a la frecuencia común (agregando niveles), después se transforma, una sola vez. */
  C.ESPEC_VERSION = 2;
  C.normalizarEspec = function (sp) {
    if (!sp) return sp;
    const ser = (sp.series || []).map(x => typeof x === "string" ? { k: x, tr: sp.transformacion || "niv" } : { k: x.k || x.serie, tr: x.tr || x.transformacion || sp.transformacion || "niv", eje: x.eje || "auto" });
    return Object.assign({}, sp, { version: 2, series: ser.map(z => Object.assign({ eje: "auto" }, z)), claves: ser.map(z => z.k), trs: ser.map(z => z.tr) });
  };
  C.aplicarEspec = function (spec0, SR, CAT) {
    const spec = C.normalizarEspec(spec0), keys = spec.claves, trs = spec.trs;
    const fq = keys.some(k => SR.S[k] && SR.S[k].f === "T") ? "T" : spec.frecuencia || "M";
    let M = keys.map(k => (fq === "T" ? C.aTrimestral(k, SR, CAT) : { v: SR.S[k].v.slice(), regla: "mensual", etiqueta: "mensual" }));
    const reglas = M.map(z => z.etiqueta);
    let I = SR.idx.map((_, i) => i).filter(i => fq !== "T" || cierre(SR.idx, i));
    const tr = trs.every(t => t === trs[0]) ? trs[0] : "mixta";
    let V = M.map((z, j) => (trs[j] === "b100" ? z.v.slice() : C.transformar(z.v, trs[j], fq)));
    // ventana visible primero (revisión 07, punto 74): últimos meses, desde y hasta
    const ultimo = Math.max(-1, ...I.filter(i => V.some(a => fin(a[i]))));
    if (spec.meses) I = I.filter(i => SR.idx[ultimo] - SR.idx[i] < spec.meses);
    if (spec.desde != null) I = I.filter(i => SR.idx[i] >= spec.desde);
    if (spec.hasta != null) I = I.filter(i => SR.idx[i] <= spec.hasta);
    I = I.filter(i => i <= ultimo);
    // la base 100 es la primera observación común, finita y distinta de cero dentro de la ventana (o la base explícita guardada)
    let base = null, sinBase = false;
    const jb = trs.map((t, j) => t === "b100" ? j : -1).filter(j => j >= 0);
    if (jb.length) {  // la base 100 es común a las series que la piden
      const valida = i => jb.every(j => fin(V[j][i]) && V[j][i] !== 0);
      const bi = spec.base != null && I.some(i => SR.idx[i] === spec.base && valida(i)) ? SR.idx.indexOf(spec.base) : I.find(valida);
      if (bi == null) { sinBase = true; jb.forEach(j => { V[j] = V[j].map(() => null); }); } else { base = SR.idx[bi]; jb.forEach(j => { V[j] = C.transformar(V[j], "b100", fq, { base: bi }); }); }
    }
    I = I.filter(i => V.some(a => fin(a[i])));
    const comun = I.filter(i => V.every(a => fin(a[i])));
    return { fq, V, I, comun, reglas, base, sinBase, trs, claves: keys, tr, desde: comun.length ? SR.idx[comun[0]] : null, hasta: comun.length ? SR.idx[comun[comun.length - 1]] : null,
      sinComun: !comun.length ? (I.length ? "las series no tienen períodos en común con datos en la ventana elegida" : "no hay datos en la ventana elegida") : null };
  };

  /* ---------- Vigencia por indicador y fuente (revisión 08, punto 88) ---------- */
  // Tres dimensiones separadas: el estado conceptual del indicador (lo decide el catálogo con evidencia), el estado del canal
  // de descarga (activo, falla temporal, canal discontinuado, sin conector) y la frescura del último dato. Una falla temporal
  // del conector nunca cambia el estado del indicador.
  C.estadoSerie = function (m, ultimo, f, hoyMes, lag) {
    m = m || {};
    const vg = m.vigencia || {}, ind = vg.indicador || "vigente";
    const canales = vg.canales || [], activo = canales.filter(c => c.estado === "activo").pop(), ultimoCanal = canales[canales.length - 1];
    const conector = m.error ? "falla temporal" : activo ? "activo" : ultimoCanal ? ultimoCanal.estado : "activo";
    const cerrado = hoyMes - 1, atraso = ultimo == null ? null : Math.max(0, cerrado - ultimo - (f === "T" ? 2 : 0));
    const esperado = lag != null ? lag : m.rezago_esperado != null ? m.rezago_esperado : f === "T" ? 6 : 3;
    const frescura = atraso == null ? "sin datos" : ind === "indicador discontinuado" ? "histórica" : atraso <= esperado ? "al día" : "demorada";
    const partes = [];
    partes.push(ind === "vigente" ? "Indicador vigente" : ind === "sustituido" ? "Indicador sustituido" + (vg.sustituto ? " por " + vg.sustituto : "") : "Indicador discontinuado" + (vg.desde ? " desde " + C.lab(C.mi(vg.desde)) : ""));
    if (vg.motivo) partes[0] += " (" + vg.motivo + ")";
    if (conector === "falla temporal") partes.push("la última consulta a la fuente falló" + (m.error && m.error.detalle ? " (" + m.error.detalle + ")" : "") + "; se muestra la última versión válida");
    else if (conector === "canal discontinuado" || conector === "sin conector") partes.push("canal de descarga: " + conector + (ultimoCanal && ultimoCanal.motivo ? " (" + ultimoCanal.motivo + ")" : "") + (vg.fuente_alternativa ? "; fuente original: " + vg.fuente_alternativa : ""));
    else if (activo && canales.length > 1) partes.push("se descarga de " + activo.fuente + (activo.desde ? " desde " + C.lab(C.mi(activo.desde)) : ""));
    if (frescura === "demorada") partes.push("dato demorado: el último es de " + (f === "T" ? C.labQ(ultimo + 2) : C.lab(ultimo)) + ", con " + atraso + " meses de atraso (lo habitual es hasta " + esperado + ")");
    if (vg.referencia) partes.push(vg.referencia);
    if (m.manual_desde) partes.push("desde " + C.lab(C.mi(m.manual_desde)) + " se carga a mano desde la publicación oficial");
    return { indicador: ind, conector, frescura, atraso, esperado, texto: partes.join("; ") + "." };
  };

  /* Revisión 09, punto 96: identidad canónica de los insumos de un modelo. Cubre la serie (o fórmula), su frecuencia, unidad,
     cada fecha del tramo con dato (de la primera a la última, con los faltantes como NA), la transformación, la política de
     faltantes, la versión del motor y la especificación. No depende de otras series: agregar una serie ajena no la cambia.
     El motor Python (motor/series_temporales.py) arma el mismo texto y verifica que la huella coincida. */
  /* Insumo de un modelo a partir de su especificación: serie o fórmula, conversión a trimestral con la misma regla que el
     comparador y la regresión, y rango. Lo usan la página y el exportador del motor Python (motor/exportar_series.js). */
  C.insumoModelo = function (sp, SR, CAT) {
    let s, id;
    if (sp.formula) {
      const r = C.formula.crear(sp.formula, SR.S, SR.idx.length, { idx: SR.idx, SR, CAT });
      s = Object.assign({ n: sp.nombre || sp.formula, deriv: true }, C.formula.serie(r)); id = "fx:" + sp.formula;
      if (r.avisos && r.avisos.length) s.avisos = r.avisos;
    } else {
      s = SR.S[sp.serie]; id = sp.serie;
      if (!s) throw new Error("no existe la serie " + sp.serie);
    }
    let f = s.f === "T" ? "T" : "M", v = s.v, regla = null;
    if (sp.frecuencia === "T" && f === "M") {
      const SRx = { idx: SR.idx, S: Object.assign({}, SR.S, { __x: s }) }, q = C.aTrimestral("__x", SRx, CAT);
      v = q.v; f = "T"; regla = q.etiqueta || q.regla;
    } else if (sp.frecuencia === "M" && f === "T") throw new Error("una serie trimestral no se desagrega a mensual");
    if (sp.desde || sp.hasta) {
      const a = sp.desde ? C.mi(sp.desde) : -Infinity, b = sp.hasta ? C.mi(sp.hasta) : Infinity;
      v = v.map((x, i) => (SR.idx[i] >= a && SR.idx[i] <= b ? x : null));
    }
    return { id, s: { n: s.n, u: s.u, f, v, regla, avisos: s.avisos || null } };
  };
  /* Revisión 10, punto 107: límites de un archivo importado antes de interpretarlo. */
  C.LIMITES_RESULTADO = { bytes: 5e6, profundidad: 12, cadena: 4000, elementos: 20000 };
  C.revisarJSON = function (texto) {
    if (typeof texto !== "string" || texto.length > C.LIMITES_RESULTADO.bytes) throw new Error("el archivo supera el tamaño máximo (5 MB)");
    let o; try { o = JSON.parse(texto); } catch (e) { throw new Error("el archivo no es JSON válido o está truncado"); }
    const pila = [[o, 0]]; let n = 0;
    while (pila.length) {
      const [x, d] = pila.pop(); if (++n > 2e6) throw new Error("el archivo tiene demasiados elementos");
      if (d > C.LIMITES_RESULTADO.profundidad) throw new Error("el archivo está anidado demasiado profundo");
      if (typeof x === "string" && x.length > C.LIMITES_RESULTADO.cadena && d > 1) throw new Error("hay un texto demasiado largo");
      if (Array.isArray(x)) { if (x.length > C.LIMITES_RESULTADO.elementos) throw new Error("hay una lista demasiado larga"); x.forEach(v => pila.push([v, d + 1])); }
      else if (x && typeof x === "object") Object.keys(x).forEach(k => pila.push([x[k], d + 1]));
    }
    return o;
  };
  /* Revisión 11: la validación completa y la huella de los resultados están en contrato.js (ECO.validarContrato y
     ECO.verificarContrato), con el esquema compartido con Python. */
  C.ESPEC_INSUMOS = ["transformacion", "estacional", "seleccion", "orden", "orden_estacional", "tendencia", "desde", "hasta", "frecuencia"];
  C.textoInsumos = function (id, s, idx, spec, version) {
    if (!s || !s.v) return null;
    const T = s.f === "T", pos = [];
    idx.forEach((t, i) => { if (!T || t % 12 % 3 === 2) pos.push(i); });
    const ok = i => s.v[i] != null && Number.isFinite(s.v[i]);
    const a = pos.findIndex(ok); if (a < 0) return null;
    let b = pos.length - 1; while (!ok(pos[b])) b--;
    const ym = t => Math.floor(t / 12) + "-" + String(t % 12 + 1).padStart(2, "0");
    const f10 = x => { const r = x.toFixed(10); return r === "-0.0000000000" ? "0.0000000000" : r; };
    const esp = C.ESPEC_INSUMOS.map(k => k + "=" + (spec[k] == null ? "" : Array.isArray(spec[k]) ? spec[k].join(",") : typeof spec[k] === "boolean" ? (spec[k] ? 1 : 0) : spec[k])).join(",");
    return ["ecoarg-insumos-v1", "serie=" + id, "f=" + (T ? "T" : "M"), "u=" + (s.u || ""), "espec=" + esp, "na=kalman", "motor=" + version,
      pos.slice(a, b + 1).map(i => ym(idx[i]) + ":" + (ok(i) ? f10(s.v[i]) : "NA")).join(";")].join("|");
  };
  /* Revisión 12, punto 121: vigencia de un resultado publicado frente a los datos del release, compartida por el laboratorio,
     la cointegración y los informes. Recalcula la huella de insumos con los datos, fechas, transformación, frecuencia, política
     de faltantes y versión del motor, y la compara con la publicada. No recalcula ninguna estadística. */
  C.sha32 = async function (t) {
    if (!(typeof crypto !== "undefined" && crypto.subtle)) throw new Error("este navegador no permite calcular huellas en esta página");
    const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
    return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
  };
  C.vigenciaArima = async function (r, SR, CAT, version) {
    try {
      const sp = Object.assign({}, r.especificacion || {}, r.formula ? { formula: r.formula } : { serie: r.serie });
      const { id, s } = C.insumoModelo(sp, SR, CAT), t = C.textoInsumos(id, s, SR.idx, sp, version);
      if (!t) return { estado: "no verificable", texto: "No hay datos de la serie en el release publicado." };
      const h = await C.sha32(t);
      return h === r.huella_insumos ? { estado: "vigente", texto: "Los insumos coinciden con los datos publicados (huella " + h.slice(0, 12) + ")." }
        : { estado: "obsoleto", texto: "Los datos de esta serie cambiaron desde el cálculo (huella publicada " + String(r.huella_insumos).slice(0, 12) + ", actual " + h.slice(0, 12) + "): el modelo es anterior a los datos y se recalcula en la próxima actualización." };
    } catch (e) { return { estado: "no verificable", texto: "No se pudo rearmar la serie: " + e.message }; }
  };
  const espV = v => v == null ? "" : typeof v === "boolean" ? (v ? 1 : 0) : Array.isArray(v) ? v.join(",") : v;
  C.vigenciaVecm = async function (m, SR, CAT, CO) {
    try {
      const e = m.especificacion || {}, vs0 = m.variables.map(v => ({ serie: v.serie, transformacion: v.transformacion }));
      const partes = vs0.map(v => { const vs = Object.assign({}, v, { desde: e.desde || null, hasta: e.hasta || null }, e.frecuencia ? { frecuencia: e.frecuencia } : {}), { id, s } = C.insumoModelo(vs, SR, CAT); return C.textoInsumos(id, s, SR.idx, vs, CO.version_motor_insumos || "2.0.0"); });
      if (partes.some(p => !p)) return { estado: "no verificable", texto: "Falta alguna serie en el release publicado." };
      const txt = partes.join("\n") + "\ncoint:" + ["rezagos", "rango", "senal", "deterministico"].map(c => c + "=" + espV(e[c])).join(",") + "|version=" + CO.version;
      const h = await C.sha32(txt);
      return h === m.huella_insumos ? { estado: "vigente", texto: "Vigente: los insumos coinciden con los datos publicados (huella " + h.slice(0, 12) + ")." }
        : { estado: "obsoleto", texto: "Desactualizado: los datos de alguna de estas series cambiaron desde el cálculo; se recalcula en la próxima actualización." };
    } catch (e) { return { estado: "no verificable", texto: "No se pudo verificar: " + e.message }; }
  };
})(window.ECO);
