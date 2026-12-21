// Núcleo de cálculo, segunda parte: estimadores y modelos agregados a partir de los apuntes de la maestría.
(function (C) {
  "use strict";
  const inv = C.inv;
  const mm = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const wsum = w => w.reduce((a, b) => a + b, 0);

  /* ---------- Logit multinomial (categoría base 0) ---------- */
  C.mlogit = function (y, X, w, J) {
    { const bad = C.checkData(y, X, w); if (bad) { C.olsErr = bad; return null; } if (y.some(v => !Number.isInteger(v) || v < 0 || v >= J)) { C.olsErr = "Las categorías tienen que ser enteros de 0 a " + (J - 1) + "."; return null; } }
    const n = y.length, k = X[0].length, P = (J - 1) * k, W = w || y.map(() => 1);
    let b = Array(P).fill(0), ll = -Infinity, it;
    // Probabilidades con log-sum-exp (se resta el máximo antes de exponenciar)
    const probsB = (x, bb) => { const z = [0]; for (let j = 1; j < J; j++) z.push(dot(x, bb.slice((j - 1) * k, j * k))); const m = Math.max(...z), e = z.map(v => Math.exp(v - m)), s = e.reduce((a, c) => a + c, 0); return e.map(v => v / s); };
    const probs = x => probsB(x, b);
    const cnt0 = Array(J).fill(0); for (let i = 0; i < n; i++) cnt0[y[i]] += W[i];
    if (cnt0.some(v => !(v > 0))) { C.olsErr = "Hay categorías sin observaciones: el logit multinomial no está identificado."; return null; }
    const llAt = bb => { let L = 0; for (let i = 0; i < n; i++) { const z = [0]; for (let j = 1; j < J; j++) z.push(dot(X[i], bb.slice((j - 1) * k, j * k))); const m = Math.max(...z); L += W[i] * (z[y[i]] - m - Math.log(z.reduce((a, v) => a + Math.exp(v - m), 0))); } return L; };
    let conv = false; ll = llAt(b);
    for (it = 0; it < 100; it++) {
      const g = Array(P).fill(0), H = Array.from({ length: P }, () => Array(P).fill(0)); let L = 0;
      for (let i = 0; i < n; i++) {
        const p = probs(X[i]), x = X[i], wi = W[i]; L += wi * Math.log(Math.max(p[y[i]], 1e-300));
        for (let j = 1; j < J; j++) { const r = (y[i] === j ? 1 : 0) - p[j]; for (let a = 0; a < k; a++) g[(j - 1) * k + a] += wi * r * x[a];
          for (let l = 1; l < J; l++) { const c = wi * p[j] * ((j === l ? 1 : 0) - p[l]); for (let a = 0; a < k; a++) for (let d = 0; d < k; d++) H[(j - 1) * k + a][(l - 1) * k + d] += c * x[a] * x[d]; } }
      }
      const Hi = inv(H); if (!Hi) break;
      const st = Hi.map(r => dot(r, g)); let t = 1, bn = b, Ln = ll;
      for (let ls = 0; ls < 30; ls++) { bn = b.map((v, i) => v + t * st[i]); Ln = llAt(bn); if (isFinite(Ln) && Ln >= ll - 1e-12 * Math.abs(ll)) break; t /= 2; }
      const dmax = Math.max(...st.map(v => Math.abs(v * t))), dl = Math.abs(Ln - ll); b = bn; ll = Ln;
      if (dl < 1e-10 * Math.abs(ll) && dmax < 1e-6) { conv = true; break; }
    }
    if (!b.every(isFinite)) { C.olsErr = "El logit multinomial no convergió."; return null; }
    // Errores robustos (sandwich)
    const H = Array.from({ length: P }, () => Array(P).fill(0)), S = Array.from({ length: P }, () => Array(P).fill(0)); let L0 = 0;
    const shares = Array(J).fill(0); for (let i = 0; i < n; i++) shares[y[i]] += W[i]; const sw = wsum(W); shares.forEach((v, j) => shares[j] = v / sw);
    const ame = Array.from({ length: J }, () => Array(k).fill(0));
    for (let i = 0; i < n; i++) {
      const p = probs(X[i]), x = X[i], wi = W[i], sc = Array(P).fill(0); L0 += wi * Math.log(shares[y[i]]);
      for (let j = 1; j < J; j++) { const r = (y[i] === j ? 1 : 0) - p[j]; for (let a = 0; a < k; a++) sc[(j - 1) * k + a] = wi * r * x[a];
        for (let l = 1; l < J; l++) { const c = wi * p[j] * ((j === l ? 1 : 0) - p[l]); for (let a = 0; a < k; a++) for (let d = 0; d < k; d++) H[(j - 1) * k + a][(l - 1) * k + d] += c * x[a] * x[d]; } }
      for (let a = 0; a < P; a++) for (let c = 0; c < P; c++) S[a][c] += sc[a] * sc[c];
      const bbar = Array(k).fill(0); for (let l = 1; l < J; l++) for (let a = 0; a < k; a++) bbar[a] += p[l] * b[(l - 1) * k + a];
      for (let j = 0; j < J; j++) for (let a = 0; a < k; a++) ame[j][a] += wi * p[j] * ((j ? b[(j - 1) * k + a] : 0) - bbar[a]);
    }
    const Hi = inv(H), V = Hi ? mm(mm(Hi, S), Hi) : null, warn = [];
    if (!conv) warn.push("El logit multinomial no convergió en 100 iteraciones: no se informa inferencia.");
    if (b.some(v => Math.abs(v) > 25)) warn.push("Hay coeficientes muy grandes: posible separación en alguna categoría.");
    const okI = conv && V && !b.some(v => Math.abs(v) > 25), se = okI ? V.map((r, i) => Math.sqrt(Math.max(r[i], 0))) : b.map(() => NaN);
    return { b, se, p: b.map((v, i) => okI ? C.pT(Math.abs(v / se[i]), 1e6) : NaN), ll, ll0: L0, r2: 1 - ll / L0, k, J, ame: ame.map(r => r.map(v => v / sw)), shares, probs, conv, warn, it };
  };

  /* ---------- Probit genérico ya existe en C.binary; agrego cloglog para duración discreta ---------- */
  C.cloglog = function (y, X, w) {
    { const bad = C.checkData(y, X, w); if (bad) { C.olsErr = bad; return null; } }
    const n = y.length, k = X[0].length, W = w || y.map(() => 1); let b = Array(k).fill(0); const yb = dot(y, W) / wsum(W); b[0] = Math.log(-Math.log(1 - yb));
    const F = z => 1 - Math.exp(-Math.exp(z)), f = z => Math.exp(z - Math.exp(z));
    let ll = -Infinity, H, conv = false;
    for (let it = 0; it < 100; it++) {
      const g = Array(k).fill(0); H = Array.from({ length: k }, () => Array(k).fill(0)); let L = 0;
      for (let i = 0; i < n; i++) { const z = dot(X[i], b), p = Math.min(1 - 1e-12, Math.max(1e-12, F(z))), d = f(z); L += W[i] * (y[i] ? Math.log(p) : Math.log(1 - p));
        const sc = W[i] * (y[i] - p) * d / (p * (1 - p)), hw = W[i] * d * d / (p * (1 - p)); for (let a = 0; a < k; a++) { g[a] += sc * X[i][a]; for (let c = 0; c < k; c++) H[a][c] += hw * X[i][a] * X[i][c]; } }
      const Hi = inv(H); if (!Hi) return null; const st = Hi.map(r => dot(r, g)); b = b.map((v, j) => v + st[j]);
      if (Math.abs(L - ll) < 1e-10 * Math.abs(L) && Math.max(...st.map(Math.abs)) < 1e-6) { conv = true; break; } ll = L;
    }
    const Hi = inv(H); if (!Hi || !b.every(isFinite)) return null;
    const se = conv ? Hi.map((r, i) => Math.sqrt(Math.max(r[i] * wsum(W) / n, 0))) : b.map(() => NaN);
    return { b, se, p: b.map((v, i) => conv ? C.pT(Math.abs(v / se[i]), 1e6) : NaN), F, conv, warn: conv ? [] : ["El modelo de duración no convergió: no se informa inferencia."] };
  };

  /* ---------- Tobit censurado en cero (Newton con hessiano numérico) ---------- */
  C.tobit = function (y, X, w) {
    { const bad = C.checkData(y, X, w); if (bad) { C.olsErr = bad; return null; } }
    const n = y.length, k = X[0].length, W = w || y.map(() => 1);
    const o = C.ols(y.map((v, i) => v), X, { w: W }); if (!o) return null; let th = o.b.concat([Math.log(Math.sqrt(o.e.reduce((s, e) => s + e * e, 0) / n) / Math.sqrt(wsum(W) / n) || 1)]);
    const LL = t => { const b = t.slice(0, k), s = Math.exp(t[k]); let L = 0; for (let i = 0; i < n; i++) { const xb = dot(X[i], b); L += W[i] * (y[i] <= 0 ? Math.log(Math.max(1e-300, 1 - C.Phi(xb / s))) : Math.log(Math.max(1e-300, C.phi((y[i] - xb) / s) / s))); } return L; };
    const grad = t => { const b = t.slice(0, k), s = Math.exp(t[k]), g = Array(k + 1).fill(0); for (let i = 0; i < n; i++) { const xb = dot(X[i], b); if (y[i] <= 0) { const z = xb / s, lam = C.phi(z) / Math.max(1e-300, 1 - C.Phi(z)); for (let a = 0; a < k; a++) g[a] -= W[i] * lam * X[i][a] / s; g[k] += W[i] * lam * z; } else { const e = (y[i] - xb) / s; for (let a = 0; a < k; a++) g[a] += W[i] * e * X[i][a] / s; g[k] += W[i] * (e * e - 1); } } return g; };
    let L = LL(th), conv = false;
    for (let it = 0; it < 100; it++) {
      const g = grad(th), h = 1e-5, H = th.map((_, a) => { const tp = th.slice(); tp[a] += h; const gp = grad(tp); return gp.map((v, c) => (v - g[c]) / h); });
      const Hs = H.map((r, a) => r.map((v, c) => (v + H[c][a]) / 2)), Hi = inv(Hs.map(r => r.map(v => -v))); if (!Hi) break;
      let step = Hi.map(r => dot(r, g)), lam = 1, tn, Ln;
      do { tn = th.map((v, i) => v + lam * step[i]); Ln = LL(tn); lam /= 2; } while (Ln < L - 1e-9 && lam > 1e-4);
      const dmax = Math.max(...step.map(v => Math.abs(v * lam * 2))); const done = Math.abs(Ln - L) < 1e-9 * Math.abs(L) && dmax < 1e-5; th = tn; L = Ln; if (done) { conv = true; break; }
    }
    if (!th.every(Number.isFinite)) { C.olsErr = "El Tobit no convergió."; return null; }
    const g0 = grad(th), h = 1e-5, H = th.map((_, a) => { const tp = th.slice(); tp[a] += h; return grad(tp).map((v, c) => (v - g0[c]) / h); });
    const Hi = inv(H.map((r, a) => r.map((v, c) => -(v + H[c][a]) / 2))), sc = wsum(W) / n, se = Hi ? Hi.map((r, i) => Math.sqrt(Math.max(r[i] * sc, 0))) : th.map(() => NaN);
    const b = th.slice(0, k), s = Math.exp(th[k]);
    // Efectos marginales promedio: sobre E[y|x] (incondicional) = Φ(xb/σ) β
    let mPhi = 0; for (let i = 0; i < n; i++) mPhi += W[i] * C.Phi(dot(X[i], b) / s); mPhi /= wsum(W);
    const gN = Math.max(...grad(th).map(Math.abs)) / Math.max(1, wsum(W)), ok = conv && Hi && gN < 1e-4;
    const seK = ok ? se.slice(0, k) : b.map(() => NaN);
    return { b, se: seK, sigma: s, ll: L, ame: b.map(v => v * mPhi), pPos: mPhi, p: b.map((v, i) => ok ? C.pT(Math.abs(v / seK[i]), 1e6) : NaN), conv: !!ok, warn: ok ? [] : ["El Tobit no convergió (gradiente final o hessiano no válidos): no se informa inferencia."] };
  };

  /* ---------- Heckman en dos etapas ---------- */
  C.heckman = function (sel, Z, wz, y, X, idxSel) { // sel: 0/1 para toda la muestra; y, X: solo seleccionados (en el orden de idxSel)
    const pr = C.binary(sel, Z, wz, "probit"); if (!pr) return null;
    const zg = Z.map(z => dot(z, pr.b)), lamAll = zg.map(z => C.phi(z) / Math.max(1e-12, C.Phi(z)));
    const lam = idxSel.map(i => lamAll[i]);
    const X2 = X.map((r, j) => r.concat([lam[j]])), w2 = idxSel.map(i => wz[i]);
    const o = C.ols(y, X2, { se: "hc1", w: w2 }), ols0 = C.ols(y, X, { se: "hc1", w: w2 }); if (!o) return { probit: pr, ols: null, naive: ols0, lam };
    // Varianza en dos etapas (sándwich apilado, en el espíritu de Murphy y Topel, 1985): suma a los momentos de la segunda etapa
    // el efecto de haber estimado γ en el probit. ∂λ/∂γ = −δ z con δ = λ(λ + zγ).
    const kz = Z[0].length, k2 = X2[0].length, bl = o.b[k2 - 1], N = Z.length;
    const A11 = Array.from({ length: kz }, () => Array(kz).fill(0)), A21 = Array.from({ length: k2 }, () => Array(kz).fill(0)), A22 = Array.from({ length: k2 }, () => Array(k2).fill(0));
    for (let i = 0; i < N; i++) { const p = Math.min(1 - 1e-12, Math.max(1e-12, C.Phi(zg[i]))), f = C.phi(zg[i]), h = wz[i] * f * f / (p * (1 - p)); for (let a = 0; a < kz; a++) for (let c = 0; c < kz; c++) A11[a][c] += h * Z[i][a] * Z[i][c]; }
    const res = y.map((v, j) => v - dot(X2[j], o.b));
    idxSel.forEach((i, j) => { const d = lam[j] * (lam[j] + zg[i]), x = X2[j], w = w2[j]; for (let a = 0; a < k2; a++) { for (let c = 0; c < k2; c++) A22[a][c] += w * x[a] * x[c]; for (let c = 0; c < kz; c++) A21[a][c] += w * x[a] * bl * d * Z[i][c]; } });
    const A11i = inv(A11), A22i = inv(A22);
    if (A11i && A22i) {
      const M = mm(A21, A11i), pos = new Map(idxSel.map((i, j) => [i, j])), S = Array.from({ length: k2 }, () => Array(k2).fill(0));
      for (let i = 0; i < N; i++) {
        const p = Math.min(1 - 1e-12, Math.max(1e-12, C.Phi(zg[i]))), f = C.phi(zg[i]), sc = wz[i] * (sel[i] - p) * f / (p * (1 - p)), g1 = Z[i].map(v => sc * v);
        const j = pos.get(i), g = Array(k2).fill(0); if (j != null) for (let a = 0; a < k2; a++) g[a] = w2[j] * X2[j][a] * res[j];
        for (let a = 0; a < k2; a++) g[a] += dot(M[a], g1);
        for (let a = 0; a < k2; a++) for (let c = 0; c < k2; c++) S[a][c] += g[a] * g[c];
      }
      const V = mm(mm(A22i, S), A22i), se = V.map((r, a) => Math.sqrt(Math.max(r[a], 0)));
      o.seNaive = o.se; o.V = V; o.se = se; o.t = o.b.map((v, a) => v / se[a]); o.p = o.t.map(t => C.pT(Math.abs(t), o.df)); o.tipo = "corregidos por la estimación en dos etapas";
    }
    return { probit: pr, ols: o, naive: ols0, lam };
  };

  /* ---------- RIF y regresiones cuantílicas no condicionales ---------- */
  C.kde = function (v, w, x0) { const W = wsum(w), m = dot(v, w) / W, sd = Math.sqrt(v.reduce((s, x, i) => s + w[i] * (x - m) ** 2, 0) / W), q = C.wq(v, w, 0.75) - C.wq(v, w, 0.25); const h = 0.9 * Math.min(sd, q / 1.34) * Math.pow(v.length, -0.2); let s = 0; for (let i = 0; i < v.length; i++) s += w[i] * C.phi((v[i] - x0) / h); return s / (W * h); };
  C.rif = function (y, w, tau) { const q = C.wq(y, w, tau), f = C.kde(y, w, q); return { q, f, rif: y.map(v => q + (tau - (v <= q ? 1 : 0)) / f) }; };
  C.uqr = function (y, X, w, tau) { const r = C.rif(y, w, tau); const o = C.ols(r.rif, X, { w, se: "hc1" }); return o ? { ...o, q: r.q } : null; };

  /* ---------- Oaxaca ampliada: referencia A, B, combinada (Neumark) y triple ---------- */
  C.oaxaca2 = function (yA, XA, wA, yB, XB, wB, ref) {
    const rA = C.ols(yA, XA, { w: wA }), rB = C.ols(yB, XB, { w: wB }); if (!rA || !rB) return null;
    const mean = (X, w) => X[0].map((_, j) => X.reduce((s, r, i) => s + r[j] * w[i], 0) / wsum(w));
    const mA = mean(XA, wA), mB = mean(XB, wB), gap = dot(mA, rA.b) - dot(mB, rB.b);
    let bs;
    if (ref === "A") bs = rA.b; else if (ref === "B") bs = rB.b;
    else { const Xp = XA.map(r => r.concat([1])).concat(XB.map(r => r.concat([0]))), yp = yA.concat(yB), wp = wA.concat(wB); const rp = C.ols(yp, Xp, { w: wp }); bs = rp.b.slice(0, -1); }
    const expl = mA.map((v, j) => (v - mB[j]) * bs[j]), unA = mA.map((v, j) => v * (rA.b[j] - bs[j])), unB = mB.map((v, j) => v * (bs[j] - rB.b[j]));
    const E = expl.reduce((a, b) => a + b, 0), U = unA.reduce((a, b) => a + b, 0) + unB.reduce((a, b) => a + b, 0);
    // Triple: dotaciones (con coef. de B), coeficientes (con medias de B), interacción
    const T1 = mA.reduce((s, v, j) => s + (v - mB[j]) * rB.b[j], 0), T2 = mB.reduce((s, v, j) => s + v * (rA.b[j] - rB.b[j]), 0), T3 = mA.reduce((s, v, j) => s + (v - mB[j]) * (rA.b[j] - rB.b[j]), 0);
    return { gap, E, U, expl, mA, mB, bA: rA.b, bB: rB.b, triple: [T1, T2, T3] };
  };
  // Descomposición no lineal (probit), referencia A
  C.oaxacaNL = function (yA, XA, wA, yB, XB, wB) {
    const pA = C.binary(yA, XA, wA, "probit"), pB = C.binary(yB, XB, wB, "probit"); if (!pA || !pB) return null;
    const avg = (X, w, b) => X.reduce((s, r, i) => s + w[i] * C.Phi(dot(r, b)), 0) / wsum(w);
    const fA = avg(XA, wA, pA.b), fBA = avg(XB, wB, pA.b), fB = avg(XB, wB, pB.b);
    return { gap: fA - fB, E: fA - fBA, U: fBA - fB, yA: dot(yA, wA) / wsum(wA), yB: dot(yB, wB) / wsum(wB) };
  };

  /* ---------- Regresión discontinua local lineal con kernel triangular ---------- */
  C.rdd = function (rv, y, d, h, w) { // rv: variable de asignación centrada en el umbral; d: tratamiento efectivo (para difusa)
    const idx = rv.map((v, i) => Math.abs(v) <= h ? i : -1).filter(i => i >= 0); if (idx.length < 30) return null;
    const kw = idx.map(i => (1 - Math.abs(rv[i]) / (h + 1e-9)) * (w ? w[i] : 1));
    const X = idx.map(i => { const T = rv[i] >= 0 ? 1 : 0; return [1, T, rv[i], T * rv[i]]; });
    const rf = C.ols(idx.map(i => y[i]), X, { w: kw, se: "hc1" }); if (!rf) return null;
    const out = { n: idx.length, rf: rf.b[1], rfse: rf.se[1], rfp: rf.p[1] };
    if (d) { const fs = C.ols(idx.map(i => d[i]), X, { w: kw, se: "hc1" }); if (!fs) return out; out.fs = fs.b[1]; out.fsse = fs.se[1]; out.fsF = (fs.b[1] / fs.se[1]) ** 2;
      // Wald = RF/FS con método delta conjunto: incluye la covarianza entre forma reducida y primera etapa (mismas X y ponderadores)
      const Xw = X.map((r, j) => r.map(v => v * Math.sqrt(kw[j]))), Q = C.lsq(Xw), nn = X.length, kk = 4;
      let cov = 0; if (!Q.err) { const S = Array.from({ length: kk }, () => Array(kk).fill(0)); for (let j = 0; j < nn; j++) for (let a = 0; a < kk; a++) for (let c = 0; c < kk; c++) S[a][c] += Xw[j][a] * Xw[j][c] * rf.e[j] * fs.e[j]; const V = mm(mm(Q.B, S), Q.B); cov = V[1][1] * nn / (nn - kk); }
      out.late = rf.b[1] / fs.b[1]; out.cov = cov;
      out.latese = Math.sqrt(Math.max(0, (rf.se[1] / fs.b[1]) ** 2 + (rf.b[1] * fs.se[1] / fs.b[1] ** 2) ** 2 - 2 * rf.b[1] / fs.b[1] ** 3 * cov));
      out.latep = C.pT(Math.abs(out.late / out.latese), 1e6); out.weak = out.fsF < 10; }
    return out;
  };

  /* ---------- Panel: pooled, efectos fijos, aleatorios y Hausman ---------- */
  C.panel = function (rows, xk, opts = {}) { // rows: {u, s, y, x:[...]}
    const k = xk.length, n = rows.length, U = [...new Set(rows.map(r => r.u))], cl = rows.map(r => r.u);
    // Con efectos de tiempo, los tres estimadores llevan los mismos indicadores de período (el primero es la base)
    const Sx = opts.time ? [...new Set(rows.map(r => r.s))].sort((a, b) => a - b).slice(1) : [];
    const dum = r => Sx.map(s => r.s === s ? 1 : 0);
    const pooled = C.ols(rows.map(r => r.y), rows.map(r => [1].concat(r.x, dum(r))), { se: "cluster", cl });
    const mu = new Map(), cnt = new Map(); rows.forEach(r => { const m = mu.get(r.u) || { y: 0, x: Array(k + Sx.length).fill(0) }; m.y += r.y; r.x.concat(dum(r)).forEach((v, j) => m.x[j] += v); mu.set(r.u, m); cnt.set(r.u, (cnt.get(r.u) || 0) + 1); });
    const mx = (r, j) => mu.get(r.u).x[j] / cnt.get(r.u), my = r => mu.get(r.u).y / cnt.get(r.u);
    let yw = rows.map(r => r.y - my(r)), Xw = rows.map(r => r.x.map((v, j) => v - mx(r, j)));
    if (opts.time) { // efectos fijos de unidad y de tiempo: proyecciones alternadas hasta converger
      const dm = v => { let z = v.slice(); for (let it = 0; it < 200; it++) { let mv = 0; for (const g of ["u", "s"]) { const sm = new Map(), ct = new Map(); rows.forEach((r, i) => { sm.set(r[g], (sm.get(r[g]) || 0) + z[i]); ct.set(r[g], (ct.get(r[g]) || 0) + 1); }); z = z.map((v2, i) => { const d = sm.get(rows[i][g]) / ct.get(rows[i][g]); mv = Math.max(mv, Math.abs(d)); return v2 - d; }); } if (mv < 1e-10) break; } return z; };
      yw = dm(rows.map(r => r.y)); const cols = Array.from({ length: k }, (_, j) => dm(rows.map(r => r.x[j]))); Xw = rows.map((_, i) => cols.map(c => c[i]));
    }
    // Efectos fijos anidados en los conglomerados: no se corrigen los grados de libertad por los efectos absorbidos (Cameron y Miller, 2015).
    // Así V, errores estándar, t y p salen de la misma matriz.
    const fe = C.ols(yw, Xw, { se: "cluster", cl });
    const dfE = n - U.length - Sx.length - k;
    // Efectos aleatorios (Swamy-Arora simplificado), con los mismos indicadores de período
    const s2e = fe && dfE > 0 ? fe.e.reduce((a, e) => a + e * e, 0) / dfE : null;
    const bet = C.ols(U.map(u => mu.get(u).y / cnt.get(u)), U.map(u => [1].concat(mu.get(u).x.map(v => v / cnt.get(u)))), { se: "clasico" });
    const Tbar = n / U.length, s2b = bet ? bet.e.reduce((a, e) => a + e * e, 0) / Math.max(1, U.length - (k + Sx.length) - 1) : 0, s2u = s2e != null ? Math.max(0, s2b - s2e / Tbar) : 0;
    const th = u => s2e != null ? 1 - Math.sqrt(s2e / (s2e + cnt.get(u) * s2u)) : 0;
    const re = C.ols(rows.map(r => r.y - th(r.u) * my(r)), rows.map(r => [1 - th(r.u)].concat(r.x.concat(dum(r)).map((v, j) => v - th(r.u) * mx(r, j)))), { se: "cluster", cl });
    const reC = C.ols(rows.map(r => r.y - th(r.u) * my(r)), rows.map(r => [1 - th(r.u)].concat(r.x.concat(dum(r)).map((v, j) => v - th(r.u) * mx(r, j)))), { se: "clasico" });
    // Hausman clásico: bajo H0 efectos aleatorios es eficiente, así que ambas varianzas son las clásicas.
    let haus = null;
    if (fe && reC && s2e != null) {
      const Q = C.lsq(Xw), VF = Q.err ? null : Q.B.map(r => r.map(v => v * s2e)), VR = reC.V.slice(1, k + 1).map(r => r.slice(1, k + 1));
      if (VF) {
        const D = VF.map((r, i) => r.map((v, j) => v - VR[i][j])), d = fe.b.map((v, i) => v - reC.b[i + 1]);
        let pd = true; const L = D.map(r => r.map(() => 0)); // Cholesky para verificar que la diferencia sea definida positiva
        for (let i = 0; i < k && pd; i++) for (let j = 0; j <= i; j++) { let z = D[i][j]; for (let m = 0; m < j; m++) z -= L[i][m] * L[j][m]; if (i === j) { if (!(z > 1e-14 * Math.abs(D[i][i] || 1))) { pd = false; break; } L[i][i] = Math.sqrt(z); } else L[i][j] = z / L[j][j]; }
        const Di = pd ? inv(D) : null; haus = Di ? { H: dot(d, Di.map(r => dot(r, d))), df: k, valid: true } : { valid: false, H: null, df: k };
        if (haus.valid) haus.p = C.pChi2(haus.H, k);
      }
    }
    // Versión robusta (Mundlak): agregar los promedios por unidad de cada regresor y probar que sean conjuntamente cero con errores clusterizados
    const mund = C.ols(rows.map(r => r.y), rows.map(r => [1].concat(r.x, xk.map((_, j) => mx(r, j)), dum(r))), { se: "cluster", cl });
    const mw = mund && C.wald ? C.wald(mund, xk.map((_, j) => 1 + k + j)) : null;
    return { pooled, fe, re, haus, mundlak: mw, s2u, s2e, theta: s2u > 0 ? 1 - Math.sqrt(s2e / (s2e + Tbar * s2u)) : 0, nU: U.length, nT: Sx.length + 1 };
  };


  /* ---------- DiD escalonado: TWFE contra Callaway-Sant'Anna ---------- */
  C.staggered = function (o) { // o: {U, T, cohorts:[t0...], het, dyn, sd, seed}
    const R = C.rng(o.seed || 3), rows = [];
    for (let u = 0; u < o.U; u++) {
      const g = u < o.U * 0.25 ? null : o.cohorts[u % o.cohorts.length]; const fe = 5 * R.n();
      for (let t = 0; t < o.T; t++) { const ev = g == null ? null : t - g, te = g == null || ev < 0 ? 0 : (o.base + o.het * (o.cohorts.indexOf(g))) * (1 + o.dyn * ev);
        rows.push({ u, s: t, g, ev, tr: g == null ? 0 : 1, post: g != null && t >= g ? 1 : 0, y: fe + 0.5 * t + te + o.sd * R.n(), te }); }
    }
    return rows;
  };
  C.csATT = function (rows, L = 6, Lpre = 4) { // Callaway-Sant'Anna con nunca tratados como control, ATT por tiempo relativo
    const G = [...new Set(rows.filter(r => r.g != null).map(r => r.g))], key = (u, s) => u + "|" + s, Y = new Map(rows.map(r => [key(r.u, r.s), r.y]));
    const never = [...new Set(rows.filter(r => r.g == null).map(r => r.u))], T = Math.max(...rows.map(r => r.s)) + 1;
    const att = new Map(), wts = new Map();
    G.forEach(g => { const units = [...new Set(rows.filter(r => r.g === g).map(r => r.u))]; const base = g - 1; if (base < 0) return;
      for (let t = 0; t < T; t++) { const e = t - g; if (e < -Lpre || e > L || t === base) continue; const ref = e < 0 ? t - 1 : base; if (ref < 0) continue;
        const dT = units.reduce((s, u) => s + Y.get(key(u, t)) - Y.get(key(u, ref)), 0) / units.length, dC = never.reduce((s, u) => s + Y.get(key(u, t)) - Y.get(key(u, ref)), 0) / never.length;
        att.set(e, (att.get(e) || 0) + (dT - dC) * units.length); wts.set(e, (wts.get(e) || 0) + units.length); } });
    const out = []; for (let e = -Lpre; e <= L; e++) if (att.has(e)) out.push({ e, att: att.get(e) / wts.get(e) });
    return out;
  };

  /* ---------- Potencia y efecto mínimo detectable ---------- */
  const zq = p => { let lo = -10, hi = 10; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; C.Phi(m) < p ? lo = m : hi = m; } return lo; };
  C.zq = zq;
  C.mde = function (o) { // o: {N, P, sd, alpha, power, icc, m}
    const deff = 1 + ((o.m || 1) - 1) * (o.icc || 0); return (zq(1 - o.alpha / 2) + zq(o.power)) * o.sd * Math.sqrt(deff / (o.P * (1 - o.P) * o.N));
  };
  C.power = function (o, eff) { const deff = 1 + ((o.m || 1) - 1) * (o.icc || 0), se = o.sd * Math.sqrt(deff / (o.P * (1 - o.P) * o.N)); return C.Phi(Math.abs(eff) / se - zq(1 - o.alpha / 2)); };

  /* ---------- Variables instrumentales y Monte Carlo de instrumentos débiles ---------- */
  C.tsls = function (y, X, Zx, w, o = {}) { // X: [const, exógenas..., endógenas...]; Zx: [const, exógenas..., instrumentos]
    { const bad = C.checkData(y, X, w) || C.checkData(y, Zx, null); if (bad) { C.olsErr = bad; return null; } if (Zx[0].length < X[0].length) { C.olsErr = "Hay menos instrumentos que variables endógenas: el modelo no está identificado."; return null; } }
    const n = y.length, W = w || y.map(() => 1);
    const fail = msg => { C.olsErr = msg; return null; };
    const k = X[0].length, df = n - k, tipo = o.se ?? "hc1", tt = o.time;
    if (!["hc1", "hac"].includes(tipo)) return fail("2SLS admite errores HC1 o HAC.");
    if (tipo === "hc1" && o.lags != null) return fail("Los rezagos de covarianza requieren HAC.");
    const L = tipo === "hac" ? o.lags ?? Math.floor(4 * (n / 100) ** (2 / 9)) : 0;
    if (!Number.isInteger(L) || L < 0 || L >= n || L > 120)
      return fail("En 2SLS, elegí entre 0 y " + Math.min(120, n - 1) + " rezagos HAC enteros.");
    if (tipo === "hac" && (!Array.isArray(tt) || tt.length !== n ||
        Array.from(tt).some((v, i) => !Number.isSafeInteger(v) || (i > 0 && v <= tt[i - 1]))))
      return fail("HAC en 2SLS requiere períodos de calendario enteros, únicos y crecientes.");

    const Xhat = X.map(r => r.slice());
    let fs;
    for (let j = 0; j < k; j++) {
      fs = C.ols(X.map(r => r[j]), Zx, { w: W });
      if (!fs) return null;
      const norm2 = v => v.reduce((s, x, i) => s + W[i] * x * x, 0);
      if (norm2(fs.fitted) <= (n * Number.EPSILON) ** 2 * norm2(X.map(r => r[j])))
        return fail("2SLS sin rango. Una proyección sobre los instrumentos es numéricamente nula.");
      fs.fitted.forEach((x, i) => { Xhat[i][j] = x; });
    }
    // QR sobre la matriz proyectada ponderada. Evita invertir las ecuaciones normales.
    const sw = W.map(Math.sqrt);
    const qr = C.lsq(Xhat.map((r, i) => r.map(x => x * sw[i])), y.map((v, i) => v * sw[i]));
    if (qr.err) return fail(qr.err);
    const { b, B } = qr;
    if (!b.every(Number.isFinite)) return fail("2SLS produjo coeficientes no finitos.");
    // g_i = (X̂'WX̂)^(-1) X̂_i w_i (y_i − X_i β). El residuo usa X observada.
    const g = Xhat.map((r, i) => {
      const we = W[i] * (y[i] - dot(X[i], b));
      return B.map(row => dot(row, r) * we);
    });
    const V = Array.from({ length: k }, () => Array(k).fill(0));
    const pares = Array(L + 1).fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = i; j >= 0 && j >= i - L; j--) {
        const h = i === j ? 0 : tt[i] - tt[j];
        if (h > L) break;
        pares[h]++;
        const peso = 1 - h / (L + 1);
        for (let a = 0; a < k; a++) for (let c = 0; c <= a; c++)
          V[a][c] += peso * (g[i][a] * g[j][c] + (h ? g[j][a] * g[i][c] : 0));
      }
    }
    for (let a = 0; a < k; a++) for (let c = 0; c <= a; c++) {
      const val = V[a][c] * n / df;
      if (!Number.isFinite(val) || (a === c && val < 0)) return fail("Covarianza 2SLS inválida. Revisá la escala y el rango.");
      V[a][c] = V[c][a] = val;
    }
    const se = V.map((r, i) => Math.sqrt(r[i]));
    const t = b.map((v, i) => se[i] > 0 && Number.isFinite(v / se[i]) ? v / se[i] : null);
    const warn = [];
    if (qr.cond > 1e10) warn.push("Regresores proyectados mal condicionados. Los coeficientes pueden ser inestables.");
    if (t.includes(null)) warn.push("Hay errores estándar nulos o estadísticos no finitos. Se omiten los contrastes afectados.");
    if (L && !pares.slice(1).some(Boolean)) warn.push("Sin pares dentro de la ventana HAC. La covarianza coincide con HC1.");
    return { b, se, t, p: t.map(v => v === null ? null : C.pT(Math.abs(v), df)), fs, V, df, warn,
      covarianza: { tipo, correccion: "n/(n-k)", referencia: "t bilateral aproximada",
        ...(tipo === "hac" ? { kernel: "Bartlett", rezagos: L, automatico: o.lags == null, pares_por_rezago: pares } : {}) } };
  };
  C.ivMC = function (o) { // o: {N, pi, rho, beta, reps}
    const R = C.rng(o.seed || 21), ols = [], iv = [], F = []; let cov = 0;
    for (let r = 0; r < o.reps; r++) {
      let szz = 0, szx = 0, szy = 0, sxx = 0, sxy = 0, mz = 0, mx = 0, my = 0; const z = [], x = [], y = [];
      for (let i = 0; i < o.N; i++) { const zi = R.n(), ui = R.n(), vi = o.rho * ui + Math.sqrt(1 - o.rho * o.rho) * R.n(), xi = o.pi * zi + vi, yi = o.beta * xi + ui; z.push(zi); x.push(xi); y.push(yi); mz += zi; mx += xi; my += yi; }
      mz /= o.N; mx /= o.N; my /= o.N;
      for (let i = 0; i < o.N; i++) { const a = z[i] - mz, b = x[i] - mx, c = y[i] - my; szz += a * a; szx += a * b; szy += a * c; sxx += b * b; sxy += b * c; }
      const bo = sxy / sxx, bi = szy / szx, pih = szx / szz, res = x.map((v, i) => (v - mx) - pih * (z[i] - mz)), s2 = res.reduce((s, e) => s + e * e, 0) / (o.N - 2), Fi = pih * pih * szz / s2;
      const eiv = y.map((v, i) => (v - my) - bi * (x[i] - mx)), s2u = eiv.reduce((s, e) => s + e * e, 0) / (o.N - 2), seiv = Math.sqrt(s2u * szz / (szx * szx));
      if (Math.abs(bi - o.beta) < 1.96 * seiv) cov++;
      ols.push(bo); iv.push(bi); F.push(Fi);
    }
    const med = a => a.slice().sort((p, q) => p - q)[Math.floor(a.length / 2)];
    return { ols, iv, F, cov: cov / o.reps, medOLS: med(ols), medIV: med(iv), medF: med(F) };
  };

  /* ---------- Monte Carlo de inflación anual ---------- */
  C.mcInflation = function (o) { // o: {b, V, resid, rho? , pi0, depMean, depSd, reps, paramUnc, seed}
    const R = C.rng(o.seed || 13), L = o.V ? cholesky(o.V) : null, out = [];
    for (let r = 0; r < o.reps; r++) {
      let b = o.b; if (o.paramUnc && L) { const zz = b.map(() => R.n()); b = b.map((v, i) => v + L[i].reduce((s, l, j) => s + l * zz[j], 0)); }
      let pi = o.pi0, acc = 1, depPrev = o.dep0;
      for (let m = 0; m < 12; m++) { const dep = o.depMean + o.depSd * R.n(), u = o.resid[Math.floor(R.u() * o.resid.length)]; pi = b[0] + b[1] * dep + b[2] * depPrev + b[3] * pi + (b.length > 4 && o.pe ? b[4] * o.pe[m] : 0) + u; depPrev = dep; acc *= 1 + pi / 100; }
      out.push((acc - 1) * 100);
    }
    out.sort((a, b) => a - b); const q = p => out[Math.min(out.length - 1, Math.floor(p * out.length))];
    return { sims: out, mean: out.reduce((a, b) => a + b, 0) / out.length, med: q(0.5), p10: q(0.1), p90: q(0.9), p05: q(0.05), p95: q(0.95), prob: th => out.filter(v => v > th).length / out.length };
  };
  function cholesky(A) { const n = A.length, L = A.map(r => r.map(() => 0)); for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-14)) : s / L[j][j]; } return L; }


  /* ---------- Pruebas de heterocedasticidad y MCP factibles ---------- */
  C.bpTest = function (r, X) { const e2 = r.e.map(v => v * v), a = C.ols(e2, X, { se: "clasico" }); if (!a) return null; const LM = r.n * a.r2; return { LM, df: X[0].length - 1, p: C.pChi2(LM, X[0].length - 1) }; };
  // White completo: niveles, cuadrados y productos cruzados de los regresores (sin repetir columnas constantes o idénticas)
  C.whiteTest = function (r, X) {
    const k = X[0].length, Z = X.map(row => { const z = row.slice(); for (let a = 1; a < k; a++) for (let b = a; b < k; b++) z.push(row[a] * row[b]); return z; });
    const sig = j => Z.map(z => z[j]).join("|"), seen = new Set(), keep = Z[0].map((_, j) => { if (j === 0) return true; if (!Z.some(z => z[j] !== Z[0][j])) return false; const s = sig(j); if (seen.has(s)) return false; seen.add(s); return true; });
    const Zk = Z.map(z => z.filter((_, j) => keep[j])); let a = C.ols(r.e.map(v => v * v), Zk, { se: "clasico" }), cross = true;
    if (!a) { cross = false; const Z2 = X.map(row => { const z = row.slice(); for (let j = 1; j < k; j++) z.push(row[j] * row[j]); return z; }); const kp = Z2[0].map((_, j) => j === 0 || Z2.some(z => z[j] !== Z2[0][j])); a = C.ols(r.e.map(v => v * v), Z2.map(z => z.filter((_, j) => kp[j])), { se: "clasico" }); if (!a) return null; }
    const LM = r.n * a.r2, df = a.k - 1; return { LM, df, p: C.pChi2(LM, df), cross };
  };
  C.fgls = function (y, X) { const o = C.ols(y, X, { se: "clasico" }); if (!o) return null; const g = C.ols(o.e.map(v => Math.log(v * v + 1e-12)), X, { se: "clasico" }); if (!g) return null; const h = X.map(r => Math.exp(dot(r, g.b))); if (h.some(v => !Number.isFinite(v) || v <= 0 || !Number.isFinite(1 / v))) { C.olsErr = "Varianza estimada fuera de rango numérico."; return null; } return C.ols(y, X, { w: h.map(v => 1 / v), se: "hc1" }); };

  /* ---------- Paridad de tasas y carry trade ---------- */
  C.carry = function (rateTNA, dep, rstar) { // dep: variación % del tipo de cambio del mes siguiente
    const out = []; let idx = 100;
    for (let t = 0; t < rateTNA.length - 1; t++) {
      const i = rateTNA[t], d = dep[t + 1]; if (i == null || d == null) { out.push(null); continue; }
      const ipm = i * 30 / 36500, rm = Math.pow(1 + rstar / 100, 1 / 12) - 1, ret = ((1 + ipm) / (1 + d / 100) - 1) * 100, exc = ((1 + ipm) / ((1 + d / 100) * (1 + rm)) - 1) * 100;
      idx *= 1 + ret / 100; out.push({ ret, exc, idx, uip: ipm * 100 - d });
    }
    return out;
  };

  /* ---------- Dinámica de la deuda pública con gráfico de abanico ---------- */
  C.debt = function (o) { // o: {d0, r, rstar, g, pb, s, dep, sfa, H, sd:{g,r,dep,pb}, reps}
    const path = (sh) => { let d = o.d0; const out = [d]; for (let t = 0; t < o.H; t++) { const g = (o.g + (sh ? sh.g[t] : 0)) / 100, r = (o.r + (sh ? sh.r[t] : 0)) / 100, rs = o.rstar / 100, e = (o.dep + (sh ? sh.dep[t] : 0)) / 100, pb = o.pb + (sh ? sh.pb[t] : 0);
      d = d * (1 - o.s) * (1 + r) / (1 + g) + d * o.s * (1 + rs) * (1 + e) / (1 + g) - pb + o.sfa; out.push(d); } return out; };
    const base = path(null), R = C.rng(o.seed || 5), sims = [];
    for (let k = 0; k < o.reps; k++) { const mk = s => Array.from({ length: o.H }, () => s * R.n()); sims.push(path({ g: mk(o.sd.g), r: mk(o.sd.r), dep: mk(o.sd.dep), pb: mk(o.sd.pb) })); }
    const band = p => base.map((_, t) => { const v = sims.map(s => s[t]).sort((a, b) => a - b); return v[Math.floor(p * (v.length - 1))]; });
    const reff = (1 - o.s) * (1 + o.r / 100) + o.s * (1 + o.rstar / 100) * (1 + o.dep / 100) - 1, pbStar = o.d0 * (reff - o.g / 100) / (1 + o.g / 100) + o.sfa;
    return { base, p10: band(0.1), p25: band(0.25), p75: band(0.75), p90: band(0.9), p05: band(0.05), p95: band(0.95), pbStar, reff: reff * 100, pAbove: th => sims.filter(s => s[o.H] > th).length / o.reps };
  };

  /* ---------- Cuenta corriente intertemporal y frenazo súbito ---------- */
  C.currentAccount = function (o) { // o: {r, b0, ybar, shock, rho, t0, H, stop, limit}
    const r = o.r / 100, H = o.H, Y = Array.from({ length: H }, (_, t) => o.ybar * (1 + (t >= o.t0 ? o.shock / 100 * Math.pow(o.rho, t - o.t0) : 0)));
    const pv = t => { let s = 0; for (let j = t; j < H + 400; j++) { const yj = j < H ? Y[j] : o.ybar * (1 + (j >= o.t0 ? o.shock / 100 * Math.pow(o.rho, j - o.t0) : 0)); s += yj / Math.pow(1 + r, j - t); } return s; };
    let B = o.b0; const out = [];
    for (let t = 0; t < H; t++) {
      let c = r / (1 + r) * ((1 + r) * B + pv(t)), bind = false;
      const Bn = (1 + r) * B + Y[t] - c;
      if (o.stop && t >= o.t0 && Bn < -o.limit) { c = (1 + r) * B + Y[t] + o.limit; bind = true; }
      const ca = Y[t] + r * B - c; B = (1 + r) * B + Y[t] - c;
      out.push({ t, y: Y[t], c, ca, b: B, bind });
    }
    return out;
  };

  /* ---------- Finanzas: bonos, frontera eficiente, Diamond-Dybvig y estrés bancario ---------- */
  C.bond = function (o) { // o: {face, cpn (% anual), ytm (% anual), years, freq}
    const n = Math.round(o.years * o.freq), c = o.face * o.cpn / 100 / o.freq, y = o.ytm / 100 / o.freq; let P = 0, D = 0, Cv = 0;
    for (let t = 1; t <= n; t++) { const cf = c + (t === n ? o.face : 0), df = Math.pow(1 + y, -t); P += cf * df; D += t * cf * df; Cv += t * (t + 1) * cf * df; }
    const mac = D / P / o.freq, mod = mac / (1 + y), conv = Cv / (P * Math.pow(1 + y, 2) * o.freq * o.freq);
    return { P, mac, mod, conv, curve: Array.from({ length: 41 }, (_, i) => { const yy = Math.max(0.1, o.ytm - 10 + i * 0.5); return { y: yy, p: C.bond0(o, yy) }; }) };
  };
  C.bond0 = (o, ytm) => { const n = Math.round(o.years * o.freq), c = o.face * o.cpn / 100 / o.freq, y = ytm / 100 / o.freq; let P = 0; for (let t = 1; t <= n; t++) P += (c + (t === n ? o.face : 0)) * Math.pow(1 + y, -t); return P; };
  C.frontier = function (mu, sd, cor, rf) {
    const n = mu.length, S = sd.map((a, i) => sd.map((b, j) => a * b * cor[i][j])), Si = inv(S); if (!Si) return null;
    const one = mu.map(() => 1), A = dot(one, Si.map(r => dot(r, one))), B = dot(one, Si.map(r => dot(r, mu))), Cc = dot(mu, Si.map(r => dot(r, mu))), D = A * Cc - B * B;
    const pts = []; for (let i = 0; i <= 60; i++) { const m = Math.min(...mu) - 4 + i * (Math.max(...mu) - Math.min(...mu) + 8) / 60; pts.push({ m, s: Math.sqrt((A * m * m - 2 * B * m + Cc) / D) }); }
    const ex = mu.map(v => v - rf), wt = Si.map(r => dot(r, ex)), sw = wt.reduce((a, b) => a + b, 0), w = wt.map(v => v / sw);
    const mt = dot(w, mu), st = Math.sqrt(dot(w, S.map(r => dot(r, w))));
    const wmv = Si.map(r => dot(r, one)).map(v => v / A);
    return { pts, tan: { w, m: mt, s: st, sharpe: (mt - rf) / st }, mv: { w: wmv, m: B / A, s: Math.sqrt(1 / A) } };
  };
  C.diamondDybvig = function (o) { // o: {pi (impacientes), R, L (valor de liquidación en t1), r1 (pago prometido en t1)}
    const c2 = f => { const need = f * o.r1; if (need >= o.L) return 0; return (1 - need / o.L) * o.R / (1 - f); };
    const curve = Array.from({ length: 51 }, (_, i) => { const f = o.pi + (1 - o.pi) * i / 50; return { f, c2: f >= 0.9999 ? 0 : c2(f) }; });
    let th = null; for (let i = 1; i < curve.length; i++) if (curve[i - 1].c2 >= o.r1 && curve[i].c2 < o.r1) { th = curve[i].f; break; }
    const good = c2(o.pi);
    return { curve, good, goodOK: good >= o.r1, th, run: o.r1 * 1 > o.L, served: Math.min(1, o.L / o.r1) };
  };
  C.bankStress = function (o) { // o: {A, rwaD, npl, lgd, cap, dep, liq, run}
    const loss = o.A * (1 - o.liq / 100) * o.npl / 100 * o.lgd / 100, capAfter = o.cap - loss, rwa = o.A * (1 - o.liq / 100) * o.rwaD / 100;
    const out = o.dep * o.run / 100, liqAssets = o.A * o.liq / 100, gap = Math.max(0, out - liqAssets);
    return { loss, capAfter, cet1: capAfter / rwa * 100, cet1_0: o.cap / rwa * 100, lev: capAfter / o.A * 100, liqAssets, out, gap, lcr: liqAssets / Math.max(1e-9, out) * 100 };
  };

  /* ---------- Futuros de dólar: devaluación al vencimiento y tasas equivalentes ---------- */
  C.futRow = function (F, S, n) {
    if (!(n > 0) || !(S > 0) || !(F > 0)) return null; const dev = F / S - 1;
    return { dev: dev * 100, tna: dev * 365 / n * 100, tea: (Math.pow(1 + dev, 365 / n) - 1) * 100 };
  };
  // Retorno en dólares de una colocación a tasa fija (TEA, %) cubierta con el futuro, al plazo de n días
  C.coveredUSD = function (teaFija, devPct, n) { return (Math.pow(1 + teaFija / 100, n / 365) / (1 + devPct / 100) - 1) * 100; };

  /* ---------- Prueba de Diebold-Mariano con pérdida cuadrática ---------- */
  // d_t = e1² − e2² sobre una muestra común; varianza de largo plazo de Newey-West con h−1 rezagos (mínimo 1 para ser robusta)
  // y corrección de muestra chica de Harvey, Leybourne y Newbold (1997) con distribución t de n−1 grados de libertad.
  C.dmTest = function (e1, e2, h = 1) {
    const n = Math.min(e1.length, e2.length); if (n < 8) return { p: null, n, err: "Muy pocos meses" };
    const d = Array.from({ length: n }, (_, i) => e1[i] * e1[i] - e2[i] * e2[i]), m = d.reduce((a, b) => a + b, 0) / n;
    const L = Math.max(1, h - 1); let lr = d.reduce((s, z) => s + (z - m) ** 2, 0) / n;
    for (let l = 1; l <= L; l++) { let g = 0; for (let i = l; i < n; i++) g += (d[i] - m) * (d[i - l] - m); lr += 2 * (1 - l / (L + 1)) * g / n; }
    if (!(lr > 1e-14)) return { p: null, n, stat: null, mean: m };
    const dmS = m / Math.sqrt(lr / n), k = Math.sqrt((n + 1 - 2 * h + h * (h - 1) / n) / n), st = dmS * k;
    return { stat: st, p: C.pT(Math.abs(st), n - 1), n, mean: m };
  };

  /* ---------- Simulación de transferencias sobre los hogares de la EPH (primera ronda estática) ---------- */
  C.pobSim = function (H, q, o, P, REGS) {
  const M = P.meta, ref = M.ref, sc = M.cbt[q][1] / M.cbt[ref][1];
  const aA = o.auh * sc, aU = o.uni * sc, aJ = o.jub * sc, gI = 1 + o.inc / 100, perP = o.unit !== "h";
  const n = H.itf.length, R = {}, acc = () => ({ w: 0, p: 0, i: 0, ps: 0, is: 0, f1: 0, f1s: 0, f2: 0, f2s: 0, kw: 0, kp: 0, kps: 0 });
  const T = acc(); REGS.forEach(r => R[r] = acc());
  const hist = Array(30).fill(0), histS = Array(30).fill(0); let cost = 0, nA = 0;
  for (let j = 0; j < n; j++) {
    const lp = H.cbt[H.rg[j]] * H.ae[j] / 100, li = H.cba[H.rg[j]] * H.ae[j] / 100, tr = aA * H.k[j] * H.el[j] + aU * H.k[j] + aJ * H.jub[j];
    const y0 = H.itf[j], y1 = y0 * gI + tr, w = perP ? H.w[j] * H.n[j] : H.w[j], g0 = Math.max(0, 1 - y0 / lp), g1 = Math.max(0, 1 - y1 / lp);
    cost += H.w[j] * tr; nA += H.w[j] * H.k[j] * H.el[j];
    for (const ob of [T, R[H.rg[j]]]) { if (!ob) continue; ob.w += w; ob.p += w * (y0 < lp); ob.i += w * (y0 < li); ob.ps += w * (y1 < lp); ob.is += w * (y1 < li); ob.f1 += w * g0; ob.f1s += w * g1; ob.f2 += w * g0 * g0; ob.f2s += w * g1 * g1; ob.kw += H.w[j] * H.k14[j]; ob.kp += H.w[j] * H.k14[j] * (y0 < lp); ob.kps += H.w[j] * H.k14[j] * (y1 < lp); }
    const b0 = Math.min(29, Math.floor(y0 / lp * 10)), b1 = Math.min(29, Math.floor(y1 / lp * 10)), wp = H.w[j] * H.n[j];
    hist[b0] += wp; histS[b1] += wp;
  }
  // Costo directo bruto: 12 veces la transferencia mensual, en pesos del trimestre simulado.
  // Denominador: PIB nominal anualizado de ese mismo trimestre (INDEC), así numerador y denominador están a los mismos precios.
  const qm = qq => { const y = +qq.slice(0, 4), t = +qq.slice(-1); return C.mi(y + "-" + String(3 * t).padStart(2, "0")); };
  const tq = qm(q), gdp = C.PIB_Q(tq) * 1e6, costA = cost * 12, popE = M.pob[q], pop = C.PIB_POP(tq), natF = pop / popE;
  const pctU = gdp > 0 ? costA / gdp * 100 : null, ext = pctU != null ? pctU * (natF - 1) : null;
  return { T, R, hist, histS, nA, sc, ref, costA, gdp, gdpEst: C.PIB_QEST(tq), popE, pop, natF, pctU, pctN: pctU != null ? pctU + ext : null, pctLo: pctU != null ? pctU + 0.8 * ext : null, pctHi: pctU != null ? pctU + 1.2 * ext : null, sim: !!(aA || aU || aJ || gI !== 1) };
};

  /* ---------- Diagnósticos de la muestra efectiva de regresión lineal ---------- */
  C.vif = function (X, names, { w, intercept = 0 } = {}) {
    const bad = C.checkData(X.map(r => r[0]), X, w);
    if (bad) return { err: bad, weighted: !!w };
    const n = X.length, k = X[0].length;
    const first = w ? w.findIndex(x => x > 0) : 0;
    const maxw = w ? w.reduce((a, b) => Math.max(a, b), 0) : 1;
    const weights = w ? w.map(x => x / maxw) : Array(n).fill(1);
    const W = wsum(weights), sw = weights.map(Math.sqrt);
    const indices = names.map((_, j) => j).filter(j => j !== intercept);
    const columns = indices.map(j => {
      const fixed = X.every((r, i) => !weights[i] || r[j] === X[first][j]);
      if (fixed) return null;
      const scale = X.reduce((max, r, i) => weights[i] > 0 ? Math.max(max, Math.abs(r[j])) : max, 0);
      const z = X.map((r, i) => weights[i] > 0 ? r[j] / scale : 0);
      // Centrar con los mismos pesos incorpora la constante en cada auxiliar.
      const center = intercept == null ? 0 : dot(z, weights) / W;
      return z.map((v, i) => sw[i] * (v - center));
    });
    const rows = indices.map((j, a) => {
      const name = names[j], y = columns[a];
      if (!y) return { name, vif: null, tolerance: null, status: "Regresor constante" };
      const others = columns.filter((z, t) => z && t !== a);
      if (!others.length) return { name, vif: 1, tolerance: 1, status: "Calculado" };
      const B = X.map((_, i) => others.map(z => z[i]));
      const { sse, err } = C.lsq(B, y, { projection: true });
      if (err) return { name, vif: null, tolerance: null, status: err };
      const tolerance = Math.min(1, sse / dot(y, y));
      if (tolerance <= (Math.max(n, k) * 2.2e-13) ** 2) {
        return { name, vif: null, tolerance: 0, status: "Colinealidad perfecta o numérica" };
      }
      const vif = 1 / tolerance;
      return { name, vif, tolerance, status: vif >= 10 ? "≥ 10" : vif >= 5 ? "≥ 5" : "Calculado" };
    });
    return { weighted: !!w, n, rows };
  };

  function ajustePerfecto(r) {
    const magnitude = r.fitted.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    const error = r.resid.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    return error <= 16 * Number.EPSILON * magnitude;
  }

  C.influence = function (r, y, ids) {
    if (r.w || !r.leverage) return { err: "El diagnóstico requiere un ajuste MCO con leverage disponible." };
    const s2 = dot(r.resid, r.resid) / (r.n - r.k);
    const err = ajustePerfecto(r) || s2 === 0 ? "Ajuste perfecto o varianza residual numéricamente nula." :
      !Number.isFinite(s2) ? "La varianza residual no es finita." : null;
    const limits = { leverage: 2 * r.k / r.n, studentized: 2, cook: 4 / r.n };
    const rows = r.leverage.map((leverage, i) => {
      const unit = C.leverageUnitario(leverage), gap = 1 - leverage;
      const studentized = err || unit ? null : (r.resid[i] / Math.sqrt(s2)) / Math.sqrt(gap);
      const cook = studentized == null ? null : (studentized ** 2 / r.k) * (leverage / gap);
      const valid = studentized == null || (Number.isFinite(studentized) && Number.isFinite(cook));
      const status = unit ? "Leverage unitario" : err ? "Varianza residual indefinida para este diagnóstico" : !valid ? "Diagnóstico no finito" : null;
      return { id: ids[i], observed: y[i], fitted: r.fitted[i], residual: r.resid[i], leverage, studentized: valid ? studentized : null, cook: valid ? cook : null, status };
    });
    return { err, limits, rows };
  };

  C.bgMaxOrder = function (time, step, k) {
    const n = time.length;
    if (![1, 3].includes(step) || time.some((t, i) => !Number.isInteger(t) ||
      (step === 3 && (t % 3 + 3) % 3 !== 2) || (i > 0 && t <= time[i - 1]))) return null;
    const runs = Array(n + 1).fill(0);
    let length = 0;
    time.forEach((t, i) => {
      length = i && t - time[i - 1] === step ? length + 1 : 0;
      runs[length]++;
    });
    let aux = n;
    for (let order = 1; order <= n; order++) {
      aux -= runs[order - 1];
      if (aux <= k + order) return order - 1;
    }
    return 0;
  };

  C.bgTest = function (r, X, time, step, order) {
    const out = { n: r.n, order: Number.isFinite(order) ? order : null, step, nAux: null };
    const fail = (err, extra = {}) => ({ ...out, ...extra, err });
    if (r.w) return fail("Breusch–Godfrey requiere una regresión temporal MCO sin ponderadores.");
    if (time.length !== r.n || X.length !== r.n) return fail("Cada observación debe tener un período y una fila de diseño.");
    const maxOrder = C.bgMaxOrder(time, step, r.k);
    if (maxOrder == null) return fail("El calendario contiene períodos inválidos, duplicados o desordenados.");
    if (!maxOrder) return fail("La muestra no permite formar rezagos completos con grados de libertad positivos.");
    if (!Number.isInteger(order) || order < 1 || order > maxOrder) return fail("Elegí un orden entero entre 1 y " + maxOrder + " para esta muestra y calendario.");
    const D = [], y = [], periods = [];
    for (let i = order; i < time.length; i++) {
      // Con períodos únicos, ordenados y alineados, la distancia confirma que están todos los rezagos.
      if (time[i] - time[i - order] !== order * step) continue;
      D.push(X[i].concat(Array.from({ length: order }, (_, lag) => r.resid[i - lag - 1])));
      y.push(r.resid[i]);
      periods.push(time[i]);
    }
    out.nAux = y.length;
    if (ajustePerfecto(r)) return fail("El ajuste es perfecto o la varianza residual es numéricamente nula.");
    const fit = C.lsq(D, y, { projection: true });
    if (fit.err) return fail(fit.err);
    if (fit.rank < r.k + order) return fail("La regresión auxiliar es singular (rango " + fit.rank + " de " + (r.k + order) + ").");
    const mean = wsum(y) / y.length;
    const sst = y.reduce((sum, e) => sum + (e - mean) ** 2, 0);
    if (!(sst > 0 && Number.isFinite(sst) && Number.isFinite(fit.sse))) return fail("La varianza residual en la muestra auxiliar no permite calcular la prueba.");
    const LM = y.length * Math.max(0, 1 - fit.sse / sst);
    return { ...out, LM, df: order, p: C.pChi2(LM, order), periods };
  };

  /* ---------- Script de Python que replica una regresión lineal ---------- */
  // statsmodels estima OLS/WLS; HAC conserva el calendario, Bartlett y la corrección n/(n − k).
  C.reproScript = function (spec) {
    const pyNum = v => v == null || !Number.isFinite(v) ? "nan" : String(+v.toPrecision(17));
    const pyStr = s => JSON.stringify(String(s));
    const k = spec.names.length, cols = spec.names.map((_, j) => "x" + j);
    const hdr = ["y"].concat(cols, spec.w ? ["w"] : [], spec.cl ? ["grupo"] : [], spec.time ? ["periodo"] : []);
    const csvText = s => '"' + String(s).replaceAll('"', '""') + '"';
    const lines = spec.y.map((v, i) => [pyNum(v)].concat(spec.X[i].map(pyNum), spec.w ? [pyNum(spec.w[i])] : [], spec.cl ? [csvText(spec.cl[i])] : [], spec.time ? [String(spec.time[i])] : []).join(","));
    const hc = ["hc1", "hc2", "hc3"].includes(spec.se);
    // statsmodels implementa HC2/HC3 de OLS. Para WLS se aplica la misma covarianza sobre el modelo blanqueado.
    const fit = hc && !(spec.w && spec.se !== "hc1") ? 'res = modelo.fit(cov_type="' + spec.se.toUpperCase() + '")' :
      spec.se === "cluster" ? 'res = modelo.fit(cov_type="cluster", cov_kwds={"groups": pd.factorize(d["grupo"])[0]})' : 'res = modelo.fit()';
    const hac = spec.se === "hac" ? `
# Covarianza HAC por calendario: los rezagos se cuentan en períodos (meses o trimestres), no en filas, así un hueco no se comprime
def hac_calendario(X, e, t, L):
    n, k = X.shape
    S = (X * e[:, None]).T @ (X * e[:, None])
    for i in range(n):
        for j in range(max(0, i - L - 24), i):
            l = t[i] - t[j]
            if 1 <= l <= L:
                wl = 1 - l / (L + 1)
                S += wl * e[i] * e[j] * (np.outer(X[i], X[j]) + np.outer(X[j], X[i]))
    B = np.linalg.inv(X.T @ X)
    return B @ S @ B * n / (n - k)

Xw = X * np.sqrt(w)[:, None]
ew = (d["y"].to_numpy() - X @ res.params.to_numpy()) * np.sqrt(w)
calendario = d["periodo"].to_numpy()
V = hac_calendario(Xw, ew, ${spec.timeStep === 3 ? "(calendario + 1) // 3" : "calendario"}, ${spec.lags | 0})
` : spec.w && hc && spec.se !== "hc1" ? `
raiz = np.sqrt(w)
blanco = sm.OLS(d["y"].to_numpy() * raiz, X * raiz[:, None]).fit(cov_type="${spec.se.toUpperCase()}")
V = blanco.cov_params()
` : `
V = res.cov_params().to_numpy()
`;
    const diag = spec.diagnostics;
    const diagCode = !diag ? "" : `
diagnosticos = {}
residuos = res.resid.to_numpy()
ajustados = res.fittedvalues.to_numpy()
eps = np.finfo(float).eps
ajuste_perfecto = np.max(np.abs(residuos)) <= 16 * eps * np.max(np.abs(ajustados))
${diag.vif ? `
# Con constante, centrar con los pesos de la estimación equivale a incluirla en cada auxiliar.
Z = X[:, 1:]
activos = w > 0
constantes = np.all(Z[activos] == Z[activos][0], axis=0)
Z = (Z - np.average(Z, axis=0, weights=w)) * np.sqrt(w)[:, None]
rcond = max(X.shape) * 2.2e-13
vif = []
for j, nombre in enumerate(nombres[1:]):
    if constantes[j]:
        vif.append(dict(name=nombre, vif=None, tolerance=None))
        continue
    otros = Z[:, (~constantes) & (np.arange(Z.shape[1]) != j)]
    objetivo = Z[:, j]
    if otros.shape[1]:
        otros = otros / np.linalg.norm(otros, axis=0)
        error = objetivo - otros @ np.linalg.lstsq(otros, objetivo, rcond=rcond)[0]
        tolerancia = min(1., float((error @ error) / (objetivo @ objetivo)))
    else:
        tolerancia = 1.
    vif.append(dict(name=nombre, vif=None if tolerancia <= rcond**2 else 1 / tolerancia,
                    tolerance=0. if tolerancia <= rcond**2 else tolerancia))
diagnosticos["vif"] = vif
` : ""}
${diag.influence ? `
from statsmodels.stats.outliers_influence import OLSInfluence
h = OLSInfluence(res).hat_matrix_diag
validos = ((1 - h) > 64 * eps) & (not ajuste_perfecto) & (res.mse_resid > 0)
filas = ${pyStr(JSON.stringify(spec.ids))}
diagnosticos["influence"] = []
for i, fila in enumerate(json.loads(filas)):
    student = float(residuos[i] / np.sqrt(res.mse_resid * (1 - h[i]))) if validos[i] else None
    cook = float((student**2 / X.shape[1]) * h[i] / (1 - h[i])) if validos[i] else None
    diagnosticos["influence"].append(dict(id=fila, observed=float(d["y"].iloc[i]), fitted=float(ajustados[i]),
                                          residual=float(residuos[i]), leverage=float(h[i]), studentized=student, cook=cook))
` : ""}
${diag.bg && !diag.bg.err ? `
from scipy.stats import chi2
orden = ${diag.bg.order}
paso = ${diag.bg.step}
tiempo = d["periodo"].to_numpy()
localizar = {t: i for i, t in enumerate(tiempo)}
filas, rezagos = [], []
for i, t in enumerate(tiempo):
    previos = [localizar.get(t - j * paso) for j in range(1, orden + 1)]
    if all(j is not None for j in previos):
        filas.append(i)
        rezagos.append(residuos[previos])
aux = sm.OLS(residuos[filas], np.column_stack((X[filas], rezagos))).fit()
lm = len(filas) * aux.rsquared
diagnosticos["bg"] = dict(LM=lm, df=orden, p=chi2.sf(lm, orden), n=len(X), nAux=len(filas),
                          periods=tiempo[filas].tolist(), order=orden, step=paso)
` : diag.bg ? `diagnosticos["bg"] = json.loads(${pyStr(JSON.stringify(diag.bg))})` : ""}
print("DIAGNOSTICOS=" + json.dumps(diagnosticos, ensure_ascii=False))
`;
    const comment = s => String(s ?? "").split(/\r\n?|\n/).map(line => "# " + line).join("\n");
    return `${comment(spec.titulo)}
${comment(`Script generado por ECONOMÍA Argentina ${spec.version || ""} el ${spec.fecha || ""}.`)}
${comment(`Datos: ${spec.datos || ""}.`)}
${comment(`Método: ${spec.metodo || ""}`)}
# Replica coeficientes y matriz de covarianzas de la plataforma. Requiere: pip install numpy pandas scipy statsmodels
import io, json, sys
import numpy as np
import pandas as pd
import statsmodels.api as sm
from scipy.stats import t

DATOS = ${pyStr([hdr.join(","), ...lines].join("\n"))}
d = pd.read_csv(io.StringIO(DATOS), float_precision="round_trip", keep_default_na=False${spec.cl ? ', dtype={"grupo": str}' : ""})
${spec.metadata ? `print("ESPECIFICACION=" + ${pyStr(JSON.stringify(spec.metadata))})` : ""}
nombres = [${spec.names.map(pyStr).join(", ")}]
X = d[[${cols.map(pyStr).join(", ")}]].to_numpy(dtype=float)
w = ${spec.w ? 'd["w"].to_numpy(dtype=float)' : "np.ones(len(d))"}
modelo = ${spec.w ? 'sm.WLS(d["y"], X, weights=w)' : 'sm.OLS(d["y"], X)'}
${fit}
${hac}
ee = np.sqrt(np.diag(V))
df = d["grupo"].nunique() - 1 if ${spec.se === "cluster" ? "True" : "False"} else len(d) - X.shape[1]
estad_t = np.divide(res.params.to_numpy(), ee, out=np.full(X.shape[1], np.nan), where=ee > 0)
print(pd.DataFrame({"coef": res.params.to_numpy(), "ee": ee, "t": estad_t, "p": 2 * t.sf(np.abs(estad_t), df)}, index=nombres))
${diagCode}

# Resultados de la plataforma y comparación (tolerancia relativa 1e-6, absoluta 1e-10)
plataforma_b = np.array([${spec.b.map(pyNum).join(", ")}])
plataforma_V = np.array([${spec.V.map(r => "[" + r.map(pyNum).join(", ") + "]").join(",\n    ")}])
ok_b = np.allclose(res.params.to_numpy(), plataforma_b, rtol=1e-6, atol=1e-10)
ok_V = np.allclose(V, plataforma_V, rtol=1e-6, atol=1e-10)
print("Diferencia máxima en coeficientes:", np.max(np.abs(res.params.to_numpy() - plataforma_b)))
print("Diferencia máxima en la matriz de covarianzas:", np.max(np.abs(V - plataforma_V)))
print("RESULTADO:", "replica" if ok_b and ok_V else "NO replica")
sys.exit(0 if ok_b and ok_V else 1)
`;
  };

  /* ---------- Lectura de CSV ---------- */
  // Parser con comillas (incluidas las escapadas "" y las celdas con saltos de línea). El separador de campos,
  // el decimal y el de miles se configuran por separado; en modo automático se detectan con evidencia del archivo.
  C.csvRecords = function (txt, sep) {
    const out = [], lines = [];
    let row = [], cur = "", q = false, i = 0, line = 1, start = 1;
    const n = txt.length;
    function record() {
      row.push(cur);
      if (!(row.length === 1 && row[0].trim() === "")) {
        out.push(row);
        lines.push(start);
      }
      row = [];
      cur = "";
    }
    while (i < n) {
      const ch = txt[i];
      if (q) {
        if (ch === '"') { if (txt[i + 1] === '"') { cur += '"'; i += 2; continue; } q = false; i++; continue; }
        if (ch === "\r" || (ch === "\n" && txt[i - 1] !== "\r")) line++;
        cur += ch; i++; continue;
      }
      if (ch === '"' && cur === "") { q = true; i++; continue; }
      if (ch === sep) { row.push(cur); cur = ""; i++; continue; }
      if (ch === "\r" || ch === "\n") { record(); start = ++line; if (ch === "\r" && txt[i + 1] === "\n") i++; i++; continue; }
      cur += ch; i++;
    }
    if (cur !== "" || row.length) record();
    return { rows: out, lines, open: q };
  };
  C.detectSep = function (txt) {
    const sample = txt.slice(0, 50000); let best = ",", score = -1;
    for (const c of [",", ";", "\t", "|"]) {
      const r = C.csvRecords(sample, c).rows.slice(0, 30); if (r.length < 1) continue;
      const counts = r.map(x => x.length), m = counts[0], cons = counts.filter(v => v === m).length / counts.length;
      const sc = m > 1 ? cons * 10 + Math.min(m, 50) / 50 : 0; if (sc > score) { score = sc; best = c; }
    }
    return best;
  };
  C.detectDec = function (cells, sep) {
    let dc = 0, dd = 0, gc = 0, gd = 0;
    for (const raw of cells) { const t = raw.trim().replace(/^[+-]/, ""); if (!/^[\d.,]+$/.test(t) || !/\d/.test(t)) continue;
      if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) { if (/,/.test(t) || (t.match(/\./g) || []).length > 1) { gd++; dc += /,/.test(t) ? 1 : 0; } continue; }
      if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) { if (/\./.test(t) || (t.match(/,/g) || []).length > 1) { gc++; dd += /\./.test(t) ? 1 : 0; } continue; }
      if (/^\d*,\d+$/.test(t)) { if (!/^\d{1,3},\d{3}$/.test(t)) dc++; continue; }
      if (/^\d*\.\d+$/.test(t)) { if (!/^\d{1,3}\.\d{3}$/.test(t)) dd++; continue; }
    }
    const dec = dc + gd > dd + gc ? "," : dd + gc > dc + gd ? "." : (sep === ";" ? "," : ".");
    return { dec, thou: dec === "," ? "." : (gc ? "," : ""), evidence: { coma: dc + gd, punto: dd + gc } };
  };
  C.parseNum = function (s, dec, thou) {
    if (s == null) return null; let t = String(s).trim(); if (t === "" || /^(na|n\/a|nan|null|-|\.)$/i.test(t)) return null;
    t = t.replace(/\s/g, "");
    if (thou) { const g = thou === "." ? /^[+-]?\d{1,3}(\.\d{3})+(,\d*)?$/ : /^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/; if (g.test(t)) t = t.split(thou).join(""); }
    if (dec === ",") { if (/\./.test(t)) return null; t = t.replace(",", "."); } else if (/,/.test(t)) return null;
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) return null;
    const v = Number(t); return isFinite(v) ? v : null;
  };
  C.parseCSV = function (txt, opt = {}) {
    txt = String(txt).replace(/^\uFEFF/, "");
    const sep = !opt.sep || opt.sep === "auto" ? C.detectSep(txt) : (opt.sep === "tab" ? "\t" : opt.sep);
    const R = C.csvRecords(txt, sep); if (!R.rows.length) throw new Error("El archivo está vacío.");
    // Nombres únicos: se reservan primero todos los nombres originales no vacíos y los sufijos se buscan
    // entre los que no existen en ninguna columna, así "x, x, x (2)" da "x", "x (3)" y "x (2)".
    const raw = R.rows[0].map(h => h.trim()), head = [], taken = new Set(), dupCols = [], map = [], seen = new Set();
    const firstOf = new Map(); raw.forEach((h, j) => { if (h && !firstOf.has(h)) firstOf.set(h, j); });
    firstOf.forEach((_, h) => taken.add(h));
    raw.forEach((h, j) => {
      let name;
      if (h && firstOf.get(h) === j) name = h;
      else { const b = h || "columna " + (j + 1); if (h) dupCols.push(h); name = b; let c = 1; while (taken.has(name)) { c++; name = b + " (" + c + ")"; } }
      taken.add(name); head.push(name); map.push({ orig: h, id: name, col: j + 1 });
    });
    const body = R.rows.slice(1), rows = [], rowLines = [], badRows = [];
    body.forEach((r, i) => {
      const line = R.lines[i + 1];
      if (r.length === head.length) {
        rows.push(r); rowLines.push(line);
      } else if (r.length < head.length && r.length > 1) {
        rows.push(r.concat(Array(head.length - r.length).fill(""))); rowLines.push(line);
        badRows.push({ line, n: r.length, fix: "completada" });
      } else badRows.push({ line, n: r.length, fix: "descartada" });
    });
    const D = !opt.dec || opt.dec === "auto" ? C.detectDec(rows.flat().slice(0, 200000), sep) : { dec: opt.dec, thou: opt.dec === "," ? "." : ",", evidence: null };
    const cols = Object.create(null), missing = Object.create(null), invalid = Object.create(null);
    head.forEach((h, j) => {
      const v0 = rows.map(r => r[j]), nonEmpty = v0.filter(x => x != null && String(x).trim() !== "").length, nums = v0.map(x => C.parseNum(x, D.dec, D.thou));
      const okN = nums.filter(v => v != null).length, isNum = nonEmpty > 0 && okN >= 0.8 * nonEmpty;
      cols[h] = { num: isNum, v: isNum ? nums : v0.map(x => x == null ? "" : String(x).trim()) };
      missing[h] = rows.length - nonEmpty; invalid[h] = isNum ? nonEmpty - okN : 0;
    });
    return { head, cols, n: rows.length, rowLines, sep, dec: D.dec, thou: D.thou, evidence: D.evidence, badRows, dupCols, map, missing, invalid, openQuote: R.open, preview: rows.slice(0, 5) };
  };
})(window.ECO);
