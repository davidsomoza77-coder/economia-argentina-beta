"use strict";
const {medir,validar}=require("../tools-beta/contrastar_historia.cjs"),assert=require("node:assert/strict");
const par={frecuencia_original:"M",frecuencia_masiva:"R/P1M",id:"a",escala:100,unidad_masiva:"%"},
 a="2011-01-01",b="2011-02-01",c="2011-03-01",
 j={meta:[{frequency:"month",end_date:c},{field:{id:"a",units:"%"}}],count:3,data:[[a,0],[b,.3],[c,1]]};
assert.deepEqual(validar(j,par).rows,[[a,0],[b,30],[c,100]]);
for(const patch of [{count:5},{data:[[a,0],[b,1],[b,1]]},{data:[[a,0],[a,0],[c,2]]},{meta:[]},{meta:[j.meta[0],{field:{id:"b"}}]},{meta:[{...j.meta[0],frequency:"quarter"},j.meta[1]]}])
 assert.throws(()=>validar({...j,...patch},par));
const e=medir(par,[[b,30],[c,100]],[[a,0],[b,31],[c,100]],j);
assert.ok(e.cubre_original&&e.misma_unidad);
assert.deepEqual([e.distintas_a,e.previas,e.distintas_o,e.distintas_m],[0,1,0,1]);
assert.equal(medir(par,[[b,30],[c,100]],[[a,0]],{...j,data:[[a,0],[b,null],[c,1]]}).cubre_original,false);
console.log("Relectura de historia · identidad, frecuencia, cobertura, escala y diferencias aprobadas.");
