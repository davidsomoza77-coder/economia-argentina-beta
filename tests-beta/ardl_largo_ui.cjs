/* Sobre el candidato íntegro y dos series reales de la EPH. */
"use strict";
const {chromium}=require("playwright");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const origin="http://127.0.0.1:8866",root=process.cwd();
(async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});
  await page.route("**/*",route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin)return route.abort();
   const file=path.resolve(root,"."+(url.pathname==="/"?"/index.html":url.pathname));
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
   return route.fulfill({path:file});
  });
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(origin+"/#econometria/ts");
  await page.waitForFunction(()=>window.APP?.masivo);
  await page.evaluate(()=>APP.irEconometria("ts"));
  const card=page.locator("#masivoMco"),by=id=>card.locator("#"+id);
  const button=name=>card.getByRole("button",{name,exact:true});
  await by("masivoMetodo").selectOption("ardl");
  await card.locator("#masivoEphPicker > summary").click();
  await by("masivoEphIndicador").selectOption("act");
  await button("Usar EPH como Y").click();
  await by("masivoEphIndicador").selectOption("des");
  await button("Añadir EPH como X").click();
  const run=button("Estimar ARDL nativo"),box=by("masivoArdlLargo");
  await by("masivoOrdenP").fill("1");
  await by("masivoOrdenQ").fill("1");
  await run.click();
  await box.waitFor({state:"visible"});
  const fit=await page.evaluate(()=>APP.masivo.modelo.fit);
  assert.equal(fit.metodo,"ARDL");
  const {b,largo_plazo:d}=fit.resultado;
  assert.equal(d.estado,"calculado");
  assert.equal(d.multiplicadores[0].id,"eph:des:total");
  assert.equal(d.multiplicadores[0].valor,(b[2]+b[3])/(1-b[1]));
  assert.match(await box.innerText(),/Schur/);
  assert.match(await box.innerText(),/Sin inferencia/);
  const [download]=await Promise.all([page.waitForEvent("download"),button("Exportar resultado JSON").click()]);
  const exported=JSON.parse(fs.readFileSync(await download.path(),"utf8"));
  assert.deepEqual(exported.resultado.largo_plazo,d);
  await by("masivoOrdenQ").fill("0");
  await by("masivoOrdenQ").blur();
  assert.equal(await box.count(),0);
  await run.click();
  const changed=await page.evaluate(()=>APP.masivo.modelo.fit);
  assert.equal(changed.orden.q,0);
  const b0=changed.resultado.b;
  assert.equal(changed.resultado.largo_plazo.multiplicadores[0].valor,b0[2]/(1-b0[1]));
  assert.deepEqual(errors,[]);
  console.log("ARDL móvil · multiplicador condicional, EPH, q=0 y q=1, invalidación y descarga OK");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
