const a=require("node:assert/strict"),{preparar}=require("../masivo_puente.js");
const idx=Array.from({length:12},(_,i)=>2026*12+i),m={id:"123.x",titulo:"Serie",unidad:"pesos",frecuencia:"R/P1M",catalogo:"sspm"};
let x=preparar({meta:m,observaciones:[["2025-12-01",9],["2026-01-01",5],["2026-03-01",8]]},idx);
a.equal(x.excluidas,1);a.deepEqual(x.serie.v.slice(0,4),[5,null,8,null]);a.equal(x.serie.agg,"sinregla");
let q=preparar({meta:{...m,frecuencia:"R/P3M"},observaciones:[["2026-01-01",7],["2026-04-01",8]]},idx);
a.equal(q.serie.f,"T");a.deepEqual(q.serie.v.slice(0,6),[null,null,7,null,null,8]);a.throws(()=>preparar({meta:{...m,frecuencia:"R/P1D"},observaciones:[["2026-01-01",7]]},idx),/no compatible/);
a.throws(()=>preparar({meta:m,observaciones:[["2026-01-02",7]]},idx),/alineadas/);
console.log("Puente: mensual y trimestral, huecos, historia nativa, sin agregación, rechazo diario: OK");
