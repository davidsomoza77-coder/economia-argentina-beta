// Genera un informe con el mismo código de la página, sin navegador (revisión 11, punto 112).
// Uso: node tests/generar_informe.js SALIDA [especificacion.json] [--ahora AAAA-MM-DDTHH:MM:SS]
// Escribe SALIDA/informe.pdf, SALIDA/informe.xlsx y SALIDA/modelo.json. Sin especificación arma el informe de coyuntura.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..");
const a = process.argv.slice(2), out = a[0];
if (!out) { console.error("uso: node tests/generar_informe.js SALIDA [especificacion.json] [--ahora FECHA]"); process.exit(2); }
const ctx = { console, Math, Date, JSON, Number, String, Array, Object, Map, Set, isFinite, isNaN, parseFloat, parseInt, TextEncoder, crypto: require("crypto").webcrypto, Uint8Array, Uint32Array, DataView, ArrayBuffer, RegExp };
ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
for (const f of ["data.js", "catalogo.js", "datos_meta.js", "manifiesto_datos.js", "core.js", "core2.js", "core3.js", "core4.js", "core5.js", "core6.js", "esquemas.js", "contrato.js", "laboratorio_series.js", "cointegracion_resultados.js", "informes.js"])
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
const E = ctx.ECO, i = a.indexOf("--ahora"), ahora = i >= 0 ? a[i + 1] : new Date().toISOString().slice(0, 19);
const espArg = a.slice(1).find((x, j) => !x.startsWith("--") && a[j] !== "--ahora");
const sp = espArg ? JSON.parse(fs.readFileSync(espArg, "utf8")) : E.ESPEC_COYUNTURA;
(async () => {
  const t0 = Date.now();
  const m = await E.armarInforme(sp, { SR: E.buildSeries(ctx.ECO_DATA, ctx.ECO_CAT), META: ctx.ECO_META, CAT: ctx.ECO_CAT, MANIF: ctx.ECO_MANIF, LAB: ctx.ECO_LAB, COINT: ctx.ECO_COINT, PIB_EST: E.PIB_EST, DATA: ctx.ECO_DATA, ahora });
  const t1 = Date.now(), pdf = E.pdfInforme(m), t2 = Date.now(), xlsx = E.xlsxInforme(m), t3 = Date.now();
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "informe.pdf"), pdf); fs.writeFileSync(path.join(out, "informe.xlsx"), xlsx);
  m.formatos = Object.fromEntries(m.secciones.flatMap(s => s.filas).filter(r => !r.falta).map(r => [r.columna, { valor: E.fmtInforme(r.valor, r.unidad), anterior: r.anterior == null ? null : E.fmtInforme(r.anterior, r.unidad) }]));
  m.tiempos_ms = { modelo: t1 - t0, pdf: t2 - t1, xlsx: t3 - t2 };
  fs.writeFileSync(path.join(out, "modelo.json"), JSON.stringify(m));
  console.log(`informe: ${m.secciones.length} secciones, ${pdf.length} bytes de PDF, ${xlsx.length} bytes de Excel, ${t3 - t0} ms`);
})().catch(e => { console.error(e.stack || e.message); process.exit(1); });
