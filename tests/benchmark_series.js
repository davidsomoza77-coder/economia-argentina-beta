/* Benchmark de escala (revisión 13, punto 138): arma catálogos sintéticos de 1.000 y 5.000 series mensuales (120 meses) con el
   mismo formato que data.js y mide tamaño, tiempo de carga y armado (buildSeries), memoria, una consulta con transformación y un
   informe personalizado de 12 series. Datos sintéticos: no reemplaza una medición en el navegador. Uso: node tests/benchmark_series.js */
const fs = require("fs"), path = require("path"), vm = require("vm");
const R = path.join(__dirname, "..");
function medir(n) {
  const ctx = { console, Math, Date, JSON, Number, String, Array, Object, Map, Set, isFinite, isNaN, parseFloat, parseInt, TextEncoder, crypto: require("crypto").webcrypto, Uint8Array, Uint32Array, DataView, ArrayBuffer, RegExp, Promise, Error };
  ctx.window = ctx; vm.createContext(ctx);
  for (const f of ["data.js", "catalogo.js", "datos_meta.js", "manifiesto_datos.js", "core.js", "core2.js", "core3.js", "core4.js", "core5.js", "core6.js", "esquemas.js", "contrato.js", "informes.js"]) vm.runInContext(fs.readFileSync(path.join(R, f), "utf8"), ctx, { filename: f });
  let x = 7; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const extra = {}; for (let i = 0; i < n; i++) { let v = 100; extra["sint_" + i] = { id: "sint_" + i, nombre: "Serie sintética " + i, fuente: "prueba", start: "2017-01", f: "M", v: Array.from({ length: 120 }, () => +(v *= 1 + (rnd() - 0.45) / 50).toFixed(4)) }; }
  const texto = "window.ECO_DATA_EXTRA = " + JSON.stringify(extra) + ";";
  const m0 = process.memoryUsage().heapUsed, t0 = process.hrtime.bigint();
  vm.runInContext(texto, ctx); Object.assign(ctx.ECO_DATA, ctx.ECO_DATA_EXTRA);
  const t1 = process.hrtime.bigint();
  const SR = ctx.ECO.buildSeries(ctx.ECO_DATA, ctx.ECO_CAT);
  const t2 = process.hrtime.bigint();
  const z = ctx.ECO.aplicarEspec({ series: ["sint_1", "sint_" + (n - 1)], transformacion: "vi", frecuencia: "M", desde: null, hasta: null, meses: 60 }, SR, ctx.ECO_CAT);
  const t3 = process.hrtime.bigint();
  return { n, data_js_mb: +(Buffer.byteLength(texto) / 1048576).toFixed(2), carga_ms: Number(t1 - t0) / 1e6, armado_ms: Number(t2 - t1) / 1e6, consulta_ms: Number(t3 - t2) / 1e6,
           memoria_mb: +((process.memoryUsage().heapUsed - m0) / 1048576).toFixed(1), series_plataforma: Object.keys(SR.S).length, comun: z.comun.length, ctx, SR };
}
(async () => {
  const out = [];
  for (const n of [1000, 5000]) {
    const r = medir(n), ctx = r.ctx;
    const sp = { version: ctx.ECO.INFORME_VERSION, tipo: "personalizado", titulo: "Escala", periodo: { desde: null, hasta: null, meses: 36 }, incluir_datos_propios: false,
                 secciones: [{ id: "s", titulo: "Series", indicadores: Array.from({ length: 12 }, (_, i) => ({ serie: "sint_" + (i * Math.floor(n / 12)), transformacion: "vi" })) }], modelos: [] };
    const t0 = process.hrtime.bigint(); const m = await ctx.ECO.armarInforme(sp, { SR: r.SR, META: ctx.ECO_META, CAT: ctx.ECO_CAT, MANIF: ctx.ECO_MANIF, PIB_EST: ctx.ECO.PIB_EST, DATA: ctx.ECO_DATA, ahora: "2026-12-15T00:00:00" });
    const pdf = ctx.ECO.pdfInforme(m), xls = ctx.ECO.xlsxInforme(m); const t1 = process.hrtime.bigint();
    delete r.ctx; delete r.SR; r.informe_ms = Number(t1 - t0) / 1e6; r.informe_kb = Math.round((pdf.length + xls.length) / 1024);
    for (const k of ["carga_ms", "armado_ms", "consulta_ms", "informe_ms"]) r[k] = Math.round(r[k]);
    out.push(r); console.log(JSON.stringify(r));
  }
  fs.writeFileSync(path.join(R, "tests", "benchmark_series.json"), JSON.stringify({ fecha: new Date().toISOString().slice(0, 16), node: process.version, nota: "Series sintéticas mensuales de 120 meses agregadas a los datos publicados; mide el motor de la página en Node, no el navegador.", resultados: out }, null, 1));
})();
