// Paridad Python/JavaScript de los contratos (revisión 11, puntos 113 a 115). Lo llama tests/test_contrato.py:
// node tests/paridad_contrato.js entrada.json. La entrada trae resultados base, mutaciones (ruta, operación, valor) y
// vectores; para cada mutación devuelve los errores de ECO.validarContrato (con la huella si el resultado la trae) y la
// huella canónica, y para cada vector el SHA-256 de su serialización canónica.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), cr = require("crypto");
const ROOT = path.resolve(__dirname, "..");
const ctx = { console, TextEncoder, JSON, Math, Number, String, Array, Object, Set, Map, RegExp };
ctx.window = ctx; ctx.ECO = {}; vm.createContext(ctx);
["esquemas.js", "contrato.js"].forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f }));
const E = ctx.ECO, entrada = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const sha = t => cr.createHash("sha256").update(t, "utf8").digest("hex");
const VAL = { nan: NaN, inf: Infinity };
function aplicar(o, ruta, op, valor) {
  let x = o; for (let i = 0; i < ruta.length - 1; i++) x = x[ruta[i]];
  const k = ruta[ruta.length - 1];
  if (op === "del") { if (Array.isArray(x)) x.splice(k, 1); else delete x[k]; }
  else if (op === "set") x[k] = valor;
  else if (op === "especial") x[k] = VAL[valor];
  else if (op === "agregar") x.push(valor);
}
function evaluar(r, tipo) {
  const err = E.validarContrato(r, tipo);
  let h = null; try { h = sha(E.textoCanonico(r, tipo)).slice(0, 32); } catch (e) { h = "error"; }
  if (!err.length && Object.prototype.hasOwnProperty.call(r, "huella_resultado") && h !== r.huella_resultado) err.push("huella_resultado: no coincide con el contenido (el resultado cambió después de calcularse)");
  if (!err.length && !Object.prototype.hasOwnProperty.call(r, "huella_resultado")) err.push("huella_resultado: falta; un resultado publicado o importado tiene que traer su huella");
  return { errores: err, huella: h };
}
const texto = {}; Object.keys(entrada.bases).forEach(b => { texto[b] = JSON.stringify(entrada.bases[b].resultado); });
const salida = {
  bases: Object.fromEntries(Object.entries(entrada.bases).map(([b, x]) => [b, evaluar(JSON.parse(texto[b]), x.tipo)])),
  mutaciones: entrada.mutaciones.map(m => { const r = JSON.parse(texto[m.base]); aplicar(r, m.ruta, m.op, m.valor); return evaluar(r, entrada.bases[m.base].tipo).errores; }),
  vectores: entrada.vectores.map(v => { try { return sha(E.canon(v)); } catch (e) { return "error: " + e.message; } }),
};
process.stdout.write(JSON.stringify(salida));
