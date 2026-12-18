/* Controles de la interfaz real y del paquete candidato sin servicios externos. */
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const engine=process.argv[2]||"chromium",pw=require("playwright");
const site=process.cwd(),origin="http://127.0.0.1:8824";
(async()=>{
 const browser=await pw[engine].launch();
 try{
  const desktop=engine==="firefox",width=desktop?1280:390;
  const page=await browser.newPage({viewport:{width,height:850},acceptDownloads:true});
  const errors=[],bulk=[];
  page.setDefaultTimeout(15000);
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   if(u.pathname.includes("series-masivas/"))bulk.push(u.pathname);
   const file=path.resolve(site,"."+(u.pathname==="/" ? "/index.html":u.pathname));
   if(!file.startsWith(site+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404});
   return r.fulfill({path:file});
  });
  const $=id=>page.locator("#"+id);
  const btn=name=>page.getByRole("button",{name,exact:true});
  const show=async()=>{await $("freqSalida").waitFor({state:"visible"});};
  const descargar=async id=>{
   const [d]=await Promise.all([page.waitForEvent("download"),$(id).click()]);
   return fs.readFileSync(await d.path(),"utf8");
  };
  const ancho=async()=>{
   const dim=await page.evaluate(()=>{
    const panel=document.getElementById("freqPanel"),canvas=document.getElementById("freqGrafico");
    return [panel.clientWidth,panel.scrollWidth,canvas.getBoundingClientRect().width,canvas.getBoundingClientRect().height];
   });
   assert.ok(dim[0]>235&&dim[1]<=dim[0]+1&&dim[2]>205&&dim[2]<width&&dim[3]>160,JSON.stringify(dim));
  };
  try{
   await page.goto(origin+"/#observatorio/cat");
   await page.waitForFunction(()=>window.APP?.masivo);
   await page.locator("#freqPanel > summary").click();
   assert.equal(bulk.length,0);
   await $("freqEjemplo").click();await show();
   assert.equal(bulk.length,0);
   await page.waitForFunction(()=>APP.CH.freqGrafico?.width>205);
   await ancho();
   const demo=JSON.parse(await descargar("freqJson"));
   assert.equal(demo.frecuencia,"R/P3M");
   assert.equal(demo.series[0].id,"eph:y_oc:total");
   assert.equal(demo.series[1].id,"original:ipc");
   assert.equal(demo.series[1].regla,"media");
   assert.equal(demo.base_comun,demo.comunes[0]);
   assert.ok(demo.comunes.length>30);
   for(const s of demo.series)assert.equal(s.valores[demo.fechas.indexOf(demo.base_comun)],100);
   assert.deepEqual(await page.evaluate(()=>APP.CH.freqGrafico.data.datasets.map(s=>s.data)),demo.series.map(s=>s.valores));
   const csv=await descargar("freqCsv");
   assert.equal(csv.split("\r\n").length,1+demo.fechas.length*2);
   assert.ok(csv.includes("eph:y_oc:total")&&csv.includes("original:ipc"));
   await page.locator("#freqDetalle > summary").click();
   assert.equal(await page.locator("#freqTabla tbody tr").count(),10);
   await $("freqPagTabla").getByText("Siguiente",{exact:true}).click();
   assert.equal(await page.locator("#freqTabla tbody th").first().innerText(),demo.fechas.at(-11));
   await ancho();
   await $("freqModelo").click();await btn("Estimar MCO nativo").click();
   await page.waitForFunction(()=>APP.masivo.modelo.fit?.frecuencia==="T");
   const firstFit=await page.evaluate(()=>APP.masivo.modelo.fit);
   assert.deepEqual(firstFit.fechas,demo.comunes);
   assert.ok(firstFit.variables.every(v=>v.base_comparacion===demo.base_comun));
   assert.equal(firstFit.riesgo_metodologico,null);
   await $("masivoCompararModelo").click();await show();
   await $("freqDestino").selectOption("R/P1M");
   assert.ok(await $("freqSalida").isHidden());
   assert.ok(!await page.evaluate(()=>APP.CH.freqGrafico));
   assert.deepEqual(await page.locator("#freqRegla0 option").evaluateAll(ns=>ns.map(n=>n.value)),["","reparto_uniforme","nivel_constante","tasa_equivalente_pct"]);
   await $("freqRegla0").selectOption("nivel_constante");await show();
   await $("freqDesde").fill("2022-01-01");await $("freqHasta").fill("2024-12-01");
   const m=JSON.parse(await descargar("freqJson"));
   assert.equal(m.comunes.length,36);assert.equal(m.frecuencia,"R/P1M");assert.equal(m.base_comun,"2022-01-01");
   assert.equal(m.series[0].naturaleza,"estimado");assert.equal(m.series[0].procedencia.length,12);assert.equal(m.series[0].periodos_origen_comunes,12);
   assert.equal(m.series[1].naturaleza,"nativa");assert.equal(m.series[1].procedencia.length,36);
   assert.ok((await $("freqAlertas").innerText()).includes("independientes"));
   assert.deepEqual(await page.evaluate(()=>APP.CH.freqGrafico.data.datasets.map(s=>[s.borderDash,s.spanGaps])),[[[6,4],false],[[],false]]);
   await $("freqModelo").click();
   assert.equal(await $("masivoMcoExploratorio").isChecked(),false);
   assert.equal(await $("masivoMcoInferencia").isDisabled(),true);
   await btn("Estimar MCO nativo").click();
   assert.match(await $("masivoMcoEstado").innerText(),/aceptá expresamente/);
   assert.equal(await page.evaluate(()=>APP.masivo.modelo.fit),null);
   await $("masivoMcoExploratorio").check();await btn("Estimar MCO nativo").click();
   await page.waitForFunction(()=>APP.masivo.modelo.fit?.riesgo_metodologico?.inferencia==="omitida");
   const fit=await page.evaluate(()=>APP.masivo.modelo.fit);
   assert.deepEqual(fit.fechas,m.comunes);assert.equal(fit.variables[0].conversion.regla,"nivel_constante");
   assert.equal(fit.riesgo_metodologico.variables[0].periodos_origen_en_muestra,12);
   assert.match(await $("masivoMcoSalida").innerText(),/12 períodos de origen representados/);
   for(const k of ["p","t","se"])assert.equal(fit.resultado[k],undefined);
   await $("masivoCompararModelo").click();await show();
   await $("freqHasta").fill("2020-12-01");
   assert.ok(await $("freqSalida").isHidden());assert.match(await $("freqEstado").innerText(),/supera/);
   await $("freqHasta").fill("2024-12-01");await show();
   for(const [f,n] of [["R/P6M",6],["R/P1Y",3]]){
    await $("freqDestino").selectOption(f);
    await $("freqRegla0").selectOption("media");await $("freqRegla1").selectOption("media");await show();
    const a=JSON.parse(await descargar("freqJson"));
    assert.equal(a.frecuencia,f);assert.equal(a.comunes.length,n);
    assert.equal(a.series[0].frecuencia_origen,"R/P3M");assert.equal(a.series[1].frecuencia_origen,"R/P1M");
    assert.ok(a.series.every(s=>s.naturaleza==="agregado"));
   }
   await $("freqPanel").getByRole("button",{name:"Hacer Y",exact:true}).click();
   assert.equal(JSON.parse(await descargar("freqJson")).series[0].id,"original:ipc");
   await $("freqModelo").click();
   assert.equal(await $("masivoMcoExploratorio").isChecked(),false);
   assert.ok(await $("masivoMcoRiesgo").isHidden());
   await $("masivoCompararModelo").click();await show();await $("freqReset").click();
   assert.ok(await $("freqSalida").isHidden());
   const h=await page.evaluate(async()=>{
    const r=await APP.masivo.api.armonizacion();
    return !!(r.historia_api.expo&&r.historia_api.impo);
   });
   if(h){
    await $("freqHistoria").check();
    for(const id of ["historia:expo","historia:impo"]){
     await $("freqBuscar").fill(id);
     await page.locator("#freqResultados button").filter({hasText:id+" ·"}).first().click();
     await page.waitForFunction(id=>document.querySelector("#freqSeries").textContent.includes(id),id);
    }
    await show();await ancho();
    const completa=JSON.parse(await descargar("freqJson"));
    assert.deepEqual(completa.series.map(x=>x.id),["historia:expo","historia:impo"]);
    assert.equal(completa.comunes[0],"1992-01-01");
    for(const x of completa.series)assert.ok(x.armonizacion.historia_api.anteriores===300);
    await $("freqModelo").click();await btn("Estimar MCO nativo").click();
    await page.waitForFunction(()=>APP.masivo.modelo.fit?.variables?.[0].id==="historia:expo");
    const fitHistoria=await page.evaluate(()=>APP.masivo.modelo.fit);
    assert.deepEqual(fitHistoria.fechas,completa.comunes);
    assert.ok(fitHistoria.variables.every(z=>z.armonizacion?.historia_api?.sha256));
    const y=completa.series[0].valores,x=completa.series[1].valores;
    assert.equal(y.length,completa.comunes.length);
    const promedio=a=>a.reduce((n,v)=>n+v,0)/a.length;
    const mx=promedio(x),my=promedio(y);
    const pendiente=x.reduce((n,v,i)=>n+(v-mx)*(y[i]-my),0)/x.reduce((n,v)=>n+(v-mx)**2,0);
    assert.ok(Math.abs(fitHistoria.resultado.b[1]-pendiente)<1e-8);
    assert.ok(Math.abs(fitHistoria.resultado.b[0]-(my-pendiente*mx))<1e-6);
    await $("masivoCompararModelo").click();await show();await $("freqReset").click();
    assert.equal(await $("freqHistoria").isChecked(),false);
    console.log("COMPARAR_HISTORIA_OK",engine,completa.comunes.length,"fechas, trazabilidad, pendiente y constante");
   }
   for(const id of ["eph:gini:total","eph:des:total"]){
    await $("freqBuscar").fill(id);
    await page.locator("#freqResultados button").first().waitFor();
    await $("freqBuscar").press("ArrowDown");
    assert.equal(await page.evaluate(()=>document.activeElement.parentElement.id),"freqResultados");
    await page.keyboard.press("Enter");
    await page.waitForFunction(id=>document.querySelector("#freqSeries").textContent.includes(id),id);
   }
   await show();await ancho();
   await $("freqBuscar").fill("eph:gini:total");
   await page.locator("#freqResultados button").first().click();
   await page.waitForFunction(()=>document.querySelector("#freqBusquedaEstado").textContent.includes("ya figura"));
   assert.equal(await page.locator("#freqSeries .freqSerie").count(),2);
   await $("freqBuscar").press("Escape");
   assert.ok(await $("freqMenu").isHidden());
   await btn("Quitar serie X1").click();
   assert.ok(await $("freqSalida").isHidden());
   if(engine==="chromium"){
    // Cuatro series reales. Sólo se prueba el calendario, sin interpretar la asociación.
    await $("freqReset").click();await $("freqEjemplo").click();await show();
    await $("freqDestino").selectOption("R/P1M");await $("freqEscala").selectOption("niv");
    await $("freqRegla0").selectOption("nivel_constante");await show();
    await $("freqDesde").fill("2019-01-01");await $("freqHasta").fill("2023-12-01");
    const ids=["64.2_POBLACION_NUA_0_0_38_9","112.1_IP_2004_A_9"];
    for(const [j,id] of ids.entries()){
     await $("freqBuscar").fill(id);
     await page.locator("#freqResultados button").filter({hasText:id}).first().click();
     await $("freqRegla"+(2+j)).selectOption("nivel_constante");
    }
    await show();await ancho();
    const cuatro=JSON.parse(await descargar("freqJson"));
    assert.deepEqual(cuatro.series.map(s=>s.frecuencia_origen),["R/P3M","R/P1M","R/P6M","R/P1Y"]);
    assert.equal(cuatro.comunes.length,60);
    assert.deepEqual(cuatro.series.map(s=>s.periodos_origen_comunes),[20,60,10,5]);
    for(const [j,id] of ids.entries()){
     const raw=await page.evaluate(async id=>(await APP.masivo.api.serie(id)).observaciones,id);
     const by=new Map(raw);
     cuatro.fechas.forEach((d,i)=>{
      const periodo=d.slice(0,4)+(j===0&&d.slice(5,7)>"06"?"-07-01":"-01-01");
      assert.equal(cuatro.series[2+j].valores[i],by.get(periodo));
     });
    }
    console.log("CUATRO_ORIGENES_OK",cuatro.comunes.length,cuatro.series.map(s=>s.periodos_origen_comunes));
    // Datos artificiales sólo en esta pestaña de prueba. Se prueba una restricción
    // con cobertura completa sin asumir que dos fuentes públicas son comparables.
    await $("freqReset").click();
    await page.evaluate(()=>{
     const api=APP.masivo.api,buscar=api.buscarUniversal,serie=api.serieUniversal;
     function make(id,f,paso,n,fn){
      const meta={id:"ensayo-"+id,titulo:"Ensayo "+id,frecuencia:f,vintage:"sintético",unidad:"u"};
      return {meta,observaciones:Array.from({length:n},(_,i)=>[new Date(Date.UTC(2018,paso*i,1)).toISOString().slice(0,10),fn(i)])};
     }
     const series=[make("anual","R/P1Y",12,7,i=>80+5*i+Math.sin(i)),make("semestral","R/P6M",6,14,i=>28+i+Math.cos(i*2))];
     api.buscarUniversal=async(q,opt)=>{
      if(!q.startsWith("ensayo-"))return buscar(q,opt);
      const items=series.map(s=>s.meta).filter(m=>m.id===q&&(!opt.frecuencia||opt.frecuencia===m.frecuencia));
      return {items,total:items.length};
     };
     api.serieUniversal=async id=>series.find(s=>s.meta.id===id)||serie(id);
    });
    for(const id of ["ensayo-anual","ensayo-semestral"]){
     await $("freqBuscar").fill(id);
     await page.locator("#freqResultados button").filter({hasText:id}).click();
     await page.waitForFunction(k=>document.getElementById("freqSeries").textContent.includes(k),id);
    }
    await $("freqDestino").selectOption("R/P6M");
    const y=page.locator('#freqSeries [aria-label="Serie Y"]');
    for(const method of ["cholette","denton","chow_lin"]){
     await y.locator("details > summary").click();
     await y.locator('[aria-label="Método Denton serie Y"]').selectOption(method);
     await y.locator('[aria-label="Restricción Denton serie Y"]').selectOption("sum");
     if(method==="chow_lin")await y.locator('[aria-label="Rho Chow-Lin serie Y"]').fill("0.3");
     await y.locator('input[type="search"]').fill("ensayo-semestral");
     await y.getByRole("button",{name:/Ensayo semestral/}).click();
     await y.getByRole("button",{name:/Aplicar .* serie Y/}).click();
     await y.locator('details:not([open])').waitFor({state:"attached"});
     await show();
     const data=JSON.parse(await descargar("freqJson")),conv=data.series[0].conversion;
     assert.ok(conv.regla.startsWith(method+"_"));assert.equal(conv.indicadores[0].id,"ensayo-semestral");
     assert.ok(data.advertencias.some(t=>t.includes("indicador auxiliar")));
     const v=data.series[0].valores;
     for(let j=0;j<7;j++)assert.ok(Math.abs(v[2*j]+v[2*j+1]-(80+5*j+Math.sin(j)))<1e-8);
    }
    await $("freqModelo").click();
    assert.match(await $("masivoMcoRiesgoDetalle").innerText(),/relación mecánica/);
    assert.equal(await $("masivoMcoExploratorio").isChecked(),false);
    console.log("AUXILIAR_UI_OK tres métodos anuales a semestrales con siete restricciones cada uno");
   }
   assert.deepEqual(errors,[]);
   console.log("FRECUENCIAS_UI_OK",JSON.stringify({engine,width,base:demo.base_comun,trimestres:demo.comunes.length,meses:m.comunes.length,origen:m.series[0].procedencia.length,inferencia:fit.riesgo_metodologico.inferencia}));
  }catch(e){
   console.error("Diagnóstico",engine,errors,await page.url());
   for(const id of ["freqBusquedaEstado","freqEstado","masivoMcoEstado"])console.error(id,await $(id).textContent({timeout:1500}).catch(()=>"sin panel"));
   throw e;
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
