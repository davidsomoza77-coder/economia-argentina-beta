const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const base=process.env.AUDIT_URL||'http://127.0.0.1:8765/';
const width=Number(process.argv[2]||1440),height=width<600?844:1000;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await chromium.launch(),ctx=await browser.newContext({viewport:{width,height},acceptDownloads:true});
 const page=await ctx.newPage(),errors=[],requests=[];
 page.on('pageerror',e=>errors.push({route:page.url(),error:e.message}));
 page.on('requestfailed',r=>requests.push({url:r.url(),error:r.failure()?.errorText}));
 page.on('response',r=>{if(r.status()>=400)requests.push({url:r.url(),status:r.status()});});
 await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 await page.goto(base+'#observatorio/coy',{waitUntil:'load'});
 await page.waitForFunction(()=>window.APP&&window.ECO&&document.querySelector('#coyTiles .tile'),{},{timeout:20000});
 const manifest=await page.evaluate(()=>({data:ECO_MANIF.id,release:ECO_META.release}));
 const list=await page.evaluate(()=>[...document.querySelectorAll('main section[id]')].flatMap(s=>{
 const nav={observatorio:'obsSub',econometria:'ecoSub',microdatos:'mdSub',modelos:'modSub',finanzas:'finSub'}[s.id];
 const buttons=nav?[...document.querySelectorAll('#'+nav+' button[data-v]')]:[];
 return buttons.length?buttons.map(b=>({sec:s.id,v:b.dataset.v,label:b.textContent.trim(),nav})): [{sec:s.id,v:null,label:s.querySelector('h2')?.textContent.trim()||s.id,nav:null}];
 }));
 const rows=[];fs.mkdirSync('evidencia-auditoria',{recursive:true});
 async function inspect(x,sub=null){
 const result=await page.evaluate(({x,sub})=>{
 const sec=document.getElementById(x.sec),visible=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[hidden]');
 const charts=[...sec.querySelectorAll('canvas')].filter(visible).map(c=>{
 const ch=window.Chart?.getChart(c);return {id:c.id,rendered:!!ch,width:c.clientWidth,height:c.clientHeight,type:ch?.config.type||null,labels:ch?.data.labels?.length??null,series:(ch?.data.datasets||[]).map(d=>({label:d.label,n:d.data?.length||0,nulos:(d.data||[]).filter(v=>v==null).length,noFinitos:(d.data||[]).filter(v=>typeof v==='number'&&!Number.isFinite(v)||v&&typeof v==='object'&&['x','y'].some(k=>typeof v[k]==='number'&&!Number.isFinite(v[k]))).length,axis:d.yAxisID||null}))};
 });
 const fields=[...sec.querySelectorAll('input,select,textarea')].filter(visible).map(e=>({id:e.id,type:e.type,label:e.getAttribute('aria-label')||e.labels?.[0]?.textContent.trim().slice(0,200)||null,disabled:e.disabled}));
 const tables=[...sec.querySelectorAll('table')].filter(visible).map(t=>({id:t.id,rows:t.tBodies[0]?.rows.length||0,headers:[...t.querySelectorAll('thead th')].map(h=>h.textContent.trim())}));
 const tiles=[...sec.querySelectorAll('.tile')].filter(visible).map(t=>t.innerText.slice(0,600));
 return {active:sec.classList.contains('on'),selected:x.nav?document.querySelector('#'+x.nav+' button[aria-pressed=true]')?.dataset.v:null,sub,charts,fields,tables,tiles,body:sec.innerText.slice(0,15000),overflow:document.documentElement.scrollWidth>innerWidth+2,scrollWidth:document.documentElement.scrollWidth,screenWidth:innerWidth,duplicateIds:[...new Set([...document.querySelectorAll('[id]')].map(e=>e.id).filter((id,i,a)=>a.indexOf(id)!==i))]};
 },{x,sub});return result;
 }
 for(const x of list){
  const before=errors.length;let issue=null;
  try{
    await page.evaluate(h=>location.hash=h,'#'+x.sec+(x.v?'/'+x.v:''));
    await page.waitForFunction(x=>document.querySelector('main section.on')?.id===x.sec&&(!x.nav||document.querySelector('#'+x.nav+' button[aria-pressed=true]')?.dataset.v===x.v),x,{timeout:6000});
    await sleep(200);
  }catch(e){issue=e.message.split('\n')[0];}
  try{const row={...x,issue,...await inspect(x),errors:errors.slice(before)};rows.push(row);
   if(row.issue||row.errors.length||row.overflow||row.charts.some(c=>!c.rendered||c.series.some(d=>d.noFinitos)))await page.screenshot({path:'evidencia-auditoria/'+width+'-'+x.sec+'-'+(x.v||'root')+'.png'}).catch(()=>{});
   console.log('VISTA '+JSON.stringify({sec:x.sec,v:x.v,label:x.label,issue:row.issue,errors:row.errors,charts:row.charts.length,unrendered:row.charts.filter(c=>!c.rendered).map(c=>c.id),nonfinite:row.charts.filter(c=>c.series.some(d=>d.noFinitos)).map(c=>c.id),overflow:row.overflow,fields:row.fields.length,unlabeled:row.fields.filter(e=>!e.label&&!e.disabled).length,tables:row.tables.length}));
   // Controles internos: recorrer pestañas visibles de estrategias, diagnóstico y resultados.
   const tabs=await page.evaluate(sec=>[...document.getElementById(sec).querySelectorAll('button[data-e],button[data-r],button[data-tab],button[data-t],button[role=tab]')].filter(e=>e.getClientRects().length&&e.closest('[id]')).filter(e=>!e.hasAttribute('data-r')).map(e=>({id:e.id,txt:e.textContent.trim(),html:e.outerHTML.slice(0,500)})).slice(0,20),x.sec);
   row.internalTabs=tabs;
  }catch(e){rows.push({...x,issue:String(e)});}
 }
 fs.writeFileSync('evidencia-auditoria/vistas-'+width+'.json',JSON.stringify({manifest,width,rows,errors,requests},null,2));
 console.log('RESUMEN '+JSON.stringify({manifest,width,views:rows.length,issues:rows.filter(x=>x.issue).length,errors:errors.length,overflow:rows.filter(x=>x.overflow).length,charts:rows.reduce((n,x)=>n+(x.charts?.length||0),0),nonfinite:rows.filter(x=>x.charts?.some(c=>c.series.some(d=>d.noFinitos))).length,unrendered:rows.filter(x=>x.charts?.some(c=>!c.rendered)).length}));
 await browser.close();
})().catch(e=>{console.error(e);process.exitCode=1});
