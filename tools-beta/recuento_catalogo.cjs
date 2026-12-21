/* node tools-beta/recuento_catalogo.cjs SITIO INVENTARIO_JSONL > recuento.json */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const site = path.resolve(process.argv[2]);
const inventory = fs.readFileSync(process.argv[3], "utf8").trim().split("\n").map(line => JSON.parse(line));
global.window = global;
for (const file of ["data", "catalogo", "datos_meta", "manifiesto_datos", "estado_publico", "eph_series", "core", "core2"]) {
  require(path.join(site, file + ".js"));
}
const native = global.ECO_NATIVO = require(path.join(site, "motor_nativo.js"));
const { crear } = require(path.join(site, "acceso_masivo.js"));
const api = crear(undefined, async url => new Response(fs.readFileSync(path.join(site, url.split("?")[0]))));
const bulk = new Map(JSON.parse(fs.readFileSync(path.join(site, "series-masivas/catalogo.json"))).map(row => [row.id, row]));
const macro = Object.entries(ECO_CAT.series);
const frequencies = { D: "R/P1D", M: "R/P1M", T: "R/P3M", A: "R/P1Y" };

function distribution(rows, field) {
  const counts = new Map();
  for (const row of rows) {
    const key = row[field] || "Sin clasificar";
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return Object.fromEntries([...counts].sort(([a], [b]) => a.localeCompare(b, "es")));
}

async function main() {
  const base = new Map(inventory.map(row => [row.id, row]));
  assert.equal(base.size, inventory.length, "Inventario con identificadores repetidos");
  const selectable = new Set(base.keys());
  const all = new Map(base);
  const macroRows = macro.map(([key, c]) => ({
    id: "original:" + key, clave_anterior: key, origen: "original",
    fuente: c.fuente, tema: c.categoria, frecuencia: frequencies[c.f],
  }));
  for (const row of macroRows) {
    if (!all.has(row.id)) all.set(row.id, row);
    const data = ECO_DATA[row.clave_anterior];
    if (["R/P1M", "R/P3M", "R/P1Y"].includes(row.frecuencia) && data?.v?.some(Number.isFinite)) {
      selectable.add(row.id);
    }
  }
  const alternate = {};
  for (const origin of ["api", "historia"]) {
    const found = await api.buscarUniversal("", { inventario: true, todos: true, origen: origin });
    alternate[origin] = found.items.length;
    for (const row of found.items) {
      const equivalent = row.id.replace(/^api:/, "").replace(/^historia:/, "original:");
      all.set(row.id, { ...all.get(equivalent), ...row });
      selectable.add(row.id);
    }
  }
  const bulkBlock = id => bulk.get(id.replace(/^api:/, ""))?.bloque || "zz";
  const eligible = [...selectable].sort((a, b) => bulkBlock(a).localeCompare(bulkBlock(b)));
  const rejected = new Map();
  let numeric = 0;
  for (const id of eligible) {
    try {
      const series = await api.serieUniversal(id);
      assert.ok(native.transformar(series, "niv").some(([, value]) => Number.isFinite(value)), "Sin niveles finitos");
      numeric++;
    } catch (error) {
      const counts = rejected.get(error.message) || { total: 0, ejemplos: [] };
      counts.total++;
      if (counts.ejemplos.length < 3) counts.ejemplos.push(id);
      rejected.set(error.message, counts);
    }
  }
  const closed = macro.filter(([, c]) => c.cuentas_nacionales?.estado === "Archivo histórico cerrado" ||
    c.vigencia === "discontinuada");
  const closedKeys = new Set(closed.map(([key]) => key));
  const automaticMacro = macro.filter(([key, c]) => !closedKeys.has(key) && c.fuente !== "manual" &&
    ECO_META.series[key]?.consultas?.some(query => /^https:\/\//.test(query.url)));
  const update = ECO_ESTADO.actualizacion_beta?.masivo;
  const automaticBulk = update?.catalogo_id === ECO_ESTADO.catalogo_ampliado.id
    ? [...bulk.values()].filter(row => update.catalogos_consultados.includes(row.catalogo)).length
    : null;
  const rows = [...all.values()];
  const summary = {
    datos: ECO_MANIF.id, release: ECO_ESTADO.release, publicacion: ECO_ESTADO.publicacion,
    identificadores_unicos: all.size, representaciones_catalogo_universal: base.size,
    origen_catalogo_universal: distribution(inventory, "origen"),
    catalogo_ampliado: bulk.size, originales_catalogo_macro: macro.length,
    variantes_cuentas_nacionales: macro.filter(([, c]) => c.cuentas_nacionales).length,
    variantes_por_canal: alternate, historicas_cerradas_explicitas: closed.map(([key]) => key),
    con_actualizacion_automatizada: { macro_con_consulta_registrada: automaticMacro.length, masivo_en_canales_del_workflow: automaticBulk },
    seleccionables_en_interfaz: selectable.size, utilizables_en_niveles: numeric,
    niveles_no_validos: Object.fromEntries(rejected),
    identificadores_por_fuente: distribution(rows, "fuente"),
    identificadores_por_familia: distribution(rows, "tema"),
    identificadores_por_frecuencia: distribution(rows, "frecuencia"),
  };
  console.log(JSON.stringify(summary, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
