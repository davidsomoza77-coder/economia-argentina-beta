/* UX-002: restauración MCO/exportación y distribución del menú. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const site=process.cwd(),origin='http://127.0.0.1:8799';
const evidence=process.env.UX_002_EVIDENCIA;
(async()=>{
 const browser=await chromium.launch();
 try{
  const ctx=await browser.newContext({viewport:{width:1280,height:800},acceptDownloads:true}),page=await ctx.newPage(),errors=[];
  page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();const f=path.resolve(site,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(site+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});return r.fulfill({path:f});});
  const $=id=>page.locator('#'+id),button=name=>page.getByRole('button',{name,exact:true});
  const iniciar=async()=>{await page.goto('about:blank');await page.goto(origin+'/#observatorio/cat');await page.waitForFunction(()=>window.APP?.masivo);};
  const abrir=async id=>{if(!await $(id).evaluate(e=>e.open))await $(id+' > summary').click();};
  const descargar=async b=>{const [d]=await Promise.all([page.waitForEvent('download'),b.click()]);return fs.readFileSync(await d.path(),'utf8').replace(/^\uFEFF/,'');};
  await iniciar();
  for(const [width,height] of [[1440,900],[1280,800],[390,844]]){
   await page.setViewportSize({width,height});
   for(const hash of ['#observatorio/cat','#econometria','#proyectos']){
    await page.goto(origin+'/'+hash);await page.waitForFunction(h=>location.hash===h,hash);
    for(let i=0;i<4;i++){
     await $('menuBtn').click();
     const m=await page.evaluate(()=>({main:document.querySelector('main').getBoundingClientRect().width,app:document.querySelector('.app').getBoundingClientRect().width,visible:getComputedStyle(document.querySelector('#lateral')).display!=='none',expanded:document.querySelector('#menuBtn').getAttribute('aria-expanded')}));
     assert.equal(m.expanded,String(m.visible));
     assert.ok(m.main>Math.min(width-2,900),JSON.stringify({width,hash,m}));
     if(width>900&&!m.visible)assert.ok(m.main>=Math.min(m.app,1280)-1,JSON.stringify(m));
    }
   }
  }
  if(evidence)await page.screenshot({path:path.join(evidence,'menu-despues-movil.png')});
  await page.setViewportSize({width:1280,height:800});await iniciar();await abrir('freqPanel');await $('freqEjemplo').click();await $('freqSalida').waitFor();
  for(const n of [2,3]){
   if(n===3){
    await abrir('varPanel');await $('varTipo').selectOption('dummy');await $('varNombre').fill('UX002 dummy');await $('varGuardar').click();
    const row=page.locator('#varLista .freqFila').filter({hasText:'UX002 dummy'});await row.getByRole('button',{name:'Comparar'}).click();
    await page.waitForFunction(()=>document.querySelectorAll('#freqSeries .freqSerie').length===3);
    await $('freqSalida').waitFor();
   }
   const before=JSON.parse(await descargar($('freqJson')));assert.equal(before.series.length,n);
   await $('freqModelo').click();await button('Estimar MCO nativo').click();await $('varProyectoNombre').waitFor();
   const fit=JSON.parse(await descargar(button('Exportar resultado JSON')));assert.equal(fit.variables.length,n);
   await $('varProyectoNombre').fill('UX002 '+n);await button('Guardar proyecto MCO').click();await $('varProyectoEstado').filter({hasText:'Proyecto guardado'}).waitFor();
   await iniciar();await abrir('freqPanel');await abrir('varPanel');
   await page.locator('#varProyectos .freqFila').filter({hasText:'UX002 '+n}).getByRole('button',{name:'Reabrir proyecto'}).click();
   await page.waitForFunction(()=>document.querySelector('#varEstado').textContent.includes('Proyecto abierto'));
   assert.equal(await page.evaluate(()=>APP.masivo.modelo.x.length+1),n);
   await page.goto(origin+'/#observatorio/cat');await $('freqSalida').waitFor();
   const after=JSON.parse(await descargar($('freqJson'))),csv=await descargar($('freqCsv'));
   assert.deepEqual(after.series,before.series);assert.deepEqual(after.fechas,before.fechas);assert.deepEqual(after.comunes,before.comunes);
   assert.equal(csv,await page.evaluate(x=>ECO_COMPARADOR.csv(x),after));assert.equal(csv.split('\r\n').length,1+n*after.fechas.length);
   if(evidence)fs.writeFileSync(path.join(evidence,'comparacion-restaurada-'+n+'.json'),JSON.stringify(after,null,2));
   console.log('OK restauración y exportación',n,'series',after.fechas.length,'períodos');
  }
  // Una huella dañada se rechaza y no se presenta como apertura exitosa.
  await page.evaluate(()=>{const k='ecoarg-beta.proyectos.temporales.v1',v=JSON.parse(localStorage.getItem(k));v[0].huella='incorrecta';localStorage.setItem(k,JSON.stringify(v));});
  await iniciar();await abrir('freqPanel');await abrir('varPanel');await page.locator('#varProyectos .freqFila').filter({hasText:'UX002 2'}).getByRole('button',{name:'Reabrir proyecto'}).click();
  await page.waitForFunction(()=>document.querySelector('#varEstado').textContent.includes('Proyecto alterado'));
  assert.ok(!(await $('varEstado').textContent()).includes('Proyecto abierto'));
  assert.deepEqual(errors,[]);console.log('OK menú, rutas, error de huella y errores JavaScript');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
