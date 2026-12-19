"use strict";
const engine=process.argv[2]||"chromium",pw=require("playwright");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=process.cwd(),origin="http://127.0.0.1:8812";
(async()=>{
 const browser=await pw[engine].launch();
 try{
  const width=engine==="firefox"?1280:390;
  const page=await browser.newPage({viewport:{width,height:850},acceptDownloads:true});
  page.setDefaultTimeout(22000);
  const errors=[],requests=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   requests.push(u.pathname);
   const f=path.resolve(root,"."+(u.pathname==="/"?"/index.html":u.pathname));
   if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});
   return r.fulfill({path:f});
  });
  const report=JSON.parse(fs.readFileSync("armonizacion.json","utf8")),s=report.vigencia.resumen;
  const $=id=>page.locator("#"+id);
  const rows=page.locator("#vigLista article");
  const ready=()=>page.waitForFunction(()=>document.querySelector("#vigLista article")&&!document.querySelector("#vigJson").disabled);
  const save=async id=>{
   const [download]=await Promise.all([page.waitForEvent("download"),$(id).click()]);
   return fs.readFileSync(await download.path(),"utf8");
  };
  await page.goto(origin+"/#observatorio/cat");
  await page.waitForFunction(()=>window.APP?.masivo);
  assert.equal(requests.filter(u=>u.endsWith("armonizacion.json")).length,0);
  await page.locator("#vigPanel > summary").click();await ready();
  assert.equal(await rows.count(),8);
  const check=async()=>{
   const box=await $("vigPanel").evaluate(p=>[p.clientWidth,p.scrollWidth,p.getBoundingClientRect().right]);
   assert.ok(box[0]>240&&box[1]<=box[0]+1&&box[2]<=width+1,JSON.stringify(box));
  };
  await check();
  if(process.env.RUNNER_TEMP){
   const target=path.join(process.env.RUNNER_TEMP,"evidencia-beta");
   if(fs.existsSync(target)){
    await page.locator("#vigPanel").evaluate(p=>p.scrollIntoView({block:"start"}));
    await page.screenshot({path:path.join(target,"vigencia-"+engine+".png")});
   }
  }
  await page.locator("#vigPag button").last().click();
  await page.waitForFunction(()=>document.querySelector("#vigEstado").textContent.includes("página 2 de"));
  await page.locator('#vigResumen [data-opcion="alternativa"]').click();await ready();
  const data=JSON.parse(await save("vigJson"));
  assert.equal(data.total,s.original_mas_larga+s.masiva_mas_larga);
  assert.equal(data.total,data.items.length);
  assert.equal(data.original,report.original);assert.ok(data.items.every(m=>m.vigencia.par.fin>m.fin));
  assert.equal(data.sha256,await page.evaluate(()=>ECO_ESTADO.armonizacion.sha256));
  const pair=report.detalle.find(p=>p.clave==="ipc");
  if(pair&&report.vigencia.series[pair.id]?.par?.fin>pair.estadisticas.fin_masivo){
   await $("vigTexto").fill(pair.id);
   await page.waitForFunction(()=>document.querySelectorAll("#vigLista article").length===1&&document.querySelector("#vigLista article").textContent.includes("original:ipc"));
   await rows.first().locator("summary").click();await check();
   assert.ok((await save("vigCsv")).includes("original:ipc"));
   await rows.first().getByRole("button",{name:/Comparar versión hasta/}).click();
   await page.waitForFunction(()=>document.querySelector("#freqSeries").textContent.includes("original:ipc"));
   await $("freqReset").click();
  }
  await $("vigTexto").fill("zzz-inexistente-001");
  await page.waitForFunction(()=>document.querySelector("#vigEstado").textContent.includes("Sin coincidencias"));
  assert.ok(await $("vigCsv").isDisabled());
  await $("vigReset").click();await ready();
  const stats=s.conciliacion;
  if(stats?.csv){
   await $("vigCruce").locator("summary").click();await check();
   for(const [key,n] of [["fob",stats.fob],["suspendidas",stats.suspendidas],["csv_historia",stats.resultados.historia]]){
    if(!n)continue;
    await page.locator('#vigAtajos [data-opcion="'+key+'"]').click();await ready();
    await rows.first().locator("summary").click();await check();
    const doc=JSON.parse(await save("vigJson"));
    assert.equal(doc.total,n);
    assert.equal(doc.items.length,n);
    if(key==="fob"){
     assert.ok(doc.items.every(x=>x.vigencia.ica&&x.vigencia.csv));
     assert.ok((await save("vigCsv")).includes("metodo_fob"));
     assert.ok((await rows.first().innerText()).includes("Exportaciones FOB"));
    }else if(key==="suspendidas"){
     assert.ok(doc.items.every(x=>x.vigencia.api.suspendida&&!x.vigencia.api.nuevos));
     assert.equal(await rows.getByRole("button",{name:"Comparar con ampliación"}).count(),0);
     assert.ok((await rows.first().innerText()).includes("Se suspendió la ampliación"));
    }else assert.ok(doc.items.every(x=>x.vigencia.csv.comunes>0));
   }
   await $("vigReset").click();await ready();
  }
  if(s.ampliables){
   await page.locator('#vigResumen [data-opcion="nuevos"]').click();await ready();
   const list=JSON.parse(await save("vigJson"));
   assert.equal(list.total,s.ampliables);
   const entry=list.items[0];
   await rows.first().getByRole("button",{name:"Comparar con ampliación",exact:true}).click();
   await page.waitForFunction(key=>document.querySelector("#freqSeries").textContent.includes("api:"+key),entry.id);
   await $("freqBuscar").fill(entry.id);
   await page.locator("#freqResultados button").first().click();
   await page.waitForFunction(()=>document.querySelector("#freqBusquedaEstado").textContent.includes("ya figura"));
   await $("freqReset").click();
   await $("freqApi").check();
   await page.locator("#freqResultados button").first().waitFor();
   assert.ok((await $("freqResultados").innerText()).includes("api:"));
   await $("freqBuscar").press("Escape");
   await page.evaluate(()=>APP.irEconometria("ts"));
   await page.locator("#masivoUniversalPicker>summary").click();
   await $("masivoOrigen").selectOption("api");
   const selected=page.locator('#masivoUniversalResultados [role="group"][aria-label*=" · api:"]').first();
   await selected.getByRole("button",{name:"Usar como Y",exact:true}).click();
   await page.waitForFunction(()=>APP.masivo.modelo.y?.s.meta.id.startsWith("api:"));
   const y=await page.evaluate(()=>APP.masivo.modelo.y.s.meta);
   assert.ok(y.armonizacion.observaciones>0&&y.vintage.length===64);
   await $("masivoOrigen").selectOption("masiva");
   await $("masivoUniversalQ").fill(y.id.slice(4));
   await page.locator('#masivoUniversalResultados [role="group"]').filter({hasText:y.id.slice(4)}).filter({hasText:"masiva ·"}).first().getByRole("button",{name:"Añadir como X"}).click();
   await page.waitForFunction(()=>document.querySelector("#masivoUniversalEstado").textContent.includes("ya está seleccionada"));
  }
  await page.evaluate(()=>location.hash="#ayuda");
  await $("irVigencia").waitFor();
  assert.ok((await $("estadoVigenciaIntegrada").innerText()).includes(String(s.total).replace(/\B(?=(\d{3})+(?!\d))/g,".")));
  await $("irVigencia").click();
  await page.waitForFunction(()=>location.hash==="#observatorio/cat" && document.activeElement.id==="vigTexto" && document.getElementById("vigPanel").open);
  assert.equal(requests.filter(u=>u.endsWith("armonizacion.json")).length,1);
  assert.deepEqual(errors,[]);
  console.log("VIGENCIA_UI",JSON.stringify({engine,width,total:s.total,pares:data.total,ampliables:s.ampliables}));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
