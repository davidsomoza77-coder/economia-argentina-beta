/* Recorrido con el paquete aislado o, después del despliegue, en Pages. */
"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),pw=require("playwright");
const engine=process.argv[2]||"chromium",publico=process.argv[3]==="publicado";
const folder=path.resolve(process.env.EVIDENCIA_VARIABLES||"../evidencia");
const ref=JSON.parse(fs.readFileSync(path.join(folder,"referencia.json")));
const site=process.cwd(),base=publico?"https://davidsomoza77-coder.github.io/economia-argentina-beta/":"http://127.0.0.1:8799/";
const tag="variables-"+(publico?"publicado":engine);
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<=1e-9,JSON.stringify([x,y]));
(async()=>{
 const browser=await pw[engine].launch();
 const ctx=await browser.newContext({viewport:{width:engine==="webkit"?390:1280,height:850},acceptDownloads:true});
 const page=await ctx.newPage(),errors=[];
 page.setDefaultTimeout(publico?120000:40000);
 page.on("pageerror",e=>errors.push(e.message));
 page.on("dialog",d=>d.accept());
 await ctx.route("**/*",r=>{
  const u=new URL(r.request().url());
  if(!u.href.startsWith(base))return r.abort();
  if(publico)return r.continue();
  const f=path.resolve(site,"."+(u.pathname==="/"?"/index.html":u.pathname));
  if(!f.startsWith(site+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});
  return r.fulfill({path:f});
 });
 const $=k=>page.locator("#"+k),btn=name=>page.getByRole("button",{name,exact:true});
 async function abrir(){
  if(page.url()!=="about:blank")await page.goto("about:blank");
  await page.goto(base+"#observatorio/cat",{waitUntil:"load"});
  await page.waitForFunction(()=>window.APP?.masivo);
  assert.equal(await page.evaluate(()=>ECO_MANIF.id),ref.datos);
  for(const k of ["freqPanel","varPanel"])if(!await $(k).evaluate(d=>d.open))await $(k).locator(":scope > summary").click();
 }
 const descargar=async b=>{
  const [d]=await Promise.all([page.waitForEvent("download"),b.click()]);
  return fs.readFileSync(await d.path(),"utf8").replace(/^\uFEFF/,"");
 };
 async function verificar(){
  await $("varProyectoNombre").waitFor();
  const fit=JSON.parse(await descargar(btn("Exportar resultado JSON")));
  assert.deepEqual(fit.fechas,Object.keys(ref.rows));
  assert.deepEqual(fit.variables.map(v=>v.transformacion),["vi","vi","niv"]);
  fit.resultado.b.forEach((b,i)=>near(b,ref.b[i]));
  fit.muestra.filas.forEach((r,i)=>r.forEach((x,j)=>near(x,ref.rows[fit.fechas[i]][j])));
  const m=fit.muestra.detalle,[y,x,d]=m.series;
  assert.equal(fit.muestra.filas.length,fit.fechas.length);
  assert.deepEqual([y.unidad,x.unidad,d.unidad],["%","%","0/1"]);
  assert.equal(x.vintage,ref.edicion);assert.equal(x.regla,"media");
  assert.equal(x.registro.id_origen,"116.3_TCRMA_0_M_36");
  assert.ok(x.procedencia.some(r=>r[2].startsWith("datosgob:"))&&x.procedencia.some(r=>r[2].startsWith("bcraxlsx:")));
  assert.ok(y.procedencia.every(r=>r[2].startsWith("EPH:INDEC:")));
  assert.equal(d.conteo.unos,1);assert.equal(d.conteo.ceros,fit.fechas.length-1);
  for(const [date,name] of [["2019-07-01","Gran Resistencia"],["2020-07-01","Ushuaia"]]){
   const i=m.fechas.indexOf(date);
   assert.ok(y.referencias[i].avisos.some(t=>t.includes(name)));
   assert.ok(y.referencias[i+4].avisos.some(t=>t.includes("Base")&&t.includes(name)));
  }
  return fit;
 }
 try{
  await abrir();
  const nombres=["Empleo asalariado EPH","Índice multilateral","Pulso 2020T2"];
  for(const [i,tipo] of ["laboral","itcrm","dummy"].entries()){
   await $("varTipo").selectOption(tipo);await $("varNombre").fill(nombres[i]);await $("varGuardar").click();
   await page.waitForFunction(()=>!document.querySelector("#varGuardar").disabled);
   await page.locator("#varLista b").filter({hasText:nombres[i]}).waitFor();
  }
  await abrir();
  for(const [i,n] of nombres.entries()){
   await $("freqBuscar").fill(n);
   await page.locator("#freqResultados button").filter({hasText:n}).first().click();
   await page.waitForFunction(n=>document.querySelector("#freqSeries").textContent.includes(n),n);
  }
  await $("freqSalida").waitFor();
  const data=JSON.parse(await descargar($("freqJson")));
  assert.deepEqual(data.comunes,Object.keys(ref.rows));
  assert.deepEqual(await page.evaluate(()=>APP.CH.freqGrafico.data.datasets.map(s=>s.data)),data.series.map(s=>s.valores));
  assert.ok(await $("freqPanel").evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  assert.equal(await page.evaluate(()=>APP.CH.freqGrafico.data.datasets[2].yAxisID),"evento");
  await $("freqGrafico").evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));
  await $("freqGrafico").screenshot({path:path.join(folder,tag+".png")});
  await $("freqModelo").click();await btn("Estimar MCO nativo").click();
  const fit=await verificar(),csv=await descargar(btn("Exportar muestra CSV"));
  assert.equal(csv.split("\r\n").length,3*fit.fechas.length+1);
  assert.ok(csv.includes("Gran Resistencia")&&csv.includes("bcraxlsx:")&&csv.includes("2020-04-01"));
  fs.writeFileSync(path.join(folder,tag+".json"),JSON.stringify(fit));
  fs.writeFileSync(path.join(folder,tag+".csv"),csv);
  await btn("Guardar proyecto MCO").click();
  await $("varProyectoEstado").filter({hasText:"Proyecto guardado"}).waitFor();
  await $("masivoCompararModelo").click();await $("freqSalida").waitFor();
  const vuelta=JSON.parse(await descargar($("freqJson")));
  assert.deepEqual(vuelta.series,data.series);
  await abrir();
  await btn("Reabrir proyecto").click();
  const replay=await verificar();
  assert.deepEqual(replay.muestra,fit.muestra);
  await $("masivoMcoDesde").fill("2021-01-01");await btn("Estimar MCO nativo").click();
  assert.match(await $("masivoMcoEstado").textContent(),/constante/);
  if(engine==="chromium"&&!publico){
   await abrir();
   await $("varEjemplo").click();
   await $("freqSalida").waitFor();
   const demo=JSON.parse(await descargar($("freqJson")));
   assert.deepEqual(demo.series.map(s=>s.valores),data.series.map(s=>s.valores));
   await $("freqReset").click();
   await $("varTipo").selectOption("csv");
   await $("varNombre").fill("Prueba propia");
   await $("varUnidad").fill("personas");
   await $("varFrecuencia").selectOption("R/P3M");
   await $("varArchivo").setInputFiles({name:"prueba.csv",mimeType:"text/csv",buffer:Buffer.from("fecha,valor\n2019-01-01,5\n2019-04-01,\n2019-07-01,8")});
   await $("varGuardar").click();await page.locator("#varLista b").filter({hasText:"Prueba propia"}).waitFor();
  }
  assert.deepEqual(errors,[]);
  console.log("RECORRIDO_VARIABLES_OK",tag,fit.fechas.length,fit.resultado.b,"reglas, canales, avisos, recarga, CSV, JSON y rechazo de constante");
 }catch(e){
  console.error("Diagnóstico",errors,page.url());
  for(const id of ["varEstado","freqEstado","freqBusquedaEstado","masivoMcoEstado","varProyectoEstado"])
   console.error(id,await $(id).textContent({timeout:750}).catch(()=>"sin panel"));
  await page.screenshot({path:path.join(folder,tag+"-error.png")}).catch(()=>{});
  throw e;
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
