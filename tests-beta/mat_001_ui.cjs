/* Recorridos MAT-001 sobre un candidato local con datos reales. */
"use strict";
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium, firefox, webkit } = require("playwright");

const site = path.resolve(process.env.MAT_SITE || ".");
const evidence = path.resolve(process.env.MAT_EVIDENCE || "evidencia-mat-001");
const python = process.env.MAT_PYTHON || "python";
const engine = process.argv[2] || "chromium";
const mime = { ".html": "text/html; charset=utf-8", ".js": "application/javascript", ".json": "application/json", ".woff2": "font/woff2" };

const server = createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = path.resolve(site, "." + (pathname === "/" ? "/index.html" : pathname));
  if (!file.startsWith(site + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader("Content-Type", mime[path.extname(file)] || "application/octet-stream");
  fs.createReadStream(file).pipe(res);
});

const close = (a, b, atol = 1e-10, rtol = 1e-8) => {
  assert.ok(Math.abs(a-b) <= atol + rtol*Math.abs(b), a + " frente a " + b);
};

async function run() {
  fs.mkdirSync(evidence, { recursive: true });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await { chromium, firefox, webkit }[engine].launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const errors = [], network = [], aborted = [], responseErrors = [], report = {};
  let csvActive = false;
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") network.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) responseErrors.push({ path: new URL(r.url()).pathname, status: r.status() }); });
  await page.route("**/*", r => {
    const req = r.request(), local = req.url().startsWith(origin + "/");
    if (csvActive && (!local || req.method() !== "GET")) errors.push("Solicitud inesperada con CSV: " + req.url());
    if (local && req.method() === "GET") return r.continue();
    aborted.push(new URL(req.url()).origin);
    return r.abort();
  });
  page.on("dialog", dialog => dialog.accept());
  page.setDefaultTimeout(15000);

  const $ = id => page.locator("#" + id);
  const diag = () => $("tsTabBtn_diag").click();
  const image = async (id, name) => {
    if (engine === "chromium") await $(id).screenshot({ path: path.join(evidence, name + ".png") });
  };
  const snapshot = () => page.evaluate(() => APP.tsResultado);
  const captured = id => page.evaluate(async id => {
    const result = await ECO.comunActual(id);
    if (!result || result.error) throw Error(result?.error || "sin captura " + id);
    return result.resultado;
  }, id);
  const download = async target => {
    const button = typeof target === "string" ? $(target) : target;
    const [d] = await Promise.all([page.waitForEvent("download"), button.click()]);
    return fs.readFileSync(await d.path(), "utf8");
  };
  function reproduce(code) {
    const out = execFileSync(python, ["-"], { input: code, encoding: "utf8" });
    assert.match(out, /RESULTADO: replica/);
    const records = out.split("\n").find(s => s.startsWith("DIAGNOSTICOS="));
    return JSON.parse(records.slice("DIAGNOSTICOS=".length));
  }

  try {
    // Series macroeconómicas mensuales y HC3.
    await page.goto(origin + "/#econometria/mco");
    await $("tsSe").waitFor({ state: "visible" });
    await $("tsPreset").selectOption("pt");
    await $("tsSe").selectOption("hc1");
    const hc1 = await snapshot();
    await $("tsSe").selectOption("hc3");
    const hc3 = await snapshot();
    assert.equal(hc3.frecuencia, "M");
    assert.equal(hc3.estimador, "hc3");
    assert.deepEqual(hc3.muestra, hc1.muestra);
    assert.deepEqual(hc3.coeficientes.map(c => c.b), hc1.coeficientes.map(c => c.b));
    assert.notDeepEqual(hc3.covarianza, hc1.covarianza);
    await diag();
    await $("tsLineal").getByRole("heading", { name: "Breusch–Godfrey" }).waitFor();
    assert.equal(hc3.diagnosticos.vif.rows.length, hc3.coeficientes.length - 1);
    assert.equal(hc3.diagnosticos.influence.rows.length, hc3.n);
    assert.equal(hc3.diagnosticos.bg.df, 1);
    await image("tsPanel_diag", "01-series-mensuales");
    await $("tsTabBtn_repro").click();
    const json = JSON.parse(await download("tsResumenJson"));
    assert.deepEqual(json.diagnosticos, hc3.diagnosticos);
    assert.deepEqual(json.covarianza, hc3.covarianza);
    const pyHc3 = reproduce(await download("tsScript"));
    close(pyHc3.bg.LM, hc3.diagnosticos.bg.LM, 1e-8, 1e-7);
    close(pyHc3.influence.at(-1).cook, hc3.diagnosticos.influence.rows.at(-1).cook, 1e-9, 1e-7);
    report.mensual = { n: hc3.n, nAux: pyHc3.bg.nAux, se: ["hc1", "hc3"], release: hc3.release, datos: hc3.datos };

    // Indicador real derivado de EPH e inflación mensual agregada. Usar el puente público de ambas vistas.
    await page.goto(origin + "/#microdatos/ev");
    await $("ephPuenteSerie").waitFor({ state: "visible" });
    const ephName = await $("ephPuenteSerie").evaluate(s => s.selectedOptions[0].textContent);
    await $("ephPuenteEco").click();
    await page.waitForFunction(() => APP.tsResultado?.frecuencia === "T");
    await $("tsBgOrder").fill("4");
    await $("tsBgOrder").press("Tab");
    await page.waitForFunction(() => APP.tsResultado?.diagnosticos.bg.order === 4);
    const trimestral = await snapshot(), bt = trimestral.diagnosticos.bg;
    assert.equal(trimestral.frecuencia, "T");
    assert.equal(bt.df, 4);
    assert.equal(bt.step, 3);
    assert.ok(trimestral.muestra.every(p => p % 3 === 2));
    const realMeta = await page.evaluate(() => {
      const series = APP.SR.S[APP.tsResultado.dependiente];
      return { id: APP.tsResultado.dependiente, fuente: series.src?.fuente || series.nota, unidad: series.u, f: series.f };
    });
    assert.ok(realMeta.id.startsWith("eph") || ephName.includes("EPH"), JSON.stringify(realMeta));
    assert.equal(realMeta.f, "T");
    assert.ok(realMeta.unidad);
    assert.ok(realMeta.fuente);
    const time = new Set(trimestral.muestra);
    assert.deepEqual(bt.periods, trimestral.muestra.filter(p => [1, 2, 3, 4].every(j => time.has(p-j*3))));
    await diag();
    await image("tsPanel_diag", "02-eph-y-macro-trimestral");
    await $("tsTabBtn_repro").click();
    const pyT = reproduce(await download("tsScript"));
    assert.deepEqual(pyT.bg.periods, bt.periods);
    close(pyT.bg.LM, bt.LM, 1e-8, 1e-7);
    report.trimestral = { ...realMeta, n: trimestral.n, nAux: bt.nAux, orden: bt.order, regresores: trimestral.regresores };

    // Estado inválido y MCP en series.
    await $("tsBgOrder").fill("99999");
    await $("tsBgOrder").press("Tab");
    await diag();
    assert.match(await $("tsLineal").innerText(), /Elegí un orden entero/);
    await $("tsSe").selectOption("mcpf");
    assert.equal(await $("tsBgOrder").isVisible(), false);
    assert.equal(await $("tsLineal").getByRole("heading", { name: "Breusch–Godfrey" }).count(), 0);
    assert.equal(await $("tsLinealResiduos").count(), 0);
    await $("tsTabBtn_repro").click();
    const originalFrom = await $("tsFrom").inputValue();
    assert.ok(originalFrom, "El inicio seleccionado por el puente EPH debe estar disponible");
    await $("tsFrom").selectOption(await $("tsTo").inputValue());
    assert.match(await $("tsMsg").innerText(), /Muy pocas observaciones/);
    assert.equal(await $("tsResumenJson").isEnabled(), false);
    assert.equal(await $("tsScript").isEnabled(), false);
    assert.equal(await snapshot(), null);
    await $("tsFrom").selectOption(originalFrom);

    // CSV privado. Líneas físicas con faltantes, blanco, registro multilínea y fila descartada.
    await page.goto(origin + "/#econometria/csv");
    await $("cvF").waitFor({ state: "visible" });
    csvActive = true;
    const rows = ["y,x,z,x2,exacta,nota", '1,0,0,0,3,"primera\nnota"', "",
      "9,,1,,5,faltante", "3,2,1,4,7,a", "7,3,0,6,9,x,extra"];
    for (let i = 3; i < 27; i++) {
      const observed = i === 23 ? 240 : 1 + 2*i + (i % 4);
      rows.push([observed, i, i%4, 2*i, 3+2*i, "fila"].join(","));
    }
    await $("cvF").setInputFiles({ name: "mat-001-local.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
    const x = page.locator('#cvX input[value="x"]'), z = page.locator('#cvX input[value="z"]');
    await x.check();
    await z.check();
    await $("cvSe").selectOption("hc2");
    const csv2 = await captured("ecoCsv");
    const py2 = reproduce(await download("cvTabRepro"));
    await $("cvSe").selectOption("hc3");
    const csv3 = await captured("ecoCsv");
    const py3 = reproduce(await download("cvTabRepro"));
    assert.equal(csv2.especificacion.covarianza, "hc2");
    assert.equal(csv3.especificacion.covarianza, "hc3");
    assert.equal(csv3.privado, true);
    assert.equal(csv3.diagnosticos.influence.rows, undefined);
    const exportedCsv = JSON.parse(await download(page.getByRole("button", { name: "JSON común", exact: true }))).comun;
    assert.equal(exportedCsv.privado, true);
    assert.deepEqual(exportedCsv.diagnosticos, csv3.diagnosticos);
    assert.equal(exportedCsv.diagnosticos.influence.rows, undefined);
    assert.notDeepEqual(csv2.diagnosticos.covarianza, csv3.diagnosticos.covarianza);
    assert.deepEqual(py2.influence, py3.influence);
    assert.deepEqual(py3.influence.map(r => r.id), [2, 6, ...Array.from({length: 24}, (_, i) => i + 8)]);
    assert.equal(await $("cvLinealCook").isVisible(), true);
    await $("cvLineal").getByRole("button", { name: "Siguiente" }).click();
    assert.match(await $("cvLineal").locator("[data-count]").innerText(), /21–26/);
    await $("cvLineal").locator("[data-influence-sort]").selectOption("leverage");
    assert.match(await $("cvLineal").locator("[data-count]").innerText(), /1–20/);
    await image("cvLineal", "03-datos-propios-sinteticos");
    report.csv = { sintético: true, n: csv3.muestra.n, primeraLinea: py3.influence[0].id, ultimaLinea: py3.influence.at(-1).id };

    const x2 = page.locator('#cvX input[value="x2"]');
    await x2.check();
    assert.match(await $("cvMsg").innerText(), /colineales/);
    assert.match(await $("cvLineal").innerText(), /Colinealidad perfecta o numérica/);
    assert.equal(await $("cvTab").locator("tbody tr").count(), 0);
    assert.equal(await $("cvTabRepro").count(), 0);
    assert.equal(await page.evaluate(() => ECO.comunActual("ecoCsv")), null);
    await image("cvLineal", "05-colinealidad-sintetica");
    await x2.uncheck();
    await $("cvY").selectOption("exacta");
    assert.match(await $("cvLineal").innerText(), /Ajuste perfecto/);
    csvActive = false;

    // Microdatos EPH reales. VIF ponderado y opciones anteriores de inferencia.
    await page.goto(origin + "/#microdatos/tr");
    await $("mdW").selectOption("pondera");
    await $("mdMinLineal").getByRole("heading", { name: "VIF ponderado" }).waitFor();
    const mincer = await captured("mdTr");
    assert.ok(mincer.muestra.n > 100);
    assert.match(await $("mdMinLineal").innerText(), /diseño complejo/);
    assert.equal(await $("mdMinLineal").getByRole("heading", { name: "Breusch–Godfrey" }).count(), 0);
    assert.equal(await $("mdMinLineal").locator("canvas").count(), 0);
    assert.deepEqual(await $("mdSe").locator("option").evaluateAll(options => options.map(o => o.value)), ["hc1", "cl"]);
    await $("mdSe").selectOption("cl");
    const clustered = await captured("mdTr");
    assert.equal(clustered.especificacion.ponderador, "PONDERA");
    assert.equal(clustered.especificacion.covarianza, "cluster");
    assert.deepEqual(clustered.diagnosticos.vif, mincer.diagnosticos.vif);
    const downloadedMincer = JSON.parse(await download(page.getByRole("button", { name: "JSON común", exact: true }))).comun;
    assert.deepEqual(downloadedMincer.diagnosticos, clustered.diagnosticos);
    const pyMincer = reproduce(await download("mdMinRepro"));
    pyMincer.vif.forEach((r, i) => close(r.vif, clustered.diagnosticos.vif.rows[i].vif, 1e-9, 1e-7));
    await image("mdMinLineal", "04-mincer-ponderado");
    report.mincer = { trimestre: clustered.especificacion.trimestre, ponderador: "PONDERA", n: clustered.muestra.n, gl: clustered.diagnosticos.gl };
    assert.deepEqual(errors, []);
    const ownErrors = responseErrors.filter(r => r.path !== "/favicon.ico");
    assert.deepEqual(ownErrors, []);
    console.log(JSON.stringify(report, null, 2));
  } catch (err) {
    await page.screenshot({ path: path.join(evidence, engine + "-fallo.png") }).catch(() => {});
    throw err;
  } finally {
    fs.writeFileSync(path.join(evidence, engine + ".json"), JSON.stringify({ report, errors, consoleErrors: network, blockedOrigins: [...new Set(aborted)], responseErrors }, null, 2));
    await browser.close();
  }
}

run().catch(err => {
  console.error(err);
  process.exitCode = 1;
}).finally(() => server.close());
