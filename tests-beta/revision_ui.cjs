"use strict";
const engine=process.argv[2]||"chromium",pw=require("playwright");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=process.cwd(),origin="http://127.0.0.1:8872";
(async()=>{
 const browser=await pw[engine].launch();
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});
  const errors=[];
  page.on("pageerror",err=>errors.push(err.message));
  await page.route("**/*",r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   const f=path.resolve(root,"."+(u.pathname==="/"?"/index.html":u.pathname));
   if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});
   return r.fulfill({path:f});
  });
  const raw=fs.readFileSync("armonizacion.json");
  const hash=require("node:crypto").createHash("sha256").update(raw).digest("hex");
  const report=JSON.parse(raw);
  const pending=report.candidatos_revision;
  await page.goto(origin+"/#observatorio/cat");
  await page.waitForFunction(()=>window.APP?.masivo);
  await page.locator("#masivoPanel > summary").click();
  await page.getByRole("button",{name:"Auditoría de compatibilidad de catálogos",exact:true}).click();
  const area=page.locator("#revisionEmpalmes"),q=page.locator("#revisionTexto"),group=page.locator("#revisionGrupo");
  await area.waitFor({state:"visible"});
  const btn=name=>area.getByRole("button",{name,exact:true});
  const exportar=btn("Descargar selección JSON");
  const save=async()=>{
   const [download]=await Promise.all([page.waitForEvent("download"),exportar.click()]);
   const result=JSON.parse(fs.readFileSync(await download.path(),"utf8"));
   assert.equal(result.sha256_informe,hash);
   assert.equal(result.original,report.original);
   assert.equal(result.masivo,report.masivo);
   return result;
  };
  const totals=page.locator("#revisionTotales");
  const list=page.locator("#revisionLista > details");
  const expected=pending.length;
  assert.equal(await list.count(),Math.min(expected,6));
  if(expected>6){
   await btn("Más pares").click();assert.match(await totals.innerText(),/Página 2 de/);
   await btn("Pares anteriores").click();assert.match(await totals.innerText(),/Página 1 de/);
  }
  if(expected){
   const all=await save();
   assert.equal(all.items.length,expected);
   assert.deepEqual(all.items.map(x=>x.clave).sort(),pending.map(x=>x.clave).sort());
   for(let i=1;i<expected;i++)assert.ok(all.items[i-1].estadisticas.max_rel>=all.items[i].estadisticas.max_rel);
   for(const option of ["coincidencia","diferencias"]){
    await group.selectOption(option);
    const subset=pending.filter(x=>x.estado===(option==="coincidencia"?"coincidencia_numerica":"diferencias"));
    assert.equal(await list.count(),Math.min(6,subset.length));
    if(!subset.length)continue;
    await page.locator("#revisionOrden").selectOption("historia");
    const result=await save();
    assert.equal(result.resumen.anteriores,subset.reduce((n,p)=>n+p.extra_anteriores,0));
    assert.equal(result.resumen.comunes,subset.reduce((n,p)=>n+p.comunes,0));
    assert.equal(result.resumen.pares,subset.length);
    const best=result.items[0];
    assert.equal(best.evidencia.extra_anteriores,Math.max(...subset.map(x=>x.extra_anteriores)));
    assert.deepEqual(best,report.detalle.find(x=>x.clave===best.clave));
    await q.fill(best.id);
    await list.first().locator(":scope > summary").press("Enter");
    assert.ok((await list.first().innerText()).includes(best.id));
    if(best.revision)assert.ok((await list.first().innerText()).includes(best.revision));
    if(best.estadisticas.diferencias)assert.ok((await list.first().innerText()).includes(best.estadisticas.ejemplos[0].fecha));
    await btn("Consultar ficha de fuente").first().click();
    await page.locator("#masivoFicha").getByRole("button",{name:"Volver al par en revisión"}).waitFor();
    assert.ok((await page.locator("#masivoFicha").innerText()).includes(best.id));
    await page.getByRole("button",{name:"Volver al par en revisión"}).click();
    assert.equal(await page.evaluate(()=>document.activeElement.textContent),"Consultar ficha de fuente");
    assert.equal(await q.inputValue(),best.id);
    await q.fill("");
   }
  }
  const patron=page.locator("#revisionPatron"),familia=page.locator("#revisionFamilia");
  await group.selectOption("ambos");
  const todo=await save();
  assert.equal(todo.items.length,expected+Object.keys(report.canonicas).length);
  for(const g of ["desfase","puntual","total","documental","extendida"]){
   await patron.selectOption(g);
   const filtrados=todo.items.filter(x=>g==="documental"?x.estado==="coincidencia_numerica":g==="extendida"?x.extension?.anteriores>0:x.dictamen?.patron===g);
   assert.equal(await list.count(),Math.min(6,filtrados.length));
   if(!filtrados.length)continue;
   const r=await save();
   assert.deepEqual(r.items.map(x=>x.id).sort(),filtrados.map(x=>x.id).sort());
   const {dictamen:d}=r.items[0];
   await list.first().locator("summary").first().press("Enter");
   assert.ok((await list.first().innerText()).includes(d.motivo));
   await familia.selectOption(d.familia);
   const seleccion=await save();
   assert.ok(seleccion.items.length&&seleccion.items.every(p=>p.dictamen.familia===d.familia));
   await familia.selectOption("");
  }
  await group.selectOption("unidos");
  for(const z of todo.items.filter(x=>x.dictamen.bloque===3&&x.extension)){
   await q.fill(z.id);assert.equal(await list.count(),1);
   await list.first().locator("summary").first().press("Enter");
   assert.ok((await list.first().innerText()).includes(z.dictamen.titulo));
   assert.equal(await list.first().locator("a[href^='https://']").count(),z.dictamen.referencias.length);
   await list.getByText("Contrastes con publicaciones oficiales",{exact:true}).click();
   assert.ok((await list.first().innerText()).includes(z.dictamen.pruebas[0].concepto));
  }
  await btn("Limpiar selección").click();
  assert.equal(await patron.inputValue(),"");assert.equal(await familia.inputValue(),"");
  if(report.balance_api.verificadas){
   await patron.selectOption("directa");
   const directas=await save();
   assert.equal(directas.items.length,report.balance_api.verificadas);
   const par=directas.items[0],historia=par.dictamen.historia_api;
   await q.fill(par.id);
   await list.first().locator(":scope > summary").press("Enter");
   const [descarga]=await Promise.all([page.waitForEvent("download"),btn("Descargar serie con historia").first().click()]);
   const datos=JSON.parse(fs.readFileSync(await descarga.path(),"utf8"));
   assert.deepEqual(datos.meta.armonizacion.historia_api,historia);
   assert.equal(datos.observaciones[0][0],historia.desde);
   assert.equal(datos.observaciones[historia.anteriores+historia.nulos][0],historia.inicio_comun);
   assert.equal(datos.procedencia.length,datos.observaciones.length);
   await btn("Limpiar selección").click();
   console.log("DESCARGA_HISTORIA_OK",engine,par.clave,historia.desde,datos.meta.n);
  }
  await q.fill("zzz-par-sin-coincidencia-729");
  assert.equal(await list.count(),0);
  assert.equal(await exportar.isDisabled(),true);
  await btn("Limpiar selección").click();
  assert.equal(await list.count(),Math.min(expected,6));
  assert.deepEqual(errors,[]);
  console.log("Empalmes móvil · "+expected+" separados, diagnósticos, referencias, familias, filtros, paginación, ejemplos, exportación, ficha y retorno con foco OK");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
