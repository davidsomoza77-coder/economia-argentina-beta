/* Ejecutar desde el sitio candidato. Chromium aislado, sin acceso a la red. */
"use strict";
const {chromium}=require("playwright");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const origen="http://127.0.0.1:8711",root=process.cwd(),key="ecoarg-beta.series.derivadas.v1";
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
  await ctx.route("**/*",route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origen)return route.abort();
   const file=path.resolve(root,"."+(url.pathname==="/"?"/index.html":url.pathname));
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
   return route.fulfill({path:file});
  });
  const page=await ctx.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
  const boton=name=>page.getByRole("button",{name,exact:true});
  const abrir=async()=>{
   await page.goto(origen+"/#econometria/ts",{waitUntil:"load"});
   await page.waitForFunction(()=>window.APP?.masivo);
   await page.evaluate(()=>APP.irEconometria("ts"));
   await page.locator("#masivoEphPicker > summary").click();
   await page.waitForFunction(()=>document.querySelector("#masivoEphEstado").textContent.includes("trimestres válidos"));
  };
  const recargar=async()=>{await page.reload({waitUntil:"load"});await abrir();};
  const importar=async buffer=>{
   const [chooser]=await Promise.all([page.waitForEvent("filechooser"),boton("Restaurar copia JSON").click()]);
   await chooser.setFiles({name:"series_eph.json",mimeType:"application/json",buffer});
  };
  await abrir();
  await page.locator("#masivoEphReal").selectOption("real");
  await page.waitForFunction(()=>document.querySelector("#masivoEphEstado").textContent.includes("ARS de "));
  await boton("Guardar serie en catálogo universal").click();
  const [descarga]=await Promise.all([page.waitForEvent("download"),boton("Descargar copia JSON").click()]);
  const buffer=fs.readFileSync(await descarga.path()),copia=JSON.parse(buffer);
  assert.equal(copia.series.length,1);
  const s=copia.series[0];
  assert.equal(s.meta.deflactacion.base,await page.evaluate(()=>EPH_SERIES.q.at(-1)));
  assert.ok(s.meta.n>=30);
  await recargar();
  await boton("Usar guardada como Y").click();
  assert.deepEqual(await page.evaluate(()=>APP.masivo.modelo.y.s),s);
  await boton("Eliminar guardada").click();
  await boton("Usar guardada como Y").waitFor({state:"detached"});
  const modificada=structuredClone(copia);
  modificada.series[0].meta.deflactacion.indice_base+=1;
  await importar(Buffer.from(JSON.stringify(modificada)));
  await page.locator("#masivoEphRegistro [role=status]").filter({hasText:"No se importó ninguna"}).waitFor();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),"[]");
  await importar(buffer);
  await boton("Añadir guardada como X").waitFor();
  await page.evaluate(([k,c])=>localStorage.setItem(k,JSON.stringify(c.series)),[key,modificada]);
  await recargar();
  await boton("Respaldar y reparar registro").click();
  await boton("Restaurar copia JSON").waitFor();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),"[]");
  assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k+".respaldo")),key),modificada.series);
  await importar(buffer);
  await boton("Añadir guardada como X").click();
  assert.deepEqual(await page.evaluate(()=>APP.masivo.modelo.x[0].s),s);
  assert.deepEqual(errors,[]);
  console.log("EPH móvil · ingreso real, recarga, uso como Y/X, copia JSON, rechazo de alteración y reparación con respaldo OK");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
