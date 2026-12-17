/* Ejecutar desde el sitio candidato. Las referencias usan el calendario original
   de los vectores mensuales, independientemente del adaptador nativo. */
"use strict";
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = process.cwd();
const {preparar} = require("../observatorio_beta.js");
const motor = require("../motor_nativo.js");
const datos = { ECO_NATIVO:motor };
for (const f of ["data","datos_meta","catalogo","manifiesto_datos"]) {
  vm.runInNewContext(fs.readFileSync(path.join(root,f+".js"),"utf8"),{window:datos});
}
const casos = { salarios:["sal","ipc"], industria:["ipi","emae"], cambio:["tc","ipc"], comercio:["expo","impo"] };
const mes = i => Math.floor(i/12)+"-"+String(i%12+1).padStart(2,"0");
const posicion = p => +p.slice(0,4)*12 + +p.slice(5,7) - 1;
const igual = (a,b) => b===null ? assert.equal(a,null) : assert.ok(Number.isFinite(a) && Math.abs(a-b)<1e-9, a+" != "+b);
function referencia(k) {
  const v = datos.ECO_DATA[k], meta = datos.ECO_META.series[k], cat = datos.ECO_CAT.series[k], a = new Map();
  v.v.forEach((x,i) => {
    const p = mes(posicion(v.start) + i);
    if (!Number.isFinite(x) || Object.hasOwn(meta.imputados || {},p)
        || [meta.parcial?.periodo,cat.parcial?.periodo,v.pp].some(t=>t?.startsWith(p))) return;
    a.set(p,x);
  });
  return a;
}
function contrastes() {
  let n=0;
  for (const [tema,claves] of Object.entries(casos)) {
    const [a,b] = claves.map(referencia);
    const meses = [...a.keys()].filter(p=>b.has(p));
    assert.ok(meses.length>12);
    for (const tr of ["vp","vi"]) {
      const c = preparar(datos,tema,tr);
      assert.deepEqual(Array.from(c.meses), meses);
      for (const p of meses) {
        const r = c.evaluar(p), q = mes(posicion(p)-(tr==="vi"?12:1));
        assert.equal(r.periodo,p);
        assert.equal(r.base,q);
        assert.equal(r.datos,datos.ECO_MANIF.id);
        assert.equal(r.ultimo_comun,meses.at(-1));
        assert.equal(r.unidad,tema==="salarios"?"%":"p.p.");
        const cambios = [a,b].map((serie,i)=>{
          const fila=r.series[i], actual=serie.get(p), base=serie.get(q);
          const resultado=base ? 100*(actual-base)/base : null;
          assert.equal(fila.clave,claves[i]);
          assert.equal(fila.ultimo,[...serie.keys()].at(-1));
          assert.equal(fila.actual.valor,actual);
          assert.equal(fila.base.valor,base??null);
          const origen=datos.ECO_META.series[claves[i]].origen;
          for (const d of [fila.actual,fila.base]) {
            const fuente=origen?.find(x=>x.desde<=d.periodo && d.periodo<=x.hasta)?.fuente;
            assert.equal(d.origen,d.valor==null?null:fuente??null);
          }
          igual(fila.variacion_pct,resultado);
          return resultado;
        });
        const esperado = cambios.includes(null) ? null : tema==="salarios" ?
          (b.get(p)>0 ? 100*((a.get(p)/b.get(p))/(a.get(q)/b.get(q))-1) : null) : cambios[0]-cambios[1];
        igual(r.valor,esperado);
        n++;
      }
    }
  }
  console.log("OK observatorio · "+n+" contrastes mensuales con datos del candidato · "+datos.ECO_MANIF.id);
}
function limites() {
  const e = {ECO_NATIVO:motor, ECO_MANIF:{id:"prueba"}, ECO_CAT:{series:{}}, ECO_META:{series:{}}, ECO_DATA:{}};
  for (const k of ["sal","ipc"]) {
    e.ECO_CAT.series[k]={unidad:"índice",f:"M"};
    e.ECO_META.series[k]={};
    e.ECO_DATA[k]={start:"2020-01", f:"M", v:[100,110,121,145,155,166,199]};
  }
  e.ECO_DATA.sal.v[0]=0;
  e.ECO_DATA.sal.v[2]=null;
  e.ECO_DATA.sal.pp="2020-07";
  e.ECO_META.series.ipc.parcial={periodo:"2020-06"};
  e.ECO_CAT.series.ipc.parcial={periodo:"2020-05"};
  let p=preparar(e,"salarios","vp");
  assert.deepEqual(p.meses,["2020-01","2020-02","2020-04"]);
  assert.equal(p.evaluar("2020-01").series[0].actual.valor,0);
  assert.equal(p.evaluar("2020-02").valor,null);
  assert.equal(p.evaluar("2020-04").valor,null);
  assert.throws(()=>p.evaluar("2020-03"),/disponible/);
  assert.throws(()=>preparar(e,"constructor","vp"),/desconocida/);
  assert.throws(()=>preparar(e,"salarios","log"),/desconocida/);
  e.ECO_META.series.ipc.imputados={"2020-02":110};
  assert.deepEqual(preparar(e,"salarios","vp").meses,["2020-01","2020-04"]);
  e.ECO_DATA.sal.v[0]=e.ECO_DATA.sal.v[3]=null;
  assert.throws(()=>preparar(e,"salarios","vp"),/común/);
  e.ECO_DATA.sal.f="T";
  assert.throws(()=>preparar(e,"salarios","vp"),/mensual/);
  console.log("OK períodos parciales, ceros, imputaciones, huecos y rechazos del observatorio");
}
async function navegador() {
  const {chromium}=require("playwright");
  const prefix="/economia-argentina-beta/";
  const server=http.createServer((req,res)=>{
    const p = new URL(req.url,"http://localhost").pathname;
    const file=path.resolve(root,p.slice(prefix.length)||"index.html");
    if (!p.startsWith(prefix) || !file.startsWith(root+path.sep) || !fs.statSync(file,{throwIfNoEntry:false})?.isFile()) {
      res.writeHead(404).end(); return;
    }
    const tipos={".js":"application/javascript",".html":"text/html; charset=utf-8",".json":"application/json",".woff2":"font/woff2"};
    res.setHeader("Content-Type",tipos[path.extname(file)]||"application/octet-stream");
    fs.createReadStream(file).pipe(res);
  });
  let browser;
  try {
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const origen="http://127.0.0.1:"+server.address().port;
    browser=await chromium.launch();
    for (const width of [1280,360]) {
      const pagina=await browser.newPage({viewport:{width,height:900},colorScheme:width===360?"dark":"light"});
      const errores=[];
      pagina.on("pageerror",e=>errores.push(e.message));
      await pagina.route("**/*",r=>r.request().url().startsWith(origen+"/")?r.continue():r.abort());
      await pagina.goto(origen+prefix+"#observatorio/coy");
      const panel=pagina.locator("#obsCorte");
      await panel.locator(":scope > summary").press("Enter");
      await pagina.waitForSelector("#obsResultado strong");
      assert.equal(await panel.locator(".obs-fila").count(),2);
      assert.equal(await pagina.inputValue("#obsMes"),preparar(datos,"salarios","vi").meses.at(-1));
      const primero=await pagina.locator("#obsMes option").last().getAttribute("value");
      await pagina.selectOption("#obsMes",primero);
      assert.match(await pagina.innerText("#obsResultado"),/Sin base válida/);
      await pagina.selectOption("#obsCambio","vp");
      assert.equal(await pagina.inputValue("#obsMes"),primero);
      await pagina.selectOption("#obsTema","cambio");
      await panel.locator("details summary").click();
      const modelo=preparar(datos,"cambio","vp");
      const ficha=modelo.evaluar(modelo.meses.at(-1));
      assert.equal(await pagina.inputValue("#obsMes"),ficha.periodo);
      assert.ok((await panel.innerText()).includes(ficha.datos));
      const dimensiones=await panel.evaluate(e=>({visible:e.clientWidth,total:e.scrollWidth,fin:e.getBoundingClientRect().right}));
      assert.ok(dimensiones.total<=dimensiones.visible+1 && dimensiones.fin<=width+1,JSON.stringify(dimensiones));
      const [archivo]=await Promise.all([pagina.waitForEvent("download"),panel.getByRole("button",{name:"Descargar cálculo JSON"}).click()]);
      assert.deepEqual(JSON.parse(fs.readFileSync(await archivo.path(),"utf8")),JSON.parse(JSON.stringify(ficha)));
      await panel.getByRole("button",{name:"Ver series en el explorador"}).click();
      await pagina.waitForSelector("#obsCat #xpV-gra:not([hidden])");
      assert.equal(new URL(pagina.url()).hash,"#observatorio/cat");
      const spec=await pagina.evaluate(()=>window.APP.xpEstado());
      assert.equal(spec.frecuencia,"M");
      assert.deepEqual(spec.series.map(s=>[s.k,s.tr]),[["tc","vp"],["ipc","vp"]]);
      await pagina.goBack();
      await pagina.waitForSelector("#obsCoy #obsMes");
      assert.equal(await pagina.inputValue("#obsMes"),ficha.periodo);
      assert.deepEqual(errores,[]);
      console.log("OK observatorio · teclado, calendario, descarga, explorador y regreso · "+width+" px");
      await pagina.close();
    }
  } finally {
    if(browser) await browser.close();
    server.close();
  }
}
contrastes();
limites();
if (!process.argv.includes("--numerico")) navegador().catch(e=>{console.error(e);process.exitCode=1});
