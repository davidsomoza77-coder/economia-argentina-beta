// Núcleo de cálculo, quinta parte (v15): finanzas públicas.
// Bienes públicos y externalidades, teoría de la tributación, federalismo fiscal y deuda pública.
(function (C) {
  "use strict";
  const sum = a => a.reduce((x, y) => x + y, 0);

  /* ---------- Bienes públicos: condición de Samuelson (1954) ----------
     Utilidad cuasilineal U_i = x_i + θ_i ln G, costo marginal constante c. Con m personas de cada uno de los tres tipos.
     Óptimo: Σ θ_i / G = c. Provisión voluntaria (equilibrio de Nash): solo aporta quien más valora el bien, hasta θ_max / G = c. */
  C.samuelson = q => {
    const { th, m, c } = q;
    if (!(c > 0 && m >= 1 && th.every(v => v >= 0) && Math.max(...th) > 0)) return { err: "Las valoraciones tienen que ser no negativas (alguna positiva) y el costo, positivo." };
    const S = m * sum(th), Gs = S / c, Gn = Math.max(...th) / c, W = G => S * Math.log(G) - c * G;
    return { Gs, Gn, dwl: W(Gs) - W(Gn), W, sumMB: G => S / G, mb: th.map(t => G => t / G), ratio: Gn / Gs, aporte: Gn * c, S };
  };

  /* ---------- Equilibrio de Lindahl (1919) ----------
     Dos personas, U_i = x_i + θ_i ln G. Con participaciones τ y 1 − τ en el costo, cada una demanda G_i = θ_i / (τ_i c).
     Equilibrio: τ_A = θ_A / (θ_A + θ_B) y G = (θ_A + θ_B)/c, igual al óptimo de Samuelson.
     Si A declara λ θ_A, su mejor declaración es λ* = máx(0, (θ_A − θ_B)/θ_A): tiene incentivos a subdeclarar. */
  C.lindahl = q => {
    const { tA, tB, c, share } = q;
    if (!(tA > 0 && tB > 0 && c > 0 && share > 0 && share < 1)) return { err: "Las valoraciones y el costo tienen que ser positivos y la participación, estar entre 0 y 1." };
    const sL = tA / (tA + tB), G = (tA + tB) / c, GA = tA / (share * c), GB = tB / ((1 - share) * c);
    const lam = Math.max(0, (tA - tB) / tA), Gmis = (lam * tA + tB) / c;
    const UA = (rep) => tA * Math.log((rep + tB) / c) - (rep / (rep + tB)) * c * ((rep + tB) / c); // utilidad de A (sin la constante) si declara rep
    return { sL, G, GA, GB, lam, Gmis, ganA: UA(lam * tA) - UA(tA), dA: G => tA / (c * G), dB: G => 1 - tB / (c * G), voto: Math.min(GA, GB) };
  };

  /* ---------- Externalidades e impuesto pigouviano (Pigou 1920) ----------
     Demanda P = a − bQ, costo marginal privado c + dQ, daño marginal externo s (h + kQ), con s = 1 si la externalidad es negativa
     y s = −1 si es positiva (beneficio externo). El impuesto (o subsidio) óptimo es igual al daño (o beneficio) marginal en el óptimo. */
  C.pigou = q => {
    const { a, b, c, d, h, k, s, t } = q;
    if (!(b > 0 && d >= 0 && h >= 0 && k >= 0)) return { err: "Pendientes y daño tienen que ser no negativos (y la de la demanda, positiva)." };
    const cl = x => Math.max(0, x), Qm = cl((a - c) / (b + d)), Qs = cl((a - c - s * h) / (b + d + s * k));
    if (!(b + d + s * k > 0)) return { err: "Con un beneficio externo que crece tan rápido el óptimo no está acotado." };
    const tStar = s * (h + k * Qs), Qt = cl((a - c - t) / (b + d));
    const W = Q => (a - c - s * h) * Q - (b + d + s * k) * Q * Q / 2;
    return { Qm, Qs, Qt, tStar, dwlM: W(Qs) - W(Qm), dwlT: W(Qs) - W(Qt), rec: t * Qt, Pm: a - b * Qm, Ps: a - b * Qs, Pt: a - b * Qt, W,
      D: Q => a - b * Q, CMP: Q => c + d * Q, CMS: Q => c + d * Q + s * (h + k * Q) };
  };

  /* ---------- Teorema de Coase (1960) ----------
     Una fábrica con beneficio marginal de emitir α − βE y un vecino con daño marginal γE. Sin costos de transacción, la negociación
     lleva a E* = α/(β + γ) cualquiera sea el dueño del derecho; con costos de transacción T, solo se negocia si la ganancia supera T.
     El reparto de la ganancia sigue la solución de Nash con poder de negociación φ para quien recibe el pago. */
  C.coase = q => {
    const { al, be, ga, T, phi } = q;
    if (!(al > 0 && be > 0 && ga > 0 && T >= 0 && phi >= 0 && phi <= 1)) return { err: "Parámetros fuera de rango." };
    const Es = al / (be + ga), E0 = al / be, gF = (be + ga) / 2 * (E0 - Es) ** 2, gN = (be + ga) / 2 * Es * Es;
    const lostF = al * (E0 - Es) - be / 2 * (E0 * E0 - Es * Es), dmgN = ga / 2 * Es * Es; // lo que pierde la fábrica al reducir; daño en E*
    const fab = { E: gF > T ? Es : E0, trato: gF > T, ganancia: gF, pago: gF > T ? lostF + phi * (gF - T) : 0, perdida: gF > T ? T : gF };
    const vec = { E: gN > T ? Es : 0, trato: gN > T, ganancia: gN, pago: gN > T ? dmgN + phi * (gN - T) : 0, perdida: gN > T ? T : gN };
    return { Es, E0, fab, vec, MB: E => Math.max(0, al - be * E), MD: E => ga * E };
  };

  /* ---------- Monopolio natural ----------
     Demanda P = a − bQ, costo total F + cQ (costo medio decreciente). Regímenes: monopolio sin regular, precio igual al costo marginal
     con subsidio (que cuesta 1 + λ por peso recaudado), precio igual al costo medio y tarifa en dos partes (cargo fijo que cubre F). */
  C.monNat = q => {
    const { a, b, c, F, lam } = q;
    if (!(a > c && b > 0 && F >= 0 && lam >= 0)) return { err: "La demanda tiene que superar al costo marginal en algún tramo." };
    const CS = Q => b * Q * Q / 2, TS = (Q, P) => CS(Q) + (P - c) * Q - F;
    const Qc = (a - c) / b, fb = CS(Qc) - F; // primer óptimo con financiamiento de suma fija
    const reg = {};
    const Qm = (a - c) / (2 * b), Pm = a - b * Qm, pim = (Pm - c) * Qm - F;
    reg.mon = pim >= 0 ? { Q: Qm, P: Pm, prof: pim, W: TS(Qm, Pm), ok: true } : { Q: 0, P: null, prof: 0, W: 0, ok: false, msg: "Ni siquiera como monopolio cubre el costo fijo: sin subsidio no se produce." };
    reg.cmg = { Q: Qc, P: c, prof: -F, subsidio: F, W: fb - lam * F, ok: fb > 0 };
    const disc = (a - c) ** 2 - 4 * b * F;
    reg.cme = disc >= 0 ? (() => { const Q = ((a - c) + Math.sqrt(disc)) / (2 * b), P = a - b * Q; return { Q, P, prof: 0, W: TS(Q, P), ok: true }; })() : { Q: 0, P: null, prof: 0, W: 0, ok: false, msg: "Ningún precio cubre el costo medio: la actividad no se sostiene sin subsidio." };
    reg.dos = CS(Qc) >= F ? { Q: Qc, P: c, cargo: F, prof: 0, W: fb, ok: true } : { Q: 0, P: null, prof: 0, W: 0, ok: false, msg: "El excedente de los consumidores no alcanza a pagar el cargo fijo." };
    Object.values(reg).forEach(r => { r.dwl = fb > 0 ? fb - r.W : 0; });
    return { reg, fb, Qc, D: Q => a - b * Q, IMg: Q => a - 2 * b * Q, CMe: Q => F / Q + c, c, sub: Q => 2 * F + c * Q > F + c * Q };
  };

  /* ---------- Incidencia impositiva en equilibrio parcial ----------
     Demanda Q = A − αP y oferta Q = B + γP, calibradas para que en P₀ = 100 y Q₀ = 100 las elasticidades sean ε_D y ε_S.
     Un impuesto t por unidad separa el precio que paga el comprador (P_c) del que recibe el vendedor (P_v = P_c − t),
     sea quien sea el que lo paga legalmente. */
  C.incidencia = q => {
    const { eD, eS, t } = q, P0 = 100, Q0 = 100, al = eD * Q0 / P0, ga = eS * Q0 / P0;
    if (!(eD >= 0 && eS >= 0 && al + ga > 0 && t >= 0)) return { err: "Las elasticidades tienen que ser no negativas y no ambas nulas." };
    const A = Q0 + al * P0, B = Q0 - ga * P0;
    let Pc = (A - B + ga * t) / (al + ga), Pv = Pc - t, Q = A - al * Pc;
    if (Q < 0) { Q = 0; Pc = al > 0 ? A / al : Pc; Pv = Pc - t; }
    const shC = ga / (al + ga);
    return { Pc, Pv, Q, P0, Q0, shC: shC * 100, shV: (1 - shC) * 100, rec: t * Q, dwl: t * (Q0 - Q) / 2, al, ga, A, B };
  };

  /* ---------- Incidencia en equilibrio general (Harberger 1962) ----------
     Dos sectores con tecnología CES en capital y trabajo, factores fijos en total y móviles entre sectores, preferencias CES.
     Impuesto ad valorem τ sobre el capital empleado en el sector X (el "corporativo"). Salario = numerario; se busca la renta r
     que iguala oferta y demanda relativas de bienes. Las variaciones reales se miden con el índice de precios del consumidor. */
  // Se resuelve con una sola ecuación en r: el ingreso (salarios, renta y recaudación devuelta) se gasta según las participaciones CES,
  // de ahí salen X e Y, y r iguala la demanda de capital con la dotación; el trabajo vacía por la ley de Walras.
  // Así no hace falta invertir la matriz de requerimientos, que es singular cuando las dos tecnologías son iguales.
  C.harberger = q => {
    const { sX, sY, eps, aX, aY, b, K, L, tau } = q;
    if (!(aX > 0 && aX < 1 && aY > 0 && aY < 1 && sX > 0 && sY > 0 && eps > 0 && b > 0 && b < 1 && tau >= 0 && K > 0 && L > 0)) return { err: "Parámetros fuera de rango." };
    const ces = (a, s, w, r) => {
      if (Math.abs(s - 1) < 1e-9) { const c = Math.pow(r / a, a) * Math.pow(w / (1 - a), 1 - a); return { c, k: a * c / r, l: (1 - a) * c / w }; }
      const c = Math.pow(Math.pow(a, s) * Math.pow(r, 1 - s) + Math.pow(1 - a, s) * Math.pow(w, 1 - s), 1 / (1 - s));
      return { c, k: Math.pow(a, s) * Math.pow(c / r, s), l: Math.pow(1 - a, s) * Math.pow(c / w, s) };
    };
    const Pidx = (px, py) => Math.abs(eps - 1) < 1e-9 ? Math.pow(px, b) * Math.pow(py, 1 - b) : Math.pow(b * Math.pow(px, 1 - eps) + (1 - b) * Math.pow(py, 1 - eps), 1 / (1 - eps));
    const shX = (px, py) => Math.abs(eps - 1) < 1e-9 ? b : b * Math.pow(px, 1 - eps) / (b * Math.pow(px, 1 - eps) + (1 - b) * Math.pow(py, 1 - eps));
    const st = (r, t) => {
      const X = ces(aX, sX, 1, r * (1 + t)), Y = ces(aY, sY, 1, r), s = shX(X.c, Y.c);
      const QX = s * (L + r * K) / X.c / (1 - s * t * r * X.k / X.c), rev = t * r * X.k * QX, I = L + r * K + rev, QY = (1 - s) * I / Y.c;
      return { X, Y, QX, QY, rev, I };
    };
    const sol = t => {
      const f = lr => { const r = Math.exp(lr), z = st(r, t); return Math.log((z.X.k * z.QX + z.Y.k * z.QY) / K); };
      const rr = C.root(f, Math.log(1e-6), Math.log(1e6), { ftol: 1e-10 });
      if (!rr.ok) return { fallo: rr.msg };
      const r = Math.exp(rr.x), z = st(r, t), P = Pidx(z.X.c, z.Y.c), KX = z.X.k * z.QX;
      const resK = z.X.k * z.QX + z.Y.k * z.QY - K, resL = z.X.l * z.QX + z.Y.l * z.QY - L;
      return { r, QX: z.QX, QY: z.QY, pX: z.X.c, pY: z.Y.c, P, KX, LX: z.X.l * z.QX, rev: z.rev, wL: L / P, rK: r * K / P, revR: z.rev / P, inc: z.I / P, gasto: (z.X.c * z.QX + z.Y.c * z.QY) / P, res: resK, resL };
    };
    const s0 = sol(0), s1 = sol(tau);
    if (s0.fallo || s1.fallo) return { err: "No se encontró el equilibrio: " + (s0.fallo || s1.fallo) };
    if (!(s1.QX > 0 && s1.QY > 0 && s0.QX > 0 && s0.QY > 0)) return { err: "El equilibrio tiene producción nula de un bien." };
    const dK = s1.rK - s0.rK, dL = s1.wL - s0.wL, carga = -(dK + dL);
    return { s0, s1, dRW: (s1.r / s0.r - 1) * 100, shK: carga > 1e-12 ? -dK / carga * 100 : null, shL: carga > 1e-12 ? -dL / carga * 100 : null, eb: carga - s1.revR, dKX: (s1.KX / s0.KX - 1) * 100, dQX: (s1.QX / s0.QX - 1) * 100 };
  };

  /* ---------- Exceso de carga (Harberger 1964) ----------
     Demanda y oferta lineales calibradas en P₀ = 1, Q₀ = 100 con elasticidades ε_D y ε_S. Impuesto específico t = τ P₀.
     Pérdida irrecuperable = t ΔQ / 2 = ½ τ² P₀Q₀ ε_D ε_S/(ε_D + ε_S) (exacta con curvas lineales). */
  C.excesoCarga = q => {
    const { eD, eS } = q, P0 = 1, Q0 = 100, al = eD * Q0 / P0, ga = eS * Q0 / P0;
    if (!(eD > 0 && eS > 0)) return { err: "Las dos elasticidades tienen que ser positivas." };
    const m = al * ga / (al + ga), tMax = Q0 / m; // con t = tMax la cantidad llega a cero
    const at = t => { const tt = Math.min(Math.max(t, 0), tMax), Q = Q0 - m * tt, R = tt * Q, D = tt * (Q0 - Q) / 2; return { t: tt, Q, R, D, meb: (m * tt) / (Q0 - 2 * m * tt) }; };
    return { at, tMax, tLaffer: Q0 / (2 * m), harb: t => 0.5 * t * t * P0 * Q0 * eD * eS / (eD + eS) / (P0 * P0) };
  };

  /* ---------- Regla de Ramsey (1927): impuestos óptimos sobre bienes ----------
     Demandas independientes de elasticidad constante Q_i = A_i p_i^{−ε_i} y oferta perfectamente elástica a precio 1.
     Minimizar la pérdida total sujeta a recaudar R da t_i/(1 + t_i) = k/ε_i (regla de la elasticidad inversa). */
  C.ramseyTax = q => {
    const { eps, A, R } = q, n = eps.length;
    if (!(eps.every(e => e > 0) && A.every(a => a > 0) && R >= 0)) return { err: "Elasticidades y bases tienen que ser positivas." };
    const cs = (e, a, t) => Math.abs(e - 1) < 1e-12 ? a * Math.log(1 + t) : a * (Math.pow(1 + t, 1 - e) - 1) / (1 - e);
    const good = (i, t) => { const Q = A[i] * Math.pow(1 + t, -eps[i]), rev = t * Q, loss = cs(eps[i], A[i], t); return { t, Q, rev, dwl: loss - rev }; };
    const rates = k => eps.map(e => (k / e) / (1 - k / e));
    const revK = k => sum(rates(k).map((t, i) => good(i, t).rev)), revU = t => sum(eps.map((e, i) => good(i, t).rev));
    const kMax = Math.min(...eps) * (1 - 1e-9), kMaxEff = Math.min(kMax, 0.999999);
    // máximo recaudable con la regla: barrido fino y después raíz en el tramo creciente
    let kPk = 0, rPk = 0; for (let j = 1; j <= 2000; j++) { const k = kMaxEff * j / 2000, r = revK(k); if (r > rPk) { rPk = r; kPk = k; } }
    let tPk = 0, uPk = 0; for (let j = 1; j <= 4000; j++) { const t = 20 * j / 4000, r = revU(t); if (r > uPk) { uPk = r; tPk = t; } }
    if (R > rPk) return { err: `La recaudación pedida supera el máximo que se puede obtener con estos bienes (${rPk.toFixed(1)}).`, rPk };
    const rk = C.root(k => revK(k) - R, 0, kPk), ru = C.root(t => revU(t) - R, 0, tPk);
    if (!rk.ok) return { err: "No se encontró la tasa de Ramsey: " + rk.msg };
    const tR = rates(rk.x), gR = tR.map((t, i) => good(i, t));
    const out = { k: rk.x, tR, gR, dwlR: sum(gR.map(g => g.dwl)), rPk, uPk };
    if (ru.ok) { const gU = eps.map((e, i) => good(i, ru.x)); Object.assign(out, { tU: ru.x, gU, dwlU: sum(gU.map(g => g.dwl)) }); }
    // pérdida marginal por peso recaudado en cada bien (en el óptimo es igual en todos)
    out.marg = tR.map((t, i) => { const h = 1e-6, a = good(i, t), b2 = good(i, t + h); return (b2.dwl - a.dwl) / (b2.rev - a.rev); });
    return out;
  };

  /* ---------- Teorema de la descentralización (Oates 1972) ----------
     Dos regiones con preferencias θ₁ y θ₂ por un bien público local de costo c. Una parte s del beneficio se derrama a la otra región
     y el gobierno central tiene economías de escala e (su costo es c(1 − e)). El central provee lo mismo en las dos regiones. */
  C.oates = q => {
    const { t1, t2, c, s, e } = q;
    if (!(t1 > 0 && t2 > 0 && c > 0 && s >= 0 && s < 1 && e >= 0 && e < 1)) return { err: "Parámetros fuera de rango." };
    const W = (G1, G2, cc) => t1 * Math.log(G1) + s * t1 * Math.log(G2) + t2 * Math.log(G2) + s * t2 * Math.log(G1) - cc * (G1 + G2);
    const dec = [t1 / c, t2 / c], Gc = (1 + s) * (t1 + t2) / (2 * c * (1 - e)), opt = [(t1 + s * t2) / c, (t2 + s * t1) / c];
    const Wd = W(dec[0], dec[1], c), Wc = W(Gc, Gc, c * (1 - e)), Wo = W(opt[0], opt[1], c);
    return { dec, Gc, opt, Wd, Wc, Wo, dif: Wd - Wc, gana: Wd >= Wc ? "descentralización" : "centralización" };
  };

  /* ---------- Restricción presupuestaria intertemporal del sector público ----------
     Deuda en % del PIB: d_{t+1} = d_t (1 + r)/(1 + g) − s_{t+1}. Con r > g, la solvencia exige que el valor presente de los superávits
     primarios cubra la deuda: con superávit constante, s ≥ s* = d₀ (r − g)/(1 + g). Con r < g la deuda converge aunque haya déficit. */
  C.ibc = q => {
    const { d0, r, g, s, H, N } = q, rho = (1 + r / 100) / (1 + g / 100);
    if (!(d0 >= 0 && r > -100 && g > -100 && H >= 1)) return { err: "Parámetros fuera de rango." };
    const sStar = d0 * (rho - 1);
    const path = (sf) => { const out = [d0]; let d = d0; for (let t = 1; t <= H; t++) { d = d * rho - sf(t); out.push(d); } return out; };
    const cur = path(() => s), est = path(() => sStar);
    // ajuste gradual: el superávit sube linealmente en N años desde s hasta S y después se mantiene; S estabiliza la deuda al final del ajuste
    const grad = S => t => t < N ? s + (S - s) * t / N : S;
    const endN = S => { let d = d0; for (let t = 1; t <= N; t++) d = d * rho - grad(S)(t); return d; };
    let S = sStar; if (N > 0) { const rr = C.root(Sx => Sx - endN(Sx) * (rho - 1), -100, 100); S = rr.ok ? rr.x : NaN; }
    const pv = rho > 1 ? s / (rho - 1) : Infinity, lim = rho < 1 ? -s / (1 - rho) : null;
    return { rho, sStar, cur, est, gradual: path(grad(S)), S, pv, dH: cur[H], lim, solvente: rho > 1 ? s >= sStar - 1e-12 : true };
  };
  // Conversor de tasas (v16). Todo pasa por la efectiva anual con año de B días.
  C.tasas = {
    // de cualquier forma a efectiva anual (TEA) con año de B días
    aTEA: (v, tipo, n, P, B) => { const i = v / 100; switch (tipo) {
      case "tna": return Math.pow(1 + i * n / B, B / n) - 1; case "tea": return i; case "tem": return Math.pow(1 + i, B / 30) - 1; case "ted": return Math.pow(1 + i, B) - 1;
      case "tep": return Math.pow(1 + i, B / P) - 1; case "tnad": return i * P / B < 1 ? Math.pow(1 / (1 - i * P / B), B / P) - 1 : NaN; case "cont": return Math.exp(i) - 1; default: return NaN; } },
    efPlazo: (tea, d, B) => Math.pow(1 + tea, d / B) - 1, tna: (tea, n, B) => (Math.pow(1 + tea, n / B) - 1) * B / n,
    adelantada: (tea, P, B) => { const ep = Math.pow(1 + tea, P / B) - 1; return (1 - 1 / (1 + ep)) * B / P; }
  };
})(window.ECO);
