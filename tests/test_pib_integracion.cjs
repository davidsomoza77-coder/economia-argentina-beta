// El trimestre oficial debe sustituir la estimación y los ratios usar el PIB móvil.
const fs=require("fs"),vm=require("vm"),assert=require("assert");
const ctx={};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
for(const f of ["data.js","core.js"])vm.runInContext(fs.readFileSync(f,"utf8"),ctx);
const E=ctx.ECO,D=ctx.ECO_DATA,SR=E.buildSeries(D),k=SR.idx.indexOf(E.mi("2026-09"));
assert(k>=0);assert.equal(E.PIB_EST[k],false);
const q=(E.mi("2026-07")-E.mi(D.pibn.start))/3;
const near=(a,b,t=1e-7)=>assert(Number.isFinite(a)&&Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+" != "+b);
near(SR.S.pib.v[k],D.pibn.v.slice(q-3,q+1).reduce((a,b)=>a+b,0)/4/1e6);
const qr=(E.mi("2026-07")-E.mi(D.pibr.start))/3;
near(SR.S.pibra.v[k],100*(D.pibr.v[qr]/D.pibr.v[qr-4]-1));
assert.equal(SR.S.pib.v[k-1],null);
console.log("PIB 2026T3 observado, PIB móvil y crecimiento interanual contrastados");
