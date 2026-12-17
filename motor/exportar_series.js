// Exporta series de la plataforma tal como las calcula el navegador (mismo calendario, mismas derivadas, mismas fórmulas y misma
// conversión a trimestral) para el motor Python, junto con la huella canónica de los insumos de cada modelo (revisión 09, punto 96).
// Uso:
//   node motor/exportar_series.js clave1,clave2,...                      (series tal cual)
//   echo '{"version":"2.0.0","specs":[...]}' | node motor/exportar_series.js -   (especificaciones: serie o fórmula, frecuencia)
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");
const ROOT = path.join(__dirname, ".."), ctx = { window: {} }; ctx.window.window = ctx.window; vm.createContext(ctx);
for (const f of ["data.js", "catalogo.js", "manifiesto_datos.js", "core.js", "core2.js", "core3.js", "core4.js", "core5.js", "core6.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8").replace(/^\s*window\./gm, "window."), ctx, { filename: f });
const W = ctx.window, E = W.ECO, SR = E.buildSeries(W.ECO_DATA, W.ECO_CAT), CAT = W.ECO_CAT;
const out = { idx: SR.idx.map(t => E.lab(t)), meses: SR.idx, datos: (W.ECO_MANIF || {}).id || null, series: {}, huellas: {}, errores: {} };
const arg = process.argv[2] || "";
const pedido = arg === "-" ? JSON.parse(fs.readFileSync(0, "utf8")) : { specs: arg.split(",").filter(Boolean).map(k => ({ serie: k })) };
const version = pedido.version || "";
for (const sp of pedido.specs) {
  const clave = sp.id || sp.serie || ("fx:" + sp.formula);
  try {
    const { id, s } = E.insumoModelo(sp, SR, CAT);
    out.series[clave] = s;
    const txt = E.textoInsumos(id, s, SR.idx, sp, version);
    out.huellas[clave] = txt ? crypto.createHash("sha256").update(txt, "utf8").digest("hex").slice(0, 32) : null;
  } catch (e) {
    if (arg !== "-") { console.error(e.message); process.exit(1); }
    out.errores[clave] = e.message;
  }
}
process.stdout.write(JSON.stringify(out));
