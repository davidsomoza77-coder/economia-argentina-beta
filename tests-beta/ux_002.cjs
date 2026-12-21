/* UX-002: continuidad MCO, exportación y distribución del menú. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const site=process.cwd(),origin='http://127.0.0.1:8799';
const evidence=process.env.UX_002_EVIDENCIA;
const legacy=process.env.UX_002_PROYECTO_ANTERIOR;
const projectKey='ecoarg-beta.proyectos.temporales.v1';

function filasCSV(csv){
 return csv.split('\r\n').slice(1).map(line=>{
  const cells=[...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^",]*))/g)];
  return cells.map(([,quoted,plain])=>quoted===undefined?plain:quoted.replaceAll('""','"'));
 });
}
function verificarCSV(csv,informe,fechas){
 const filas=filasCSV(csv);
 assert.equal(filas.length,fechas.length*informe.series.length);
 for(const [i,fecha] of fechas.entries()){
  const index=informe.fechas.indexOf(fecha);
  for(const [j,serie] of informe.series.entries()){
   const row=filas[i*informe.series.length+j];
   assert.deepEqual(row.slice(0,8),[fecha,serie.id,serie.titulo,String(serie.valores[index]??''),
    serie.unidad,informe.frecuencia,serie.transformacion,serie.transformacion==='b100'?informe.base_comun:'']);
  }
 }
}
(async()=>{
 const browser=await chromium.launch(),errors=[],failed=[];
 const configure=async ctx=>{
  await ctx.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   const f=path.resolve(site,'.'+(u.pathname==='/'?'/index.html':u.pathname));
   if(!f.startsWith(site+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});
   return r.fulfill({path:f});
  });
  const page=await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400&&r.url().startsWith(origin))failed.push(new URL(r.url()).pathname);});
  page.on('dialog',d=>d.accept());
  return page;
 };
 try{
  let ctx=await browser.newContext({viewport:{width:1280,height:800},acceptDownloads:true});
  let page=await configure(ctx);
  const $=id=>page.locator('#'+id),button=name=>page.getByRole('button',{name,exact:true});
  const ir=async hash=>{
   await page.goto(origin+'/'+hash);
   await page.waitForFunction(()=>window.APP?.masivo);
   await page.waitForFunction(id=>document.querySelector('main section.on')?.id===id,hash.slice(1).split('/')[0]);
  };
  const abrir=async id=>{if(!await $(id).evaluate(e=>e.open))await $(id+' > summary').click();};
  const descargar=async b=>{
   const [d]=await Promise.all([page.waitForEvent('download'),b.click()]);
   return fs.readFileSync(await d.path(),'utf8').replace(/^\uFEFF/,'');
  };
  const json=async b=>JSON.parse(await descargar(b));
  const proyecto=name=>page.locator('#varProyectos .freqFila').filter({hasText:name}).getByRole('button',{name:'Reabrir proyecto'});
  const proyectos=async()=>{
   await ir('#proyectos');await $('varProyectosAbrir').press('Enter');
   await page.waitForFunction(()=>location.hash==='#observatorio/cat'&&document.activeElement?.id==='varProyectos');
  };

  for(const [width,height] of [[1440,900],[1280,800],[390,844]]){
   await page.setViewportSize({width,height});
   for(const hash of ['#observatorio/cat','#econometria','#proyectos']){
    await ir(hash);
    for(let i=0;i<4;i++){
     await $('menuBtn').press(i===0?'Enter':'Space');
     const m=await page.evaluate(()=>({main:document.querySelector('main').getBoundingClientRect().width,app:document.querySelector('.app').getBoundingClientRect().width,visible:getComputedStyle(document.querySelector('#lateral')).display!=='none',expanded:document.querySelector('#menuBtn').getAttribute('aria-expanded')}));
     assert.equal(m.expanded,String(m.visible));
     assert.ok(m.main>Math.min(width-2,900),JSON.stringify({width,hash,m}));
     if(width>900&&!m.visible)assert.ok(m.main>=Math.min(m.app,1280)-1,JSON.stringify(m));
    }
   }
   await page.setViewportSize({width:width<=900?1280:390,height});
   await page.waitForFunction(()=>{
    const lateral=document.querySelector('#lateral');
    return document.querySelector('#menuBtn').getAttribute('aria-expanded')===String(getComputedStyle(lateral).display!=='none');
   });
   console.log('OK menú y navegación',width,height);
  }
  // Cruzar el umbral móvil con el menú cerrado en escritorio podía conservar la grilla de dos columnas.
  await page.setViewportSize({width:1440,height:900});
  await ir('#observatorio/cat');
  if(await $('menuBtn').getAttribute('aria-expanded')==='true')await $('menuBtn').press('Enter');
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>document.querySelector('main').getBoundingClientRect().width>=388);
  assert.equal(await $('menuBtn').getAttribute('aria-expanded'),'false');
  if(evidence)await page.screenshot({path:path.join(evidence,'menu-cambio-a-movil.png')});
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await $('menuBtn').getAttribute('aria-expanded'),'false');

  const casos=[
   {width:1440,height:900,frecuencia:'R/P3M',desde:'2019-02-17',hasta:'2023-11-15',tr:['vi','log']},
   {width:1280,height:800,frecuencia:'R/P3M',desde:'2019-02-17',hasta:'2023-11-15',tr:['b100','b100','niv']},
   {width:390,height:844,frecuencia:'R/P1M',desde:'2020-02-17',hasta:'2024-11-24',tr:['vi','log']}
  ];
  for(const [i,c] of casos.entries()){
   const nombre='UX002 '+i;
   await page.setViewportSize({width:c.width,height:c.height});
   await page.goto('about:blank');await ir('#observatorio/cat');
   await abrir('freqPanel');await $('freqEjemplo').click();await $('freqSalida').waitFor();
   if(c.frecuencia==='R/P1M'){
    await $('freqDestino').selectOption(c.frecuencia);
    await $('freqRegla0').selectOption('nivel_constante');
   }
   if(c.tr.length===3){
    await abrir('varPanel');await $('varTipo').selectOption('dummy');await $('varNombre').fill('UX002 dummy');await $('varGuardar').click();
    await page.locator('#varLista .freqFila').filter({hasText:'UX002 dummy'}).getByRole('button',{name:'Comparar'}).click();
   }
   await $('freqDesde').fill(c.desde);await $('freqHasta').fill(c.hasta);
   for(const [j,tr] of c.tr.entries())if(tr!=='niv')await $('freqTr'+j).selectOption(tr);
   await $('freqSalida').waitFor();
   const before=await json($('freqJson'));
   assert.equal(before.frecuencia,c.frecuencia);
   assert.deepEqual(before.series.map(s=>s.transformacion),c.tr);
   assert.notEqual(before.desde,c.desde);assert.notEqual(before.hasta,c.hasta);
   const csvBefore=await descargar($('freqCsv'));verificarCSV(csvBefore,before,before.fechas);
   await $('freqModelo').click();
   assert.equal(await $('masivoMcoDesde').inputValue(),c.desde);
   assert.equal(await $('masivoMcoHasta').inputValue(),c.hasta);
   assert.deepEqual(await page.locator('#masivoMcoVariables select[aria-label^="Transformación"]').evaluateAll(ns=>ns.map(e=>e.value)),c.tr);
   await $('masivoMcoSe').selectOption('hac');
   if(c.frecuencia==='R/P1M'){
    await $('masivoMcoExploratorio').check();await $('masivoMcoInferencia').check();
   }
   await button('Estimar MCO nativo').click();await $('varProyectoNombre').waitFor();
   const fit=await json(button('Exportar resultado JSON')),sample=await descargar(button('Exportar muestra CSV'));
   assert.deepEqual(fit.fechas,before.comunes);assert.deepEqual(fit.variables.map(v=>v.id),before.series.map(s=>s.id));
   assert.deepEqual(fit.muestra.detalle,before);
   verificarCSV(sample,before,before.comunes);
   const filas=before.comunes.map(d=>before.series.map(s=>s.valores[before.fechas.indexOf(d)]));
   assert.deepEqual(fit.muestra.filas,filas);
   await $('varProyectoNombre').fill(nombre);await button('Guardar proyecto MCO').click();
   await $('varProyectoEstado').filter({hasText:'Proyecto guardado'}).waitFor();
   if(c.tr.length===3){
    const guardados=await page.evaluate(key=>localStorage.getItem(key),projectKey);
    await ctx.close();
    ctx=await browser.newContext({viewport:{width:c.width,height:c.height},acceptDownloads:true});
    await ctx.addInitScript(([key,value])=>{if(location.protocol==='http:'&&!localStorage.getItem(key))localStorage.setItem(key,value);},[projectKey,guardados]);
    page=await configure(ctx);
   }else{
    await page.reload();
   }
   await proyectos();
   if(c.tr.length===3)assert.equal(await page.locator('#varLista .freqFila').count(),0);
   await proyecto(nombre).click();await $('masivoMcoEstado').filter({hasText:'Proyecto abierto'}).waitFor();
   assert.equal(await $('masivoMcoDesde').inputValue(),c.desde);
   assert.equal(await $('masivoMcoHasta').inputValue(),c.hasta);
   assert.equal(await $('masivoMcoSe').inputValue(),'hac');
   if(c.frecuencia==='R/P1M'){
    assert.ok(await $('masivoMcoExploratorio').isChecked());
    assert.ok(await $('masivoMcoInferencia').isEnabled());
    assert.ok(await $('masivoMcoInferencia').isChecked());
   }
   assert.deepEqual(await json(button('Exportar resultado JSON')),fit);
   assert.equal(await descargar(button('Exportar muestra CSV')),sample);
   await $('masivoCompararModelo').click();
   await $('freqSalida').waitFor();
   assert.equal(await $('freqDesde').inputValue(),c.desde);assert.equal(await $('freqHasta').inputValue(),c.hasta);
   const after=await json($('freqJson')),csv=await descargar($('freqCsv'));
   assert.deepEqual(after,before);assert.equal(csv,csvBefore);verificarCSV(csv,after,after.fechas);
   assert.ok(await $('freqPanel').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   if(evidence)await $('freqEstado').screenshot({path:path.join(evidence,'comparacion-'+i+'.png')});
   console.log('OK restauración y exportación',c.width,c.height,c.frecuencia,c.tr.length,'series',after.comunes.length,'períodos');
  }

  // Proyectos incompatibles y reestimación imposible preservan el análisis anterior.
  await proyectos();
  const registros=await page.evaluate(async key=>{
   const lista=JSON.parse(localStorage.getItem(key));
   const original=lista.find(x=>x.datos.nombre==='UX002 2');
   const casos=[
    ['Alterado',()=>{}],
    ['Serie ausente',d=>{delete d.vars[1].s;}],
    ['Origen sin observaciones',d=>{d.vars[1].origen.observaciones=[];}],
    ['Formato incompatible',d=>{delete d.fit;}],
    ['Muestra insuficiente',d=>{d.op.hasta='2020-03-01';}]
   ];
   for(const [nombre,mutar] of casos){
    const datos=structuredClone(original.datos);datos.nombre=nombre;mutar(datos);
    const sha=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(datos)));
    const huella=nombre==='Alterado'?'incorrecta':Array.from(new Uint8Array(sha),x=>x.toString(16).padStart(2,'0')).join('');
    lista.push({datos,huella});
   }
   localStorage.setItem(key,JSON.stringify(lista));
   return original.datos.fit;
  },projectKey);
  await page.reload();await proyectos();
  await proyecto('UX002 2').click();await $('masivoMcoEstado').filter({hasText:'Proyecto abierto'}).waitFor();
  for(const [name,msg] of [['Alterado',/alterado/],['Serie ausente',/incompatible/],['Origen sin observaciones',/No se pudo restaurar la comparación/],['Formato incompatible',/incompatible/],['Muestra insuficiente',/No se pudo reestimar/]]){
   await proyectos();await proyecto(name).click();
   await $('varEstado').filter({hasText:msg}).waitFor();
   assert.match(await $('varEstado').textContent(),/Se conservó el análisis actual/);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'varEstado');
   await ir('#econometria/ts');
   assert.deepEqual(await json(button('Exportar resultado JSON')),registros);
  }
  await page.getByLabel('Periodicidad X1',{exact:true}).selectOption('R/P3M');
  await page.getByLabel('Regla temporal X1',{exact:true}).selectOption('media');
  await button('Aplicar frecuencia X1').click();
  await $('masivoCompararModelo').click();
  await $('freqBusquedaEstado').filter({hasText:'misma frecuencia'}).waitFor();
  assert.ok(await $('freqSalida').isHidden());
  console.log('OK huella, serie ausente, origen inválido, reestimación fallida y comparación incompatible');

  await ir('#observatorio/cat');
  await abrir('freqPanel');await $('freqEjemplo').click();await $('freqSalida').waitFor();
  const baseAnterior=(await json($('freqJson'))).base_comun;
  await $('freqModelo').click();
  assert.equal(await $('masivoMcoDesde').inputValue(),'');
  assert.equal(await $('masivoMcoHasta').inputValue(),'');
  await $('masivoMcoDesde').fill('2019-01-01');
  await $('masivoCompararModelo').click();
  await $('freqBusquedaEstado').filter({hasText:'El intervalo cambió la base 100'}).waitFor();
  const nuevaBase=await json($('freqJson'));
  assert.notEqual(nuevaBase.base_comun,baseAnterior);
  assert.equal(nuevaBase.base_comun,'2019-01-01');
  if(evidence){
   await $('freqBusquedaEstado').scrollIntoViewIfNeeded();
   await page.screenshot({path:path.join(evidence,'base-100.png')});
  }
  await $('freqModelo').click();
  await button('Estimar MCO nativo').click();
  const nuevoModelo=await json(button('Exportar resultado JSON'));
  assert.equal(nuevoModelo.muestra.detalle.base_comun,nuevaBase.base_comun);
  assert.deepEqual(nuevoModelo.muestra.detalle,nuevaBase);
  console.log('OK intervalo abierto y base 100 anunciada; comparación y nueva estimación coinciden');

  if(legacy){
   const anterior=JSON.parse(fs.readFileSync(legacy,'utf8'));
   await ctx.close();ctx=await browser.newContext();
   await ctx.addInitScript(([key,value])=>{if(location.protocol==='http:'&&!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(value));},[projectKey,anterior]);
   page=await configure(ctx);
   await proyectos();await proyecto(anterior[0].datos.nombre).click();
   await $('masivoMcoEstado').filter({hasText:'Proyecto abierto'}).waitFor();
   assert.deepEqual(await json(button('Exportar resultado JSON')),anterior[0].datos.fit);
   await $('masivoCompararModelo').click();
   assert.deepEqual(await json($('freqJson')),anterior[0].datos.fit.muestra.detalle);
   console.log('OK proyecto guardado con la versión anterior');
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual([...new Set(failed)],[]);
  console.log('OK sin errores JavaScript ni respuestas fallidas de recursos locales');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
