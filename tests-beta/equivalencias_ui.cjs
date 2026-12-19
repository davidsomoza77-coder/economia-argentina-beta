"use strict";
const pw=require("playwright"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const engine=process.argv[2]||"chromium",publico=process.argv[3]==="publicado";
const base=publico?"https://davidsomoza77-coder.github.io/economia-argentina-beta/":"http://127.0.0.1:8805/";
const dest=path.resolve(process.env.EVIDENCIA_VARIABLES||"../evidencia");
const etiqueta="cotejo-"+(publico?"publicado":engine);
const directorio=process.cwd();
(async()=>{
 const browser=await pw[engine].launch(process.env.ECO_NAV_LOCAL?{executablePath:process.env.ECO_NAV_LOCAL}:{}),errors=[];
 const page=await browser.newPage({viewport:{width:engine==="webkit"||process.env.ECO_MOVIL?390:1240,height:860},acceptDownloads:true});
 page.on("pageerror",err=>errors.push(err.message));
 page.setDefaultTimeout(publico?90000:25000);
 await page.route("**/*",route=>{
  const u=new URL(route.request().url());
  if(!u.href.startsWith(base))return route.abort();
  if(publico)return route.continue();
  const file=path.resolve(directorio,u.pathname==="/"?"index.html":u.pathname.slice(1));
  if(!file.startsWith(directorio+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
  return route.fulfill({path:file});
 });
 const $=k=>page.locator("#"+k);
 const bajar=async k=>{
  const [d]=await Promise.all([page.waitForEvent("download"),$(k).click()]);
  return fs.readFileSync(await d.path(),"utf-8").replace(/^\uFEFF/,"");
 };
 const cabe=()=>page.evaluate(()=>{const p=document.getElementById("eqPanel");return p.scrollWidth<=p.clientWidth+1});
 const esperar=()=>page.waitForFunction(()=>document.getElementById("eqCsv")&&!document.getElementById("eqCsv").disabled);
 try{
  await page.goto(base+"#observatorio/cat");
  await page.waitForFunction(()=>window.APP?.masivo);
  await $("eqPanel").locator(":scope>summary").focus();
  await page.keyboard.press("Enter");
  await $("eqSerie").waitFor();await esperar();
  const eq=JSON.parse(await bajar("eqJson")),z=eq.ipc,s=eq.resumen;
  assert.equal(eq.masivo,await page.evaluate(()=>ECO_ESTADO.armonizacion.masivo));
  assert.ok(await cabe());
  const points=()=>page.evaluate(()=>APP.CH.eqGrafico.data.datasets[0].data);
  const texto=await bajar("eqCsv");
  const origen=z.id||z.ids[1];
  const ref=await page.evaluate(async k=>(await APP.masivo.api.serieUniversal(k)).observaciones,origen);
  assert.deepEqual(await points(),ref.map(r=>r[1]));
  assert.equal(texto.split("\r\n").length,ref.length+1);
  if(z.completa){
   assert.ok(texto.includes("api:"+z.ids[1])&&texto.includes("archivo:"+z.ids[1]));
   await $("eqSerie").selectOption("tramo");await esperar();
   assert.deepEqual(await points(),ref.filter(([d])=>d>z.filas.filter(r=>r.archivo!==null).at(-1).d).map(r=>r[1]));
  }
  await $("eqSerie").selectOption(z.ids[0]);await esperar();
  assert.ok((await bajar("eqCsv")).includes(z.ids[0]));
  if(z.completa)await $("eqSerie").selectOption(z.id);
  await esperar();
  await $("eqContenido").locator("summary").click();
  assert.equal(await $("eqContenido").locator("tbody tr").count(),z.filas.length);
  assert.ok(await cabe());
  await $("eqContenido").locator("summary").click();
  if(!publico)await $("eqPanel").screenshot({path:path.join(dest,etiqueta+".png")});
  if(z.id){
   await $("eqUsar").click();await $("freqSeries").getByText(/ipc_gba_nive_genera/i).first().waitFor({timeout:6000}).catch(()=>{});
   assert.ok((await $("freqSeries").textContent()).length>10);
  }
  await $("eqVista").selectOption("aifFechas");
  await $("eqBuscar").fill("439.1_AHORRORRO_DEVE_0_6_15");
  if(eq.fiscales["439.1_AHORRORRO_DEVE_0_6_15"]?.conflicto){
   assert.equal(await $("eqContenido").locator("article").count(),1);
   assert.match(await $("eqContenido").textContent(),/1961–1976/);
   assert.match(await $("eqContenido").textContent(),/1977–1986/);
   assert.ok(await cabe());
   await $("eqContenido").getByRole("button",{name:"Ver ficha original"}).click();
   await $("masivoFicha").getByText(/439.1_AHORRORRO_DEVE_0_6_15/).first().waitFor();
   assert.match(await $("masivoFicha").textContent(),/Unidad en revisión/);
  }
  await $("eqVista").selectOption("grupos");
  if(s.grupos>6){
   await $("eqPag").getByRole("button",{name:"Siguiente"}).click();
   assert.match(await $("eqEstado").textContent(),/Página 2/);
  }
  if(z.equivalente){
   await $("eqBuscar").fill(z.ids[0]);
   assert.equal(await $("eqContenido").locator("article").count(),1);
   assert.match(await $("eqContenido").textContent(),/IPC-GBA/);
   await $("eqContenido").locator("summary").click();
   assert.ok((await $("eqContenido").textContent()).includes(z.ids[1]));
  }
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(dest,etiqueta+".json"),JSON.stringify({resumen:s,huella:eq.huella,masivo:eq.masivo,id:z.id,fin:z.fin,n:ref.length,diferencias:z.diferencias}));
  fs.writeFileSync(path.join(dest,etiqueta+".csv"),texto);
  console.log("COTEJO_WEB_OK",etiqueta,s.grupos,s.cotejadas,z.fin,ref.length);
 }catch(err){
  console.error(page.url(),errors,await $("eqEstado").textContent({timeout:550}).catch(()=>"Panel ausente"));
  await page.screenshot({path:path.join(dest,etiqueta+"-error.png")}).catch(()=>{});
  throw err;
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
