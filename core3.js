// Núcleo de cálculo, tercera parte (v13): modelos macro y de organización industrial de manual.
// Todos son lineales o tienen solución cerrada, salvo OA-DA (raíz unidimensional) y el ciclo de stop-and-go (simulación).
(function (C) {
  "use strict";
  /* Raíz de una función continua en [lo, hi] por bisección, con controles: extremos finitos, cambio de signo,
     raíz en un extremo, valores no numéricos, residuo final y tope de iteraciones. Devuelve { ok, x, fx, it, msg }:
     cuando ok es false, x es NaN y msg explica el motivo, así los modelos no informan un equilibrio que no existe. */
  C.root = (f, lo, hi, o = {}) => {
    const maxIt = o.maxIt || 200, xtol = o.xtol ?? 1e-12, ftol = o.ftol ?? 1e-7, fail = msg => ({ ok: false, x: NaN, fx: NaN, it: 0, msg });
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return fail("Los extremos del intervalo no son finitos.");
    if (lo > hi) [lo, hi] = [hi, lo];
    let flo = f(lo), fhi = f(hi);
    if (!Number.isFinite(flo) || !Number.isFinite(fhi)) return fail("La función no da un valor numérico en un extremo del intervalo.");
    if (flo === 0) return { ok: true, x: lo, fx: 0, it: 0, msg: "" };
    if (fhi === 0) return { ok: true, x: hi, fx: 0, it: 0, msg: "" };
    if ((flo > 0) === (fhi > 0)) return fail("La función no cambia de signo en el intervalo: no hay una raíz garantizada.");
    const scale = Math.max(1, Math.abs(flo), Math.abs(fhi));
    let it = 0, m = (lo + hi) / 2, fm = f(m);
    for (; it < maxIt; it++) {
      m = (lo + hi) / 2; fm = f(m);
      if (!Number.isFinite(fm)) return fail("La función no da un valor numérico dentro del intervalo.");
      if (fm === 0) break;
      if ((fm > 0) === (flo > 0)) { lo = m; flo = fm; } else { hi = m; fhi = fm; }
      if (hi - lo <= xtol * (1 + Math.abs(m))) { m = (lo + hi) / 2; fm = f(m); break; }
    }
    if (!Number.isFinite(fm)) return fail("La función no da un valor numérico en la solución.");
    if (Math.abs(fm) > ftol * scale) return fail(it >= maxIt ? "No convergió en el máximo de iteraciones." : "El cambio de signo corresponde a una discontinuidad, no a una raíz.");
    return { ok: true, x: m, fx: fm, it, msg: "" };
  };
  // Compatibilidad: devuelve la raíz o NaN si no hay raíz válida.
  const bisect = (f, lo, hi, it = 200) => { const r = C.root(f, lo, hi, { maxIt: it }); return r.ok ? r.x : NaN; };
  C.bisect = bisect;

  /* ---------- IS-LM, economía cerrada (Hicks 1937) ----------
     IS: Y = c0 + c (Y − T) + I0 − b i + G    LM: M/P = k Y − h i
     Con piso de tasa cero: si la tasa de equilibrio es negativa, la LM es horizontal en i = 0 (trampa de liquidez). */
  C.islm = p => {
    const A = p.c0 - p.c * p.T + p.I0 + p.G, m = p.M / p.P, D = p.h * (1 - p.c) + p.b * p.k;
    if (!(p.c >= 0 && p.c < 1 && p.h > 0 && p.k > 0 && p.b >= 0 && p.P > 0)) return { err: "Parámetros fuera de rango." };
    let Y = (p.h * A + p.b * m) / D, i = (p.k * Y - m) / p.h, trap = false;
    if (p.zlb && i < 0) { trap = true; i = 0; Y = A / (1 - p.c); }
    const mulG = trap ? 1 / (1 - p.c) : p.h / D, mulM = trap ? 0 : p.b / D / p.P;
    return { Y, i, A, m, trap, mulG, mulM, mulSimple: 1 / (1 - p.c), crowd: 1 - mulG * (1 - p.c), C: p.c0 + p.c * (Y - p.T), I: p.I0 - p.b * i };
  };
  C.islmCurves = (p, Ys) => ({ IS: Ys.map(Y => ({ x: Y, y: (p.c0 - p.c * p.T + p.I0 + p.G - (1 - p.c) * Y) / p.b })), LM: Ys.map(Y => ({ x: Y, y: Math.max(p.zlb ? 0 : -Infinity, (p.k * Y - p.M / p.P) / p.h) })) });

  /* ---------- Oferta y demanda agregadas ----------
     DA: la combinación (Y, P) que equilibra IS-LM.  OA: P = Pe (1 + μ) exp((Y − Yn) / θ) / (1 + μ0).
     Expectativas adaptativas (Pe = P del período anterior) o racionales (Pe = precio de largo plazo con la política anunciada). */
  C.daY = (p, P) => C.islm({ ...p, P, zlb: false }).Y;
  C.oada = (p, sh, H = 30) => {
    const mk = (1 + (p.mu || 0)) / (1 + (p.mu0 || 0));
    const pLR = q => { const A = q.c0 - q.c * q.T + q.I0 + q.G, D = q.h * (1 - q.c) + q.b * q.k, Yn = q.Yn; const den = Yn * D - q.h * A; return den > 0 ? q.b * q.M / den : null; };
    const p0 = { ...p }, P0 = pLR(p0);
    if (P0 == null) return { err: "Con estos parámetros no hay un nivel de precios de largo plazo positivo: la demanda autónoma sola ya supera al producto potencial." };
    const out = []; let Pprev = P0;
    for (let t = 0; t <= H; t++) {
      const q = { ...p0 }; let mkt = 1, Yn = p0.Yn;
      if (t >= 1) { if (sh.k === "G") q.G += sh.z; else if (sh.k === "M") q.M *= 1 + sh.z / 100; else if (sh.k === "I") q.I0 -= sh.z; else if (sh.k === "mu") mkt = 1 + sh.z / 100; else if (sh.k === "Yn") Yn = p0.Yn * (1 + sh.z / 100); }
      if (sh.k === "mu" && sh.temp && t > 1) mkt = 1;
      if (sh.k === "G" && sh.temp && t > 1) q.G = p0.G;
      const qLR = { ...q, Yn }, PLR = pLR(qLR);
      const Pe = p.exp === "rac" ? (PLR ?? Pprev) * (sh.k === "mu" ? mkt : 1) : Pprev;
      const f = lp => { const P = Math.exp(lp); return lp - Math.log(Pe * mk * mkt) - (C.daY(q, P) - Yn) / p.theta; };
      const lp = bisect(f, Math.log(Pe) - 8, Math.log(Pe) + 8);
      if (!Number.isFinite(lp)) return { err: "No se encontró un nivel de precios que iguale oferta y demanda en el período " + t + "." };
      const P = Math.exp(lp), Y = C.daY(q, P), r = C.islm({ ...q, P, zlb: false });
      out.push({ t, Y, P, i: r.i, Yn, Pe, pi: t ? (P / Pprev - 1) * 100 : 0, PLR, res: f(lp) }); Pprev = P;
    }
    return { path: out, P0, mk };
  };

  /* ---------- Oligopolio: Stackelberg, Bertrand diferenciado y colusión con juegos repetidos ---------- */
  // Demanda inversa P = a − b Q, costos marginales c1 (líder) y c2 (seguidor).
  // Cournot con esquinas: se iteran las mejores respuestas, que con demanda lineal son una contracción (pendiente −1/2).
  C.cournot2 = p => {
    const { a, b, c1, c2 } = p; let q1 = 0, q2 = 0;
    for (let k = 0; k < 200; k++) { q1 = Math.max(0, (a - c1 - b * q2) / (2 * b)); q2 = Math.max(0, (a - c2 - b * q1) / (2 * b)); }
    const Q = q1 + q2, P = a - b * Q; return { q1, q2, Q, P, pi1: (P - c1) * q1 + 0, pi2: (P - c2) * q2 + 0 };
  };
  // Stackelberg: el líder maximiza sabiendo que el seguidor responde q2 = máx(0, (a − c2 − b q1)/(2b)). Como esa respuesta tiene un quiebre,
  // se evalúan el candidato interior de cada tramo, el quiebre y el cero, y se elige el de mayor beneficio factible.
  C.stackelberg = p => {
    const { a, b, c1, c2 } = p;
    if (!(b > 0) || ![a, c1, c2].every(Number.isFinite)) return { err: "Parámetros de demanda o costos inválidos." };
    const br2 = q => Math.max(0, (a - c2 - b * q) / (2 * b)), br1 = q => Math.max(0, (a - c1 - b * q) / (2 * b));
    const pi1 = q => (a - b * (q + br2(q)) - c1) * q, kink = Math.max(0, (a - c2) / b);
    const cand = [0, kink, (a - 2 * c1 + c2) / (2 * b), (a - c1) / (2 * b)].filter(q => Number.isFinite(q) && q >= 0);
    let q1 = 0, best = 0; cand.forEach(q => { const v = pi1(q); if (v > best + 1e-12) { best = v; q1 = q; } });
    const q2 = br2(q1), Q = q1 + q2, P = a - b * Q;
    return { q1, q2, Q, P, pi1: (P - c1) * q1 + 0, pi2: (P - c2) * q2 + 0, cour: C.cournot2(p), br2, br1, excl: q2 === 0 && q1 > 0, nadie: Q === 0 };
  };
  // Bertrand con productos diferenciados: q_i = A − p_i + d p_j, 0 ≤ d < 1 (d mide la sustituibilidad).
  // Hay ventas rentables solo si A > (1 − d) c; fuera de ese dominio el modelo informa que no hay mercado.
  C.bertrandDiff = p => {
    const { A, c, d } = p;
    if (!(d >= 0 && d < 1)) return { err: "El grado de sustitución tiene que estar entre 0 y 1 (sin incluir el 1)." };
    const br = pj => (A + d * pj > c ? (A + c + d * pj) / 2 : null);
    if (!(A > (1 - d) * c)) return { viable: false, pN: null, qN: 0, piN: 0, pM: null, qM: 0, piM: 0, lerner: null, br, msg: "Con este costo ninguna empresa puede vender cubriendo su costo marginal: no hay ventas rentables ni en competencia ni coludiendo (hace falta A > (1 − d) c)." };
    const pN = (A + c) / (2 - d), qN = A - (1 - d) * pN, pM = (A + (1 - d) * c) / (2 * (1 - d)), qM = A - (1 - d) * pM;
    return { viable: true, pN, qN, piN: (pN - c) * qN, pM, qM, piM: (pM - c) * qM, br, lerner: (pN - c) / pN };
  };
  // Colusión sostenida con estrategias de gatillo (Friedman 1971): n empresas Cournot simétricas, demanda P = a − b Q.
  C.collusion = p => {
    const { a, b, c, n } = p, s = a - c;
    const qm = s / (2 * b * n), pim = s * s / (4 * b * n);
    const qd = (s - b * (n - 1) * qm) / (2 * b), Pd = a - b * (qd + (n - 1) * qm), pid = (Pd - c) * qd;
    const pic = s * s / (b * (n + 1) ** 2);
    const dC = n === 1 ? 0 : (pid - pim) / (pid - pic), dB = n === 1 ? 0 : 1 - 1 / n;
    return { qm, pim, qd, pid, pic, dC, dB, rC: dC > 0 ? (1 / dC - 1) * 100 : Infinity, rB: dB > 0 ? (1 / dB - 1) * 100 : Infinity };
  };

  /* ---------- Sobrerreacción del tipo de cambio (Dornbusch 1976) ----------
     m − p = φ y − λ i;  i = i* + θ (ē − e);  ṗ = π [u + δ (e − p) + (γ − 1) y − σ i].  Todo en logaritmos (×100 = %). */
  C.dornbusch = (p, sh, H = 24, dt = 0.25) => {
    const { lam, del, sig, pi: pp } = p, a = pp * (del + sig / lam), th = (a + Math.sqrt(a * a + 4 * pp * del / lam)) / 2;
    const lr = q => { const pb = q.m + lam * q.is - p.phi * p.y, eb = pb + (sig * q.is + (1 - p.gam) * p.y - q.u) / del; return { pb, eb }; };
    const s0 = { m: 0, is: p.is0, u: 0 }, s1 = { ...s0 }; if (sh.k === "m") s1.m += sh.z / 100; else if (sh.k === "is") s1.is += sh.z / 100; else if (sh.k === "u") s1.u += sh.z / 100;
    const L0 = lr(s0), L1 = lr(s1), path = [];
    for (let k = -2; k <= H / dt; k++) {
      const t = k * dt;
      if (t < 0) { path.push({ t, e: L0.eb, p: L0.pb, i: s0.is, q: L0.eb - L0.pb }); continue; }
      const pt = L1.pb + (L0.pb - L1.pb) * Math.exp(-th * t), et = L1.eb - (pt - L1.pb) / (lam * th), it = s1.is + (pt - L1.pb) / lam;
      path.push({ t, e: et, p: pt, i: it, q: et - pt });
    }
    const e0 = path.find(z => z.t === 0).e, over = (e0 - L0.eb) - (L1.eb - L0.eb);
    return { th, half: Math.log(2) / th, path, L0, L1, jump: e0 - L0.eb, lrMove: L1.eb - L0.eb, over };
  };

  /* ---------- Crisis de balanza de pagos (Krugman 1979; versión lineal de Flood y Garber 1984) ----------
     M = D + R,  M = β S − α Ṡ (paridad de poder de compra y de tasas, con tasa externa normalizada),  Ḋ = μ.
     El tipo de cambio sombra es S̃ = D / β + α μ / β²; el ataque ocurre cuando S̃ = S̄. */
  C.krugman = p => {
    const { S, beta, alpha, mu, R0, Rmin } = p, D0 = beta * S - R0, Ratk = (Rmin || 0) + alpha * mu / beta;
    if (mu <= 0) return { noAttack: true, D0, Ratk };
    const T = Math.max(0, (R0 - Ratk) / mu), Tex = (R0 - (Rmin || 0)) / mu;
    const H = Math.max(T * 1.6, T + 6), N = 240, path = [];
    for (let k = 0; k <= N; k++) {
      const t = H * k / N, D = D0 + mu * t;
      if (t < T) path.push({ t, R: R0 - mu * t, S, Ssh: D / beta + alpha * mu / beta ** 2 - (Rmin || 0) / beta });
      else { const Ssh = (D - (Rmin || 0)) / beta + alpha * mu / beta ** 2; path.push({ t, R: Rmin || 0, S: Ssh, Ssh }); }
    }
    return { T, Tex, Ratk, attack: Ratk - (Rmin || 0), path, D0, adelanto: Tex - T, deprec: mu / beta / S * 100 };
  };

  /* ---------- Señoreaje e impuesto inflacionario (Cagan 1956) ----------
     Demanda de dinero m = κ e^{−α π}, señoreaje de estado estacionario s = (π + g) κ e^{−α π}, con π continua anual. */
  C.cagan = p => {
    const { kap, alpha, g, d } = p, s = pi => (pi + g) * kap * Math.exp(-alpha * pi), piMax = 1 / alpha - g, sMax = s(Math.max(piMax, -g));
    const curve = []; for (let k = 0; k <= 200; k++) { const pi = -g + (Math.max(4 / alpha, 0.5)) * k / 200; curve.push({ pi, s: s(pi), inf: (Math.exp(pi) - 1) * 100 }); }
    let lo = null, hi = null;
    if (d != null && d > 0 && d <= sMax) { lo = bisect(x => s(x) - d, -g, Math.max(piMax, -g)); hi = bisect(x => d - s(x), Math.max(piMax, -g), Math.max(piMax, -g) + 40 / alpha); if (!Number.isFinite(lo)) lo = null; if (!Number.isFinite(hi)) hi = null; }
    const it = pi => pi * kap * Math.exp(-alpha * pi);
    return { piMax, sMax, infMax: (Math.exp(piMax) - 1) * 100, curve, lo, hi, infLo: lo != null ? (Math.exp(lo) - 1) * 100 : null, infHi: hi != null ? (Math.exp(hi) - 1) * 100 : null, feasible: d == null || d <= sMax, s, it };
  };
  /* ---------- Economía dependiente (Swan 1960; Salter 1959) ----------
     Demanda de bienes locales: Y = (1 − m) A + x0 + x1 e;  exportaciones netas: NX = x0 + x1 e − m A.
     Equilibrio interno: Y = Yp.  Equilibrio externo: NX = NX*. */
  C.swan = p => {
    const { m, x0, x1, Yp, NXs } = p, IB = A => (Yp - x0 - (1 - m) * A) / x1, EB = A => (NXs - x0 + m * A) / x1;
    const A = Yp - NXs, e = (NXs - x0 + m * A) / x1, Y = q => (1 - m) * q.A + x0 + x1 * q.e, NX = q => x0 + x1 * q.e - m * q.A;
    const zone = q => { const y = Y(q) - Yp, n = NX(q) - NXs; return (y > 0 ? "inflación" : "desempleo") + " y " + (n < 0 ? "déficit externo" : "superávit externo"); };
    return { IB, EB, A, e, Y, NX, zone };
  };

  /* ---------- Ciclo de stop-and-go (Braun y Joy 1968; Diamand 1972) ----------
     Precio P = e^θ W^{1−θ}; salario real ω = (W/e)^θ; participación salarial s = ℓ ω.
     Y = Ā / (1 − cπ − (cw − cπ) s): la devaluación baja el salario real y, como los asalariados consumen más, contrae la demanda.
     Importaciones M = m Y q^{−εm}; exportaciones X = X̄ q^{εx} con q = e/P.  Reservas: R' = R + X − M.
     Política: se expande el gasto mientras hay reservas; cuando caen bajo el mínimo, se devalúa y se ajusta el gasto. */
  C.stopGo = (p, H = 48) => {
    let e = 1, W = 1, A = p.A0, R = p.R0, Pprev = 1, phase = "go"; const out = [];
    const Yof = (A, w) => A / (1 - p.cp - (p.cw - p.cp) * p.l * w);
    for (let t = 0; t < H; t++) {
      const P = Math.pow(e, p.th) * Math.pow(W, 1 - p.th), w = Math.pow(W / e, p.th), q = e / P;
      const Y = Yof(A, w), X = p.X * Math.pow(q, p.ex), M = p.m * Y * Math.pow(q, -p.em), inf = (P / Pprev - 1) * 100;
      out.push({ t, Y, R, X, M, ca: X - M, w, q, e, P, inf, A, phase });
      R += X - M; Pprev = P;
      let dev = false;
      if (R < p.Rmin && phase === "go") { e *= 1 + p.dev / 100; A *= 1 - p.cut / 100; phase = "stop"; dev = true; }
      else if (phase === "stop" && R > p.Rgo) phase = "go";
      if (phase === "go" && !dev) A *= 1 + p.g / 100;
      W *= Math.pow((Math.pow(e, p.th) * Math.pow(W, 1 - p.th)) / P, p.idx);
      if (phase === "go") W *= 1 + (p.rec || 0) * (1 - Math.pow(W / e, p.th)); // en la fase expansiva los salarios recuperan parte de lo perdido
      out[out.length - 1].dev = dev;
    }
    const devs = out.filter(z => z.dev).length;
    return { path: out, devs, Yof };
  };
})(window.ECO);
