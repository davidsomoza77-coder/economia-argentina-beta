/* Cotizaciones de la versión 30: dólar en vivo e histórico, soberanos y acciones (funciones de core7.js). Uso: node tests/test_cotizaciones.js */
const fs = require("fs"), path = require("path"), vm = require("vm");
const R = path.join(__dirname, "..");
const ctx = { console, Math, Date, JSON, Number, String, Array, Object, Map, Set, isFinite, isNaN };
ctx.window = ctx; vm.createContext(ctx);
ctx.ECO = {};
vm.runInContext(fs.readFileSync(path.join(R, "core7.js"), "utf8"), ctx);
for (const f of ["cotizaciones.js", "mercado.js"]) vm.runInContext(fs.readFileSync(path.join(R, f), "utf8"), ctx);
const E = ctx.ECO, COT = ctx.ECO_COT, MK = ctx.ECO_MERC; let ok = 0; const fallos = [];
const T = (n, f) => { try { const r = f(); if (r !== true) throw new Error(typeof r === "string" ? r : JSON.stringify(r).slice(0, 300)); ok++; console.log("  ok    " + n); } catch (e) { fallos.push(n); console.log("  FALLA " + n + " → " + e.message); } };
const cerca = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
// cotización compacta sintética: base 2017-01-01; días 0, 1, 3 (el 2 sin operaciones)
const SIN = { dolar: { base: "2017-01-01", casas: { blue: { d: [0, 1, 3], v: [100, 110, 121] }, mayorista: { d: [0, 1, 2, 3], v: [80, 88, 90, 100] } } } };

T("v30 · la serie compacta se decodifica con sus fechas", () => { const s = E.serieDolar(SIN, "blue"); return JSON.stringify(s) === JSON.stringify({ f: ["2017-01-01", "2017-01-02", "2017-01-04"], v: [100, 110, 121] }) || s; });
T("v30 · alinear deja null el día sin operaciones (no rellena) y respeta el inicio", () => { const a = E.alinearDolar(SIN, ["blue", "mayorista"], "2017-01-02"); return a.fechas.join() === "2017-01-02,2017-01-03,2017-01-04" && a.valores.blue[1] === null && a.valores.mayorista[1] === 90 || a; });
T("v30 · brecha día por día; null si falta una de las dos", () => { const a = E.alinearDolar(SIN, ["blue", "mayorista"]), b = E.brechaSerie(a.valores.blue, a.valores.mayorista); return cerca(b[0], 25) && cerca(b[1], 25) && b[2] === null && cerca(b[3], 21) || b; });
T("v30 · índice base 100 en el primer dato del rango", () => { const x = E.indiceBase100([null, 50, 75]); return x[0] === null && x[1] === 100 && x[2] === 150 || x; });
T("v30 · rangos: 1M, 1A, 5A y Máx contados desde la última fecha", () => E.rangoDesde("2026-12-15", "1M") === "2026-11-15" && E.rangoDesde("2026-12-15", "1A") === "2025-12-15" && E.rangoDesde("2026-12-15", "5A") === "2021-12-15" && E.rangoDesde("2026-12-15", "MAX") === null);
T("181 · hora de Argentina desde UTC con Z, con offset y sin zona (se toma UTC)", () => E.horaAR("2026-12-15T21:01:00.000Z") === "15/12/2026 18:01" && E.horaAR("2026-12-15T18:50-03:00") === "15/12/2026 18:50" && E.horaAR("2026-12-16T01:30:00") === "15/12/2026 22:30" && E.horaAR("2026-12-15T21:01:00Z", false) === "18:01");
T("181 · la fecha en Argentina cambia a medianoche de Buenos Aires, no a la de UTC", () => E.fechaAR("2026-12-16T02:59:00Z") === "2026-12-15" && E.fechaAR("2026-12-16T03:00:00Z") === "2026-12-16");
T("v30 · la respuesta en vivo descarta valores no válidos y conserva la hora", () => { const v = E.vivoDolar([{ casa: "blue", compra: 1685, venta: 1705, fechaActualizacion: "2026-12-15T21:01:00.000Z" }, { casa: "x", venta: 0 }, { casa: "mep", venta: "1600" }, null]); return Object.keys(v).join() === "blue" && v.blue.fecha === "2026-12-15" && v.blue.compra === 1685 || v; });
T("v30 · la foto de respaldo (filas del actualizador) se lee igual que la respuesta en vivo", () => { const v = E.vivoDolar([["oficial", "Oficial", 1600, 1650, "2026-12-15T18:05:00.000Z"]]); return v.oficial.venta === 1650 && v.oficial.fecha === "2026-12-15"; });
T("v30 · variación del día contra el último cierre anterior a la fecha de la cotización en vivo", () => { const r = E.variacionDia(SIN, "blue", { venta: 133.1, fecha: "2017-01-05" }); return cerca(r.var, 10) && r.fechaPrevio === "2017-01-04" || r; });
T("v30 · si la cotización en vivo es del mismo día que el último cierre, se compara con el cierre anterior", () => { const r = E.variacionDia(SIN, "blue", { venta: 121, fecha: "2017-01-04" }); return cerca(r.var, 10) && r.fechaPrevio === "2017-01-02" || r; });
T("v30 · último dato: la cotización en vivo gana solo si no es más vieja que el último cierre", () => { const a = E.ultimoDolar(SIN, "blue", { venta: 130, fecha: "2017-01-05" }), b = E.ultimoDolar(SIN, "blue", { venta: 90, fecha: "2017-01-03" }); return a.origen === "vivo" && b.origen === "cierre" && b.venta === 121 || [a, b]; });
T("v30 · el valor en vivo se agrega a la serie solo si es de una fecha posterior", () => { const s = E.serieDolar(SIN, "blue"); return E.conVivo(s, { venta: 130, fecha: "2017-01-05" }).f.length === 4 && E.conVivo(s, { venta: 130, fecha: "2017-01-04" }).f.length === 3; });
T("v30 · acción en dólares: cada cierre dividido por el CCL del mismo día; sin CCL no hay punto", () => { const x = E.serieAccion({ f: ["2017-01-02", "2017-01-03"], v: [1000, 1100] }, null, { f: ["2017-01-02"], v: [100] }); return x.v[0] === 10 && x.v[1] === null || x; });
T("v30 · resumen del panel: suben, bajan, mayor suba y baja, mediana", () => { const r = E.resumenPanel([["A", 1, 2], ["B", 1, -1], ["C", 1, 0], ["D", 1, null]]); return r.suben === 1 && r.bajan === 1 && r.iguales === 1 && r.mejor[0] === "A" && r.peor[0] === "B" && r.mediana === 0 || r; });
// datos publicados
T("v30 · cotizaciones.js trae las 5 casas desde 2017, con fechas crecientes y precios positivos", () => CL5().every(k => { const s = E.serieDolar(COT, k); return s.f.length > 200 && s.f[0] >= "2017-01-01" && s.f.every((f, i) => !i || f > s.f[i - 1]) && s.v.every(v => v > 0); }));
function CL5() { return E.COT_CASAS.map(c => c.k); }
T("v30 · la última cotización diaria no tiene más de 10 días respecto de la descarga", () => { const d = Date.parse(COT.dolar.descarga), u = CL5().map(k => { const s = E.serieDolar(COT, k); return Date.parse(s.f[s.f.length - 1]); }); return u.every(x => (d - x) / 864e5 <= 10); });
T("v30 · mercado.js: foto del dólar con hora y fuente", () => MK.dolarHoy && MK.dolarHoy.casas.length >= 4 && /dolarapi/i.test(MK.dolarHoy.fuente) && /-03:00$/.test(MK.dolarHoy.descarga));
T("v30 · soberanos: 11 bonos de la misma rueda, TIR entre 0 y 60%, duration positiva y paridad menor a 120%", () => { const S = MK.soberanos; return S.filas.length === 11 && S.filas.every(r => r[3] > 0 && r[3] < 60 && r[4] > 0 && r[5] > 20 && r[5] < 120) || S; });
T("v30 · soberanos: la historia de TIR de cada bono es compacta y termina en la rueda publicada", () => Object.keys(COT.soberanos).length === 11 && Object.values(COT.soberanos).every(s => { const x = E.serieCompacta(COT.base, s); return x.f.length > 50 && x.f[x.f.length - 1] <= MK.soberanos.rueda; }));
T("v30 · acciones: el panel líder trae al menos 15 acciones con precio, variación y precio en dólares", () => MK.acciones.filas.length >= 15 && MK.acciones.filas.every(r => r[1] > 0 && r[2] != null) && MK.acciones.filas.filter(r => r[4] > 0).length >= 15);
T("v30 · acciones: los saltos por división de acciones se informan (YPFD 10 a 1)", () => (MK.acciones.eventos || []).some(e => e[0] === "YPFD" && e[2] === 10));
T("v30 · acciones: con el ajuste, ninguna serie histórica tiene saltos de más de 60% en un día salvo los informados sin ajustar", () => { const sin = new Set((MK.acciones.eventos || []).filter(e => e[2] == null).map(e => e[0] + e[1]));
  return Object.entries(COT.acciones).every(([t, s]) => { const x = E.serieCompacta(COT.base, s); return x.v.every((v, i) => !i || (v / x.v[i - 1] < 1.6 && v / x.v[i - 1] > 0.4) || sin.has(t + x.f[i])); }); });

console.log(`\n${ok} pasaron, ${fallos.length} fallaron`);
if (fallos.length) process.exit(1);
