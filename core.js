// Núcleo de cálculo de ECONOMÍA Argentina: series, econometría, microdatos y modelos.
(function (G) {
  "use strict";
  const C = {};

  /* ---------- Utilidades de calendario ---------- */
  const mi = s => { const [y, m] = s.split("-").map(Number); return y * 12 + m - 1; };
  const ms = i => Math.floor(i / 12) + "-" + String(i % 12 + 1).padStart(2, "0");
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  C.mi = mi; C.ms = ms;
  C.lab = i => MESES[i % 12] + "-" + String(Math.floor(i / 12)).slice(2);
  C.labQ = i => (Math.floor((i % 12) / 3) + 1) + "T" + Math.floor(i / 12);

  /* ---------- Series derivadas (mensuales) ---------- */
  C.buildSeries = function (D, CATP) {
    // El horizonte termina en el último mes con datos de alguna serie mensual: se extiende solo al cargar datos nuevos
    const T0 = mi("2017-01"), T1 = Math.max(mi("2026-01"), ...Object.values(D).filter(s => s && s.v && s.start && s.f === "M").map(s => mi(s.start) + s.v.length - 1));
    const n = T1 - T0 + 1, idx = Array.from({ length: n }, (_, k) => T0 + k);
    const get = (s, t) => { const k = (t - mi(s.start)) / (s.f === "T" ? 3 : 1); return Number.isInteger(k) && k >= 0 && k < s.v.length ? s.v[k] : null; };
    const lvl = s => idx.map(t => get(s, t));
    const pct = (a, l) => a.map((v, k) => (k >= l && v != null && a[k - l] != null) ? (v / a[k - l] - 1) * 100 : null);
    // Variación mensual del TC usa diciembre 2016 para enero 2017
    const tcAll = idx.map(t => get(D.tc, t)), tcPrev = idx.map(t => get(D.tc, t - 1));
    const ipc = lvl(D.ipc), emae = lvl(D.emae), sal = lvl(D.sal), bad = lvl(D.badlar);
    const ipcPrev = idx.map(t => get(D.ipc, t - 1));
    const infm = ipc.map((v, k) => (v != null && ipcPrev[k] != null) ? (v / ipcPrev[k] - 1) * 100 : (k === 0 && v != null ? (v / 100 - 1) * 100 : null));
    const dep = tcAll.map((v, k) => (v != null && tcPrev[k] != null) ? (v / tcPrev[k] - 1) * 100 : null);
    const salr = sal.map((v, k) => v != null && ipc[k] != null ? v / ipc[k] * 100 : null);
    const b0 = salr[0]; const salrI = salr.map(v => v == null ? null : v / b0 * 100);
    const tcr = tcAll.map((v, k) => v != null && ipc[k] != null ? v / ipc[k] : null);
    const r0 = tcr[0]; const tcrI = tcr.map(v => v == null ? null : v / r0 * 100);
    const treal = bad.map((v, k) => v != null && infm[k] != null ? (Math.pow((1 + v / 1200) / (1 + infm[k] / 100), 12) - 1) * 100 : null);
    // Revisión 07, punto 71: un trimestre vive en su mes de cierre (marzo, junio, septiembre, diciembre), como el resto de las trimestrales
    const desocM = idx.map(t => (t % 3 === 2 ? get(D.desoc, t - 2) : null));
    const S = {
      infm: { n: "Inflación mensual", u: "%", v: infm, src: D.ipc },
      infa: { n: "Inflación interanual", u: "%", v: pct(ipc, 12), src: D.ipc },
      ipc: { n: "IPC nivel general", u: "índice", v: ipc, src: D.ipc },
      tc: { n: "Tipo de cambio mayorista", u: "$/US$", v: tcAll, src: D.tc },
      dep: { n: "Tipo de cambio mayorista, variación mensual", u: "%", v: dep, src: D.tc },
      tcr: { n: "TC mayorista descontada la inflación local", u: "índice ene-17=100", v: tcrI, src: D.tc },
      emae: { n: "Actividad (EMAE desestacionalizado)", u: "índice", v: emae, src: D.emae },
      emaea: { n: "Actividad (EMAE desestacionalizado), variación interanual", u: "%", v: pct(emae, 12), src: D.emae },
      emaem: { n: "Actividad, variación mensual", u: "%", v: pct(emae, 1), src: D.emae },
      sal: { n: "Salarios registrados (nominal)", u: "índice", v: sal, src: D.sal },
      salr: { n: "Salario real registrado", u: "índice ene-17=100", v: salrI, src: D.sal },
      salra: { n: "Salario real registrado, variación interanual", u: "%", v: pct(salrI, 12), src: D.sal },
      badlar: { n: "Tasa BADLAR (TNA)", u: "% TNA", v: bad, src: D.badlar },
      treal: { n: "Tasa BADLAR real ex post (anualizada)", u: "%", v: treal, src: D.badlar },
      desoc: { n: "Desocupación (EPH, trimestral)", u: "%", v: desocM, src: D.desoc, f: "T" }
    };
    // Series agregadas en la segunda versión
    const realI = a => { const r = a.map((v, k) => v != null && ipc[k] != null ? v / ipc[k] : null); const b = r.find(v => v != null); return r.map(v => v == null ? null : v / b * 100); };
    const add = (k, n, u, v, src, extra) => { S[k] = Object.assign({ n, u, v, src }, extra || {}); };
    if (D.reservas) {
      const res = lvl(D.reservas), bas = lvl(D.base), rec = lvl(D.recaud), snr = lvl(D.salnr), spr = lvl(D.salpr), spu = lvl(D.salpu), ipi = lvl(D.ipi), sipa = lvl(D.sipa), ex = lvl(D.expo), im = lvl(D.impo);
      add("res", "Reservas internacionales", "US$ millones", res, D.reservas);
      add("resd", "Reservas, variación mensual", "US$ millones", res.map((v, k) => k && v != null && res[k - 1] != null ? v - res[k - 1] : null), D.reservas);
      add("basea", "Base monetaria, variación interanual", "%", pct(bas, 12), D.base);
      add("basera", "Base monetaria descontada la inflación, variación interanual", "%", pct(realI(bas), 12), D.base);
      add("recra", "Recaudación descontada la inflación, variación interanual", "%", pct(realI(rec), 12), D.recaud);
      const rnr = realI(snr), rpr = realI(spr), rpu = realI(spu);
      add("salnrr", "Salario real privado no registrado", "índice ene-17=100", rnr, D.salnr);
      add("salnra", "Salario real privado no registrado, variación interanual", "%", pct(rnr, 12), D.salnr);
      add("salpra", "Salario real privado registrado, variación interanual", "%", pct(rpr, 12), D.salpr);
      add("salpua", "Salario real del sector público, variación interanual", "%", pct(rpu, 12), D.salpu);
      add("brecha", "Salario no registrado relativo al registrado privado", "índice ene-17=100", snr.map((v, k) => v != null && spr[k] != null ? v / spr[k] / (snr[0] / spr[0]) * 100 : null), D.salnr);
      add("ipi", "Producción industrial (IPI manufacturero, desestacionalizado)", "índice", ipi, D.ipi);
      add("ipia", "Producción industrial (IPI desestacionalizado), variación interanual", "%", pct(ipi, 12), D.ipi);
      add("sipa", "Trabajadores registrados (SIPA)", "miles", sipa, D.sipa);
      add("sipaa", "Trabajadores registrados, variación interanual", "%", pct(sipa, 12), D.sipa);
      add("expo", "Exportaciones", "US$ millones", ex, D.expo);
      add("impo", "Importaciones", "US$ millones", im, D.impo);
      add("saldo", "Saldo comercial", "US$ millones", ex.map((v, k) => v != null && im[k] != null ? v - im[k] : null), D.expo);
      add("expoa", "Exportaciones, variación interanual", "%", pct(ex, 12), D.expo);
      add("impoa", "Importaciones, variación interanual", "%", pct(im, 12), D.impo);
    }
    if (D.ccl) {
      const ccl = lvl(D.ccl), mep = lvl(D.mep), blu = lvl(D.blue), it = lvl(D.itcrm);
      const br = a => a.map((v, k) => v != null && tcAll[k] != null ? (v / tcAll[k] - 1) * 100 : null);
      add("ccl", "Dólar contado con liquidación", "$/US$", ccl, D.ccl);
      add("mep", "Dólar MEP", "$/US$", mep, D.mep);
      add("blue", "Dólar blue", "$/US$", blu, D.blue);
      add("cclm", "Dólar CCL, variación mensual", "%", pct(ccl, 1), D.ccl);
      add("mepm", "Dólar MEP, variación mensual", "%", pct(mep, 1), D.mep);
      add("brccl", "Brecha cambiaria CCL", "% sobre el mayorista", br(ccl), D.ccl);
      add("brmep", "Brecha cambiaria MEP", "% sobre el mayorista", br(mep), D.mep);
      add("brblue", "Brecha cambiaria blue", "% sobre el mayorista", br(blu), D.blue);
      add("itcrm", "Tipo de cambio real multilateral (BCRA)", "índice 17-dic-15=100", it, D.itcrm);
    }
    if (D.ipcnuc) {
      // Inflación por categorías (INDEC publica variaciones mensuales); la interanual se compone con 12 meses
      const comp12 = a => a.map((v, k) => k >= 11 && a.slice(k - 11, k + 1).every(x => x != null) ? (a.slice(k - 11, k + 1).reduce((g, x) => g * (1 + x / 100), 1) - 1) * 100 : null);
      const nuc = lvl(D.ipcnuc), reg = lvl(D.ipcreg), est = lvl(D.ipcest);
      add("infnuc", "Inflación núcleo, mensual", "% mensual", nuc, D.ipcnuc); add("infreg", "Inflación de regulados, mensual", "% mensual", reg, D.ipcreg); add("infest", "Inflación de estacionales, mensual", "% mensual", est, D.ipcest);
      add("infnuca", "Inflación núcleo, interanual", "%", comp12(nuc), D.ipcnuc); add("infrega", "Inflación de regulados, interanual", "%", comp12(reg), D.ipcreg); add("infesta", "Inflación de estacionales, interanual", "%", comp12(est), D.ipcest);
    }
    if (D.tpm) add("tpm", "Tasa de política monetaria del BCRA (hasta jun-25)", "% TNA", lvl(D.tpm), D.tpm);
    if (D.pf30) {
      const pf = lvl(D.pf30), r12 = D.rem12 ? lvl(D.rem12) : pf.map(() => null);
      add("pf30", "Tasa de plazo fijo de 30 a 59 días", "% TNA", pf, D.pf30);
      add("pfreal", "Tasa real ex ante del plazo fijo (descontado el REM a 12 meses)", "% anual", pf.map((v, k) => v != null && r12[k] != null ? (Math.pow(1 + v / 1200, 12) / (1 + r12[k] / 100) - 1) * 100 : null), D.pf30);
    }
    if (D.smvm) {
      const sm = lvl(D.smvm), hm = lvl(D.hmin), b = (a, k0) => { const z = a[k0] != null && ipc[k0] != null ? a[k0] / ipc[k0] : null; return a.map((v, k) => v != null && ipc[k] != null && z ? v / ipc[k] / z * 100 : null); };
      add("smvm", "Salario mínimo, vital y móvil", "$ por mes", sm, D.smvm); add("smvmr", "Salario mínimo real", "índice ene-17=100", b(sm, 0), D.smvm);
      add("smvmusd", "Salario mínimo en dólares (mayorista)", "US$ por mes", sm.map((v, k) => v != null && tcAll[k] ? v / tcAll[k] : null), D.smvm);
      add("hmin", "Haber mínimo jubilatorio", "$ por mes", hm, D.hmin); add("hminr", "Haber mínimo jubilatorio real", "índice ene-17=100", b(hm, 0), D.hmin);
    }
    if (D.isac) { const is = lvl(D.isac); add("isac", "Actividad de la construcción (ISAC), desestacionalizado", "2004=100", is, D.isac); add("isaca", "Actividad de la construcción, variación interanual", "%", pct(is, 12), D.isac); }
    if (D.iti) add("iti", "Términos del intercambio", "2004=100", idx.map(t => (t % 3 === 2) ? get(D.iti, t - 2) : null), D.iti, { f: "T" });
    if (D.embi) add("embi", "Riesgo país (EMBI Argentina, fin de mes)", "puntos básicos", lvl(D.embi), D.embi);
    if (D.fed) {
      // Política de faltantes: el IPC de EE. UU. tiene un mes sin publicar; solo esta derivada usa la imputación guardada aparte (ik, iv).
      const conImp = e => { if (!e || !e.ik) return e; const v = e.v.slice(); e.ik.forEach((p, j) => { const k = (mi(p) - mi(e.start)) / (e.f === "T" ? 3 : 1); if (k >= 0 && k < v.length && v[k] == null) v[k] = e.iv[j]; }); return Object.assign({}, e, { v }); };
      const USC = conImp(D.uscpi), us = lvl(USC), usPrev12 = idx.map(t => get(USC, t - 12)), usi = us.map((v, k) => v != null && usPrev12[k] ? (v / usPrev12[k] - 1) * 100 : null), fd = lvl(D.fed);
      add("fed", "Tasa de fondos federales de EE. UU.", "% anual", fd, D.fed); add("usinf", "Inflación de EE. UU., interanual", "%", usi, D.uscpi);
      add("fedreal", "Tasa real de la Fed (descontada la inflación de EE. UU.)", "% anual", fd.map((v, k) => v != null && usi[k] != null ? ((1 + v / 100) / (1 + usi[k] / 100) - 1) * 100 : null), D.fed);
    }
    {
      // Banda cambiaria (abril de 2025 en adelante), reconstruida con la regla oficial: piso $1.000 y techo $1.400 el 14/4/2025,
      // deslizamiento diario equivalente al 1% mensual en 2025; desde enero de 2026, cada mes se mueve según el último IPC
      // mensual publicado por el INDEC (mes t − 2, redondeado a un decimal). Valores de fin de mes.
      const d0 = Date.UTC(2025, 3, 14), sup = idx.map(() => null), inf = idx.map(() => null);
      let cs = null, cf = null;
      idx.forEach((t, k) => {
        const y = Math.floor(t / 12), m = t % 12; if (t < mi("2025-04")) return;
        if (y === 2025) { const days = (Date.UTC(y, m + 1, 0) - d0) / 864e5; cs = 1400 * Math.pow(1.01, days / 30); cf = 1000 * Math.pow(0.99, days / 30); }
        else { const kk = idx.indexOf(t - 2), p = kk >= 0 && infm[kk] != null ? Math.round(infm[kk] * 10) / 1000 : null; if (p == null || cs == null) { cs = cf = null; return; } cs *= 1 + p; cf *= 1 - p; }
        sup[k] = cs; inf[k] = cf;
      });
      add("bandsup", "Techo de la banda cambiaria (fin de mes)", "$ por US$", sup, { id: "regla del BCRA", fuente: "BCRA (calculado con la regla oficial)" });
      add("bandinf", "Piso de la banda cambiaria (fin de mes)", "$ por US$", inf, { id: "regla del BCRA", fuente: "BCRA (calculado con la regla oficial)" });
      add("bandpos", "Posición del mayorista dentro de la banda (0 = piso, 100 = techo)", "%", sup.map((v, k) => v != null && inf[k] != null && tcAll[k] != null ? (tcAll[k] - inf[k]) / (v - inf[k]) * 100 : null), { id: "regla del BCRA", fuente: "BCRA" });
      C.BANDA = { sup, inf, regla: "Piso $1.000 y techo $1.400 al 14/4/2025, 1% mensual en 2025 y, desde 2026, el último IPC mensual (t − 2) redondeado a un decimal." };
    }
    if (D.pibn) {
      // PIB trimestral (valores anualizados). Cada dato se ubica solo en el mes de cierre de su trimestre: no se replica en los 3 meses.
      // Si falta el dato oficial, se extiende el mismo trimestre del año anterior con IPC y EMAE interanuales usando solo meses comparables.
      const q0 = mi(D.pibn.start), qOf = t => Math.floor((t - q0) / 3), lastQ = qOf(T1), qEnd = q => q0 + 3 * q + 2;
      const mAvg = (s, ts) => { const v = ts.map(t => get(s, t)); return v.every(x => x != null) && v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
      const months = q => [0, 1, 2].map(j => q0 + 3 * q + j);
      const comp = (s, q) => { const ts = months(q).filter(t => get(s, t) != null && get(s, t - 12) != null); return { ts, r: ts.length ? mAvg(s, ts) / mAvg(s, ts.map(t => t - 12)) : null }; };
      const gn = [], gr = [], est = [], info = {};
      for (let q = 0; q <= lastQ; q++) {
        const realOficial = get(D.pibr, qEnd(q) - 2);
        if (q < D.pibn.v.length) { gn[q] = D.pibn.v[q]; gr[q] = realOficial; est[q] = false; continue; }
        const P = comp(D.ipc, q), Em = comp(D.emae, q);
        gn[q] = P.r && Em.r && gn[q - 4] ? gn[q - 4] * P.r * Em.r : null; gr[q] = realOficial ?? (Em.r && gr[q - 4] ? gr[q - 4] * Em.r : null); est[q] = gn[q] != null;
        if (est[q]) {
          // Sensibilidad: completar los meses faltantes del EMAE con el último disponible (sin crecimiento mensual)
          const ms3 = months(q), lastE = Em.ts.length ? get(D.emae, Em.ts[Em.ts.length - 1]) : null;
          const e1 = ms3.map(t => get(D.emae, t) ?? lastE), e0 = ms3.map(t => get(D.emae, t - 12));
          const alt = e1.every(x => x != null) && e0.every(x => x != null) ? (e1.reduce((a, b) => a + b, 0) / e0.reduce((a, b) => a + b, 0)) / Em.r : null;
          info[q] = { q: C.labQ(qEnd(q)), ipc: P.ts.map(C.lab), emae: Em.ts.map(C.lab), partial: P.ts.length < 3 || Em.ts.length < 3, sens: alt != null ? (alt - 1) * 100 : null };
        }
      }
      const ann = (a, q) => q >= 3 && [0, 1, 2, 3].every(j => a[q - j] != null) ? (a[q] + a[q - 1] + a[q - 2] + a[q - 3]) / 4 : null;
      const tcq = q => { const v = months(q).map(t => get(D.tc, t)).filter(x => x != null); return v.length === 3 ? v.reduce((a, b) => a + b, 0) / 3 : null; }, usdq = gn.map((v, q) => v != null && tcq(q) ? v / 4 / tcq(q) : null);
      const usdA = q => q >= 3 && [0, 1, 2, 3].every(j => usdq[q - j] != null) ? usdq[q] + usdq[q - 1] + usdq[q - 2] + usdq[q - 3] : null;
      const P0 = 2016, pop = t => { const y = t / 12 - 0.5, i = Math.max(0, Math.min(D.pob.v.length - 2, Math.floor(y - P0))); return D.pob.v[i] + (D.pob.v[i + 1] - D.pob.v[i]) * (y - P0 - i); };
      const qtr = f => idx.map(t => { const q = qOf(t); return q >= 0 && q <= lastQ && t === qEnd(q) ? f(q, t) : null; });
      const A = qtr(q => ann(gn, q)), AR = qtr(q => ann(gr, q)), U = qtr(q => usdA(q));
      const k17 = idx.indexOf(mi("2017-03")), r0 = AR[k17] && pop(idx[k17]) ? AR[k17] / pop(idx[k17]) : null;
      C.PIB_EST = idx.map(t => { const q = qOf(t); return !!est[q]; });
      C.PIB_INFO = info;
      const T = { f: "T" };
      add("pib", "PIB a precios corrientes, últimos 4 trimestres", "billones de $", A.map(v => v == null ? null : v / 1e6), D.pibn, T);
      add("pibusd", "PIB en dólares, últimos 4 trimestres", "miles de millones de US$", U.map(v => v == null ? null : v / 1e3), D.pibn, T);
      add("pibpc", "PIB per cápita en dólares, últimos 4 trimestres", "US$ por habitante", U.map((v, k) => v == null ? null : v * 1e6 / pop(idx[k])), D.pibn, T);
      add("pibpcp", "PIB per cápita a precios corrientes, últimos 4 trimestres", "miles de $ por habitante", A.map((v, k) => v == null ? null : v * 1e3 / pop(idx[k])), D.pibn, T);
      add("pibpcr", "PIB per cápita descontada la inflación (a precios de 2004)", "índice 1T2017=100", AR.map((v, k) => v == null || !r0 ? null : v / pop(idx[k]) / r0 * 100), D.pibr, T);
      add("pibra", "PIB real, variación interanual del trimestre", "%", qtr(q => gr[q] != null && gr[q - 4] != null ? (gr[q] / gr[q - 4] - 1) * 100 : null), D.pibr, T);
      if (D.rprim) {
        // Cocientes alineados al cierre de cada trimestre: la suma de 12 meses cubre exactamente los 4 trimestres del PIB
        const nom = s => lvl(s), roll12 = a => a.map((v, k) => k >= 11 && a.slice(k - 11, k + 1).every(x => x != null) ? a.slice(k - 11, k + 1).reduce((x, y) => x + y, 0) : null);
        const pct = (num) => roll12(num).map((v, k) => v != null && A[k] ? v / A[k] * 100 : null);
        const rp = nom(D.rprim), rf = nom(D.rfin);
        add("rprimp", "Resultado primario, 12 meses, % del PIB", "% del PIB", pct(rp), D.rprim, T);
        add("rfinp", "Resultado financiero, 12 meses, % del PIB", "% del PIB", pct(rf), D.rfin, T);
        add("intp", "Intereses de la deuda, 12 meses, % del PIB", "% del PIB", pct(rp.map((v, k) => v != null && rf[k] != null ? v - rf[k] : null)), D.rfin, T);
        add("ivap", "IVA, 12 meses, % del PIB", "% del PIB", pct(nom(D.iva)), D.iva, T);
        add("ganp", "Ganancias, 12 meses, % del PIB", "% del PIB", pct(nom(D.gan)), D.gan, T);
        add("dexp", "Derechos de exportación, 12 meses, % del PIB", "% del PIB", pct(nom(D.dex)), D.dex, T);
        add("aporp", "Seguridad social, 12 meses, % del PIB", "% del PIB", pct(nom(D.apor)), D.apor, T);
        add("recp", "Recaudación tributaria total, 12 meses, % del PIB", "% del PIB", pct(nom(D.recaud)), D.recaud, T);
      }
      C.PIB_POP = pop; C.PIB_ANN = t => { const q = qOf(t); return ann(gn, q); };
      C.PIB_Q = t => { const q = qOf(t); return gn[q] ?? null; }; C.PIB_QEST = t => !!est[qOf(t)];
      if (D.deudaac) { const t = mi(D.deudaac.start), k = idx.indexOf(t), U4 = k >= 0 ? U[k] : null; C.DEUDA = { t, usd: D.deudaac.v[0], cons: D.deudaac.cons, pibusd: U4, pct: U4 ? D.deudaac.v[0] / U4 * 100 : null, fuente: D.deudaac.fuente }; }
    }
    if (D.rprim) {
      const kL = ipc.map((v, k) => v != null ? k : -1).filter(k => k >= 0).pop(), pL = ipc[kL];
      const real = s => lvl(s).map((v, k) => v != null && ipc[k] != null ? v * pL / ipc[k] : null);
      const roll = a => a.map((v, k) => k >= 11 && a.slice(k - 11, k + 1).every(x => x != null) ? a.slice(k - 11, k + 1).reduce((x, y) => x + y, 0) / 1e3 : null);
      const rp = real(D.rprim), rf = real(D.rfin), it = rp.map((v, k) => v != null && rf[k] != null ? v - rf[k] : null);
      const lab = "miles de millones de pesos de " + C.lab(idx[kL]);
      add("rprim12", "Resultado primario del Sector Público Nacional, acumulado 12 meses", lab, roll(rp), D.rprim);
      add("rfin12", "Resultado financiero del Sector Público Nacional, acumulado 12 meses", lab, roll(rf), D.rfin);
      add("int12", "Intereses de la deuda pública, acumulado 12 meses", lab, roll(it), D.rfin);
      add("ivar", "IVA descontada la inflación, variación interanual", "%", pct(real(D.iva), 12), D.iva);
      add("ganr", "Ganancias descontada la inflación, variación interanual", "%", pct(real(D.gan), 12), D.gan);
      add("dexr", "Derechos de exportación descontada la inflación, variación interanual", "%", pct(real(D.dex), 12), D.dex);
      add("aporr", "Aportes a la seguridad social descontada la inflación, variación interanual", "%", pct(real(D.apor), 12), D.apor);
      const m2 = real(D.m2p), pr = real(D.prestp), dp = real(D.depp), ci = real(D.circ);
      add("m2pr", "M2 privado descontada la inflación, variación interanual", "%", pct(m2, 12), D.m2p);
      add("prestr", "Préstamos en pesos al sector privado descontada la inflación, variación interanual", "%", pct(pr, 12), D.prestp);
      add("deppr", "Depósitos privados en pesos descontada la inflación, variación interanual", "%", pct(dp, 12), D.depp);
      add("circr", "Circulante descontada la inflación, variación interanual", "%", pct(ci, 12), D.circ);
      add("m2pi", "M2 privado descontada la inflación", "índice ene-17=100", m2.map(v => v == null ? null : v / m2[0] * 100), D.m2p);
      add("presti", "Préstamos en pesos descontada la inflación", "índice ene-17=100", pr.map(v => v == null ? null : v / pr[0] * 100), D.prestp);
      add("deppi", "Depósitos en pesos descontada la inflación", "índice ene-17=100", dp.map(v => v == null ? null : v / dp[0] * 100), D.depp);
      // Revisión 10, punto 103: depu es la serie observada en millones de pesos (dólares valuados al tipo de cambio de cada mes);
      // los depósitos en dólares son la suma de los cuatro componentes que la misma fuente publica en millones de dólares.
      add("depu", "Depósitos privados en dólares valuados en pesos", "$ millones", lvl(D.depu), D.depu);
      if (D.depucc && D.depuca && D.depupf && D.depuot) {
        const cs = [D.depucc, D.depuca, D.depupf, D.depuot].map(lvl);
        add("depuusd", "Depósitos privados en dólares", "US$ millones", cs[0].map((_, k) => cs.every(c => c[k] != null) ? cs.reduce((a, c) => a + c[k], 0) : null), D.depucc);
      }
      const dpn = lvl(D.depp); add("prdep", "Préstamos sobre depósitos en pesos", "%", lvl(D.prestp).map((v, k) => v != null && dpn[k] ? v / dpn[k] * 100 : null), D.prestp);
    }
    if (D.rem12) {
      const r12 = lvl(D.rem12), r24 = lvl(D.rem24), n12 = lvl(D.remn12), m1 = lvl(D.remm1), ut = lvl(D.utdt);
      const reme = idx.map(t => get(D.remm1, t - 1)), infa = S.infa.v;
      add("rem12", "Inflación esperada a 12 meses (REM)", "%", r12, D.rem12);
      add("rem24", "Inflación esperada a 24 meses (REM)", "%", r24, D.rem24);
      add("remn12", "Inflación núcleo esperada a 12 meses (REM)", "%", n12, D.remn12);
      add("remm1", "Inflación esperada para el mes siguiente (REM)", "%", m1, D.remm1);
      add("reme", "Inflación esperada para el mes (REM del mes anterior)", "%", reme, D.remm1);
      add("remerr", "Sorpresa inflacionaria mensual (inflación menos lo esperado por el REM)", "pp", infm.map((v, k) => v != null && reme[k] != null ? v - reme[k] : null), D.remm1);
      add("rem12err", "Error del REM a 12 meses (inflación realizada menos esperada)", "pp", r12.map((v, k) => v != null && infa[k + 12] != null ? infa[k + 12] - v : null), D.rem12);
      add("utdt", "Inflación esperada a 12 meses por los hogares (UTDT)", "%", ut, D.utdt);
      add("trealx", "Tasa real ex ante (BADLAR descontada la inflación esperada del REM)", "% anual", bad.map((v, k) => v != null && r12[k] != null ? (Math.pow(1 + v / 1200, 12) / (1 + r12[k] / 100) - 1) * 100 : null), D.badlar);
    }
    // Catálogo universal: toda serie publicada en data.js que no esté ya representada por una serie con su mismo nivel entra sola,
    // con los metadatos del catálogo publicado (unidad, frecuencia, tipo, procedencia). Así una serie nueva del catálogo se puede
    // graficar, exportar y usar en una regresión sin tocar el código. Las series derivadas guardan de qué serie publicada salen.
    const CAT = (CATP || (typeof window !== "undefined" && window.ECO_CAT) || {}).series || {};
    const claveDe = new Map(Object.entries(D).map(([k, v]) => [v, k]));
    const nivelIgual = (a, b) => { let m = 0; for (let k = 0; k < a.length; k++) { if (a[k] == null && b[k] == null) continue; if (a[k] == null || b[k] == null || Math.abs(a[k] - b[k]) > 1e-9 * Math.max(1, Math.abs(a[k]))) return false; m++; } return m > 0; };
    // índice de las series por su fuente (revisión 13, punto 138: evita recorrer todas las series por cada serie publicada)
    const porFuente = new Map(); for (const j of Object.keys(S)) { const e = S[j].src; if (e) { if (!porFuente.has(e)) porFuente.set(e, []); porFuente.get(e).push(j); } }
    for (const [k, e] of Object.entries(D)) {
      if (!e || !Array.isArray(e.v) || !e.start || !(e.f === "M" || e.f === "T")) continue;
      const nivel = e.f === "T" ? idx.map(t => (t % 3 === 2 ? get(e, t - 2) : null)) : lvl(e);
      const ya = (porFuente.get(e) || []).find(j => nivelIgual(S[j].v, nivel));
      if (ya) { S[ya].raw = k; continue; }
      if (S[k]) continue;
      const c = CAT[k] || {};
      S[k] = { n: e.nombre || c.nombre || k, u: c.unidad || e.u || "", v: nivel, src: e, raw: k, auto: true, tipo: c.tipo, f: e.f === "T" ? "T" : undefined };
      if (!porFuente.has(e)) porFuente.set(e, []); porFuente.get(e).push(k);
    }
    for (const [k, x] of Object.entries(S)) {
      const e = x.src, rk = e ? claveDe.get(e) : null;
      x.dep = rk || null; x.deriv = !(x.raw);
      if (e && e.pp) x.parcial = { per: e.pp, v: e.pv, corte: e.pc };
      if (e && e.ik) x.imp = e.ik;
    }
    return { idx, S };
  };
  // Registros del explorador: una fila por serie disponible (publicadas y derivadas), con identificador estable y procedencia.
  C.catalogoSeries = (SR, D, CATP) => {
    const CAT = (CATP || (typeof window !== "undefined" && window.ECO_CAT) || {}).series || {}, idx = SR.idx, out = [];
    for (const [k, x] of Object.entries(SR.S)) {
      let i0 = -1, i1 = -1; x.v.forEach((v, i) => { if (v != null) { if (i0 < 0) i0 = i; i1 = i; } });
      if (i1 < 0) continue;
      const rk = x.raw || x.dep, c = (rk && CAT[rk]) || {}, e = x.src || {};
      out.push({ key: k, raw: x.raw || null, nombre: x.n, unidad: x.u, id: x.raw ? (c.id || (e.id ? (String(e.id).includes(":") ? e.id : "datos:" + e.id) : "manual:" + k)) : "derivada:" + k,
        fuente: e.fuente || c.fuente || "", id_original: e.id || "", f: x.f === "T" || (e.f === "T" && x.raw) ? "T" : "M", fn: c.fn || (e.f === "T" ? "T" : "M"), tipo: c.tipo || (x.raw ? null : "derivada"),
        categoria: x.categoria || c.categoria || "Otras", etiquetas: c.etiquetas || [], licencia: c.licencia || "", derivada: !x.raw, dep: x.dep, desde: idx[i0], hasta: idx[i1], n: x.v.filter(v => v != null).length,
        parcial: x.parcial || null, imp: x.imp || null, auto: !!x.auto, ultima_consulta: c.ultima_consulta || null, origen: c.origen || null, nota: x.nota || c.descripcion || "" });
    }
    // series catalogadas que todavía no tienen datos (se completan en la primera corrida del actualizador)
    for (const [k, c] of Object.entries(CAT)) if (!c.manual && !D[k] && !out.some(r => r.raw === k)) out.push({ key: null, catKey: k, nombre: c.nombre, unidad: c.unidad, id: c.id, fuente: c.fuente, f: c.f, fn: c.fn, tipo: c.tipo, categoria: c.categoria || "Otras", etiquetas: c.etiquetas || [], licencia: c.licencia, sinDatos: true, error: c.error || null });
    return out;
  };

  /* ---------- Álgebra lineal ---------- */
  function inv(A) {
    const n = A.length, M = A.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => i === j ? 1 : 0)));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      const d = M[c][c]; for (let j = 0; j < 2 * n; j++) M[c][j] /= d;
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j]; }
    }
    return M.map(r => r.slice(n));
  }
  const mm = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  C.inv = inv; C.mm = mm;

  // Mínimos cuadrados por descomposición QR de Householder con columnas escaladas y pivoteo por norma.
  // Devuelve los coeficientes, (X'X)^-1, el rango efectivo, un indicador de condición y un solver para otros lados derechos.
  C.lsq = function (X, Y, { projection = false } = {}) {
    const n = X.length, k = n ? X[0].length : 0;
    if (!n || !k) return { err: "No hay datos para estimar." };
    if (n < k || (n === k && !projection)) return { err: "Hay " + n + " observaciones y " + k + " coeficientes: se necesitan más observaciones que coeficientes." };
    const sc = Array.from({ length: k }, (_, j) => { let s = 0; for (let i = 0; i < n; i++) s += X[i][j] * X[i][j]; return Math.sqrt(s) || 1; });
    const A = X.map(r => r.map((v, j) => v / sc[j])), perm = Array.from({ length: k }, (_, j) => j), V = [], beta = [];
    const cn = j0 => { let s = 0; for (let i = j0.r; i < n; i++) s += A[i][j0.c] * A[i][j0.c]; return s; };
    for (let j = 0; j < k; j++) {
      let best = j, bn = -1; for (let c = j; c < k; c++) { const v = cn({ r: j, c }); if (v > bn) { bn = v; best = c; } }
      if (best !== j) { for (let i = 0; i < n; i++) { const t = A[i][j]; A[i][j] = A[i][best]; A[i][best] = t; } const t = perm[j]; perm[j] = perm[best]; perm[best] = t; }
      const nrm = Math.sqrt(bn), x0 = A[j][j], alpha = x0 > 0 ? -nrm : nrm, v = []; for (let i = j; i < n; i++) v.push(A[i][j]);
      v[0] -= alpha; const vn = v.reduce((s, z) => s + z * z, 0);
      V.push(v); beta.push(vn > 0 ? 2 / vn : 0);
      if (vn > 0) for (let c = j; c < k; c++) { let s = 0; for (let i = j; i < n; i++) s += v[i - j] * A[i][c]; s *= beta[j]; for (let i = j; i < n; i++) A[i][c] -= s * v[i - j]; }
    }
    const d = Array.from({ length: k }, (_, j) => Math.abs(A[j][j])), dmax = Math.max(...d), tol = Math.max(n, k) * 2.2e-16 * dmax * 1e3;
    const rank = d.filter(v => v > tol).length, cond = dmax / Math.max(Math.min(...d), 1e-300);
    function reflect(q, j) {
      const v = V[j];
      let s = 0;
      for (let i = j; i < n; i++) s += v[i - j] * q[i];
      s *= beta[j];
      for (let i = j; i < n; i++) q[i] -= s * v[i - j];
    }
    // La proyección usa las columnas independientes incluso cuando el auxiliar es redundante.
    if (projection) {
      const q = Y.slice();
      for (let j = 0; j < rank; j++) reflect(q, j);
      return { rank, sse: q.slice(rank).reduce((sum, v) => sum + v * v, 0) };
    }
    if (rank < k) return { err: "Los regresores son colineales (rango " + rank + " de " + k + "): hay variables que se pueden escribir como combinación de otras.", rank, cond };
    const R = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => b >= a ? A[a][b] : 0));
    const Ri = Array.from({ length: k }, () => Array(k).fill(0));
    for (let c = k - 1; c >= 0; c--) { Ri[c][c] = 1 / R[c][c]; for (let r = c - 1; r >= 0; r--) { let s = 0; for (let m = r + 1; m <= c; m++) s += R[r][m] * Ri[m][c]; Ri[r][c] = -s / R[r][r]; } }
    const solve = y => {
      const q = y.slice();
      for (let j = 0; j < k; j++) reflect(q, j);
      const z = Array(k).fill(0); for (let r = k - 1; r >= 0; r--) { let s = q[r]; for (let m = r + 1; m < k; m++) s -= R[r][m] * z[m]; z[r] = s / R[r][r]; }
      const b = Array(k); for (let j = 0; j < k; j++) b[perm[j]] = z[j] / sc[perm[j]]; return b;
    };
    // (X'X)^-1 = P D^-1 (R'R)^-1 D^-1 P'
    const G = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (let m = Math.max(a, b); m < k; m++) s += Ri[a][m] * Ri[b][m]; return s; }));
    const B = Array.from({ length: k }, () => Array(k).fill(0));
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) B[perm[a]][perm[b]] = G[a][b] / (sc[perm[a]] * sc[perm[b]]);
    // Columnas delgadas de Q. Aplicar los reflectores en orden inverso a los primeros k vectores canónicos.
    const orthogonal = () => Array.from({ length: k }, (_, j) => {
      const q = Array(n).fill(0);
      q[j] = 1;
      for (let m = j; m >= 0; m--) reflect(q, m);
      return q;
    });
    const robustCov = (basis, scale) => {
      const scores = basis.map((_, j) => scale.map((v, i) => {
        let z = 0;
        for (let m = j; m < k; m++) z += Ri[j][m] * basis[m][i];
        return (z / sc[perm[j]]) * v;
      }));
      const cov = Array.from({ length: k }, () => Array(k).fill(0));
      for (let a = 0; a < k; a++) for (let c = 0; c <= a; c++) {
        const value = scores[a].reduce((sum, v, i) => sum + v * scores[c][i], 0);
        cov[perm[a]][perm[c]] = cov[perm[c]][perm[a]] = value;
      }
      return cov;
    };
    return { b: Y ? solve(Y) : null, B, rank, cond, solve, orthogonal, robustCov };
  };

  // Radio espectral por potencias sucesivas de la matriz (14 elevaciones al cuadrado, con normalización logarítmica)
  C.specRad = function (A) {
    let M = A.map(r => r.slice()), lg = 0; const nrm = Z => Math.sqrt(Z.reduce((s, r) => s + r.reduce((t, v) => t + v * v, 0), 0));
    for (let s = 0; s < 14; s++) { const f = nrm(M); if (!(f > 0) || !isFinite(f)) return f > 0 ? Infinity : 0; M = M.map(r => r.map(v => v / f)); lg = 2 * (lg + Math.log(f)); M = mm(M, M); }
    const f = nrm(M); return f > 0 ? Math.exp((lg + Math.log(f)) / 16384) : 0;
  };
  // Matriz compañera de un VAR(p) a partir de A_1..A_p (cada una K x K)
  C.companion = function (As) {
    const p = As.length, K = As[0].length, N = K * p, M = Array.from({ length: N }, () => Array(N).fill(0));
    for (let l = 0; l < p; l++) for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) M[i][l * K + j] = As[l][i][j];
    for (let i = K; i < N; i++) M[i][i - K] = 1;
    return M;
  };
  // Tramo más largo de períodos consecutivos (paso = 1 mensual, 3 trimestral) en una lista ordenada de fechas
  C.longestRun = function (ts, step = 1) {
    if (!ts.length) return { from: 0, to: -1, n: 0 };
    let b0 = 0, best = [0, 0];
    for (let i = 1; i <= ts.length; i++) { if (i === ts.length || ts[i] - ts[i - 1] !== step) { if (i - 1 - b0 > best[1] - best[0]) best = [b0, i - 1]; b0 = i; } }
    return { from: best[0], to: best[1], n: best[1] - best[0] + 1 };
  };
  C.stability = function (rho) { return rho == null || !isFinite(rho) ? { rho, estado: "explosivo", stable: false } : rho < 0.999 ? { rho, estado: "estacionario", stable: true } : rho <= 1.001 ? { rho, estado: "raíz unitaria", stable: false } : { rho, estado: "explosivo", stable: false }; };

  /* ---------- Distribuciones ---------- */
  function lgamma(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const v of c) s += v / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
  function betacf(a, b, x) { let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d; for (let m = 1; m <= 200; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c; aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-12) break; } return h; }
  function ibeta(a, b, x) { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x)); return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; }
  C.pT = (t, df) => ibeta(df / 2, 0.5, df / (df + t * t)); // bilateral
  function gammaUpper(a, x) {
    if (x <= 0) return 1;
    if (x === Infinity) return 0;
    const factor = Math.exp(-x + a * Math.log(x) - lgamma(a));
    if (x < a + 1) {
      let ap = a, s = 1 / a, d = s;
      for (let n = 0; n < 300; n++) { d *= x / ++ap; s += d; if (Math.abs(d) < Math.abs(s) * 1e-12) break; }
      return 1 - s * factor;
    }
    let b = x + 1 - a, c = 1e30, d = 1 / b, h = d;
    for (let i = 1; i < 300; i++) {
      const an = -i * (i - a);
      b += 2; d = an * d + b; if (Math.abs(d) < 1e-30) d = 1e-30;
      c = b + an / c; if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d; const del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-12) break;
    }
    return factor * h;
  }
  C.pChi2 = (x, k) => gammaUpper(k / 2, x / 2);

  /* ---------- MCO con errores estándar clásicos, robustos, HAC o clusterizados ---------- */
  // Validación numérica común: solo números finitos (null, cadenas, booleanos, NaN o infinitos no se convierten en cero)
  const isNum = v => typeof v === "number" && Number.isFinite(v);
  C.isNum = isNum;
  C.checkData = function (y, X, w) {
    const n = y ? y.length : 0; if (!n || !Array.isArray(X) || X.length !== n || !Array.isArray(X[0])) return "No hay datos para estimar o la matriz de regresores no tiene una fila por observación.";
    const k = X[0].length;
    for (let i = 0; i < n; i++) { if (!isNum(y[i])) return "La variable dependiente tiene valores faltantes o no numéricos (fila " + (i + 1) + ")."; if (!Array.isArray(X[i]) || X[i].length !== k) return "Las filas de la matriz de regresores no tienen todas el mismo largo."; for (let j = 0; j < k; j++) if (!isNum(X[i][j])) return "Hay regresores con valores faltantes o no numéricos (fila " + (i + 1) + ", columna " + (j + 1) + ")."; }
    if (w) { if (!Array.isArray(w) || w.length !== n) return "El vector de ponderadores no tiene el largo de la muestra."; let sw = 0; for (let i = 0; i < n; i++) { if (!isNum(w[i]) || w[i] < 0) return "Hay ponderadores faltantes, negativos o no numéricos (fila " + (i + 1) + ")."; sw += w[i]; } if (!(sw > 0)) return "Los ponderadores suman cero."; }
    return null;
  };
  C.olsErr = null;
  C.leverageUnitario = h => 1 - h <= 64 * Number.EPSILON;
  C.ols = function (y, X, o = {}) {
    C.olsErr = null;
    const fail = m => { C.olsErr = m; return null; };
    const bad = C.checkData(y, X, o.w); if (bad) return fail(bad);
    const n = y.length, k = X[0].length, w = o.w;
    if (n <= k) return fail("Hay " + n + " observaciones y " + k + " coeficientes: los grados de libertad tienen que ser positivos.");
    const sw = w ? w.map(Math.sqrt) : null;
    const Xw = sw ? X.map((r, i) => r.map(v => v * sw[i])) : X, yw = sw ? y.map((v, i) => v * sw[i]) : y;
    const Q = C.lsq(Xw, yw); if (Q.err) return fail(Q.err);
    const B = Q.B, b = Q.b;
    const e = yw.map((v, i) => v - Xw[i].reduce((s, x, j) => s + x * b[j], 0));
    const W = w ? w.reduce((s, v) => s + v, 0) : n, ybar = (w ? y.reduce((s, v, i) => s + v * w[i], 0) : y.reduce((s, v) => s + v, 0)) / W;
    const sse = e.reduce((s, v) => s + v * v, 0), sst = y.reduce((s, v, i) => s + (w ? w[i] : 1) * (v - ybar) ** 2, 0);
    let V, df = n - k, tipo = o.se || "clasico"; const warn = [];
    const hc = tipo === "hc2" || tipo === "hc3";
    const basis = hc || (o.influence && !w) ? Q.orthogonal() : null;
    const leverage = basis?.[0].map((_, i) => basis.reduce((sum, q) => sum + q[i] ** 2, 0));
    const meat = S => mm(mm(B, S), B);
    if (tipo === "clasico") { const s2 = sse / (n - k); V = B.map(r => r.map(v => v * s2)); }
    else if (tipo === "hc1") { const S = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, c) => { let s = 0; for (let i = 0; i < n; i++) s += e[i] * e[i] * Xw[i][a] * Xw[i][c]; return s; })); V = meat(S).map(r => r.map(v => v * n / (n - k))); tipo = "robustos (HC1)"; }
    else if (hc) {
      const i = leverage.findIndex(C.leverageUnitario);
      if (i >= 0) return fail(tipo.toUpperCase() + " no calculable: la observación " + (i + 1) + " de la muestra efectiva tiene leverage unitario.");
      V = Q.robustCov(basis, e.map((v, j) => v / (tipo === "hc2" ? Math.sqrt(1 - leverage[j]) : 1 - leverage[j])));
      tipo = "robustos (" + tipo.toUpperCase() + ")";
    }
    else if (tipo === "hac") {
      // Rezagos medidos en tiempo de calendario cuando se informa la fecha de cada observación (o.time): un hueco no se comprime
      const tt = o.time || null, L = o.lags ?? Math.floor(4 * Math.pow(n / 100, 2 / 9));
      const S = Array.from({ length: k }, () => Array(k).fill(0));
      for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) for (let c = 0; c < k; c++) S[a][c] += e[i] * e[i] * Xw[i][a] * Xw[i][c];
      for (let i = 0; i < n; i++) for (let j = Math.max(0, i - L - 24); j < i; j++) {
        const l = tt ? tt[i] - tt[j] : i - j; if (l < 1 || l > L) continue;
        const ee = e[i] * e[j] * (1 - l / (L + 1)); for (let a = 0; a < k; a++) for (let c = 0; c < k; c++) S[a][c] += ee * (Xw[i][a] * Xw[j][c] + Xw[j][a] * Xw[i][c]);
      }
      if (tt) { let gaps = 0; for (let i = 1; i < n; i++) if (tt[i] - tt[i - 1] > 1) gaps++; if (gaps) warn.push("La muestra tiene " + gaps + " huecos de calendario; los rezagos del HAC se cuentan en meses, no en filas."); }
      V = meat(S).map(r => r.map(v => v * n / (n - k))); tipo = "HAC (Newey-West, " + L + " rezagos)";
    } else if (tipo === "cluster") {
      const g = o.cl; if (!g || g.length !== n || g.some(v => v == null || v === "" || (typeof v === "number" && !Number.isFinite(v)))) return fail("Falta la variable de conglomerado en alguna observación.");
      const ids = [...new Set(g)], Gn = ids.length, pos = new Map(ids.map((v, i) => [v, i]));
      if (Gn < 2) return fail("Los errores clusterizados necesitan al menos 2 conglomerados; la muestra tiene " + Gn + ".");
      if (Gn < 20) warn.push("Hay solo " + Gn + " conglomerados: con pocos grupos los errores clusterizados subestiman la incertidumbre (Cameron y Miller, 2015).");
      if (Gn <= k) warn.push("Hay " + Gn + " conglomerados y " + k + " coeficientes: la matriz de covarianzas no tiene rango completo y las pruebas conjuntas no son confiables.");
      const sc = Array.from({ length: Gn }, () => Array(k).fill(0));
      for (let i = 0; i < n; i++) { const r = sc[pos.get(g[i])]; for (let a = 0; a < k; a++) r[a] += Xw[i][a] * e[i]; }
      const S = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, c) => sc.reduce((s, r) => s + r[a] * r[c], 0)));
      const adj = Gn / (Gn - 1) * (n - 1) / (n - k);
      V = meat(S).map(r => r.map(v => v * adj)); df = Gn - 1; tipo = "clusterizados (" + Gn + " grupos)";
    }
    if (!V) return fail("Covarianza no reconocida.");
    const se = V.map((r, i) => Math.sqrt(Math.max(r[i], 0)));
    if (se.some(v => !isFinite(v))) return fail("Los errores estándar no son finitos: revisá la especificación.");
    if (Q.cond > 1e10) warn.push("La matriz de regresores está mal condicionada (condición ≈ " + Q.cond.toExponential(1) + "): los coeficientes pueden ser inestables.");
    const t = b.map((v, i) => se[i] > 0 ? v / se[i] : NaN), p = t.map(v => isFinite(v) ? C.pT(Math.abs(v), df) : NaN);
    // fitted = Xβ y resid = y − Xβ en la escala original; e = √w·(y − Xβ) es el residuo ponderado que usan las covarianzas
    const fitted = X.map(r => r.reduce((s2, x, j) => s2 + x * b[j], 0)), resid = y.map((v, i) => v - fitted[i]);
    return { b, se, t, p, V, n, k, df, r2: 1 - sse / sst, tipo, e, fitted, resid, w: w || null, cond: Q.cond, warn, ...(leverage ? { leverage } : {}) };
  };
  C.wald = function (r, idx) { // H0: b[idx]=0
    const b = idx.map(i => r.b[i]), V = idx.map(i => idx.map(j => r.V[i][j])), Vi = inv(V); if (!Vi) return null;
    const W = b.reduce((s, bi, a) => s + bi * Vi[a].reduce((t, v, c) => t + v * b[c], 0), 0);
    return { W, df: idx.length, p: C.pChi2(W, idx.length) };
  };

  /* ---------- Regresión de series temporales ---------- */
  C.tsReg = function (SR, o) {
    const S = SR.S, y = S[o.y].v, xs = o.x;
    // Frecuencia nativa: todas mensuales (rezagos en meses) o todas trimestrales (rezagos en trimestres); mezclarlas se bloquea
    const fq = [o.y].concat(xs).map(kk => S[kk].f === "T" ? "T" : "M");
    if (new Set(fq).size > 1) return { err: "Las series tienen frecuencias distintas (" + [o.y].concat(xs).filter((kk, i) => fq[i] === "T").map(kk => S[kk].n).join(", ") + " es trimestral). Combiná series de la misma frecuencia o pasá las mensuales a trimestres antes de estimar." };
    const st = fq[0] === "T" ? 3 : 1, u = st === 3 ? " trim." : "";
    const rows = [], names = ["Constante"];
    // v27 (UX-39): cada regresor puede tener sus propios rezagos (o.lagsBy[clave]); si no, usa o.lags
    const L = o.lags, LX = x => o.lagsBy && Number.isInteger(o.lagsBy[x]) && o.lagsBy[x] >= 0 ? o.lagsBy[x] : L, Lmax = Math.max(0, ...xs.map(LX));
    xs.forEach(x => { for (let l = 0; l <= LX(x); l++) names.push(S[x].n + (l ? " (t−" + l + u + ")" : " (t)")); });
    if (o.ylag) names.push(S[o.y].n + " (t−1" + u + ")");
    const lab = [];
    for (let k = Math.max(Lmax, o.ylag ? 1 : 0) * st; k < y.length; k++) {
      const t = SR.idx[k]; if (t < o.from || t > o.to) continue;
      const r = [1]; let ok = isNum(y[k]);
      xs.forEach(x => { for (let l = 0; l <= LX(x); l++) { const v = S[x].v[k - l * st]; if (!isNum(v)) ok = false; r.push(v); } });
      if (o.ylag) { const v = y[k - st]; if (!isNum(v)) ok = false; r.push(v); }
      if (ok) { rows.push({ r, y: y[k] }); lab.push(t); }
    }
    if (rows.length < names.length + 5) return { err: "Muy pocas observaciones para esa especificación." };
    // Para el HAC, el tiempo se mide en períodos de la frecuencia nativa
    const per = lab.map(t => Math.round(t / st));
    const X = rows.map(z => z.r), yv = rows.map(z => z.y);
    const res = o.se === "mcpf" && C.fgls ? C.fgls(yv, X) : C.ols(yv, X, { se: o.se, time: per, influence: o.influence });
    if (res && o.se === "mcpf") res.tipo = "robustos tras ponderar por la varianza estimada";
    if (!res) return { err: C.olsErr || "La matriz de regresores es singular (variables colineales).", names, X };
    if (st === 3) res.warn = (res.warn || []).concat(["Series trimestrales: cada trimestre es una observación y los rezagos se cuentan en trimestres."]);
    res.names = names; res.lab = lab; res.per = per; res.step = st; res.yv = yv; res.X = X;
    res.fit = res.fitted;
    return res;
  };
  // Traspaso a precios: inflación mensual contra depreciación (rezagos 0..3) e inercia
  C.passThrough = function (SR, from = mi("2017-02"), to = mi("2026-09")) {
    const r = C.tsReg(SR, { y: "infm", x: ["dep"], lags: 3, ylag: true, from, to, se: "hac" });
    if (r.err) return r;
    Object.assign(r, C.ptDyn(r.b.slice(1, 5), r.b[5]));
    // Error estándar del traspaso acumulado a 3 meses por el método delta (gradiente numérico sobre β0..β3 y ρ)
    const f = b => C.ptDyn(b.slice(1, 5), b[5]).cum[2], g = [1, 2, 3, 4, 5].map(j => { const h = 1e-6, bp = r.b.slice(), bm = r.b.slice(); bp[j] += h; bm[j] -= h; return (f(bp) - f(bm)) / (2 * h); });
    let v = 0; for (let a = 0; a < 5; a++) for (let c = 0; c < 5; c++) v += g[a] * g[c] * r.V[a + 1][c + 1];
    r.cum3se = Math.sqrt(Math.max(v, 0));
    return r;
  };
  // Respuesta dinámica de la inflación a una depreciación de 1 punto: ψ0 = β0, ψh = βh + ρ ψh−1 (βh = 0 fuera de los rezagos)
  C.ptDyn = function (bs, rho, H = 24) {
    const psi = [], cum = []; for (let h = 0; h < H; h++) { psi[h] = (h < bs.length ? bs[h] : 0) + (h > 0 ? rho * psi[h - 1] : 0); cum[h] = (h ? cum[h - 1] : 0) + psi[h]; }
    const stable = Math.abs(rho) < 1;
    return { psi, cum, rho, stable, c1: cum[0], c3: cum[2], c6: cum[5], c12: cum[11], sumB3: bs[0] + bs[1] + bs[2],
      lr: stable ? bs.reduce((a, v) => a + v, 0) / (1 - rho) : null,
      // Traspaso trimestral para el simulador: depreciación repartida en el trimestre, efecto dentro del mismo trimestre.
      // La persistencia posterior la genera la indexación del modelo, así que no se suma acá.
      thetaQ: (cum[0] + cum[1] + cum[2]) / 3, trim: cum[2] };
  };

  /* ---------- Generador pseudoaleatorio con semilla ---------- */
  C.rng = function (seed) { let a = seed >>> 0; const u = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; const n = () => { let x = 0, y = 0; while (!x) x = u(); y = u(); return Math.sqrt(-2 * Math.log(x)) * Math.cos(2 * Math.PI * y); }; return { u, n }; };

  /* ---------- Aglomerados de la EPH (31) ---------- */
  C.AGLO = [
    ["Gran La Plata", "GBA"], ["Bahía Blanca - Cerri", "Pampeana"], ["Gran Rosario", "Pampeana"], ["Gran Santa Fe", "Pampeana"], ["Gran Paraná", "Pampeana"],
    ["Posadas", "NEA"], ["Gran Resistencia", "NEA"], ["Comodoro Rivadavia - Rada Tilly", "Patagonia"], ["Gran Mendoza", "Cuyo"], ["Corrientes", "NEA"],
    ["Gran Córdoba", "Pampeana"], ["Concordia", "Pampeana"], ["Formosa", "NEA"], ["Neuquén - Plottier", "Patagonia"], ["Santiago del Estero - La Banda", "NOA"],
    ["Jujuy - Palpalá", "NOA"], ["Río Gallegos", "Patagonia"], ["Gran Catamarca", "NOA"], ["Gran Salta", "NOA"], ["La Rioja", "NOA"],
    ["Gran San Luis", "Cuyo"], ["Gran San Juan", "Cuyo"], ["Gran Tucumán - Tafí Viejo", "NOA"], ["Santa Rosa - Toay", "Pampeana"], ["Ushuaia - Río Grande", "Patagonia"],
    ["Ciudad de Buenos Aires", "GBA"], ["Partidos del GBA", "GBA"], ["Mar del Plata", "Pampeana"], ["Río Cuarto", "Pampeana"], ["San Nicolás - Villa Constitución", "Pampeana"],
    ["Rawson - Trelew", "Patagonia"], ["Viedma - Carmen de Patagones", "Patagonia"]
  ].slice(0, 32);

  /* ---------- Muestra sintética con estructura de la base individual de la EPH ---------- */
  C.EDU = ["Primaria incompleta", "Primaria completa", "Secundaria incompleta", "Secundaria completa", "Superior incompleta", "Superior completa"];
  C.ANIOS_EDU = [4, 7, 9.5, 12, 14, 17];
  C.synthEPH = function (N = 9000, seed = 20263) {
    const R = C.rng(seed), out = [];
    const regAdj = { GBA: 0.08, Pampeana: 0, Cuyo: -0.08, NOA: -0.2, NEA: -0.25, Patagonia: 0.22 };
    const regInf = { GBA: 0, Pampeana: -0.15, Cuyo: 0.05, NOA: 0.35, NEA: 0.4, Patagonia: -0.45 };
    for (let i = 0; i < N; i++) {
      const a = Math.floor(R.u() * C.AGLO.length), [aglo, reg] = C.AGLO[a];
      const sexo = R.u() < 0.52 ? "Mujer" : "Varón";
      const edad = 14 + Math.floor(Math.pow(R.u(), 1.15) * 62);
      let eu = R.u() + (edad < 30 ? 0.12 : edad > 55 ? -0.15 : 0) + (reg === "GBA" ? 0.05 : reg === "NEA" || reg === "NOA" ? -0.06 : 0);
      let ed = eu < 0.08 ? 0 : eu < 0.25 ? 1 : eu < 0.43 ? 2 : eu < 0.68 ? 3 : eu < 0.83 ? 4 : 5;
      if (edad < 18) ed = Math.min(ed, 2);
      const pAct = edad < 18 ? 0.1 : edad > 64 ? 0.15 : (sexo === "Mujer" ? 0.66 : 0.84) + 0.03 * (ed - 2);
      let estado = "Inactivo", cat = null, formal = null, ing = null, horas = null;
      if (R.u() < pAct) {
        const pDes = 0.075 * (edad < 25 ? 2.2 : 1) * (ed >= 5 ? 0.6 : 1);
        if (R.u() < pDes) estado = "Desocupado";
        else {
          estado = "Ocupado";
          const c = R.u(); cat = c < 0.72 ? "Asalariado" : c < 0.96 ? "Cuenta propia" : "Patrón";
          const z = -0.55 + 0.35 * (2 - ed) + regInf[reg] + (edad < 25 ? 0.6 : 0) + (sexo === "Mujer" ? 0.1 : 0);
          formal = cat === "Patrón" ? R.u() < 0.8 : R.u() > 1 / (1 + Math.exp(-(cat === "Cuenta propia" ? z + 1.1 : z)));
          horas = Math.max(4, Math.round(40 + 10 * R.n() - (sexo === "Mujer" ? 6 : 0) - (formal ? 0 : 5)));
          const exp = Math.max(0, edad - C.ANIOS_EDU[ed] - 6);
          const lw = 13.15 + 0.075 * C.ANIOS_EDU[ed] + 0.032 * exp - 0.0005 * exp * exp + (formal ? 0.32 : -0.05) + (sexo === "Mujer" ? -0.11 : 0) + regAdj[reg]
            + (cat === "Patrón" ? 0.45 : cat === "Cuenta propia" ? -0.12 : 0) + 0.45 * Math.log(horas / 40) + 0.48 * R.n();
          ing = Math.round(Math.exp(lw) / 1000) * 1000;
        }
      }
      const pondera = Math.round((reg === "GBA" ? 1600 : 420) * (0.75 + 0.5 * R.u()));
      const noresp = ing != null && R.u() < (formal ? 0.14 : 0.2) + (ing > 2.5e6 ? 0.1 : 0);
      out.push({ aglo, reg, sexo, edad, ed, estado, cat, formal, ing, ingObs: noresp ? null : ing, horas, pondera });
    }
    // PONDIIO: redistribuye el peso de quienes no declararon ingreso entre quienes sí, dentro de celdas región × categoría × formalidad
    const cell = r => r.reg + "|" + r.cat + "|" + r.formal, tot = {}, obs = {};
    out.forEach(r => { if (r.ing == null) return; const c = cell(r); tot[c] = (tot[c] || 0) + r.pondera; if (r.ingObs != null) obs[c] = (obs[c] || 0) + r.pondera; });
    out.forEach(r => { r.pondiio = r.ingObs != null ? Math.round(r.pondera * tot[cell(r)] / obs[cell(r)]) : 0; });
    return out;
  };
  C.wq = function (vals, w, q) { const z = vals.map((v, i) => [v, w[i]]).sort((a, b) => a[0] - b[0]); const W = z.reduce((s, v) => s + v[1], 0); let c = 0; for (const [v, ww] of z) { c += ww; if (c >= q * W) return v; } return z.length ? z[z.length - 1][0] : null; };
  C.gini = function (vals, w) { const z = vals.map((v, i) => [v, w[i]]).sort((a, b) => a[0] - b[0]); const W = z.reduce((s, v) => s + v[1], 0), Y = z.reduce((s, v) => s + v[0] * v[1], 0); let cw = 0, cy = 0, B = 0; const lor = [[0, 0]]; for (const [v, ww] of z) { const py = cy; cw += ww; cy += v * ww; B += ww / W * (py + cy) / Y; lor.push([cw / W, cy / Y]); } return { g: 1 - B, lor }; };
  C.deciles = function (vals, w) { const z = vals.map((v, i) => [v, w[i]]).sort((a, b) => a[0] - b[0]); const W = z.reduce((s, v) => s + v[1], 0), Y = z.reduce((s, v) => s + v[0] * v[1], 0); const sh = Array(10).fill(0), mn = Array(10).fill(0), wd = Array(10).fill(0); let c = 0; for (const [v, ww] of z) { const d = Math.min(9, Math.floor(c / W * 10)); sh[d] += v * ww / Y * 100; mn[d] += v * ww; wd[d] += ww; c += ww; } return { sh, mean: mn.map((v, i) => v / wd[i]) }; };

  /* ---------- Panel sintético para diferencias en diferencias ---------- */
  C.QS = Array.from({ length: 20 }, (_, k) => mi("2022-01") + 3 * k); // 1T2022 a 4T2026
  C.synthPanel = function (o) {
    const R = C.rng(o.seed || 7), rows = [];
    const base = { formal: 100, informal: 58, cp: 70 }[o.out];
    C.AGLO.forEach(([n, reg], u) => {
      const tr = o.treat.includes(reg) ? 1 : 0, fe = 8 * R.n() + (tr ? -6 : 0);
      C.QS.forEach((q, s) => {
        const ev = s - o.t0, post = tr && ev >= 0 ? 1 : 0;
        const dyn = post ? o.eff * Math.min(1, (ev + 1) / (o.ramp + 1)) : 0;
        const y = base + fe + 0.6 * s + 3 * Math.sin(s / 2) + (tr ? o.pre * (s - o.t0) : 0) + dyn + o.sd * R.n();
        rows.push({ u, n, reg, s, q, tr, post, ev: tr ? ev : null, y, truth: tr ? (ev >= 0 ? o.eff * Math.min(1, (ev + 1) / (o.ramp + 1)) : 0) : null });
      });
    });
    return rows;
  };
  C.twfe = function (rows, evMin = -4, evMax = 6, es = true) {
    const U = Math.max(...rows.map(r => r.u)) + 1, T = Math.max(...rows.map(r => r.s)) + 1;
    const evs = []; for (let e = evMin; e <= evMax; e++) if (e !== -1) evs.push(e);
    const X = [], y = [], cl = [];
    rows.forEach(r => {
      const x = [];
      if (es) evs.forEach(e => { const ev = r.ev; let d = 0; if (ev != null) { const b = Math.max(evMin, Math.min(evMax, ev)); d = b === e ? 1 : 0; } x.push(d); });
      else x.push(r.post);
      for (let u = 1; u < U; u++) x.push(r.u === u ? 1 : 0);
      for (let t = 1; t < T; t++) x.push(r.s === t ? 1 : 0);
      x.push(1); X.push(x); y.push(r.y); cl.push(r.u);
    });
    const res = C.ols(y, X, { se: "cluster", cl });
    if (!res) return null;
    const K = es ? evs.length : 1;
    res.evs = es ? evs : null; res.K = K;
    if (es) { const pre = evs.map((e, i) => e < -1 ? i : -1).filter(i => i >= 0); res.pretest = pre.length ? C.wald(res, pre) : null; }
    return res;
  };

  /* ---------- Modelos de equilibrio parcial ---------- */
  C.mercado = function (p) { // D: Q = a - bP ; S: Q = c + dP ; impuesto t por unidad a vendedores; precio máximo pmax
    const { a, b, c, d, t, pmax } = p;
    const Pc0 = (a - c) / (b + d), Q0 = a - b * Pc0;
    let Pc = (a - c + d * t) / (b + d), Qt = a - b * Pc, Pv = Pc - t;
    const r = { P0: Pc0, Q0, Pc, Pv, Q: Qt, rec: t * Qt };
    if (pmax != null && pmax < Pc) { const Qs = Math.max(0, c + d * (pmax - t)), Qd = a - b * pmax; r.Pc = pmax; r.Pv = pmax - t; r.Q = Math.min(Qs, Qd); r.esc = Qd - Qs; r.rec = t * r.Q; }
    const Pmaxd = a / b, Pmins = -c / d;
    const Pd = Q => (a - Q) / b, Ps = Q => (Q - c) / d;
    r.EC = (Pmaxd - r.Pc) * r.Q / 2 + 0; // aproximación con precio pagado (sin racionamiento eficiente se subestima)
    if (r.esc) r.EC = r.Q * ((Pmaxd + Pd(r.Q)) / 2 - r.Pc);
    r.EP = r.Q * (r.Pv - (Ps(0) + Ps(r.Q)) / 2);
    const W0 = (Pmaxd - Pmins) * Q0 / 2;
    r.PIM = Math.max(0, W0 - r.EC - r.EP - r.rec);
    return r;
  };
  C.cournot = function (p) { // P = a - bQ, CMg constante c, n firmas
    const { a, b, c, n } = p;
    const Q = n * (a - c) / (b * (n + 1)), P = a - b * Q, Qc = (a - c) / b;
    return { Q, P, q: Q / n, L: (P - c) / P, HHI: 10000 / n, PIM: (P - c) * (Qc - Q) / 2, Qc, Pc: c, ben: (P - c) * Q };
  };
  C.solow = function (p, T = 80) {
    const { s, n, d, g, a, k0 } = p, A = p.A || 1;
    const den = (1 + n) * (1 + g), ks = Math.pow(s * A / (n + g + d + n * g), 1 / (1 - a));
    let k = k0 * ks; const path = [];
    for (let t = 0; t <= T; t++) { const y = A * Math.pow(k, a); path.push({ t, k, y, c: (1 - s) * y }); k = (s * y + (1 - d) * k) / den; }
    const ys = A * Math.pow(ks, a), kg = Math.pow(a * A / (n + g + d + n * g), 1 / (1 - a));
    return { path, ks, ys, cs: (1 - s) * ys, kg, cg: A * Math.pow(kg, a) - (n + g + d + n * g) * kg };
  };

  /* ---------- Simulador macro: economía abierta trimestral ---------- */
  // Variables en desvíos respecto del escenario base. π e i en puntos porcentuales anualizados; y, q, Y en %.
  C.ESCUELAS = {
    nk: { n: "Variante nuevo keynesiana", lam: 0.6, kap: 0.25, sig: 0.45, rho: 0.6, mul: 0.6, h: 0, chi: 0.2, zet: 0.25, qe: 0.08, thetaK: 1, d: "Expectativas en buena parte ancladas en la meta, curva de Phillips de pendiente intermedia, política monetaria con efectos reales transitorios." },
    key: { n: "Variante keynesiana", lam: 0.08, kap: 0.1, sig: 0.3, rho: 0.7, mul: 1.2, h: 0.04, chi: 0.4, zet: 0.15, qe: 0.06, thetaK: 1, d: "La demanda manda: multiplicador fiscal alto, curva de Phillips chata y expectativas que miran el pasado." },
    mon: { n: "Variante monetarista", lam: 0.2, kap: 0.35, sig: 0.5, rho: 0.55, mul: 0.4, h: 0, chi: 0.2, zet: 0.25, qe: 0.08, thetaK: 1, d: "Expectativas adaptativas y Phillips vertical en el largo plazo. La inflación se combate controlando el crecimiento del dinero." },
    nc: { n: "Variante nueva clásica", lam: 0.9, kap: 0.8, sig: 0.6, rho: 0.4, mul: 0.15, h: 0, chi: 0.1, zet: 0.3, qe: 0.1, thetaK: 0.8, d: "Expectativas casi racionales y creíbles, precios flexibles y equivalencia ricardiana parcial. Poco efecto real de la política de demanda." },
    est: { n: "Variante estructuralista", lam: 0.12, kap: 0.05, sig: 0.2, rho: 0.75, mul: 1.3, h: 0.12, chi: 0.4, zet: 0.08, qe: -0.025, thetaK: 1.5, d: "Inflación de costos y de puja distributiva, traspaso alto e indexación, devaluación contractiva por caída del salario real, histéresis del producto y tasa de interés poco efectiva." }
  };
  C.REGLAS = { taylor: "Regla de Taylor", agreg: "Meta de agregados monetarios", fija: "Tasa nominal fija" };
  C.simular = function (P, regla, shocks, H = 16) {
    shocks = Array.isArray(shocks) ? shocks : [shocks];
    const z = { y: 0, pi: 0, i: 0, de: 0, q: 0, yp: 0 }, out = [];
    for (let t = 0; t <= H; t++) {
      let d = 0, g = 0, m = 0, ee = 0, cc = 0;
      shocks.forEach(sk => { const st = (sk.t0 || 1); const sh = t < st ? 0 : sk.size * Math.pow(sk.pers, t - st);
        if (sk.k === "dem") d += sh; else if (sk.k === "fis") g += sh; else if (sk.k === "mon") m += sh; else if (sk.k === "cos") cc += sh; else if (sk.k === "dev" && t === st) ee += sk.size; });
      const pe = (1 - P.lam) * z.pi;
      const y = P.rho * z.y - P.sig * (z.i - pe) / 4 + P.qe * z.q + P.mul * g + d - 0.4 * cc;
      const de = P.chi * z.pi / 4 - P.zet * (z.i - pe) / 4 - 0.1 * z.q + ee;
      const pi = pe + P.kap * y + 4 * P.theta * de + 4 * cc;
      let i;
      if (regla === "taylor") i = 0.5 * z.i + 0.5 * (1.5 * pi + 0.5 * y) + m;
      else if (regla === "agreg") i = 0.5 * z.i + 0.5 * 1.2 * (pi + 4 * (y - z.y)) + m;
      else i = m;
      const q = z.q + de - pi / 4;
      const yp = z.yp + P.h * z.y;
      Object.assign(z, { y, pi, i, de, q, yp });
      out.push({ t, y, pi, i, q, de, Y: y + yp, r: i - (1 - P.lam) * pi });
    }
    return out;
  };
  C.resumen = function (s) {
    const pk = k => s.reduce((a, v) => Math.abs(v[k]) > Math.abs(a) ? v[k] : a, 0);
    const cumY = s.reduce((a, v) => a + v.Y, 0) / 4, cumPi = s.reduce((a, v) => a + v.pi, 0) / 4;
    return { piMax: pk("pi"), yMin: pk("y"), iMax: pk("i"), Yfin: s[s.length - 1].Y, piFin: s[s.length - 1].pi, cumY, cumPi };
  };


  /* ---------- VAR(p) con impulso-respuesta (Cholesky) y bandas por bootstrap ---------- */
  C.varFit = function (Y, p) { // Y: T x K
    const T = Y.length, K = Y[0].length, rows = [], ys = [];
    for (let t = p; t < T; t++) { const x = [1]; for (let l = 1; l <= p; l++) x.push(...Y[t - l]); rows.push(x); ys.push(Y[t]); }
    const Q = C.lsq(rows); if (Q.err) { C.olsErr = Q.err; return null; }
    const Bi = Q.B, B = []; // K ecuaciones x (1+Kp)
    for (let j = 0; j < K; j++) B.push(Q.solve(ys.map(y => y[j])));
    const E = ys.map((y, i) => y.map((v, j) => v - rows[i].reduce((s, x, c) => s + x * B[j][c], 0)));
    const n = E.length, kk = 1 + K * p;
    if (n <= kk) { C.olsErr = "Muy pocas observaciones para un VAR de ese orden."; return null; }
    const Sig = Array.from({ length: K }, (_, a) => Array.from({ length: K }, (_, b) => E.reduce((s, e) => s + e[a] * e[b], 0) / (n - kk)));
    const As = []; for (let l = 0; l < p; l++) As.push(Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => B[i][1 + l * K + j])));
    const st = C.stability(C.specRad(C.companion(As)));
    return { B, E, Sig, Bi, p, K, n, rows, ys, Y, As, ...st, cond: Q.cond };
  };
  const chol = A => { const n = A.length, L = A.map(r => r.map(() => 0)); for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j][j]; } return L; };
  C.irf = function (m, H) { // devuelve irf[h][respuesta][impulso]
    const { B, K, p } = m, L = chol(m.Sig), A = [];
    for (let l = 0; l < p; l++) A.push(Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => B[i][1 + l * K + j])));
    const Phi = [Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => i === j ? 1 : 0))];
    for (let h = 1; h <= H; h++) { const M = Array.from({ length: K }, () => Array(K).fill(0)); for (let l = 1; l <= Math.min(h, p); l++) { const P = mm(A[l - 1], Phi[h - l]); for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) M[i][j] += P[i][j]; } Phi.push(M); }
    return Phi.map(P => mm(P, L));
  };
  C.varRun = function (Y, p, H, reps = 300, seed = 11) {
    const m = C.varFit(Y, p); if (!m) return null;
    const base = C.irf(m, H), R = C.rng(seed), K = m.K, sims = []; let bad = 0;
    for (let r = 0; r < reps; r++) {
      const Ys = Y.slice(0, p).map(v => v.slice());
      for (let t = p; t < Y.length; t++) { const e = m.E[Math.floor(R.u() * m.E.length)], x = [1]; for (let l = 1; l <= p; l++) x.push(...Ys[t - l]); Ys.push(m.B.map((b, j) => b.reduce((s, v, c) => s + v * x[c], 0) + e[j])); }
      const ms = C.varFit(Ys, p); if (ms && ms.stable) sims.push(C.irf(ms, H)); else bad++;
    }
    const q = (arr, a) => { const z = arr.slice().sort((x, y) => x - y); if (!z.length) return null; return z[Math.min(z.length - 1, Math.max(0, Math.round(a * (z.length - 1))))]; };
    const band = (h, i, j, a) => q(sims.map(s => s[h][i][j]), a);
    // Causalidad de Granger: en la ecuación i, ¿los rezagos de j son conjuntamente cero?
    const gr = Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => {
      if (i === j) return null;
      const s2 = m.E.reduce((s, e) => s + e[i] * e[i], 0) / (m.n - (1 + K * p));
      const idx = []; for (let l = 0; l < p; l++) idx.push(1 + l * K + j);
      const b = idx.map(c => m.B[i][c]), V = idx.map(a => idx.map(c => m.Bi[a][c] * s2)), Vi = inv(V); if (!Vi) return null;
      const W = b.reduce((s, bi, a) => s + bi * Vi[a].reduce((t, v, c) => t + v * b[c], 0), 0);
      return { W, p: C.pChi2(W, p) };
    }));
    return { m, irf: base, band, gr, reps: sims.length, bad, stable: m.stable, rho: m.rho, estado: m.estado };
  };

  /* ---------- Pronóstico con un AR(p) y bandas por simulación ---------- */
  /* Revisión v27 (154): antes de estimar se valida que la serie admita un AR(p). Una serie constante, o casi, no tiene
     varianza que explicar y su matriz de diseño es singular: se informa el motivo en lugar de fallar o de inventar un pronóstico. */
  /* Revisión v27 (153): fechas de los insumos de mercado. La inflación implícita combina tasa fija y CER; el retorno cubierto
     combina tasa fija, futuros y spot. Si las fechas no son compatibles (más de 3 días corridos, o un spot de otra rueda que
     los futuros) el cálculo se bloquea y se informa la fecha de cada insumo. */
  C.compatMercado = function (MK, tol = 3) {
    const f = x => x && /^\d{4}-\d{2}-\d{2}/.test(x) ? x.slice(0, 10).split("-").reverse().join("/") : "fecha desconocida";
    const d = (a, b) => a && b && /^\d{4}/.test(a) && /^\d{4}/.test(b) ? Math.abs(Date.parse(a) - Date.parse(b)) / 864e5 : Infinity;
    const cer = MK.fechaManual || MK.fechaBonos, spotOk = !!MK.spotFecha && MK.spotFecha === MK.fechaFut;
    return {
      breakeven: d(MK.fechaBonos, cer) <= tol ? null : `la tasa fija es del ${f(MK.fechaBonos)} y la curva CER del ${f(cer)}: no se combinan precios de fechas tan distintas`,
      devaluacion: spotOk ? null : `el dólar spot es del ${f(MK.spotFecha)} y los futuros del ${f(MK.fechaFut)}: la devaluación implícita necesita el spot de la misma rueda`,
      cubierto: !spotOk ? `el dólar spot es del ${f(MK.spotFecha)} y los futuros del ${f(MK.fechaFut)}` : d(MK.fechaBonos, MK.fechaFut) <= tol ? null : `la tasa fija es del ${f(MK.fechaBonos)} y los futuros del ${f(MK.fechaFut)}: no se combinan precios de fechas tan distintas`,
      fechas: { fija: MK.fechaBonos, cer, futuros: MK.fechaFut, spot: MK.spotFecha || null }
    };
  };
  C.arValidar = function (y, p) {
    const v = (y || []).filter(Number.isFinite);
    if (v.length !== (y || []).length) return "la muestra tiene datos faltantes o no numéricos";
    if (v.length < p + 12) return "hay " + v.length + " observaciones y un AR(" + p + ") necesita al menos " + (p + 12);
    const m = v.reduce((a, b) => a + b, 0) / v.length, sdv = Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / v.length);
    if (!(sdv > 1e-9 * Math.max(1, Math.abs(m)))) return "la serie es constante en la muestra elegida (" + String(+m.toPrecision(6)).replace(".", ",") + "): no hay variación que modelar y el pronóstico sería ese mismo valor";
    const dist = new Set(v.map(x => x.toPrecision(10))).size;
    if (dist <= p) return "la serie toma solo " + dist + " valores distintos: los rezagos no se pueden separar de la constante";
    return null;
  };
  C.arForecast = function (y, p, h, seed = 5) {
    const motivo = C.arValidar(y, p); if (motivo) return { error: motivo };
    const rows = [], ys = [];
    for (let t = p; t < y.length; t++) { const x = [1]; for (let l = 1; l <= p; l++) x.push(y[t - l]); rows.push(x); ys.push(y[t]); }
    const r = C.ols(ys, rows, { se: "clasico" }); if (!r || !r.b.every(Number.isFinite)) return { error: "el modelo no se puede estimar con esta muestra (matriz de diseño singular): probá otra muestra u otro orden" };
    const sd = Math.sqrt(r.e.reduce((s, v) => s + v * v, 0) / (r.n - r.k)), R = C.rng(seed), N = 2000;
    const paths = Array.from({ length: N }, () => { const z = y.slice(-p); const out = []; for (let k = 0; k < h; k++) { let v = r.b[0]; for (let l = 1; l <= p; l++) v += r.b[l] * z[z.length - l]; v += sd * R.n(); z.push(v); out.push(v); } return out; });
    const pt = []; { const z = y.slice(-p); for (let k = 0; k < h; k++) { let v = r.b[0]; for (let l = 1; l <= p; l++) v += r.b[l] * z[z.length - l]; z.push(v); pt.push(v); } }
    const q = (k, a) => { const s = paths.map(pp => pp[k]).sort((x, y2) => x - y2); return s[Math.round(a * (N - 1))]; };
    const persist = r.b.slice(1).reduce((s, v) => s + v, 0), st = C.stability(C.specRad(C.companion(r.b.slice(1).map(v => [[v]]))));
    return { r, pt, ...st, lo95: pt.map((_, k) => q(k, 0.025)), hi95: pt.map((_, k) => q(k, 0.975)), lo80: pt.map((_, k) => q(k, 0.1)), hi80: pt.map((_, k) => q(k, 0.9)), sd, persist, mean: st.stable ? r.b[0] / (1 - persist) : null };
  };

  /* ---------- Mundell-Fleming (IS-LM-BP) lineal ---------- */
  // IS: Y = A + G − b i + n e ; LM: M = k Y − h i ; BP: x e − m Y + κ (i − i*) = 0
  C.mfSolve = function (p) {
    const { A, G, b, n, k, h, x, m, kap, M, e, is, regimen } = p;
    const solve = (Mx, c) => { const I = inv(Mx); return I.map(r => r.reduce((s, v, j) => s + v * c[j], 0)); };
    if (regimen === "flex") { // incógnitas Y, i, e
      const [Y, i, ee] = solve([[1, b, -n], [k, -h, 0], [-m, kap, x]], [A + G, M, kap * is]);
      return { Y, i, e: ee, M };
    } else { // incógnitas Y, i, M (e fijo)
      const [Y, i, MM] = solve([[1, b, 0], [k, -h, -1], [-m, kap, 0]], [A + G + n * e, 0, kap * is - x * e]);
      return { Y, i, e, M: MM };
    }
  };

  /* ---------- Transformaciones de series ---------- */
  // Revisión 07, punto 72: los nombres viejos de transformación se traducen al motor común de core6.js (C.transformar), que
  // cuenta los rezagos en períodos de la frecuencia de la serie. C.tfVieja queda solo como referencia para las pruebas.
  C.TF = { niv: "Nivel", log: "Logaritmo", dm: "Variación % contra el período anterior", da: "Variación % interanual", dif: "Diferencia contra el período anterior", b100: "Índice, inicio del período = 100", sm12: "Suma móvil de 12 meses", pm3: "Promedio móvil de 3 meses", pm12: "Promedio móvil de 12 meses" };
  const TFMAP = { niv: "niv", log: "log", dm: "vp", da: "vi", dif: "dif", sm12: "sm12", pm3: "pm3", pm12: "pm12" };
  C.tf = function (v, mode, k0, f) {
    if (mode === "b100") { let b = null; for (let k = (k0 || 0); k < v.length; k++) if (v[k] != null && Number.isFinite(v[k]) && v[k] !== 0) { b = k; break; } return b == null ? v.map(() => null) : C.transformar(v, "b100", f, { base: b }); }
    if (!TFMAP[mode]) throw new Error("transformación desconocida: " + mode);
    return C.transformar(v, TFMAP[mode], f === "T" ? "T" : "M");
  };
  C.tfSerie = (s, mode, k0) => C.tf(s.v, mode, k0, s.f);
  C.tfVieja = function (v, mode, k0) {
    const n = v.length, o = Array(n).fill(null);
    for (let k = 0; k < n; k++) {
      const x = v[k]; if (x == null) continue;
      if (mode === "niv") o[k] = x;
      else if (mode === "log") o[k] = x > 0 ? Math.log(x) : null;
      else if (mode === "dm") o[k] = k > 0 && v[k - 1] ? (x / v[k - 1] - 1) * 100 : null;
      else if (mode === "da") o[k] = k > 11 && v[k - 12] ? (x / v[k - 12] - 1) * 100 : null;
      else if (mode === "dif") o[k] = k > 0 && v[k - 1] != null ? x - v[k - 1] : null;
      else if (mode === "sm12" || mode === "pm12" || mode === "pm3") { const L = mode === "pm3" ? 3 : 12; if (k >= L - 1) { let s = 0, ok = true; for (let j = 0; j < L; j++) { if (v[k - j] == null) { ok = false; break; } s += v[k - j]; } o[k] = ok ? (mode === "sm12" ? s : s / L) : null; } }
      else if (mode === "b100") o[k] = x;
    }
    if (mode === "b100") { let b = null; for (let k = (k0 || 0); k < n; k++) if (o[k] != null) { b = o[k]; break; } return o.map(x => x == null || !b ? null : x / b * 100); }
    return o;
  };
  C.corr = function (a, b) { const z = []; for (let i = 0; i < a.length; i++) if (a[i] != null && b[i] != null) z.push([a[i], b[i]]); const n = z.length; if (n < 8) return { r: null, n }; const ma = z.reduce((s, p) => s + p[0], 0) / n, mb = z.reduce((s, p) => s + p[1], 0) / n; let sab = 0, saa = 0, sbb = 0; z.forEach(([x, y]) => { sab += (x - ma) * (y - mb); saa += (x - ma) ** 2; sbb += (y - mb) ** 2; }); return { r: sab / Math.sqrt(saa * sbb), n }; };
  C.xcorr = function (a, b, L) { const out = []; for (let l = -L; l <= L; l++) { const bb = a.map((_, i) => { const j = i - l; return j >= 0 && j < b.length ? b[j] : null; }); out.push({ l, ...C.corr(a, bb) }); } return out; }; // l > 0: b adelanta a a en l meses

  /* ---------- Modelos de elección binaria: logit y probit ---------- */
  const erf = x => { const t = 1 / (1 + 0.5 * Math.abs(x)); const y = 1 - t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); return x >= 0 ? y : -y; };
  C.Phi = x => 0.5 * (1 + erf(x / Math.SQRT2)); C.phi = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  C.binary = function (y, X, w, link) {
    { const bad = C.checkData(y, X, w); if (bad) { C.olsErr = bad; return null; } if (y.some(v => v !== 0 && v !== 1)) { C.olsErr = "La variable dependiente tiene que valer 0 o 1."; return null; } }
    const n = y.length, k = X[0].length, W = w || y.map(() => 1), sw = W.reduce((a, b) => a + b, 0);
    const sig = z => z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
    const F = link === "logit" ? sig : (z => Math.min(1 - 1e-15, Math.max(1e-15, C.Phi(z))));
    const f = link === "logit" ? (z => { const p = sig(z); return p * (1 - p); }) : C.phi;
    const ybar = y.reduce((s, v, i) => s + v * W[i], 0) / sw;
    if (!(ybar > 0 && ybar < 1)) { C.olsErr = "La variable dependiente no varía: no se puede estimar un modelo binario."; return null; }
    let b = Array(k).fill(0);
    b[0] = link === "logit" ? Math.log(ybar / (1 - ybar)) : (() => { let lo = -5, hi = 5; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; C.Phi(m) < ybar ? lo = m : hi = m; } return lo; })();
    // log-verosimilitud estable: log F y log(1−F) sin restar números cercanos
    const lF = z => link === "logit" ? -Math.log1p(Math.exp(-Math.abs(z))) + Math.min(z, 0) : Math.log(Math.max(1e-300, C.Phi(z)));
    const l1F = z => link === "logit" ? -Math.log1p(Math.exp(-Math.abs(z))) - Math.max(z, 0) : Math.log(Math.max(1e-300, 1 - C.Phi(z)));
    const llAt = bb => { let L = 0; for (let i = 0; i < n; i++) { const z = X[i].reduce((s, x, j) => s + x * bb[j], 0); L += W[i] * (y[i] ? lF(z) : l1F(z)); } return L; };
    const gH = bb => { const g = Array(k).fill(0), H = Array.from({ length: k }, () => Array(k).fill(0));
      for (let i = 0; i < n; i++) { const z = X[i].reduce((s, x, j) => s + x * bb[j], 0), p = Math.min(1 - 1e-15, Math.max(1e-15, F(z))), d = f(z);
        const sc = W[i] * (y[i] - p) * d / (p * (1 - p)), hw = W[i] * d * d / (p * (1 - p));
        for (let a = 0; a < k; a++) { g[a] += sc * X[i][a]; for (let c = 0; c <= a; c++) H[a][c] += hw * X[i][a] * X[i][c]; } }
      for (let a = 0; a < k; a++) for (let c = 0; c < a; c++) H[c][a] = H[a][c]; return { g, H }; };
    let ll = llAt(b), it, conv = false;
    for (it = 0; it < 100; it++) {
      const { g, H } = gH(b), Hi = inv(H); if (!Hi) break;
      const step = Hi.map(r => r.reduce((s, v, j) => s + v * g[j], 0));
      let t = 1, bn = b, Ln = ll; for (let ls = 0; ls < 30; ls++) { bn = b.map((v, j) => v + t * step[j]); Ln = llAt(bn); if (isFinite(Ln) && Ln >= ll - 1e-12 * Math.abs(ll)) break; t /= 2; }
      const dmax = Math.max(...step.map(v => Math.abs(v * t))); b = bn;
      const dl = Math.abs(Ln - ll); ll = Ln;
      if (dl < 1e-10 * Math.abs(ll) && dmax < 1e-6) { conv = true; break; }
    }
    const warn = [];
    if (!b.every(isFinite)) { C.olsErr = "La estimación no convergió (coeficientes no finitos)."; return null; }
    // Matriz de covarianzas robusta (sandwich) con el hessiano evaluado en el punto final
    // Hessiano observado en el punto final (en logit coincide con el esperado; en probit no), como Stata y statsmodels
    let H = gH(b).H;
    if (link !== "logit") { H = Array.from({ length: k }, () => Array(k).fill(0)); for (let i = 0; i < n; i++) { const z = X[i].reduce((s, x, j) => s + x * b[j], 0), P1 = Math.min(1 - 1e-15, Math.max(1e-15, C.Phi(z))), ph = C.phi(z); const h = W[i] * ph * (y[i] ? (ph + z * P1) / (P1 * P1) : (ph - z * (1 - P1)) / ((1 - P1) * (1 - P1))); for (let a = 0; a < k; a++) for (let c = 0; c < k; c++) H[a][c] += h * X[i][a] * X[i][c]; } }
    const Hi = inv(H), S = Array.from({ length: k }, () => Array(k).fill(0)); let L = 0, L0 = 0, hit = 0, extreme = 0;
    const pr = [], dens = [];
    for (let i = 0; i < n; i++) {
      const z = X[i].reduce((s, x, j) => s + x * b[j], 0), p = Math.min(1 - 1e-15, Math.max(1e-15, F(z))), d = f(z); pr.push(p); dens.push(d);
      if (p < 1e-8 || p > 1 - 1e-8) extreme++;
      L += W[i] * (y[i] ? lF(z) : l1F(z)); L0 += W[i] * (y[i] ? Math.log(ybar) : Math.log(1 - ybar)); hit += W[i] * ((p >= 0.5 ? 1 : 0) === y[i] ? 1 : 0);
      const sc = W[i] * (y[i] - p) * d / (p * (1 - p)); for (let a = 0; a < k; a++) for (let c = 0; c < k; c++) S[a][c] += sc * sc * X[i][a] * X[i][c];
    }
    if (!conv) warn.push("La estimación no convergió en 100 iteraciones: no se informa inferencia.");
    const sep = extreme > 0.02 * n || b.some(v => Math.abs(v) > 25);
    if (sep) warn.push("Hay probabilidades predichas iguales a 0 o 1 en " + extreme + " observaciones: posible separación (algún regresor predice perfectamente el resultado).");
    const V = Hi ? mm(mm(Hi, S), Hi).map(r => r.map(v => v * n / (n - k))) : null;
    const ok = conv && V && !sep;
    const se = V && ok ? V.map((r, i) => Math.sqrt(Math.max(r[i], 0))) : b.map(() => NaN), t = b.map((v, i) => v / se[i]), p = t.map(v => isFinite(v) ? C.pT(Math.abs(v), 1e6) : NaN);
    const isD = X[0].map((_, j) => j > 0 && X.every(x => x[j] === 0 || x[j] === 1));
    const ame = b.map((bj, j) => { if (j === 0) return null; if (isD[j]) { let s = 0; for (let i = 0; i < n; i++) { const z = X[i].reduce((a, x, m) => a + x * b[m], 0) - X[i][j] * bj; s += W[i] * (F(z + bj) - F(z)); } return s / sw; } return dens.reduce((s, d, i) => s + W[i] * d, 0) / sw * bj; });
    return { b, se, t, p, V, ll: L, ll0: L0, r2: 1 - L / L0, hit: hit / sw, n, k, ame, ybar, F, it, conv, warn };
  };

  /* ---------- Modelo de 3 ecuaciones (Carlin y Soskice) ---------- */
  // PC: π_t = π_{t-1} + α y_t + ε_t ; MR: y_t = −αβ (π_t − π*) ; IS: y_t = A_t − a (r_{t-1} − r_s)
  C.cs3 = function (p, H = 12) {
    const { al, be, a, piT, shock, size } = p; let piStar = piT, A = 0; const out = [];
    let pi0 = piT, y, pi, r, rs = 2;
    // período 0: shock antes de que el banco central reaccione
    if (shock === "inf") { y = 0; pi = piT + size; }
    else if (shock === "dem") { A = size; y = size; pi = piT + al * size; }
    else { piStar = piT - size; y = 0; pi = piT; }
    const rsNew = shock === "dem" ? rs + size / a : rs;
    out.push({ t: 0, y, pi, piPrev: pi0, eps: shock === "inf" ? size : 0, r: rs, piStar });
    for (let t = 1; t <= H; t++) {
      const piPrev = pi; pi = piStar + (piPrev - piStar) / (1 + al * al * be); y = -al * be * (pi - piStar);
      out[t - 1].r = rsNew + (A - y) / a - (shock === "dem" ? size / a : 0) + (shock === "dem" ? 0 : 0);
      out.push({ t, y, pi, piPrev, eps: 0, r: null, piStar });
    }
    // tasa real que fija el banco central en t para lograr y_{t+1}: r_t = r_s' − y_{t+1}/a
    for (let t = 0; t < out.length; t++) { const yn = t + 1 < out.length ? out[t + 1].y : 0; out[t].r = rsNew - yn / a; }
    return { path: out, piStar, rs, rsNew };
  };

  /* ---------- Modelo de Ramsey-Cass-Koopmans (tiempo continuo, por disparo) ---------- */
  C.ramsey = function (p) {
    const { al, de, rho, th, n, g, A } = p, dk = n + g + de, G = p.G || 0;
    const f = k => A * Math.pow(k, al), fp = k => A * al * Math.pow(k, al - 1);
    const ks = Math.pow(A * al / (de + rho + th * g), 1 / (1 - al)), cs = f(ks) - dk * ks - G;
    const k0 = p.k0abs != null ? p.k0abs : p.k0 * ks, dt = 0.05, T = 4000;
    const sim = c0 => { let k = k0, c = c0; const path = [{ t: 0, k, c }]; for (let i = 1; i <= T; i++) { const kd = f(k) - c - G - dk * k, cd = c * (fp(k) - de - rho - th * g) / th; k += kd * dt; c += cd * dt; if (k <= 0) return { path, out: "alto" }; if (c <= 0 || (cd < 0 && kd > 0 && k > ks)) return { path, out: "bajo" }; if (i % 10 === 0) path.push({ t: i * dt, k, c }); if (Math.abs(k - ks) < 1e-4 * ks && Math.abs(c - cs) < 1e-4 * cs) { path.push({ t: i * dt, k, c }); return { path, out: "ok" }; } } return { path, out: "fin" }; };
    let lo = 0, hi = f(k0) + (1 - de) * k0, best = null;
    for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2, r = sim(m); best = r; if (r.out === "alto") hi = m; else if (r.out === "bajo") lo = m; else break; }
    const loci = []; const kmax = Math.pow(A / dk, 1 / (1 - al)); for (let i = 0; i <= 80; i++) { const k = Math.max(1e-3, kmax * i / 80); loci.push({ k, c: f(k) - dk * k - G }); }
    best.path.forEach(z => { z.r = (fp(z.k) - de) * 100; z.y = f(z.k); });
    return { ks, cs, f, fp, path: best.path.filter(z => z.t <= 150), loci, kmax, kgold: Math.pow(A * al / dk, 1 / (1 - al)) };
  };

  /* ---------- Shocks en Solow ---------- */
  C.solowShock = function (p0, p1, o) { // o: {t0, dur (0 = permanente), kdrop (%), T}
    const T = o.T || 80, kss = q => Math.pow(q.s * q.A / (q.n + q.g + q.d + q.n * q.g), 1 / (1 - q.a));
    let k = kss(p0), lnA = 0, lnTrend = 0; const out = [];
    for (let t = 0; t <= T; t++) {
      const act = t >= o.t0 && (!o.dur || t < o.t0 + o.dur), q = act ? p1 : p0;
      if (t === o.t0 && o.kdrop) k *= 1 - o.kdrop / 100;
      const y = q.A * Math.pow(k, q.a), yl = lnA + Math.log(y);
      out.push({ t, k, y, c: (1 - q.s) * y, lnYL: yl, ks: kss(q) });
      k = (q.s * y + (1 - q.d) * k) / ((1 + q.n) * (1 + q.g)); lnA += Math.log(1 + q.g);
    }
    const base = Math.log(p0.A * Math.pow(kss(p0), p0.a));
    out.forEach((z, t) => { z.dev = (z.lnYL - (base + t * Math.log(1 + p0.g))) * 100; z.gr = t ? (z.lnYL - out[t - 1].lnYL) * 100 : p0.g * 100; });
    return { path: out, ks0: kss(p0), ks1: kss(p1) };
  };

  /* ---------- Shocks en Ramsey: cambio inesperado y permanente desde el estado estacionario ---------- */
  C.ramseyShock = function (p0, p1, pre = 10) {
    const r0 = C.ramsey({ ...p0, k0: 1 }), r1 = C.ramsey({ ...p1, k0abs: r0.ks });
    const prePath = []; for (let t = -pre; t < 0; t += 0.5) prePath.push({ t, k: r0.ks, c: r0.cs, r: (r0.fp(r0.ks) - p0.de) * 100, y: r0.f(r0.ks) });
    return { r0, r1, path: prePath.concat(r1.path.filter(z => z.t <= 100)) };
  };

  /* ---------- DSGE nuevo keynesiano (Galí) resuelto por iteración temporal ---------- */
  // x_t = E x_{t+1} − (1/σ)(i_t − E π_{t+1} − r_t) ; π_t = β E π_{t+1} + κ x_t + u_t ; i_t = ρi i_{t−1} + (1−ρi)(φπ π_t + φx x_t) + v_t
  C.dsgeSolve = function (q) {
    const { be, sig, kap, fpi, fx, ri, rr, ru, rv } = q;
    const A0 = [[1, 0, 1 / sig], [-kap, 1, 0], [-(1 - ri) * fx, -(1 - ri) * fpi, 1]];
    const A1 = [[-1, -1 / sig, 0], [0, -be, 0], [0, 0, 0]];
    const B = [[0, -1 / sig, 0, 0], [0, 0, -1, 0], [-ri, 0, 0, -1]];
    const P = [[0, 0, 0, 0], [0, rr, 0, 0], [0, 0, ru, 0], [0, 0, 0, rv]], Q = [[0, 0, 1], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
    let F = Array.from({ length: 3 }, () => Array(4).fill(0)), it, diff = 1;
    for (it = 0; it < 5000 && diff > 1e-11; it++) {
      const FQ = mm(F, Q), M = A0.map((r, i) => r.map((v, j) => v + mm(A1, FQ)[i][j])), Mi = inv(M); if (!Mi) return null;
      const R = mm(A1, mm(F, P)).map((r, i) => r.map((v, j) => v + B[i][j]));
      const Fn = mm(Mi, R).map(r => r.map(v => -v));
      diff = Math.max(...Fn.flatMap((r, i) => r.map((v, j) => Math.abs(v - F[i][j])))); F = Fn;
      if (!isFinite(diff) || diff > 1e8) return { F, ok: false, it };
    }
    return { F, ok: diff <= 1e-9, it, det: kap * (fpi - 1) + (1 - be) * fx > 0 };
  };
  C.dsgeIrf = function (q, shock, size, H = 16) {
    const sol = C.dsgeSolve(q); if (!sol || !sol.ok || !sol.det) return { ok: false, det: sol ? sol.det : false }; // sin determinación no se informa una solución
    let s = [0, 0, 0, 0]; const idx = { dem: 1, cos: 2, mon: 3 }[shock], rho = [0, q.rr, q.ru, q.rv], out = [];
    for (let t = 0; t <= H; t++) {
      if (t === 0) s[idx] = size;
      const y = sol.F.map(r => r.reduce((a, v, j) => a + v * s[j], 0));
      out.push({ t, x: y[0], pi: y[1] * 4, i: y[2] * 4, r: (y[2] - (t < H ? 0 : 0)) * 4, rn: s[1] * 4 });
      s = [y[2], s[1] * rho[1], s[2] * rho[2], s[3] * rho[3]];
    }
    for (let t = 0; t < out.length; t++) out[t].r = out[t].i - (t + 1 < out.length ? out[t + 1].pi : 4 * sol.F[1].reduce((a,v,j)=>a+v*s[j],0));
    return { ok: true, det: sol.det, path: out, F: sol.F };
  };

  /* ---------- DiD rápido por proyecciones alternadas, permutaciones y control sintético ---------- */
  C.ddFast = function (rows, key = "post") {
    const U = Math.max(...rows.map(r => r.u)) + 1, T = Math.max(...rows.map(r => r.s)) + 1;
    let y = rows.map(r => r.y), d = rows.map(r => r[key]);
    const demean = v => { let z = v.slice(); for (let it = 0; it < 30; it++) { for (const g of ["u", "s"]) { const N = g === "u" ? U : T, sm = Array(N).fill(0), ct = Array(N).fill(0); rows.forEach((r, i) => { sm[r[g]] += z[i]; ct[r[g]]++; }); z = z.map((v2, i) => v2 - sm[rows[i][g]] / ct[rows[i][g]]); } } return z; };
    const yt = demean(y), dt = demean(d); let a = 0, b = 0; for (let i = 0; i < yt.length; i++) { a += yt[i] * dt[i]; b += dt[i] * dt[i]; } return a / b;
  };
  C.permTest = function (rows, nTr, reps = 300, seed = 9) {
    const R = C.rng(seed), units = [...new Set(rows.map(r => r.u))], obs = C.ddFast(rows), s0 = Math.min(...rows.filter(r => r.tr && r.post).map(r => r.s)), draws = [];
    for (let k = 0; k < reps; k++) {
      const sh = units.slice(); for (let i = sh.length - 1; i > 0; i--) { const j = Math.floor(R.u() * (i + 1)); [sh[i], sh[j]] = [sh[j], sh[i]]; }
      const tr = new Set(sh.slice(0, nTr)); const rr = rows.map(r => ({ u: r.u, s: r.s, y: r.y, post: tr.has(r.u) && r.s >= s0 ? 1 : 0 }));
      draws.push(C.ddFast(rr));
    }
    const p = (draws.filter(v => Math.abs(v) >= Math.abs(obs)).length + 1) / (reps + 1);
    return { obs, draws, p };
  };
  C.synth = function (rows, s0) {
    const S = Math.max(...rows.map(r => r.s)) + 1, tr = [...new Set(rows.filter(r => r.tr).map(r => r.u))], dn = [...new Set(rows.filter(r => !r.tr).map(r => r.u))];
    const val = new Map(rows.map(r => [r.u + "|" + r.s, r.y]));
    const qs = Array.from({ length: S }, (_, s) => s).filter(s => tr.every(u => val.has(u + "|" + s)));
    const donors = dn.filter(u => qs.every(s => val.has(u + "|" + s)));
    const Y1 = qs.map(s => tr.reduce((a, u) => a + val.get(u + "|" + s), 0) / tr.length), Y0 = qs.map(s => donors.map(u => val.get(u + "|" + s)));
    const pre = qs.map((s, i) => s < s0 ? i : -1).filter(i => i >= 0);
    let w = donors.map(() => 1 / donors.length); const lr = 1 / (pre.length * 400);
    for (let it = 0; it < 6000; it++) {
      const g = donors.map(() => 0); pre.forEach(i => { const e = Y0[i].reduce((a, v, j) => a + v * w[j], 0) - Y1[i]; Y0[i].forEach((v, j) => g[j] += 2 * e * v); });
      const sc = Math.max(1e-9, Math.max(...g.map(Math.abs))); w = w.map((v, j) => v - g[j] / sc * 0.01 * Math.pow(0.999, it));
      const u = w.slice().sort((a, b) => b - a); let cs = 0, th = 0; for (let k = 0; k < u.length; k++) { cs += u[k]; const t = (cs - 1) / (k + 1); if (u[k] - t > 0) th = t; } w = w.map(v => Math.max(0, v - th));
    }
    const syn = Y0.map(r => r.reduce((a, v, j) => a + v * w[j], 0)), gap = Y1.map((v, i) => v - syn[i]);
    const rm = idx => Math.sqrt(idx.reduce((a, i) => a + gap[i] * gap[i], 0) / idx.length), post = qs.map((s, i) => s >= s0 ? i : -1).filter(i => i >= 0);
    return { qs, Y1, syn, gap, w, donors, preR: rm(pre), postGap: post.reduce((a, i) => a + gap[i], 0) / post.length, postR: rm(post) };
  };

  /* ---------- Prueba de Dickey-Fuller aumentada ---------- */
  // ADF sin comprimir huecos: cada fila exige que existan y_t, y_{t−1} y las diferencias rezagadas en el calendario.
  // det = "c" (constante) o "ct" (constante y tendencia). Valores críticos asintóticos de MacKinnon.
  C.adf = function (y, L = 2, det = "c") {
    const rows = [], ys = [];
    for (let t = L + 1; t < y.length; t++) {
      if (y[t] == null || y[t - 1] == null) continue; const r = det === "ct" ? [1, t, y[t - 1]] : [1, y[t - 1]]; let ok = true;
      for (let l = 1; l <= L; l++) { if (y[t - l] == null || y[t - l - 1] == null) { ok = false; break; } r.push(y[t - l] - y[t - l - 1]); }
      if (ok) { rows.push(r); ys.push(y[t] - y[t - 1]); }
    }
    if (rows.length < 25) return null;
    const r = C.ols(ys, rows, { se: "clasico" }); if (!r) return null;
    const j = det === "ct" ? 2 : 1, t = r.t[j], cv = det === "ct" ? [-3.96, -3.41, -3.13] : [-3.43, -2.86, -2.57];
    return { t, n: r.n, det, lags: L, rej1: t < cv[0], rej5: t < cv[1], rej10: t < cv[2], cv };
  };
  // KPSS (hipótesis nula: estacionaria) sobre el tramo contiguo más largo, con ventana de Bartlett
  C.kpss = function (y, det = "c") {
    let best = [0, -1], s0 = null; for (let t = 0; t <= y.length; t++) { if (t < y.length && y[t] != null) { if (s0 == null) s0 = t; } else if (s0 != null) { if (t - s0 > best[1] - best[0] + 1) best = [s0, t - 1]; s0 = null; } }
    const z = y.slice(best[0], best[1] + 1), T = z.length; if (T < 25) return null;
    const X = z.map((_, i) => det === "ct" ? [1, i] : [1]), r = C.ols(z, X, { se: "clasico" }); if (!r) return null;
    const e = r.e, L = Math.floor(4 * Math.pow(T / 100, 0.25)); let lr = e.reduce((s, v) => s + v * v, 0) / T;
    for (let l = 1; l <= L; l++) { let g = 0; for (let i = l; i < T; i++) g += e[i] * e[i - l]; lr += 2 * (1 - l / (L + 1)) * g / T; }
    let S = 0, sum = 0; for (let i = 0; i < T; i++) { S += e[i]; sum += S * S; }
    const st = sum / (T * T * lr), cv5 = det === "ct" ? 0.146 : 0.463;
    return { stat: st, n: T, rej5: st > cv5, cv5 };
  };
  // Cointegración de Engle y Granger: ADF sobre los residuos de la regresión en niveles (valores críticos de MacKinnon, con constante)
  C.engleGranger = function (y, Xs, L = 2) {
    const idx = y.map((v, t) => v != null && Xs.every(x => x[t] != null) ? t : -1).filter(t => t >= 0); if (idx.length < 30) return null;
    const r = C.ols(idx.map(t => y[t]), idx.map(t => [1].concat(Xs.map(x => x[t]))), { se: "clasico" }); if (!r) return null;
    const res = y.map(() => null); idx.forEach((t, i) => res[t] = r.e[i]);
    const a = C.adf(res, L, "c"); if (!a) return null;
    const N = Xs.length + 1, cv5 = { 2: -3.34, 3: -3.74, 4: -4.10, 5: -4.41, 6: -4.71 }[Math.min(6, N)];
    return { t: a.t, cv5, rej5: a.t < cv5, n: a.n };
  };

  /* ---------- Regresión por cuantiles (IRLS) ---------- */
  C.qreg = function (y, X, tau, w) {
    const n = y.length, b0 = C.ols(y, X, { w }); if (!b0) return null; let b = b0.b, conv = false;
    for (let it = 0; it < 200; it++) {
      const e = y.map((v, i) => v - X[i].reduce((a, x, j) => a + x * b[j], 0));
      const ww = e.map((v, i) => (w ? w[i] : 1) * (v >= 0 ? tau : 1 - tau) / Math.max(Math.abs(v), 1e-4));
      const nb = C.ols(y, X, { w: ww }); if (!nb) break; const d = Math.max(...nb.b.map((v, j) => Math.abs(v - b[j]) / Math.max(1, Math.abs(b[j])))); b = nb.b; if (d < 1e-7) { conv = true; break; }
    }
    b.conv = conv; // la regresión por cuantiles devuelve el vector de coeficientes con la marca de convergencia
    return b;
  };

  /* ---------- Descomposición de Oaxaca-Blinder (referencia: coeficientes del grupo A) ---------- */
  C.oaxaca = function (yA, XA, wA, yB, XB, wB) {
    const rA = C.ols(yA, XA, { w: wA, se: "hc1" }), rB = C.ols(yB, XB, { w: wB, se: "hc1" }); if (!rA || !rB) return null;
    const mean = (X, w) => X[0].map((_, j) => X.reduce((s, r, i) => s + r[j] * w[i], 0) / w.reduce((s, v) => s + v, 0));
    const mA = mean(XA, wA), mB = mean(XB, wB);
    const expl = mA.map((v, j) => (v - mB[j]) * rA.b[j]), unex = mB.map((v, j) => v * (rA.b[j] - rB.b[j]));
    const gap = mA.reduce((s, v, j) => s + v * rA.b[j], 0) - mB.reduce((s, v, j) => s + v * rB.b[j], 0);
    return { gap, expl, unex, E: expl.reduce((a, b) => a + b, 0), U: unex.reduce((a, b) => a + b, 0), mA, mB, bA: rA.b, bB: rB.b };
  };

  G.ECO = C;
})(typeof window !== "undefined" ? window : globalThis);
