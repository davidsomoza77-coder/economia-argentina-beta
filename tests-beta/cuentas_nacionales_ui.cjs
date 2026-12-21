/* Piloto DATA-003 sobre el candidato local. Ejecutar desde el directorio sitio. */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {chromium} = require("playwright");
const output = path.resolve(process.env.EVIDENCIA_VARIABLES || "../evidencia");
const base = "http://127.0.0.1:8799/";
const pid = "original:pibr_indec_1980_2005_trim";
const annual = "original:pibr_indec_1980_2005_anual";
const capital = "2.2_DGI_1993_T_19";
const eph = "44.2_ECTET_0_T_30";

async function run() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport:{width:1280,height:900},acceptDownloads:true});
  const page = await ctx.newPage(), failures = [];
  page.setDefaultTimeout(25000);
  page.on("pageerror", e => failures.push(e.message));
  page.on("console", m => { if(m.type()==="error") failures.push(m.text()); });
  page.on("requestfailed", r => { if(r.url().startsWith(base)) failures.push(r.url()+": "+r.failure().errorText); });
  page.on("response", r => { if(r.status()>=400&&r.url().startsWith(base)) failures.push(r.status()+" "+r.url()); });
  await ctx.route("**/*", route => {
    const url = new URL(route.request().url());
    if (!url.href.startsWith(base)) return route.abort();
    const file = path.resolve("."+ (url.pathname === "/" ? "/index.html" : url.pathname));
    if (!file.startsWith(process.cwd()+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile())
      return route.fulfill({status:404});
    return route.fulfill({path:file});
  });
  const $ = id => page.locator("#"+id);
  const button = name => page.getByRole("button",{name,exact:true});
  async function open() {
    if (page.url() !== "about:blank") await page.goto("about:blank");
    await page.goto(base+"#observatorio/cat",{waitUntil:"load"});
    await page.waitForFunction(() => window.APP?.masivo);
  }
  async function expand(id) {
    if (!await $(id).evaluate(x => x.open)) await $(id).locator(":scope > summary").click();
  }
  async function download(control) {
    const [file] = await Promise.all([page.waitForEvent("download"),control.click()]);
    return fs.readFileSync(await file.path(),"utf8").replace(/^\uFEFF/,"");
  }
  async function find(id) {
    await $("freqBuscar").fill(id);
    await $("freqResultados").getByRole("button").filter({hasText:id}).first().click();
  }
  async function fit(name) {
    await $("freqModelo").click();
    await $("masivoMcoSe").selectOption("hac");
    await button("Estimar MCO nativo").click();
    const data = JSON.parse(await download(button("Exportar resultado JSON")));
    const csv = await download(button("Exportar muestra CSV"));
    fs.writeFileSync(path.join(output,name+".json"),JSON.stringify(data,null,2));
    fs.writeFileSync(path.join(output,name+".csv"),csv);
    assert.match(data.resultado.tipo,/HAC/);
    return data;
  }
  try {
    await open();
    await $("gq").fill("PIB real histórico");
    await $("gqRes").getByRole("option").filter({hasText:"trimestral anualizado"}).click();
    await $("masivoFicha").getByRole("link",{name:"Descargar cuadro oficial del INDEC"}).waitFor();
    assert.match(await $("masivoFicha").innerText(),/Empalme oficial INDEC.*1986 y 1993/);
    assert.equal(await page.evaluate(() => APP.CH.masivoNativoCanvas.data.labels.length),104);
    await $("masivoNativoTr").selectOption("vi");
    assert.equal(await page.evaluate(() => APP.CH.masivoNativoCanvas.data.datasets[0].data.filter(Number.isFinite).length),100);
    await $("masivoNativoCanvas").screenshot({path:path.join(output,"pib-historico.png")});
    const csv = await download(button("CSV histórico completo"));
    assert.match(csv,/"1980-01-01"/);
    assert.match(csv,/"2005-10-01"/);
    await $("masivoFicha").getByRole("button",{name:"Comparar esta serie",exact:true}).click();
    const row = $("freqSeries").getByRole("group",{name:"Serie Y",exact:true});
    await $("freqTr0").selectOption("vi");
    await row.getByRole("button",{name:"Guardar con esta regla",exact:true}).click();
    await row.getByRole("textbox",{name:"Nombre de la copia"}).fill("PIB histórico real DATA-003");
    await row.getByRole("button",{name:"Guardar en mis variables",exact:true}).click();
    await row.getByRole("status").filter({hasText:"Guardada"}).waitFor();
    await expand("varPanel");
    for (const [kind,name] of [["itcrm","ITCRM DATA-003"],["dummy","Dummy DATA-003"]]) {
      await $("varTipo").selectOption(kind);
      if (kind==="dummy") {
        await $("varInicio").fill("1993T1");
        await $("varFin").fill("2005T4");
        await $("varEvento").fill("2002T1");
      } else await $("varTr").selectOption("vi");
      await $("varEvento").blur();
      await $("varNombre").fill(name);
      await $("varGuardar").click();
      await $("varLista").getByText(name,{exact:true}).waitFor();
    }
    await $("freqReset").click();
    for (const query of ["PIB histórico real DATA-003",capital,"ITCRM DATA-003","Dummy DATA-003"]) {
      await $("freqBuscar").fill(query);
      await $("freqResultados").getByRole("button").filter({hasText:query}).first().click();
    }
    await $("freqTr1").selectOption("vi");
    await $("freqDesde").fill("1998-01-01");
    await $("freqHasta").fill("2005-10-01");
    await $("freqSalida").waitFor();
    const comparison = JSON.parse(await download($("freqJson")));
    assert.equal(comparison.series[0].cuentas_nacionales.base,1993);
    assert.equal(comparison.series[0].registro.id_origen,pid);
    assert.deepEqual(comparison.series.map(s=>s.transformacion),["vi","vi","vi","niv"]);
    const main = await fit("data003-principal");
    assert.deepEqual(main.fechas,comparison.comunes);
    assert.equal(main.fechas.length,32);
    await $("varProyectoNombre").fill("Piloto DATA-003");
    await button("Guardar proyecto MCO").click();
    await $("varProyectoEstado").filter({hasText:"Proyecto guardado"}).waitFor();
    await $("masivoMcoSalida").screenshot({path:path.join(output,"data003-mco.png")});
    await open();
    await expand("freqPanel");
    await expand("varPanel");
    await button("Reabrir proyecto").click();
    const replay = JSON.parse(await download(button("Exportar resultado JSON")));
    assert.deepEqual(replay.muestra,main.muestra);
    assert.deepEqual(replay.variables,main.variables);
    assert.deepEqual(replay.resultado,main.resultado);

    await open();
    await expand("freqPanel");
    await find(pid);
    await find(eph);
    await $("freqTr0").selectOption("vi");
    await $("freqDesde").fill("2003-07-01");
    await $("freqHasta").fill("2005-10-01");
    const micro = await fit("data003-eph");
    assert.equal(micro.fechas.length,10);
    assert.deepEqual([micro.fechas[0],micro.fechas.at(-1)],["2003-07-01","2005-10-01"]);

    await open();
    await $("gq").fill("PIB real histórico");
    await $("gqRes").getByRole("option").filter({hasText:"(anual)"}).click();
    await $("masivoFicha").getByRole("link",{name:"Consultar metodología del empalme del INDEC"}).waitFor();
    await $("masivoNativoTr").selectOption("vp");
    assert.deepEqual(await page.evaluate(()=>[
      APP.CH.masivoNativoCanvas.data.labels.length,
      APP.CH.masivoNativoCanvas.data.datasets[0].data.filter(Number.isFinite).length
    ]),[26,25]);
    const checks = await page.evaluate(async ({pid,annual,eph})=>{
      const api=APP.masivo.api, N=ECO_NATIVO;
      const [q,a,x]=await Promise.all([pid,annual,eph].map(id=>api.serieUniversal(id)));
      const series=z=>({serie:z});
      const rejected=fn=>{try{fn();return "";}catch(e){return e.message;}};
      const log={...a,observaciones:a.observaciones.map(([d,v],i)=>[d,i===0?0:i===1?-1:v])};
      const missing={...q,observaciones:q.observaciones.filter(([d])=>d!=="2004-01-01")};
      return {
        frequencies:rejected(()=>N.muestra([series(q),series(a)])),
        yearly:rejected(()=>N.convertir(a,"R/P3M","reparto_uniforme")),
        sum:rejected(()=>N.convertir(q,"R/P1Y","suma")),
        log:N.transformar(log,"log").slice(0,2),
        noOverlap:rejected(()=>N.estimar(ECO,[q,x],[],{desde:"1980-01-01",hasta:"1990-01-01"})),
        small:rejected(()=>N.estimar(ECO,[q,x],[],{desde:"2003-07-01",hasta:"2004-01-01"})),
        unidentified:rejected(()=>N.estimar(ECO,[q,x,x],[],{desde:"2003-07-01"})),
        gap:rejected(()=>N.muestra([series(missing),series(x)],{desde:"2003-07-01",continua:true}))
      };
    },{pid,annual,eph});
    assert.match(checks.frequencies,/Frecuencias distintas/);
    assert.match(checks.yearly,/regla económica/);
    assert.match(checks.sum,/regla económica/);
    assert.ok(checks.log.length===2&&checks.log.every(([,v])=>v===null));
    assert.match(checks.noOverlap,/observaciones|muestra|período/i);
    assert.match(checks.small,/observaciones|muestra/i);
    assert.match(checks.unidentified,/duplicada|constante/);
    assert.match(checks.gap,/huecos/);
    fs.writeFileSync(path.join(output,"data003-controles.json"),JSON.stringify(checks,null,2));
    assert.deepEqual(failures.filter(x=>!x.includes("net::ERR_FAILED")),[]);
    console.log("DATA003_CHROMIUM_OK",main.fechas.length,micro.fechas.length,checks);
  } catch (error) {
    await page.screenshot({path:path.join(output,"data003-error.png")}).catch(()=>{});
    console.error("Incidencias Chromium",failures);
    for(const id of ["varEstado","freqBusquedaEstado","freqEstado","masivoMcoEstado","varProyectoEstado"])
      console.error(id,await $(id).textContent({timeout:500}).catch(()=>"sin panel"));
    throw error;
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
