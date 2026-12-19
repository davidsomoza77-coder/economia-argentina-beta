const {chromium}=require("playwright"),assert=require("node:assert/strict"),http=require("node:http"),fs=require("node:fs"),path=require("node:path");
(async()=>{const root=process.cwd(),server=http.createServer((req,res)=>{const p=path.join(root,decodeURIComponent(new URL(req.url,"http://localhost").pathname==="/"?"/index.html":new URL(req.url,"http://localhost").pathname));if(!p.startsWith(root+"/")||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);return res.end()}res.setHeader("Content-Type",p.endsWith(".js")?"text/javascript":p.endsWith(".json")?"application/json":p.endsWith(".html")?"text/html":"application/octet-stream");fs.createReadStream(p).pipe(res)});await new Promise(r=>server.listen(0,"127.0.0.1",r));const b=await chromium.launch();try{
 const page=await b.newPage(),err=[],req=[];page.on("pageerror",e=>err.push(e.message));page.on("request",r=>{if(r.url().includes("/series-masivas/"))req.push(r.url())});
 await page.route("https://**",r=>r.abort());await page.goto("http://127.0.0.1:"+server.address().port+"/#observatorio/cat",{waitUntil:"load"});await page.waitForFunction(()=>window.APP?.masivo);
 assert.equal(req.length,0,"no cargar base al abrir");
 await page.locator("#masivoPanel > summary").click();await page.waitForFunction(()=>document.querySelector("#masivoResultados button"));
 assert.equal(req.filter(x=>x.includes("/bloques/")).length,0);
 if(await page.locator("#masivoFiltros").count()){
   await page.locator("#masivoFiltros summary").click();await page.waitForFunction(()=>document.querySelector("#masivoResumen").textContent.includes("auditadas"));
   const expected=await page.evaluate(async()=>{const q=await APP.masivo.api.calidad();const r=await APP.masivo.api.buscar("",{frecuencia:"R/P1M",vigencia:"reciente",minObs:120,maxFaltantes:5,sinConstantes:true,calendarioValido:true,limit:200});if(r.items.some(s=>s.n<120||s.calidad.faltantes_pct>5||s.calidad.vigencia!=="reciente"||s.frecuencia!=="R/P1M"||s.calidad.constante))throw Error("filtro incoherente");return {total:r.total,auditadas:q.auditadas}});
   assert.ok(expected.auditadas>=19000);assert.ok(expected.total>0);
   await page.locator("#masivoPreset").click();await page.waitForFunction(n=>document.querySelector("#masivoEstado").textContent.startsWith(n.toLocaleString("es-AR")+" resultados"),expected.total);
   await page.locator("#masivoReset").click();
   if(await page.evaluate(()=>typeof APP.masivo.api.coincidencias==="function")){
     const sample=await page.evaluate(async()=>{const r=await APP.masivo.api.buscar("",{alerta:"coincidencia_valores",limit:1});return r.items[0]});assert.ok(sample);
     await page.evaluate(id=>APP.masivo.detalle(id),sample.id);await page.getByText("Perfil estadístico y alertas",{exact:true}).click();await page.getByRole("button",{name:"Ver series con valores coincidentes",exact:true}).click();await page.waitForFunction(()=>document.querySelector("#masivoFicha").textContent.includes("otras series"));
     const related=await page.evaluate(async id=>{const r=await APP.masivo.api.coincidencias(id,"coincidencia_valores");return r.total},sample.id);assert.equal(related,sample.calidad.coincidencia_valores.cantidad-1);
     await page.getByRole("button",{name:"Consultar revisiones de la última descarga",exact:true}).click();await page.waitForFunction(()=>document.querySelector("#masivoFicha").textContent.includes("Descarga anterior")||document.querySelector("#masivoFicha").textContent.includes("Sin comparación entre descargas"));
   }
   console.log("Filtros de calidad en navegador, universo "+expected.auditadas+", mensuales recientes 120+ y <=5% "+expected.total);
 }
 const m=await page.evaluate(async()=>{const a=APP.masivo.api;const r=await a.buscar("",{limit:200});for(const m of r.items){if(!/^(R\/P1M|month|monthly|mensual|M)$/i.test(m.frecuencia))continue;try{const s=await a.serie(m.id);APP.masivo.preparar(s);return m}catch{}}return null});assert.ok(m,"serie mensual compatible");
 await page.locator("#masivoQ").fill(m.id);await page.waitForFunction(id=>document.querySelector("#masivoResultados")?.textContent.includes(id)||document.querySelector("#masivoEstado")?.textContent.startsWith("1 resultados"),m.id);
 await page.locator("#masivoResultados button").first().click();await page.getByRole("button",{name:"Agregar al análisis",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector("#xpSel").innerText.includes("Catálogo")||APP.xpEstado()?.series?.some(z=>z.k.startsWith("mas_")));
 const result=await page.evaluate(()=>({selected:APP.xpEstado(),series:Object.keys(APP.SR.S).filter(k=>k.startsWith("mas_")),reg:[...document.querySelectorAll("#tsY option")].some(o=>o.value.startsWith("mas_"))}));
 assert.ok(result.series.length===1&&result.reg);
 if(await page.locator("#masivoNativo").count()){
  await page.waitForFunction(()=>APP.CH.masivoNativoCanvas?.data?.labels?.length>0);
  const annual=await page.evaluate(async()=>{const r=await APP.masivo.api.buscar("",{frecuencia:"R/P1Y",limit:100});for(const m of r.items){try{const s=await APP.masivo.api.serie(m.id);if(ECO_NATIVO.malla(s).length>=3)return m}catch{}}return null});assert.ok(annual,"serie anual real");
  await page.locator("#gq").fill(annual.id);
  await page.waitForFunction(id=>Array.from(document.querySelectorAll("#gqRes button")).some(b=>b.textContent.includes(id)||b.textContent.includes("R/P1Y")),annual.id);
  await page.locator("#gqRes button").filter({hasText:annual.titulo}).last().click();
  await page.waitForFunction(id=>document.querySelector("#masivoFicha")?.textContent.includes(id)&&APP.CH.masivoNativoCanvas?.data?.labels?.length>0,annual.id);
  await page.locator("#masivoNativoTr").selectOption("vi");
  const native=await page.evaluate(()=>({labels:APP.CH.masivoNativoCanvas.data.labels,info:document.querySelector("#masivoNativoInfo").textContent}));
  assert.ok(native.labels.length>=3&&native.info.includes("R/P1Y"));console.log("Búsqueda global y gráfico anual con transformación nativa: OK");
  await page.getByText("Cambiar periodicidad",{exact:true}).click();await page.locator("#masivoConvertF").selectOption("R/P3M");await page.locator("#masivoConvertRegla").selectOption("reparto_uniforme");await page.getByRole("button",{name:"Graficar periodicidad elegida",exact:true}).click();await page.waitForFunction(()=>document.querySelector("#masivoNativoInfo").textContent.includes("estimado")&&document.querySelector("#masivoNativoInfo").textContent.includes("R/P3M"));await page.getByRole("button",{name:"Restaurar frecuencia original",exact:true}).click();await page.waitForFunction(()=>document.querySelector("#masivoNativoInfo").textContent.includes("R/P1Y"));console.log("Selector anual a trimestral estimado y restauración: OK");
  if(await page.getByRole("button",{name:"Usar como Y en MCO nativo",exact:true}).count()){
   const pair=await page.evaluate(async()=>{const list=await APP.masivo.api.buscar("",{frecuencia:"R/P1Y",limit:120});const pool=[];for(const m of list.items){try{const s=await APP.masivo.api.serie(m.id);if(s.observaciones.length>=12)pool.push(s);if(pool.length>=12)break;}catch{}}for(const y of pool)for(const x of pool){if(y===x)continue;try{const f=ECO_NATIVO.estimar(ECO,[y,x],["niv","niv"],{se:"hc1"});if(f.fechas.length>=10&&Number.isFinite(f.resultado.r2))return [y.meta.id,x.meta.id];}catch{}}return null});
   assert.ok(pair,"par anual estimable");
   await page.evaluate(id=>APP.masivo.abrir(id),pair[0]);await page.getByRole("button",{name:"Usar como Y en MCO nativo",exact:true}).click();
   await page.evaluate(id=>APP.masivo.abrir(id),pair[1]);await page.getByRole("button",{name:"Añadir como X en MCO nativo",exact:true}).click();
   await page.getByRole("button",{name:"Abrir MCO nativo",exact:true}).click();await page.locator("#masivoMcoSe").selectOption("hc1");await page.getByRole("button",{name:"Estimar MCO nativo",exact:true}).click();
   await page.waitForFunction(()=>APP.masivo.modelo.fit?.frecuencia==="A");
   assert.equal(await page.locator("#masivoMcoSalida #masivoCoeficientes tbody tr").count(),2);
   const filasAnuales=await page.evaluate(()=>APP.masivo.modelo.fit.fechas.length);
   assert.equal(await page.locator("#masivoMcoSalida #masivoMuestra tbody tr").count(),Math.min(500,filasAnuales));
   console.log("MCO anual real desde catálogo a interfaz Econometría: OK");
   await page.evaluate(id=>APP.masivo.abrir(id),pair[0]);await page.getByText("Cambiar periodicidad",{exact:true}).click();await page.locator("#masivoConvertF").selectOption("R/P3M");await page.locator("#masivoConvertRegla").selectOption("reparto_uniforme");await page.getByRole("button",{name:"Usar conversión como Y",exact:true}).click();
   await page.evaluate(id=>APP.masivo.abrir(id),pair[1]);await page.getByText("Cambiar periodicidad",{exact:true}).click();await page.locator("#masivoConvertF").selectOption("R/P3M");await page.locator("#masivoConvertRegla").selectOption("reparto_uniforme");
   // El regresor anual sigue registrado: quitarlo antes de seleccionar su representación trimestral.
   await page.getByRole("button",{name:"Abrir MCO nativo",exact:true}).click();await page.getByRole("button",{name:"Quitar X1",exact:true}).click();
   await page.evaluate(id=>APP.masivo.abrir(id),pair[1]);await page.getByText("Cambiar periodicidad",{exact:true}).click();await page.locator("#masivoConvertF").selectOption("R/P3M");await page.locator("#masivoConvertRegla").selectOption("reparto_uniforme");await page.getByRole("button",{name:"Añadir conversión como X",exact:true}).click();await page.getByRole("button",{name:"Abrir MCO nativo",exact:true}).click();
   await page.getByRole("button",{name:"Estimar MCO nativo",exact:true}).click();await page.waitForFunction(()=>document.querySelector("#masivoMcoEstado").textContent.includes("aceptá expresamente"));assert.equal(await page.locator("#masivoMcoInferencia").isDisabled(),true);
   await page.locator("#masivoMcoExploratorio").check();await page.getByRole("button",{name:"Estimar MCO nativo",exact:true}).click();await page.waitForFunction(()=>APP.masivo.modelo.fit?.riesgo_metodologico?.inferencia==="omitida");
   await page.locator("#masivoMcoInferencia").check();await page.getByRole("button",{name:"Estimar MCO nativo",exact:true}).click();await page.waitForFunction(()=>APP.masivo.modelo.fit?.riesgo_metodologico?.inferencia==="convencional_condicional_no_validada");assert.ok(await page.getByText("p condicional",{exact:true}).count());
   await page.locator("#masivoMcoSe").selectOption("hac");assert.equal(await page.locator("#masivoMcoExploratorio").isChecked(),false);console.log("Consentimiento explícito y advertencia de inferencia condicional: OK");
  }
 }
 if(fs.existsSync(path.join(root,"armonizacion.json"))){
   const report=JSON.parse(fs.readFileSync(path.join(root,"armonizacion.json"),"utf8"));
   assert.equal(report.detalle.length,report.universo_original);assert.equal(Object.values(report.conteos).reduce((a,b)=>a+b,0),report.universo_original);
   const pilots=Object.values(report.canonicas);const fetched=await page.evaluate(async()=>{const z=await APP.masivo.api.armonizacion();return {n:z.detalle.length,p:Object.keys(z.canonicas).length}});assert.equal(fetched.n,report.universo_original);assert.equal(fetched.p,pilots.length);
   if(pilots.length){const p=pilots[0];await page.evaluate(id=>APP.masivo.abrir(id),p.meta.id);await page.getByText("Armonización con catálogo original",{exact:true}).click();await page.getByRole("button",{name:"Graficar serie armonizada",exact:true}).click();await page.waitForFunction(()=>document.querySelector("#masivoNativoTitulo").textContent.includes("piloto armonizado"));await page.getByRole("button",{name:"Volver al gráfico de fuente",exact:true}).click();}
   if(pilots.length>=2){const [y,x]=pilots;const n=await page.evaluate(async ids=>{const s=await Promise.all(ids.map(id=>APP.masivo.api.canonica(id)));const f=ECO_NATIVO.estimar(ECO,s,["niv","niv"],{se:"hc1"});if(!f.variables.every(x=>x.armonizacion?.politica==="piloto-v1"))throw Error("Sin procedencia");return f.fechas.length},[y.meta.id,x.meta.id]);assert.ok(n>=24);}
   console.log("Auditoría real de "+report.alias_registrados+" correspondencias y "+pilots.length+" pilotos canónicos: OK");
 }
 const mixed=await page.evaluate(async()=>{const y=await APP.masivo.originalNativo("ipc",false),x=await APP.masivo.originalNativo("tc");const f=ECO_NATIVO.estimar(ECO,[y,x],["vi","vi"],{se:"hc1"});return {n:f.fechas.length,ids:f.variables.map(z=>z.id),freq:f.frecuencia,canonical:x.meta.canonico===true}});assert.ok(mixed.n>24);assert.equal(mixed.freq,"M");assert.equal(mixed.ids[0],"original:ipc");assert.ok(mixed.canonical);
 await page.getByRole("button",{name:"Abrir MCO nativo",exact:true}).click();await page.getByRole("button",{name:"Limpiar",exact:true}).click();await page.getByText("Agregar indicadores del catálogo original",{exact:true}).click();await page.locator("#masivoOriginalQ").fill("ipc");await page.locator("#masivoOriginalResultados button").first().click();await page.waitForFunction(()=>APP.masivo.modelo.y?.s?.meta?.id==="original:ipc");await page.locator('[aria-label="Periodicidad Y"]').selectOption("R/P3M");await page.locator('[aria-label="Regla temporal Y"]').selectOption("media");await page.getByRole("button",{name:"Aplicar frecuencia Y",exact:true}).click();await page.waitForFunction(()=>APP.masivo.modelo.y?.s?.meta?.frecuencia==="R/P3M");console.log("MCO mixto original/canónico y selector temporal dentro del modelo: OK");
 const unified=await page.evaluate(async()=>{const a=APP.masivo.api,r=await a.buscarUniversal("recaud_iva"),tc=await a.buscarUniversal("tc"),o=await a.buscarUniversal("",{origen:"original",limit:1}),m=await a.buscarUniversal("",{origen:"masiva",frecuencia:"R/P1Y",limit:1});const s=await a.serieUniversal(tc.items[0].id);return {universe:tc.universo,canonical:s.meta.canonico===true,tc:tc.items[0],fiscal:r.items[0],orig:o.total,annual:m.total}});assert.ok(unified.universe>=19537&&unified.canonical&&unified.tc.clave_original==="tc"&&unified.orig>0&&unified.annual>0);
 await page.getByText("Buscar en todos los catálogos",{exact:true}).click();
 const source=page.locator("#masivoOrigen"),search=page.locator("#masivoUniversalQ"),rows=page.locator("#masivoUniversalResultados > [role=group]");
 await source.selectOption("eph");
 await page.waitForFunction(()=>document.querySelector("#masivoUniversalResultados")?.textContent.includes("eph · Trimestral"));
 assert.equal(await rows.count(),15);
 await search.focus();await search.press("ArrowDown");
 assert.ok(await rows.first().locator("button").first().evaluate(x=>x===document.activeElement));
 await page.keyboard.press("ArrowDown");assert.ok(await rows.nth(1).locator("button").first().evaluate(x=>x===document.activeElement));
 await page.keyboard.press("Escape");assert.ok(await search.evaluate(x=>x===document.activeElement));
 await search.fill("sinCoincidenciaParaEstaPrueba");
 await page.getByRole("button",{name:"Restablecer búsqueda",exact:true}).click();
 assert.equal(await source.inputValue(),"");assert.equal(await search.inputValue(),"");
 if(await page.evaluate(async()=>!!(await APP.masivo.api.armonizacion()).historia_api.expo)){
  await source.selectOption("historia");
  await search.fill("historia:expo");
  const larga=page.locator('#masivoUniversalResultados [role="group"][aria-label$=" · historia:expo"]');
  await larga.getByRole("button",{name:"Usar como Y",exact:true}).click();
  await page.waitForFunction(()=>APP.masivo.modelo.y?.s.meta.id==="historia:expo");
  assert.equal(await page.evaluate(()=>APP.masivo.modelo.y.s.meta.inicio),"1992-01-01");
  await source.selectOption("original");await search.fill("original:expo");
  const corta=page.locator('#masivoUniversalResultados [role="group"][aria-label$=" · original:expo"]');
  await corta.getByRole("button",{name:"Añadir como X",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector("#masivoUniversalEstado").textContent.includes("ya está seleccionada"));
  assert.ok(await page.evaluate(()=>!APP.masivo.modelo.x.some(z=>z.s.meta.id==="original:expo")));
  await source.selectOption("");await search.fill("");
  await page.waitForFunction(()=>document.querySelector("#masivoUniversalEstado").textContent.includes("series disponibles"));
  console.log("SELECTOR_HISTORIA_OK · extensión explícita y detección de la misma identidad en Y y X");
 }
 console.log("Catálogo universal · filtrado por origen, teclado y recuperación de búsqueda vacía OK");
 await page.locator("#masivoUniversalQ").fill("tc");await page.waitForFunction(()=>document.querySelector("#masivoUniversalResultados")?.textContent.includes("armonizada"));await page.locator("#masivoUniversalResultados button").first().click();await page.waitForFunction(()=>APP.masivo.modelo.y?.s?.meta?.clave_original==="tc");assert.ok(await page.evaluate(()=>APP.masivo.modelo.y.s.meta.canonico));console.log("Buscador integrado de MCO: "+unified.universe+" representaciones, "+unified.orig+" originales no fusionadas; selección canónica OK");

 // Deterministic browser fixture: real DOM, picker, solver and MCO; synthetic inputs only.
 await page.getByRole("button",{name:"Limpiar",exact:true}).click();
 await page.evaluate(()=>{
  const a=APP.masivo.api,search=a.buscarUniversal,load=a.serieUniversal;
  const y={meta:{id:"fixture-y",titulo:"Fixture Denton anual",frecuencia:"R/P1Y",unidad:"u",vintage:"fixture"},observaciones:[[ "2020-01-01",100],["2021-01-01",160],["2022-01-01",130]]};
  const x={meta:{id:"fixture-x",titulo:"Fixture Denton auxiliar",frecuencia:"R/P3M",unidad:"u",vintage:"fixture"},observaciones:Array.from({length:12},(_,i)=>[(2020+Math.floor(i/4))+"-"+String(1+3*(i%4)).padStart(2,"0")+"-01",10+i+(i%3)])};
  a.buscarUniversal=async(q,o={})=>{if(!q.startsWith("fixture-denton"))return search(q,o);const items=[y,x].map(s=>({...s.meta,origen:"fixture"})).filter(m=>!o.frecuencia||m.frecuencia===o.frecuencia);return {items,total:items.length,universo:2,armonizadas:0};};
  a.serieUniversal=async id=>id===y.meta.id?y:id===x.meta.id?x:load(id);
 });
 await page.locator("#masivoUniversalF").selectOption("R/P1Y");
 await page.locator("#masivoUniversalQ").fill("fixture-denton");
 await page.waitForFunction(()=>document.querySelector("#masivoUniversalResultados")?.textContent.includes("Fixture Denton anual"));
 await page.locator("#masivoUniversalResultados").getByRole("button",{name:"Usar como Y",exact:true}).click();
 await page.locator('[aria-label="Periodicidad Y"]').selectOption("R/P3M");
 await page.getByText("Desagregar con indicador auxiliar (estimado)",{exact:true}).click();
 await page.locator('[aria-label="Indicador auxiliar Y"]').fill("fixture-denton");
 const suggestions=page.locator('[aria-label="Resultados auxiliar Y"]');
 await suggestions.getByRole("button",{name:/Fixture Denton auxiliar/}).waitFor();
 assert.equal(await suggestions.getByRole("button",{name:/anual/}).count(),0);
 await suggestions.getByRole("button",{name:/Fixture Denton auxiliar/}).click();
 await page.locator('[aria-label="Variante Denton Y"]').selectOption("proportional");
 await page.locator('[aria-label="Restricción Denton Y"]').selectOption("sum");
 await page.getByRole("button",{name:"Aplicar Denton Y",exact:true}).click();
 await page.waitForFunction(()=>APP.masivo.modelo.y?.s.meta.conversion?.indicador?.id==="fixture-x");
 const vals=await page.evaluate(()=>APP.masivo.modelo.y.s.observaciones.map(x=>x[1]));
 for(let i=0;i<3;i++)assert.ok(Math.abs(vals.slice(i*4,i*4+4).reduce((a,b)=>a+b,0)-[100,160,130][i])<1e-8);
 await page.locator("#masivoUniversalF").selectOption("R/P3M");
 await page.waitForFunction(()=>document.querySelector("#masivoUniversalResultados")?.textContent.includes("Fixture Denton auxiliar"));
 await page.locator("#masivoUniversalResultados").getByRole("button",{name:"Añadir como X",exact:true}).click();
 await page.getByRole("button",{name:"Estimar MCO nativo",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector("#masivoMcoEstado").textContent.includes("aceptá expresamente"));
 await page.locator("#masivoMcoExploratorio").check();
 await page.getByRole("button",{name:"Estimar MCO nativo",exact:true}).click();
 await page.waitForFunction(()=>APP.masivo.modelo.fit?.riesgo_metodologico?.inferencia==="omitida");
 console.log("Denton en navegador (fixture sintético): búsqueda filtrada, conservación y consentimiento OK");

 // Chow-Lin multivariate UI fixture, independent from the preceding Denton fixture.
 await page.getByRole("button",{name:"Limpiar",exact:true}).click();
 await page.evaluate(()=>{
  const a=APP.masivo.api,search=a.buscarUniversal,load=a.serieUniversal;
  const y={meta:{id:"cl-y",titulo:"Fixture Chow anual",frecuencia:"R/P1Y",unidad:"u",vintage:"cl-v1"},observaciones:Array.from({length:9},(_,i)=>[(2000+i)+"-01-01",100+5*i+4*Math.sin(i)])};
  const xs=[0,1].map(j=>({meta:{id:"cl-x"+j,titulo:"Fixture Chow auxiliar "+j,frecuencia:"R/P3M",unidad:"u",vintage:"cl-v2"},observaciones:Array.from({length:36},(_,i)=>[(2000+Math.floor(i/4))+"-"+String(1+3*(i%4)).padStart(2,"0")+"-01",j?20+Math.cos(i/3)+i*i*.02:10+i*.4+Math.sin(i)])}));
  const pool=[y,...xs];
  a.buscarUniversal=async(q,o={})=>{if(q!=="fixture-chow")return search(q,o);const items=pool.map(s=>({...s.meta,origen:"fixture"})).filter(m=>!o.frecuencia||m.frecuencia===o.frecuencia);return {items,total:items.length,universo:3,armonizadas:0};};
  a.serieUniversal=async id=>pool.find(s=>s.meta.id===id)||load(id);
 });
 await page.locator("#masivoUniversalF").selectOption("R/P1Y");
 await page.locator("#masivoUniversalQ").fill("fixture-chow");
 await page.waitForFunction(()=>document.querySelector("#masivoUniversalResultados")?.textContent.includes("Fixture Chow anual"));
 await page.locator("#masivoUniversalResultados").getByRole("button",{name:"Usar como Y",exact:true}).click();
 await page.locator('[aria-label="Periodicidad Y"]').selectOption("R/P3M");
 await page.getByText("Desagregar con indicador auxiliar (estimado)",{exact:true}).click();
 await page.locator('[aria-label="Método Denton Y"]').selectOption("chow_lin");
 for(let j=0;j<2;j++){
  await page.locator('[aria-label="Indicador auxiliar Y"]').fill("fixture-chow");
  await page.locator('[aria-label="Resultados auxiliar Y"]').getByRole("button",{name:"Fixture Chow auxiliar "+j+" · cl-x"+j,exact:true}).click();
 }
 assert.equal(await page.locator('[aria-label="Auxiliares Chow-Lin Y"] button').count(),2);
 await page.locator('[aria-label="Rho Chow-Lin Y"]').fill("0.6");
 await page.locator('[aria-label="Restricción Denton Y"]').selectOption("sum");
 await page.getByRole("button",{name:"Aplicar Chow-Lin Y",exact:true}).click();
 await page.waitForFunction(()=>APP.masivo.modelo.y?.s.meta.conversion?.ajuste?.rho===.6);
 const cl=await page.evaluate(()=>APP.masivo.modelo.y.s);
 assert.equal(cl.meta.conversion.indicadores.length,2);assert.equal(cl.meta.conversion.ajuste.beta.length,3);
 for(let i=0;i<9;i++)assert.ok(Math.abs(cl.observaciones.slice(i*4,i*4+4).reduce((a,b)=>a+b[1],0)-(100+5*i+4*Math.sin(i)))<1e-8);
 await page.locator("#masivoUniversalF").selectOption("R/P3M");
 await page.waitForFunction(()=>document.querySelector("#masivoUniversalResultados")?.textContent.includes("Fixture Chow auxiliar 0"));
 await page.locator("#masivoUniversalResultados").getByRole("button",{name:"Añadir como X",exact:true}).first().click();
 await page.getByRole("button",{name:"Estimar MCO nativo",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector("#masivoMcoEstado").textContent.includes("aceptá expresamente"));
 await page.locator("#masivoMcoExploratorio").check();
 await page.getByRole("button",{name:"Estimar MCO nativo",exact:true}).click();
 await page.waitForFunction(()=>APP.masivo.modelo.fit?.riesgo_metodologico?.inferencia==="omitida");
 console.log("Chow-Lin multivariado en navegador: selección, GLS, restricciones y consentimiento OK");

 // Universal 2SLS: reuse synthetic quarterly indicators; native annual Y converted by Chow-Lin.
 await page.locator("#masivoMetodo").selectOption("iv");
 await page.locator('[aria-label="Rol IV X1"]').selectOption("en");
 await page.locator("#masivoUniversalResultados").getByRole("button",{name:"Añadir como X",exact:true}).nth(1).click();
 await page.waitForFunction(()=>APP.masivo.modelo.x.length===2);
 await page.locator('[aria-label="Rol IV X2"]').selectOption("z");
 await page.getByRole("button",{name:"Estimar 2SLS nativo",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector("#masivoMcoEstado").textContent.includes("aceptá expresamente"));
 await page.locator("#masivoMcoExploratorio").check();
 await page.getByRole("button",{name:"Estimar 2SLS nativo",exact:true}).click();
 await page.waitForFunction(()=>APP.masivo.modelo.fit?.metodo==="2SLS"&&APP.masivo.modelo.fit?.riesgo_metodologico?.inferencia==="omitida");
 assert.equal(await page.evaluate(()=>APP.masivo.modelo.fit.variables[2].rol),"Z1");
 console.log("2SLS universal en navegador: roles, transformación, consentimiento y resultado OK");
 // The previous fixture intentionally uses constructed Y; this checks routing, not causal validity.

 // Dynamic methods reuse the same selected and transformed series.
 await page.locator("#masivoMetodo").selectOption("var");
 await page.locator("#masivoOrdenP").fill("1");
 await page.getByRole("button",{name:"Estimar VAR nativo",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector("#masivoMcoEstado").textContent.includes("aceptá expresamente"));
 await page.locator("#masivoMcoExploratorio").check();
 await page.getByRole("button",{name:"Estimar VAR nativo",exact:true}).click();
 await page.waitForFunction(()=>APP.masivo.modelo.fit?.metodo==="VAR");
 assert.equal(await page.evaluate(()=>APP.masivo.modelo.fit.resultado.K),3);
 await page.locator("#masivoMetodo").selectOption("ardl");
 await page.locator("#masivoOrdenP").fill("1");
 await page.locator("#masivoOrdenQ").fill("1");
 await page.locator("#masivoMcoExploratorio").check();
 await page.getByRole("button",{name:"Estimar ARDL nativo",exact:true}).click();
 await page.waitForFunction(()=>APP.masivo.modelo.fit?.metodo==="ARDL");
 assert.equal(await page.evaluate(()=>APP.masivo.modelo.fit.resultado.b.length),6);
 console.log("VAR y ARDL universales en navegador: selección, orden, calendario y consentimiento OK");

 // FGLS on the common selected sample, with explicit consent.
 await page.locator("#masivoMetodo").selectOption("fgls");
 await page.getByRole("button",{name:"Estimar FGLS nativo",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector("#masivoMcoEstado").textContent.includes("aceptá expresamente"));
 await page.locator("#masivoMcoExploratorio").check();
 await page.getByRole("button",{name:"Estimar FGLS nativo",exact:true}).click();
 await page.waitForFunction(()=>APP.masivo.modelo.fit?.metodo==="FGLS");
 assert.equal(await page.evaluate(()=>APP.masivo.modelo.fit.resultado.se),undefined);
 // Use native quarterly series for a real external Python round trip.
 await page.getByRole("button",{name:"Limpiar",exact:true}).click();
 await page.locator("#masivoUniversalResultados").getByRole("button",{name:"Usar como Y",exact:true}).first().click();
 await page.waitForFunction(()=>APP.masivo.modelo.y?.s.meta.id==="cl-x0");
 const py=path.resolve(__dirname,"../tools-beta/estimar_universal.py");
 async function roundtrip(method){
  await page.getByRole("button",{name:"Estimar "+method+" (preparar solicitud) nativo",exact:true}).click();
  await page.waitForFunction(m=>APP.masivo.modelo.solicitud?.metodo===m,method);
  const solicitud=await page.evaluate(()=>APP.masivo.modelo.solicitud);
  const tmp=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"ecoarg-py-"));
  try{
   const input=path.join(tmp,"input.json"),output=path.join(tmp,"output.json");
   fs.writeFileSync(input,JSON.stringify(solicitud));
   require("node:child_process").execFileSync("python",[py,input,output],{timeout:60000});
   await page.locator("#masivoPythonResultado").setInputFiles(output);
   await page.waitForFunction(m=>APP.masivo.modelo.fit?.metodo===m,method);
   assert.equal(await page.evaluate(()=>APP.masivo.modelo.fit.resultado.pronostico_12.length),12);
   const wrong=JSON.parse(fs.readFileSync(output,"utf8"));wrong.solicitud.variables[0].id="incorrecto";
   fs.writeFileSync(output,JSON.stringify(wrong));
   await page.locator("#masivoPythonResultado").setInputFiles(output);
   await page.waitForFunction(()=>document.querySelector("#masivoMcoEstado").textContent.includes("incompatible"));
  }finally{fs.rmSync(tmp,{recursive:true,force:true})}
 }
 await page.locator("#masivoMetodo").selectOption("arima");
 await page.locator("#masivoOrdenP").fill("0");
 await page.locator("#masivoOrdenQ").fill("0");
 await roundtrip("ARIMA");
 await page.locator("#masivoUniversalResultados").getByRole("button",{name:"Añadir como X",exact:true}).nth(1).click();
 await page.waitForFunction(()=>APP.masivo.modelo.x.length===1);
 await page.locator("#masivoMetodo").selectOption("vecm");
 await page.locator("#masivoOrdenP").fill("0");
 await roundtrip("VECM");
 console.log("FGLS y Python en navegador: cálculo, intercambio real, pronósticos y rechazo de resultados incompatibles OK");

 // Universal micro-macro join through the actual picker; synthetic data only.
 await page.evaluate(()=>{
  const q=APP.MQ.slice(0,3),api=APP.masivo.api,search=api.buscarUniversal,load=api.serieUniversal;
  const series={meta:{id:"fixture-micro-macro",titulo:"Fixture macro EPH",frecuencia:"R/P3M",vintage:"fixture-v1",unidad:"u"},observaciones:q.map((k,i)=>[k.slice(0,4)+"-"+String(1+3*(Number(k.at(-1))-1)).padStart(2,"0")+"-01",i+1])};
  api.buscarUniversal=async(q,o)=>q==="fixture-micro-macro"?{items:[series.meta],total:1,universo:1,armonizadas:0}:search(q,o);
  api.serieUniversal=async id=>id===series.meta.id?series:load(id);
  window.EPH_Q=window.EPH_Q||{};
  for(let t=0;t<3;t++){const b={ed:[],sx:[],rg:[],es:[],y:[],w:[],wi:[],ag:[],co:[],fo:[],h:[],ne:[]};for(let i=0;i<60;i++){const age=20+i%35;b.ed.push(age);b.sx.push(1+i%2);b.rg.push(1);b.es.push(1);b.y.push(100+3*age+20*t+Math.sin(i));b.w.push(1+i%3);b.wi.push(1+i%3);b.ag.push(1+i%5);b.co.push(3);b.fo.push(1);b.h.push(40);b.ne.push(4);}window.EPH_Q[q[t]]=b;}
 });
 await page.evaluate(()=>{location.hash="#microdatos";});
 await page.locator("#mdSub").waitFor({state:"visible"});
 await page.evaluate(()=>APP.microRestaurar({metodo:"mco",y:"ingreso",x:["edad"],q:APP.MQ.slice(0,3),sexo:0,region:0,edadMin:18,edadMax:65,peso:"auto",se:"hc1",deflactor:"nominal"}));
 await page.locator("#microLab").waitFor({state:"visible"});
 await page.getByText("Agregar variable macroeconómica (opcional)",{exact:true}).click();
 await page.getByText("Buscar macro en todos los catálogos",{exact:true}).click();
 await page.locator("#miMacroUF").selectOption("R/P3M");
 await page.locator("#miMacroUQ").fill("fixture-micro-macro");
 await page.locator("#miMacroUSearch").click();
 await page.locator("#miMacroUResults button").first().click();
 page.once("dialog",d=>d.accept());
 await page.locator("#miRun").click();
 await page.waitForFunction(()=>APP.microResultado?.spec.macroUniversal?.id==="fixture-micro-macro");
 assert.equal(await page.evaluate(()=>APP.microResultado.inferencia),false);
 assert.deepEqual(await page.evaluate(()=>APP.microResultado.trimestres.map(t=>t.macro)),[1,2,3]);
 assert.equal(await page.evaluate(()=>APP.microResultado.spec.macroUniversal.vintage),"fixture-v1");
 console.log("EPH universal en navegador: búsqueda, vinculación trimestral, ponderación e inferencia omitida OK");

 // Extend the synthetic micro-macro fixture to four cuts and a second independent series.
 await page.evaluate(()=>{
  const q=APP.MQ.slice(0,4),api=APP.masivo.api,search=api.buscarUniversal,load=api.serieUniversal;
  const make=(id,vals)=>({meta:{id,titulo:id,frecuencia:"R/P3M",vintage:"v2"},observaciones:q.map((k,i)=>[k.slice(0,4)+"-"+String(1+3*(Number(k.at(-1))-1)).padStart(2,"0")+"-01",vals[i]])});
  const pool=[make("multi-a",[1,3,2,4]),make("multi-b",[2,1,4,3])];
  api.buscarUniversal=async(q,o)=>q==="fixture-multi"?{items:pool.map(s=>s.meta),total:2,universo:2,armonizadas:0}:search(q,o);
  api.serieUniversal=async id=>pool.find(s=>s.meta.id===id)||load(id);
  window.EPH_Q[q[3]]=window.EPH_Q[q[0]];
 });
 await page.locator("#miHasta").selectOption(await page.evaluate(()=>APP.MQ[3]));
 await page.locator("#miMacroUClear").click();
 await page.locator("#miMacroUQ").fill("fixture-multi");
 await page.locator("#miMacroUSearch").click();
 await page.locator("#miMacroUResults button").nth(0).click();
 await page.locator("#miMacroUResults button").nth(1).click();
 page.once("dialog",d=>d.accept());await page.locator("#miRun").click();
 await page.waitForFunction(()=>APP.microResultado?.spec.macroUniversales?.length===2);
 assert.equal(await page.evaluate(()=>APP.microResultado.inferencia),false);
 assert.deepEqual(await page.evaluate(()=>APP.microResultado.trimestres[0].macros),[1,2]);
 console.log("EPH multimacro en navegador: selección múltiple y muestra trimestral OK");

 // Real published EPH history, real official IPC; no synthetic EPH rows in this route.
 await page.evaluate(()=>APP.irEconometria("ts"));
 await page.locator("#masivoMco").waitFor({state:"visible"});
 await page.getByRole("button",{name:"Limpiar",exact:true}).click();
 await page.locator("#masivoMetodo").selectOption("mco");
 await page.locator("#masivoEphPicker > summary").click();
 await page.waitForFunction(()=>document.querySelector("#masivoEphEstado").textContent.includes("41 trimestres válidos"));
 await page.locator("#masivoEphReal").selectOption("real");
 await page.waitForFunction(()=>document.querySelector("#masivoEphEstado").textContent.includes("ARS de 2026T2"));
 await page.getByRole("button",{name:"Usar EPH como Y",exact:true}).click();
 const eph=await page.evaluate(()=>APP.masivo.modelo.y.s);
 assert.equal(eph.meta.frecuencia,"R/P3M");assert.equal(eph.observaciones.length,41);assert.ok(eph.meta.n>=30);
 assert.equal(eph.meta.deflactacion.base,"2026T2");
 const base=await page.evaluate(()=>window.EPH_SERIES.nat.at(-1).y_f);
 assert.ok(Math.abs(eph.observaciones.at(-1)[1]-base)<1e-6);
 await page.locator("#masivoEphIndicador").selectOption("des");
 await page.waitForFunction(()=>document.querySelector("#masivoEphEstado").textContent.includes("41 trimestres válidos"));
 await page.getByRole("button",{name:"Añadir EPH como X",exact:true}).click();
 await page.getByRole("button",{name:"Estimar MCO nativo",exact:true}).click();
 await page.waitForFunction(()=>APP.masivo.modelo.fit?.estructura?.tipo==="serie_temporal");
 assert.ok(await page.evaluate(()=>APP.masivo.modelo.fit.fechas.length>=30));
 assert.equal(await page.evaluate(()=>APP.masivo.modelo.fit.variables[0].deflactacion.base),"2026T2");
 console.log("EPH agregada histórica en navegador: 41 trimestres, IPC real y MCO trimestral OK");
 const mixedEPH=await page.evaluate(async()=>{const N=ECO_NATIVO,s=N.serieEPH(EPH_SERIES,"y_f","total",ECO_MANIF?.id),ipc=await APP.masivo.originalNativo("ipc",false),q=N.convertir(ipc,"R/P3M","media"),r=N.estimar(ECO,[s,q],["vp","vp"],{se:"hac"});return {n:r.fechas.length,f:r.frecuencia,b:r.resultado.b,ids:r.variables.map(v=>v.id)};});
 assert.ok(mixedEPH.n>=30);assert.equal(mixedEPH.f,"T");assert.ok(mixedEPH.b.every(Number.isFinite));assert.deepEqual(mixedEPH.ids[0],"eph:y_f:total");
 console.log("EPH + IPC oficial: variación de ingreso nominal y del IPC promedio trimestral, MCO HAC OK");

 // Historical EPH is discoverable without registering any duplicate.
 const hist=await page.evaluate(async()=>{const api=APP.masivo.api,r=await api.buscarUniversal("eph:y_f:total",{origen:"eph"}),s=await api.serieUniversal("eph:y_f:total");return {n:s.meta.n,id:r.items[0]?.id}});
 assert.equal(hist.n,41);assert.equal(hist.id,"eph:y_f:total");
 // A controlled custom cut fixture, not real historical microdata.
 await page.evaluate(()=>{for(const k of APP.MQ){const n=40;window.EPH_Q[k]={ed:Array(n).fill(35),sx:Array(n).fill(2),rg:Array(n).fill(1),es:Array(n).fill(1),co:Array(n).fill(3),fo:Array(n).fill(1),y:Array.from({length:n},(_,i)=>i+1),wi:Array(n).fill(2)};}});
 await page.locator("#masivoEphIndicador").selectOption("y_f");
 await page.locator("#masivoEphReal").selectOption("nominal");
 await page.locator("#masivoEphCustom > summary").click();
 await page.locator("#masivoEphEst").selectOption("mediana");
 await page.locator("#masivoEphPop").selectOption("formales");
 await page.locator("#masivoEphSexo").selectOption("2");
 await page.getByRole("button",{name:"Calcular indicador personalizado",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector("#masivoEphEstado").textContent.includes("9 trimestres válidos"));
 await page.getByRole("button",{name:"Guardar serie en catálogo universal",exact:true}).click();
 await page.waitForFunction(()=>APP.masivo.api.derivadas().length===1);
 const saved=await page.evaluate(async()=>{const api=ECO_MASIVO.crear(),z=api.derivadas()[0],res=await api.buscarUniversal(z.meta.id,{origen:"derivada"}),loaded=await api.serieUniversal(z.meta.id);return {id:z.meta.id,found:res.items[0]?.id,v:loaded.observaciones[0][1],n:loaded.meta.n,p:loaded.meta.derivacion.ponderador}});
 assert.equal(saved.id,saved.found);assert.equal(saved.v,20);assert.equal(saved.n,9);assert.equal(saved.p,"PONDIIO");
 await page.getByRole("button",{name:"Usar guardada como Y",exact:true}).click();
 assert.equal(await page.evaluate(()=>APP.masivo.modelo.y.s.meta.id),saved.id);
 await page.evaluate(id=>APP.masivo.api.eliminarDerivada(id),saved.id);
 console.log("EPH personalizada y registro local: cálculo, búsqueda, recuperación y selección OK");
 // Reload actual recent bases after the synthetic fixture, then include all audited historical cuts.
 await page.evaluate(()=>{for(const k of APP.MQ)delete window.EPH_Q[k];});
 await page.locator("#masivoEphHistoria").selectOption("historica");
 await page.getByRole("button",{name:"Calcular indicador personalizado",exact:true}).click();
 const expected=await page.evaluate(async()=>{const m=await fetch("eph-historica/manifiesto.json").then(r=>r.json());return {n:new Set([...Object.keys(m.archivos),...APP.MQ]).size,total:EPH_SERIES.q.length,id:m.id};});
 assert.equal(expected.n,41);assert.equal(expected.total,41);
 await page.waitForFunction(n=>document.querySelector("#masivoEphEstado").textContent.includes(n+" trimestres válidos"),expected.n,{timeout:90000});
 await page.getByRole("button",{name:"Usar EPH como Y",exact:true}).click();
 const full=await page.evaluate(()=>APP.masivo.modelo.y.s);
 assert.equal(full.observaciones.length,expected.total);assert.equal(full.meta.n,expected.n);
 assert.equal(full.meta.derivacion.historia.manifest,expected.id);
 assert.equal(full.observaciones.filter(x=>x[1]===null).length,expected.total-expected.n);
 assert.ok(full.observaciones.find(x=>x[0]==="2016-04-01")[1]>0);
 assert.equal(full.meta.inicio,"2016-04-01");assert.equal(full.meta.fin,"2026-04-01");
 const equivalent=await page.evaluate(async()=>{const N=ECO_NATIVO,ks=APP.MQ.slice(0,2),B=Object.fromEntries(ks.map(k=>[k,window.EPH_Q[k]])),op={estadistico:"mediana",poblacion:"formales",sexo:2};const a=N.serieEPHPersonalizada(B,op,"fixture"),b=await N.serieEPHPersonalizadaSecuencial(ks,async k=>B[k],op,"fixture");return JSON.stringify(a)===JSON.stringify(b);});
 assert.equal(equivalent,true);
 // Quarterly macro regression uses exactly one observation per period and preserves provenance.
 const mixedHistorical=await page.evaluate(async()=>{const N=ECO_NATIVO,y=APP.masivo.modelo.y.s,ipc=await APP.masivo.originalNativo("ipc",false),x=N.convertir(ipc,"R/P3M","media"),f=N.estimar(ECO,[y,x],["vp","vp"],{se:"hac"});return {n:f.fechas.length,estructura:f.estructura.tipo,manifest:f.variables[0].derivacion.historia.manifest,b:f.resultado.b};});
 assert.ok(mixedHistorical.n>=30);assert.equal(mixedHistorical.estructura,"serie_temporal");assert.equal(mixedHistorical.manifest,expected.id);assert.ok(mixedHistorical.b.every(Number.isFinite));
 console.log("EPH completa: equivalencia secuencial y regresión macro trimestral con trazabilidad OK");
 console.log("EPH histórica individual en navegador: "+expected.n+" cortes reales, faltantes explícitos, huellas y cálculo ponderado OK");


 await page.evaluate(()=>APP.irEconometria("pan"));
 await page.locator("#puOrigen").waitFor({state:"visible"});
 await page.getByRole("button",{name:"Estimar panel universal",exact:true}).click();
 await page.waitForFunction(()=>APP.panelUniversal.resultado?.estructura?.unidad==="aglomerado-periodo");
 const geographic=await page.evaluate(()=>APP.panelUniversal.resultado);
 assert.ok(geographic.g>=20&&geographic.t>=30&&geographic.b.every(Number.isFinite));assert.equal(geographic.inferencia,"CR1_por_unidad");
 await page.locator("#puOrigen").selectOption("propio");
 const data=["unidad\tperiodo\tY\tX1",...Array.from({length:24},(_,i)=>{const g=Math.floor(i/6),t=i%6,x=t*t+g*t;return [g,t,3*x+2*g+t,x].join("\t");})].join("\n");
 await page.locator("#puDatos").fill(data);
 await page.getByRole("button",{name:"Estimar panel universal",exact:true}).click();
 assert.match(await page.locator("#puEstado").textContent(),/identidad/);
 await page.locator("#puFuente").fill("Datos sintéticos de prueba");
 await page.locator("#puIdentidad").check();await page.locator("#puTiempo").check();
 await page.getByRole("button",{name:"Estimar panel universal",exact:true}).click();
 await page.waitForFunction(()=>APP.panelUniversal.resultado?.efectos==="unidad_y_tiempo");
 const panel=await page.evaluate(()=>APP.panelUniversal.resultado);assert.ok(Math.abs(panel.b[0]-3)<1e-9);assert.equal(panel.se,null);
 console.log("Panel universal navegador: EPH geográfica real, identidad propia, FE doble y pocos clusters OK");
 await page.locator("#puMetodo").selectOption("re");
 assert.equal(await page.locator("#puTiempo").isDisabled(),true);
 const reData=["unidad\tperiodo\tY\tX1",...Array.from({length:120},(_,i)=>{const g=Math.floor(i/5),t=i%5,x=Math.sin(i*1.7)+g*.1;return [g,t,2+1.4*x+Math.cos(g)+Math.sin(i*.7)*.3,x].join("\t");})].join("\n");
 await page.locator("#puDatos").fill(reData);
 await page.getByRole("button",{name:"Estimar panel universal",exact:true}).click();
 await page.waitForFunction(()=>APP.panelUniversal.resultado?.metodo==="PANEL_RE");
 const re=await page.evaluate(()=>APP.panelUniversal.resultado);assert.equal(re.b.length,2);assert.equal(re.variables[0],"Constante");assert.ok(re.se.every(Number.isFinite)&&re.theta>=0&&re.theta<1);
 const didData=["unidad\tperiodo\ttratado\tY",...Array.from({length:24},(_,i)=>{const g=i>=12?1:0;return [[i,"pre",g,10+i],[i,"post",g,11+i+3*g+Math.sin(i)]].map(r=>r.join("\t")).join("\n");})].join("\n");
 await page.locator("#duDatos").fill(didData);await page.locator("#duPre").fill("pre");await page.locator("#duPost").fill("post");await page.locator("#duFuente").fill("Fixture longitudinal");await page.locator("#duIdentidad").check();
 await page.getByRole("button",{name:"Estimar DiD de panel",exact:true}).click();
 await page.waitForFunction(()=>APP.panelUniversal.did?.metodo==="DID_PANEL");assert.equal(await page.evaluate(()=>APP.panelUniversal.did.se),null);
 await page.locator("#duAsignacion").check();await page.getByRole("button",{name:"Estimar DiD de panel",exact:true}).click();
 await page.waitForFunction(()=>Number.isFinite(APP.panelUniversal.did?.se));
 const did=await page.evaluate(()=>APP.panelUniversal.did);const expectedDid=3+Array.from({length:12},(_,i)=>Math.sin(i+12)-Math.sin(i)).reduce((a,b)=>a+b,0)/12;assert.ok(Math.abs(did.att-expectedDid)<1e-10);
 console.log("Panel RE y DiD longitudinal navegador: selección, estimación, identidad y consentimiento de inferencia OK");


 await page.evaluate(()=>APP.irEconometria("did"));
 await page.locator("#dcPre").waitFor({state:"visible"});
 await page.locator("#dcPre").selectOption("2018T2");await page.locator("#dcPost").selectOption("2019T2");
 await page.locator("#dcGrupo1").selectOption("tratado");await page.locator("#dcGrupo43").selectOption("control");await page.locator("#dcConfirm").check();
 await page.getByRole("button",{name:"Estimar DiD de cortes repetidos",exact:true}).click();
 await page.waitForFunction(()=>APP.didCortes.resultado?.metodo==="DID_CORTES",{},{timeout:60000});
 const dc=await page.evaluate(()=>APP.didCortes.resultado);assert.equal(dc.estructura.tipo,"cortes_repetidos");assert.equal(dc.se,null);assert.ok(dc.celdas.every(c=>c.n>=30));assert.ok(Number.isFinite(dc.att));assert.ok(dc.fuentes["2018T2"].sha256&&dc.fuentes["2019T2"].sha256);
 console.log("DiD cortes EPH navegador: 2 cortes históricos reales, ponderación, geografía y sin inferencia individual OK");

 await page.evaluate(()=>APP.irEconometria("stg"));
 await page.locator("#deDatos").waitFor({state:"visible"});
 const esData=["unidad\tperiodo\tadopcion\tY",...Array.from({length:12},(_,i)=>Array.from({length:6},(_,t)=>{const g=i<4?2:i<8?4:null;return [i,t,g===null?"NA":g,i+t+(g!==null&&t>=g?2*(t-g+1):0)].join("\t");}).join("\n"))].join("\n");
 await page.locator("#deDatos").fill(esData);await page.locator("#dePeriodos").fill("0,1,2,3,4,5");await page.locator("#deFuente").fill("Fixture longitudinal");await page.locator("#deIdentidad").check();await page.locator("#deConfirm").check();
 await page.getByRole("button",{name:"Estimar DiD escalonado universal",exact:true}).click();
 await page.waitForFunction(()=>APP.didEscalonado.resultado?.metodo==="DID_ESCALONADO");
 const es=await page.evaluate(()=>APP.didEscalonado.resultado);assert.equal(es.estructura.identidad_longitudinal,true);assert.equal(es.se,null);
 assert.equal(es.eventos.find(e=>e.evento===0).att,2);assert.equal(es.eventos.find(e=>e.evento===1).att,4);assert.equal(es.eventos.find(e=>e.evento===-2).att,0);
 assert.equal(es.celdas.find(c=>c.cohorte==="2"&&c.periodo==="4").n_control,4);
 assert.ok(await page.locator("#deSalida svg").isVisible());
 console.log("DiD escalonado navegador: cohortes, soporte, efectos dinámicos y gráfico OK");
 // Actual historical single-cut and 41-cut pooled estimation with a small geographical population.
 await page.evaluate(()=>{location.hash="#microdatos";});
 await page.locator("#mdSub").waitFor({state:"visible"});
 const oldMicro=await page.evaluate(async()=>{await APP.microRestaurar({metodo:"mco",y:"ingreso",x:["edad"],q:["2016T2"],sexo:0,region:43,edadMin:18,edadMax:65,peso:"auto",se:"hc1",deflactor:"nominal"});return APP.microResultado;});
 assert.ok(oldMicro&&oldMicro.n>100&&oldMicro.fuentesEPH["2016T2"].sha256);
 const allMicro=await page.evaluate(async()=>{await APP.microRestaurar({metodo:"mco",y:"logIngreso",x:["edad","educacion"],q:EPH_SERIES.q,sexo:2,region:44,edadMin:30,edadMax:45,peso:"auto",se:"hc1",deflactor:"nominal"});return APP.microResultado;});
 assert.ok(allMicro&&allMicro.n>1000);assert.equal(allMicro.spec.q.length,41);assert.equal(allMicro.inferencia,false);assert.equal(Object.keys(allMicro.fuentesEPH).length,41);assert.ok(allMicro.fuentesEPH["2016T2"].sha256&&allMicro.fuentesEPH["2024T1"].sha256);
 console.log("Laboratorio individual histórico real: corte 2016T2 y estimación conjunta de 41 cortes OK");
 const utilization=await page.evaluate(async()=>{const s=await APP.masivo.api.serieUniversal("original:ipc");return ECO_UTILIZABILIDAD.profile(s);});
 assert.equal(utilization.metodos.MCO_Y.estado,"prueba aprobada");assert.equal(Object.keys(utilization.transformaciones).length,6);
 const fiscal=await page.evaluate(async()=>{const ids=["452.2_DERECHOS_EION_0_T_20_60","452.2_JUBILACIONVAS_0_T_36_28","452.1_DERECHOS_EION_0_A_20_86","452.1_JUBILACIONVAS_0_A_36_30"];const out=[];for(const id of ids){const s=await APP.masivo.api.serieUniversal(id),m=ECO_NATIVO.muestra([{serie:s}]);out.push({id,f:s.meta.frecuencia,declarada:s.meta.frecuencia_declarada,n:m.filas.length,estado:s.meta.correccion_frecuencia.estado,max:s.meta.correccion_frecuencia.max_rel,riesgo:m.riesgo_metodologico});}return out;});
 for(let i=0;i<fiscal.length;i++){const x=fiscal[i];assert.equal(x.f,i<2?"R/P3M":"R/P1Y");assert.equal(x.declarada,i<2?"R/P1Y":"R/P3M");assert.ok(x.n>=(i<2?42:10));assert.equal(x.estado,"verificada");assert.ok(x.max<=1e-7);assert.equal(x.riesgo,null);}
 console.log("Ficha econométrica y cuatro correcciones fiscales: valores contrastados con meses del mismo informe OK",JSON.stringify(fiscal));
 assert.deepEqual(err,[]);console.log("Explorador real: búsqueda y selección bajo demanda, registro en econometría, sin errores JS");
}finally{await b.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1});
