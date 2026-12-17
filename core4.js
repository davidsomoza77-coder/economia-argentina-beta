// Núcleo de cálculo, cuarta parte (v14): comercio internacional y condición de Marshall-Lerner.
// Dos países (Local y Resto del mundo) y dos bienes: alimentos (A) y manufacturas (M). El precio de las manufacturas es el numerario.
(function (C) {
  "use strict";
  const bis = C.bisect;
  // Raíz en escala logarítmica para precios relativos; devuelve NaN si no hay raíz válida (ver C.root).
  const logBis = (f, lo = 1e-4, hi = 1e4) => Math.exp(bis(lx => f(Math.exp(lx)), Math.log(lo), Math.log(hi), 300));

  /* ---------- Modelo ricardiano (Ricardo 1817; versión de dos países y dos bienes) ----------
     a: requerimientos unitarios de trabajo. β: proporción del gasto en alimentos (preferencias Cobb-Douglas). */
  C.ricardo = q => {
    const c = [{ aA: q.aA, aM: q.aM, L: q.L }, { aA: q.aAx, aM: q.aMx, L: q.Lx }], b = q.beta, k = p => b / ((1 - b) * p);
    const r = c.map(z => z.aA / z.aM);
    const i1 = r[0] <= r[1] ? 0 : 1, i2 = 1 - i1, c1 = c[i1], c2 = c[i2], lo = r[i1], hi = r[i2];
    const Q = [{ A: 0, M: 0 }, { A: 0, M: 0 }]; let p, caso;
    if (Math.abs(lo - hi) < 1e-12) { p = lo; caso = "igual"; c.forEach((z, j) => { const sh = b; Q[j].A = sh * z.L / z.aA; Q[j].M = (1 - sh) * z.L / z.aM; }); }
    else {
      const x = (c1.L / c1.aA) / (c2.L / c2.aM), pd = b / ((1 - b) * x);
      if (pd <= lo) { p = lo; caso = "diversifica " + i1; const QM2 = c2.L / c2.aM, kk = k(lo), QM1 = (c1.L - c1.aA * kk * QM2) / (c1.aA * kk + c1.aM); Q[i1] = { A: (c1.L - c1.aM * QM1) / c1.aA, M: QM1 }; Q[i2] = { A: 0, M: QM2 }; }
      else if (pd >= hi) { p = hi; caso = "diversifica " + i2; const QA1 = c1.L / c1.aA, kk = k(hi), QM2 = (c2.L + c2.aA * QA1) / (c2.aA * kk + c2.aM); Q[i1] = { A: QA1, M: 0 }; Q[i2] = { A: kk * QM2 - QA1, M: QM2 }; }
      else { p = pd; caso = "especialización completa"; Q[i1] = { A: c1.L / c1.aA, M: 0 }; Q[i2] = { A: 0, M: c2.L / c2.aM }; }
    }
    const out = c.map((z, j) => {
      const w = Math.max(p / z.aA, 1 / z.aM), I = w * z.L, CA = b * I / p, CM = (1 - b) * I, Va = (1 / z.aM) / Math.pow(r[j], b), Vt = w / Math.pow(p, b);
      return { w, I, QA: Q[j].A, QM: Q[j].M, CA, CM, XA: Q[j].A - CA, rA: r[j], gain: (Vt / Va - 1) * 100, wA: w / p, wM: w };
    });
    return { p, r, caso, ca: i1, c: out, relW: out[0].w / out[1].w, lo, hi, x: (c1.L / c1.aA) / (c2.L / c2.aM) };
  };

  /* ---------- Heckscher-Ohlin (Heckscher 1919; Ohlin 1933) ----------
     Tecnologías Cobb-Douglas con tierra (T) y trabajo (L): Q_j = T_j^{α_j} L_j^{1−α_j}; los alimentos usan tierra en forma intensiva (α_A > α_M).
     Misma tecnología en los dos países; difieren en la dotación relativa T/L. */
  C.hoProd = (q, p, T, L) => {
    const { aA, aM } = q, cu = (a, om) => Math.pow(1 / a, a) * Math.pow(om / (1 - a), 1 - a);
    const Kc = cu(aA, 1) / cu(aM, 1), om = Math.pow(p / Kc, 1 / (aM - aA)), kA = aA / (1 - aA) * om, kM = aM / (1 - aM) * om, e = T / L;
    let QA, QM, w, r, LA, esp = null;
    if (e >= kA) { esp = "A"; QA = Math.pow(T, aA) * Math.pow(L, 1 - aA); QM = 0; w = (1 - aA) * p * QA / L; r = aA * p * QA / T; LA = L; }
    else if (e <= kM) { esp = "M"; QM = Math.pow(T, aM) * Math.pow(L, 1 - aM); QA = 0; w = (1 - aM) * QM / L; r = aM * QM / T; LA = 0; }
    else { LA = (T - kM * L) / (kA - kM); const LM = L - LA, TA = kA * LA, TM = T - TA; QA = Math.pow(TA, aA) * Math.pow(LA, 1 - aA); QM = Math.pow(TM, aM) * Math.pow(LM, 1 - aM); r = 1 / cu(aM, om); w = om * r; }
    return { QA, QM, w, r, om: w / r, LA, esp, I: p * QA + QM };
  };
  C.ho = q => {
    if (!(q.aA > q.aM)) return { err: "Los alimentos tienen que usar la tierra en forma más intensiva que las manufacturas (participación de la tierra en alimentos mayor que en manufacturas). Con esa elección el modelo no distingue los sectores." };
    if (!(q.aA < 1 && q.aM > 0 && q.T > 0 && q.L > 0 && q.Tx > 0 && q.Lx > 0 && q.beta > 0 && q.beta < 1)) return { err: "Parámetros fuera de rango." };
    const ctry = [[q.T, q.L], [q.Tx, q.Lx]], b = q.beta;
    const eq = list => logBis(p => { let d = 0; list.forEach(([T, L]) => { const z = C.hoProd(q, p, T, L); d += b * z.I / p - z.QA; }); return d; });
    const pa = ctry.map(z => eq([z])), pt = eq(ctry);
    if (![...pa, pt].every(Number.isFinite)) return { err: "No se encontró un precio que vacíe el mercado mundial de alimentos con estos parámetros." };
    const real = (z, p) => ({ w: z.w / Math.pow(p, b), r: z.r / Math.pow(p, b), wA: z.w / p, wM: z.w, rA: z.r / p, rM: z.r });
    const c = ctry.map(([T, L], j) => {
      const a = C.hoProd(q, pa[j], T, L), t = C.hoProd(q, pt, T, L), ra = real(a, pa[j]), rt = real(t, pt), CA = b * t.I / pt;
      return { aut: a, tr: t, pa: pa[j], XA: t.QA - CA, XM: t.QM - (1 - b) * t.I, dW: (rt.w / ra.w - 1) * 100, dR: (rt.r / ra.r - 1) * 100, dWA: (rt.wA / ra.wA - 1) * 100, dWM: (rt.wM / ra.wM - 1) * 100, dRA: (rt.rA / ra.rA - 1) * 100, dRM: (rt.rM / ra.rM - 1) * 100, gain: ((t.I / Math.pow(pt, b)) / (a.I / Math.pow(pa[j], b)) - 1) * 100, e: T / L };
    });
    return { pa, pt, c, fpe: Math.abs(c[0].tr.w / c[1].tr.w - 1) < 1e-6 && Math.abs(c[0].tr.r / c[1].tr.r - 1) < 1e-6 };
  };

  /* ---------- Factores específicos (Viner 1931; Samuelson 1971; Jones 1971) ----------
     Q_M = K^{1−θ} L_M^{θ}, Q_A = T^{1−θ} L_A^{θ}; el trabajo se mueve entre sectores, el capital y la tierra no. */
  C.fe = q => {
    const { K, T, L, PM, PA, th } = q, vm = lm => PM * th * Math.pow(K / lm, 1 - th), va = la => PA * th * Math.pow(T / la, 1 - th);
    if (!(PM > 0 && PA > 0 && K > 0 && T > 0 && L > 0 && th > 0 && th < 1)) return { err: "Los precios internos y las dotaciones tienen que ser positivos." };
    const LM = bis(lm => vm(lm) - va(L - lm), 1e-9 * L, L * (1 - 1e-9)), LA = L - LM, w = vm(LM);
    if (!Number.isFinite(LM)) return { err: "No se encontró una asignación del trabajo que iguale los salarios." };
    return { LM, LA, w, rK: PM * (1 - th) * Math.pow(LM / K, th), rT: PA * (1 - th) * Math.pow(LA / T, th), QM: Math.pow(K, 1 - th) * Math.pow(LM, th), QA: Math.pow(T, 1 - th) * Math.pow(LA, th), vm, va };
  };

  /* ---------- Modelo estándar de comercio (Krugman, Obstfeld y Melitz, cap. 6) ----------
     Fronteras de posibilidades de producción elípticas (Q_A/Ā)² + (Q_M/M̄)² = 1 y preferencias Cobb-Douglas.
     Política del país local: arancel t a las importaciones de manufacturas o subsidio s a las exportaciones de alimentos. */
  // Un país a precios mundiales p (alimentos) y 1 (manufacturas) con cuñas τA y τM: precios internos a = p(1 + τA) y m = 1 + τM.
  // Un arancel es una cuña positiva sobre el bien importado y un subsidio, una cuña positiva sobre el bien exportado.
  // La recaudación neta R = τA p (CA − QA) + τM (CM − QM) vuelve a los consumidores en suma fija (negativa si es un subsidio).
  C.estCountry = (p, z, b, tA = 0, tM = 0) => {
    const a = p * (1 + tA), m = 1 + tM, den = Math.sqrt(a * a * z.A * z.A + m * m * z.M * z.M), QA = a * z.A * z.A / den, QM = m * z.M * z.M / den;
    const Y = a * QA + m * QM, E = (Y - tA * p * QA - tM * QM) / (1 - tA * p * b / a - tM * (1 - b) / m), CA = b * E / a, CM = (1 - b) * E / m;
    const R = tA * p * (CA - QA) + tM * (CM - QM);
    return { QA, QM, CA, CM, XA: QA - CA, XM: QM - CM, U: Math.pow(CA, b) * Math.pow(CM, 1 - b), E, R, a, m, tA, tM };
  };
  // Autarquía de un país: precio relativo interno que vacía su propio mercado.
  C.estAut = (z, b) => logBis(pp => { const c = C.estCountry(pp, z, b); return c.CA - c.QA; });
  // El instrumento se aplica al flujo que existe con libre comercio: el arancel, al bien que el país importa; el subsidio, al que exporta.
  // Si con el arancel ese flujo desaparecería, el arancel es prohibitivo y el país queda en autarquía (no puede invertir el comercio).
  C.estHome = (p, z, b, pol) => {
    const free = C.estCountry(p, z, b), regOf = r => r.XA > 1e-9 ? "expA" : r.XA < -1e-9 ? "expM" : "cero";
    if (!pol || !(pol.t > 0) || !pol.g) return { ...free, reg: regOf(free) };
    const t = pol.t, r = pol.g === "A" ? C.estCountry(p, z, b, t, 0) : C.estCountry(p, z, b, 0, t);
    const ok = pol.k === "tar" ? (pol.g === "M" ? r.XA > 1e-12 : r.XA < -1e-12) : (pol.g === "A" ? r.XA > 1e-12 : r.XA < -1e-12);
    if (ok) return { ...r, reg: regOf(r) };
    if (pol.k === "tar") { const pa = C.estAut(z, b), r0 = C.estCountry(pa, z, b); return { ...r0, XA: 0, XM: 0, CA: r0.QA, CM: r0.QM, U: Math.pow(r0.QA, b) * Math.pow(r0.QM, 1 - b), R: 0, reg: "cero", pInt: pa }; }
    return { ...free, reg: regOf(free) };
  };
  C.est = (q, sh) => {
    const H = { A: q.AH, M: q.MH }, F = { A: q.AF, M: q.MF }, b = q.beta;
    if (![H.A, H.M, F.A, F.M].every(v => v > 0) || !(b > 0 && b < 1)) return { err: "Las capacidades tienen que ser positivas y la proporción del gasto, entre 0 y 1." };
    if (sh) { if (sh.k === "gA") H.A *= 1 + sh.z / 100; if (sh.k === "gM") H.M *= 1 + sh.z / 100; if (sh.k === "fM") F.M *= 1 + sh.z / 100; if (sh.k === "fA") F.A *= 1 + sh.z / 100; }
    let pol = sh && (sh.k === "tar" || sh.k === "sub") && sh.z > 0 ? { k: sh.k, t: sh.z / 100 } : null, aviso = "";
    if (pol) {
      const p0 = logBis(pp => { const h = C.estCountry(pp, H, b), f = C.estCountry(pp, F, b); return h.CA + f.CA - h.QA - f.QA; });
      const x0 = C.estCountry(p0, H, b).XA;
      if (Math.abs(x0) < 1e-9) { aviso = "Con libre comercio el país local no comercia, así que no hay un flujo sobre el cual aplicar el instrumento."; pol = null; }
      else pol.g = pol.k === "tar" ? (x0 > 0 ? "M" : "A") : (x0 > 0 ? "A" : "M");
    }
    const ed = p => { const h = C.estHome(p, H, b, pol), f = C.estCountry(p, F, b); return h.CA + f.CA - h.QA - f.QA; };
    const p = logBis(ed);
    if (!Number.isFinite(p)) return { err: "No se encontró un precio mundial que vacíe los mercados con estos parámetros." };
    const h = C.estHome(p, H, b, pol), f = C.estCountry(p, F, b);
    const tot = h.reg === "expM" ? 1 / p : p; // términos del intercambio: precio de lo que se exporta sobre lo que se importa
    const curves = ps => ps.map(pp => { const hh = C.estHome(pp, H, b, pol), ff = C.estCountry(pp, F, b); return { p: pp, RS: (hh.QA + ff.QA) / (hh.QM + ff.QM), RD: (hh.CA + ff.CA) / (hh.CM + ff.CM) }; });
    return { p, h, f, H, F, pol, reg: h.reg, tot, curves, res: ed(p), aviso };
  };
  /* ---------- Competencia monopolística y comercio (Krugman 1979, 1980; versión de Krugman, Obstfeld y Melitz, cap. 8) ----------
     Demanda de cada empresa Q = S [1/n − b (P − P̄)], costo medio CM = F/Q + c.
     Curva PP: P = c + 1/(b n). Curva CC: CM = n F / S + c. Equilibrio: n = √(S/(bF)), P = c + √(F/(bS)). */
  C.krugmanMC = q => {
    const eq = S => { const n = Math.sqrt(S / (q.b * q.F)), P = q.c + 1 / (q.b * n); return { S, n, P, Q: S / n, AC: q.F / (S / n) + q.c }; };
    const H = eq(q.SH), F = eq(q.SF), I = eq(q.SH + q.SF), sh = q.SH / (q.SH + q.SF);
    const nH = I.n * sh, nF = I.n * (1 - sh), X = nH * I.Q * (1 - sh), M = nF * I.Q * sh;
    return { H, F, I, nH, nF, X, M, gl: (X + M) > 0 ? (1 - Math.abs(X - M) / (X + M)) * 100 : 0, exitH: (1 - nH / H.n) * 100, exitF: (1 - nF / F.n) * 100 };
  };

  /* ---------- Empresas heterogéneas (Melitz 2003; productividades con distribución de Pareto, Chaney 2008) ----------
     σ: elasticidad de sustitución; k: parámetro de Pareto (k > σ − 1); τ: costo de transporte iceberg; f, fx: costos fijos;
     n: socios comerciales simétricos. Normalización: f = 1, δ f_e = 0,2, productividad mínima 1. */
  // Normalización: f = 1, δ f_e = 0,02 y productividad mínima 1. Las fórmulas cerradas valen solo en el régimen interior:
  // corte de autarquía y corte doméstico mayores que el mínimo y exportadoras como subconjunto de las que producen (τ^{σ−1} fx ≥ f).
  // Fuera de ese dominio el modelo se rechaza con una explicación en lugar de truncar los cortes.
  C.melitz = q => {
    const { sig, k, tau, fx, n } = q, f = 1, dfe = q.dfe || 0.02;
    if (!(sig > 1)) return { err: "La elasticidad de sustitución tiene que ser mayor que 1." };
    if (!(k > sig - 1)) return { err: "El parámetro de Pareto k tiene que ser mayor que σ − 1 (ahora k = " + k + " y σ − 1 = " + (sig - 1) + "): si no, la productividad promedio no es finita." };
    if (!(tau >= 1 && fx > 0 && n >= 0)) return { err: "El costo de transporte tiene que ser al menos 1 y el costo fijo de exportar, positivo." };
    const C0 = (sig - 1) / (k - sig + 1) / dfe, ratio = tau * Math.pow(fx / f, 1 / (sig - 1));
    if (n > 0 && ratio < 1) return { err: "Con estos costos exportar es más barato que vender en el mercado propio (τ^(σ−1) fx < f): todas las empresas que producen exportarían y aparecerían empresas que solo exportan, un régimen que este modelo no resuelve." };
    const pa = Math.pow(C0 * f, 1 / k), pd = Math.pow(C0 * (f + n * fx * Math.pow(ratio, -k)), 1 / k), px = pd * ratio;
    if (pa < 1 || pd < 1) return { err: "Con estos parámetros el corte de productividad queda por debajo del mínimo de la distribución: producirían todas las empresas que entran y las fórmulas de corte no valen." };
    const Rd = f * Math.pow(pd, -k), Rx = fx * Math.pow(px, -k), lam = Rd / (Rd + n * Rx);
    const expShare = n > 0 ? Math.pow(px / pd, -k) : 0, expRev = n > 0 ? (Math.pow(px / pd, sig - 1 - k) * Rd + n * Rx) / (Rd + n * Rx) : 0;
    return { pa, pd, px, lam, gain: (pd / pa - 1) * 100, acr: (Math.pow(lam, -1 / k) - 1) * 100, expShare: expShare * 100, exitA: (1 - Math.pow(pa, -k)) * 100, exitT: (1 - Math.pow(pd, -k)) * 100, expRev: expRev * 100, sig, k, fx, n };
  };

  /* ---------- Devaluación y balanza comercial: condición de Marshall-Lerner y curva J ----------
     Balanza comercial en bienes locales, en % de las importaciones iniciales: BC = X₀ q^{εx} − M₀ q^{1−εm}.
     Mejora ante una depreciación real si (X/M) εx + εm > 1. Las elasticidades pasan de su valor de corto al de largo plazo
     con velocidad 1/λ; el traspaso a precios internos erosiona la depreciación real. */
  C.marshallLerner = (q, H = 36) => {
    const out = [];
    for (let t = 0; t <= H; t++) {
      const qq = t === 0 ? 1 : Math.pow(1 + q.d / 100, 1 - q.pt * (1 - Math.exp(-t / 6))), dec = Math.exp(-(t - 1) / q.lam);
      const ex = t === 0 ? q.exL : q.exL + (q.exS - q.exL) * dec, em = t === 0 ? q.emL : q.emL + (q.emS - q.emL) * dec;
      out.push({ t, q: qq, ex, em, tb: (q.xm * Math.pow(qq, ex) - Math.pow(qq, 1 - em)) * 100 });
    }
    const tb0 = (q.xm - 1) * 100, cond = z => q.xm * z.ex + z.em > 1, low = out.slice(1).reduce((a, z) => z.tb < a.tb ? z : a, out[1]);
    const cross = out.find((z, j) => j > 0 && z.tb > tb0);
    return { path: out, tb0, condS: q.xm * q.exS + q.emS > 1, condL: q.xm * q.exL + q.emL > 1, low, cross: cross ? cross.t : null, cond };
  };

  /* ---------- Identidad de los datos ----------
     Huella de 53 bits (cyrb53) sobre el texto JSON de cada conjunto de datos. Cambia si cambia cualquier observación,
     aunque las fechas de cobertura sean las mismas. */
  C.hashStr = (str, seed = 0) => {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
  };
  C.dataHash = obj => C.hashStr(JSON.stringify(obj));
  // Identificador del conjunto de datos: una huella por bloque y una huella global de los bloques base.
  C.dataId = (W = (typeof window !== "undefined" ? window : globalThis)) => {
    const base = { series: W.ECO_DATA, mercado: W.ECO_MERC, provincias: W.ECO_PROV, eph_series: W.EPH_SERIES, eph_aglo: W.EPH_AGLO, eph_trans: W.EPH_TRANS, eph_desoc: W.EPH_DESOC, eph_pobreza: W.EPH_POB };
    const partes = {}; for (const [k, v] of Object.entries(base)) if (v !== undefined) partes[k] = C.dataHash(v);
    const eph = {}; for (const q of Object.keys(W.EPH_Q || {}).sort()) eph[q] = C.dataHash(W.EPH_Q[q]);
    const hog = {}; for (const q of Object.keys(W.EPH_HOG || {}).sort()) hog[q] = C.dataHash(W.EPH_HOG[q]);
    // Identificador canónico: el manifiesto de datos que se genera al publicar (SHA-256 de cada archivo de datos, incluidos todos los
    // trimestres de microdatos de personas y de hogares), que no depende de qué bloques estén cargados ni del orden de carga.
    const M = W.ECO_MANIF;
    return { id: C.hashStr(JSON.stringify(partes)), partes, eph, hog, canon: M ? M.id : null, archivos: M ? M.archivos : null };
  };
})(window.ECO);
