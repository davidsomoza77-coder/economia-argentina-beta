const {chromium}=require("playwright"),assert=require("node:assert/strict"),http=require("node:http"),fs=require("node:fs"),path=require("node:path");
(async()=>{const root=process.cwd(),server=http.createServer((req,res)=>{const p=path.join(root,decodeURIComponent(new URL(req.url,"http://localhost").pathname==="/"?"/index.html":new URL(req.url,"http://localhost").pathname));if(!p.startsWith(root+"/")||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);return res.end()}res.setHeader("Content-Type",p.endsWith(".js")?"text/javascript":p.endsWith(".json")?"application/json":p.endsWith(".html")?"text/html":"application/octet-stream");fs.createReadStream(p).pipe(res)});await new Promise(r=>server.listen(0,"127.0.0.1",r));const b=await chromium.launch();try{
 const page=await b.newPage(),err=[],req=[];page.on("pageerror",e=>err.push(e.message));page.on("request",r=>{if(r.url().includes("/series-masivas/"))req.push(r.url())});
 await page.route("https://**",r=>r.abort());await page.goto("http://127.0.0.1:"+server.address().port+"/#observatorio/cat",{waitUntil:"load"});await page.waitForFunction(()=>window.APP?.masivo);
 assert.equal(req.length,0,"no cargar base al abrir");
 await page.locator("#masivoPanel summary").click();await page.waitForFunction(()=>document.querySelector("#masivoResultados button"));
 assert.equal(req.filter(x=>x.includes("/bloques/")).length,0);
 const m=await page.evaluate(async()=>{const a=APP.masivo.api;const r=await a.buscar("",{limit:200});for(const m of r.items){if(!/^(R\/P1M|month|monthly|mensual|M)$/i.test(m.frecuencia))continue;try{const s=await a.serie(m.id);APP.masivo.preparar(s);return m}catch{}}return null});assert.ok(m,"serie mensual compatible");
 await page.locator("#masivoQ").fill(m.id);await page.waitForFunction(id=>document.querySelector("#masivoResultados")?.textContent.includes(id)||document.querySelector("#masivoEstado")?.textContent.startsWith("1 resultados"),m.id);
 await page.locator("#masivoResultados button").first().click();await page.getByRole("button",{name:"Agregar al análisis",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector("#xpSel").innerText.includes("Catálogo")||APP.xpEstado()?.series?.some(z=>z.k.startsWith("mas_")));
 const result=await page.evaluate(()=>({selected:APP.xpEstado(),series:Object.keys(APP.SR.S).filter(k=>k.startsWith("mas_")),reg:[...document.querySelectorAll("#tsY option")].some(o=>o.value.startsWith("mas_"))}));
 assert.ok(result.series.length===1&&result.reg);assert.deepEqual(err,[]);console.log("Explorador real: búsqueda y selección bajo demanda, registro en econometría, sin errores JS");
}finally{await b.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1});
