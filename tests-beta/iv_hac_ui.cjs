/* Prueba aislada del selector y de la descarga en Chromium. El catálogo usa solo series sintéticas. */
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.IV_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.route("**/*", route => route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta charset="utf-8"><details id="masivoPanel"><input id="masivoQ"></details><div id="ecoTs"></div>'
    }));
    await page.goto("http://127.0.0.1/");
    for (const file of ["core.js", "core2.js", "estructura_datos.js", "motor_nativo.js", "acceso_masivo.js", "eph_series.js"])
      await page.addScriptTag({ path: file });
    await page.evaluate(() => { window.APP = { MQ: [] }; });
    await page.addScriptTag({ path: "masivo_ui.js" });
    await page.evaluate(() => {
      const series = ["Y", "Endógena", "Instrumento"].map((nombre, j) => ({
        meta: { id: String(j), titulo: nombre, frecuencia: "R/P3M", unidad: "prueba" },
        observaciones: Array.from({length: 36}, (_, i) => {
          const z = Math.sin(i), x = z + Math.cos(3*i);
          const d = new Date(Date.UTC(2010, 3*i, 1)).toISOString().slice(0, 10);
          return [d, i === 9 && j === 2 ? null : [1.2*x+Math.sin(.75*i), x, z][j]];
        })
      }));
      const api = APP.masivo.api;
      api.buscarUniversal = async () => ({ items: series.map(s => s.meta), total: 3, universo: 3, armonizadas: 0 });
      api.serieUniversal = async id => series[id];
    });
    const select = page.locator("#masivoMcoSe"), method = page.locator("#masivoMetodo");
    const input = page.locator("#masivoIvLags"), output = page.locator("#masivoMcoSalida");
    const run = page.getByRole("button", {name: "Estimar 2SLS nativo", exact: true});
    await select.selectOption("clasico");
    await method.selectOption("iv");
    assert.equal(await select.inputValue(), "hc1");
    // Playwright redirige isDisabled() de una opción al select. Comprobar
    // la opción nativa y el acceso por teclado sin desactivar todo el menú.
    const classical = select.locator('option[value="clasico"]');
    assert.equal(await select.isEnabled(), true);
    assert.deepEqual(await classical.evaluate(o=>[o.disabled, o.matches(":disabled")]), [true,true]);
    await select.press("End");
    assert.equal(await select.inputValue(), "hc1");
    assert.ok(await input.isHidden());
    await page.locator("#masivoUniversalPicker > summary").click();
    const results = page.locator("#masivoUniversalResultados");
    await results.getByRole("button", { name:"Usar como Y", exact:true }).first().click();
    for (const i of [1, 2]) {
      await results.getByRole("button", { name:"Añadir como X", exact:true }).nth(i).click();
      await page.getByLabel("Rol IV X"+i).selectOption(i === 1 ? "en" : "z");
    }
    await run.click();
    assert.match(await output.innerText(), /Wald de exclusión: HC1/);
    await select.selectOption("hac");
    assert.equal(await output.innerText(), "");
    await run.click();
    assert.match(await output.innerText(), /automático/);
    await input.fill("-1");
    assert.equal(await page.evaluate(() => APP.masivo.modelo.fit), null);
    await run.click();
    assert.match(await page.locator("#masivoMcoEstado").innerText(), /rezagos HAC/);
    await input.fill("3");
    await run.click();
    assert.match(await output.innerText(), /Wald de exclusión: HAC/);
    assert.match(await output.innerText(), /3 rezagos de calendario/);
    await output.getByText("Pares observados por rezago", {exact:true}).click();
    assert.match(await output.innerText(), /1 → 33/);
    const [download] = await Promise.all([
      page.waitForEvent("download"), output.getByRole("button", {name:"Exportar resultado JSON"}).click()
    ]);
    const d = JSON.parse(await fs.readFile(await download.path(), "utf8"));
    assert.deepEqual(d.resultado.covarianza.pares_por_rezago, [35, 33, 32, 31]);
    assert.equal(d.resultado.covarianza.automatico, false);
    assert.equal(d.diagnostico_muestra.huecos, 1);
    assert.ok(d.resultado.t.every(Number.isFinite));
    await method.selectOption("mco");
    assert.equal(await select.inputValue(), "clasico");
    assert.deepEqual(await classical.evaluate(o=>[o.disabled, o.matches(":disabled")]), [false,false]);
    assert.ok(await input.isHidden());
    assert.deepEqual(errors, []);
    console.log("2SLS en Chromium móvil · HC1, HAC automático y manual, huecos, Wald, validación y descarga JSON OK");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode=1; });
