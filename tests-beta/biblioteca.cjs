/* Desde sitio: node ../web/tests-beta/biblioteca.cjs
   Sólo índice y búsqueda, sin Playwright: node web/tests-beta/biblioteca.cjs --unit */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const {guias, destinos, buscar} = require("../biblioteca_beta.js");

function indice() {
  global.window = {ECO:{}};
  require("../busqueda.js");
  const E = global.window.ECO;
  delete global.window;
  assert.ok(guias.length >= 20);
  assert.equal(new Set(guias.map(g=>g.nombre)).size, guias.length);
  assert.deepEqual(new Set(guias.map(g=>g.destino)),new Set(Object.keys(destinos)));
  for(const g of guias) {
    assert.ok(g.paso && g.limite && g.archivo);
    assert.equal(buscar(E,g.nombre,g.categoria)[0],g);
    assert.ok(fs.statSync(path.join(__dirname,"..",g.archivo)).isFile());
    if (g.fuente) assert.equal(new URL(g.fuente[1]).hostname, "www.indec.gob.ar");
  }
  for(const [consulta,destino] of [
    ["ampliación API","vigencia"], ["comparador semestral","frecuencias"], ["tasa efectiva equivalente","frecuencias"],
    ["deflactacion", "real"], ["DEFLaCTACIÓN","real"], ["PONDIH","pobreza"],
    ["Kish PONDIIO","ingresos"], ["chow-lin","series"], ["PRIMERA ETAPA","series"],
    ["Schur ARDL","series"], ["FEVD Cholesky","series"], ["HAC Bartlett","series"],
    ["adopcion escalonada","eventos"], ["empalmes","catalogo"], ["logit","micro"],
    ["aglomerados FE","panel"], ["cortes DiD","cortes"], ["longitudinal 2x2","longitudinal"]
  ]) assert.equal(buscar(E,consulta,"")[0]?.destino,destino,consulta);
  assert.equal(buscar(E,"eventos","").length,1);
  assert.equal(buscar(E,"Kish","Evaluación").length,0);
  assert.equal(buscar(E,"!!!","").length,0);
  assert.deepEqual(buscar(E,"","EPH"),guias.filter(g=>g.categoria==="EPH"));
  console.log("Biblioteca · "+guias.length+" guías, alcance de filtros, fuentes y búsqueda compartida verificados.");
}
function umbralesEPH() {
  // Prueba sintética de la regla explicada en la guía. Veinte pesos 1 y diez
  // pesos 4 dan n = 30 y n efectivo = 60² / 180 = 20, justo en ambos límites.
  const {serieEPHPersonalizada}=require("../motor_nativo.js");
  function corte(pesos) {
    const n=pesos.length, vector=v=>Array(n).fill(v);
    return {ed:vector(35),sx:vector(2),rg:vector(1),es:vector(1),co:vector(3),fo:vector(1),
      y:Array.from({length:n},(_,i)=>i+1),wi:pesos};
  }
  const pesos=w=>[...Array(20).fill(1),...Array(10).fill(w)];
  const datos={"2024T1":corte(pesos(4)), "2024T2":corte(Array(29).fill(1)), "2024T3":corte(pesos(5))};
  const s=serieEPHPersonalizada(datos,{estadistico:"mediana"},"fixture");
  const ficha=guias.find(g=>g.destino==="ingresos"), meta=s.meta.derivacion;
  assert.ok(ficha.limite.includes(String(meta.min_n)) && ficha.limite.includes(String(meta.min_kish)));
  assert.ok(ficha.paso.includes(meta.ponderador));
  assert.equal(meta.diagnosticos[0].n_kish,20);
  assert.ok(meta.diagnosticos[2].n_kish<20);
  assert.deepEqual(s.observaciones.map(o=>o[1]),[23,null,null]);
  console.log("Biblioteca · mediana ponderada y umbrales de casos y tamaño efectivo EPH OK.");
}
function servir(req,res) {
  try {
    const url = new URL(req.url,"http://localhost");
    const rel = decodeURIComponent(url.pathname.slice(1)) || "index.html";
    const f = path.resolve(rel);
    if (!f.startsWith(process.cwd()+path.sep) || !fs.statSync(f).isFile()) return res.writeHead(404).end();
    const types = {".html":"text/html; charset=utf-8",".js":"text/javascript",".json":"application/json",".woff2":"font/woff2"};
    res.setHeader("Content-Type",types[path.extname(f)] || "application/octet-stream");
    fs.createReadStream(f).on("error",()=>res.destroy()).pipe(res);
  } catch {res.writeHead(404).end();}
}
async function navegador() {
  const {chromium} = require("playwright");
  const server=http.createServer(servir);
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let browser;
  try {
    browser=await chromium.launch();
    const origin="http://127.0.0.1:"+server.address().port;
    const page=await browser.newPage();
    const errores=[],cargas=[];
    page.on("pageerror",e=>errores.push(e.message));
    page.on("request",r=>{if(r.url().includes("/series-masivas/")) cargas.push(r.url());});
    await page.route("**/*",r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.goto(origin+"/#ayuda");
    const box=page.getByRole("region",{name:"Biblioteca metodológica"});
    const q=box.getByRole("searchbox",{name:"Buscar una guía"}),tema=box.getByRole("combobox");
    const mas=box.locator("#bibliotecaBetaMas"), d=box.locator("details");
    await q.waitFor();
    assert.equal(await box.count(),1);
    assert.ok(await page.locator("#ayEstTab").isVisible());
    await mas.click();
    assert.equal(await d.count(),guias.length);
    assert.equal(await mas.getAttribute("aria-expanded"),"true");
    const urls=await box.locator("a[target=_blank]").evaluateAll(as=>as.map(a=>[a.href,a.rel]));
    assert.ok(urls.length>guias.length);
    for(const [href,rel] of urls){
      assert.equal(new URL(href).protocol,"https:");
      assert.ok(["www.indec.gob.ar","github.com"].includes(new URL(href).hostname));
      assert.match(rel,/noopener/);
    }
    const targets=await page.evaluate(list=>list.map(id=>!!document.getElementById(id)), Object.values(destinos).map(v=>v[1]));
    assert.ok(targets.every(Boolean),"Cada guía debe apuntar a una herramienta disponible.");
    await q.fill("Deflactacion");
    await q.press("Enter");
    assert.equal(await box.locator("details[open]").count(),1);
    assert.match(await box.locator("details[open]").innerText(),/IPC nacional/);
    assert.equal(await page.evaluate(()=>document.activeElement.tagName),"SUMMARY");
    await tema.selectOption("Evaluación");
    assert.equal(await d.count(),0);
    assert.match(await box.innerText(),/Sin coincidencias/);
    await q.fill('<img src=x onerror="throw Error(1)">');
    assert.equal(await box.locator("img").count(),0);
    await q.press("Escape");
    assert.equal(await q.inputValue(),"");
    assert.equal(await tema.inputValue(),"");
    assert.deepEqual(cargas,[],"La biblioteca no debe descargar el catálogo por sí sola.");

    await q.fill("comparador semestral");
    await q.press("Enter");
    await box.getByRole("link",{name:"Abrir el comparador de frecuencias"}).click();
    await page.waitForFunction(()=>location.hash==="#observatorio/cat" && document.activeElement.id==="freqBuscar" && document.getElementById("freqPanel").open);
    assert.deepEqual(cargas,[]);
    await page.getByRole("link",{name:"Guías de métodos"}).click();
    await q.waitFor();
    // Debe llevar al control específico sin cambiar la configuración existente.
    const metodo=await page.locator("#masivoMetodo").inputValue();
    await q.fill("Kish PONDIIO");
    await q.press("Enter");
    await box.getByRole("link",{name:"Construir un indicador de ingresos"}).click();
    await page.waitForFunction(()=>location.hash==="#econometria/ts" && document.activeElement.id==="masivoEphEst");
    assert.equal(await page.locator("#masivoMetodo").inputValue(),metodo);
    await page.getByRole("link",{name:"Guías de métodos"}).click();
    await q.waitFor();
    await page.locator("#gq").fill("Kish PONDIIO");
    await page.locator("#gqRes [role=option]").filter({hasText:"Calcular la mediana de ingresos"}).click();
    assert.match(await box.locator("details[open]").innerText(),/Kish/);
    await page.reload();
    await q.waitFor();
    assert.equal(await box.count(),1);
    await page.setViewportSize({width:360,height:780});
    await box.locator("#bibliotecaBetaReset").click();
    await tema.selectOption("EPH");
    assert.equal(await d.count(),guias.filter(g=>g.categoria==="EPH").length);
    await q.fill("logit");
    await q.press("Enter");
    assert.ok(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth));
    await box.getByRole("link",{name:"Abrir el constructor individual"}).click();
    await page.waitForFunction(()=>location.hash==="#microdatos/constructor" && document.activeElement.id==="miMetodo");
    await page.getByRole("link",{name:"Guías de la EPH"}).click();
    await q.waitFor();
    assert.equal(await tema.inputValue(),"EPH");
    assert.equal(await page.locator("main section.on .ruta-invalida").count(),0);
    await box.locator("#bibliotecaBetaReset").click();
    await q.fill("ampliación API");
    await q.press("Enter");
    await box.getByRole("link",{name:"Ver la vigencia de las series"}).click();
    await page.waitForFunction(()=>location.hash==="#observatorio/cat" && document.activeElement.id==="vigTexto" && document.getElementById("vigPanel").open);
    await page.locator("#vigLista article").first().waitFor();
    assert.deepEqual(errores,[]);
    console.log("Biblioteca · integración con buscador global, teclado, recarga, enlaces y móvil de 360 px OK.");
  } finally {
    if(browser) await browser.close();
    server.close();
  }
}
indice();
umbralesEPH();
if(!process.argv.includes("--unit")) navegador().catch(e=>{console.error(e);process.exitCode=1;});
