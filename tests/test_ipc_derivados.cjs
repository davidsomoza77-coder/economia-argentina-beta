// Contraste matemático sobre el candidato real; sin navegador.
const fs=require("fs"),vm=require("vm"),assert=require("assert"),path=require("path");
const root=path.resolve(__dirname,".."),ctx={};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
for(const f of ["data.js","core.js"]) vm.runInContext(fs.readFileSync(path.join(root,f),"utf8"),ctx);
const D=ctx.ECO_DATA,E=ctx.ECO,SR=E.buildSeries(D),k=SR.idx.indexOf(E.mi("2026-11"));
assert(k>=12);
const near=(a,b,tol=1e-8)=>{assert(Number.isFinite(a)&&Math.abs(a-b)<=tol, `${a} != ${b}`);};
for(const [key,expected] of [["infm",1.5],["infa",31.9]])near(SR.S[key].v[k],expected,0.05001);
for(const [key,annual,expected] of [["infnuc","infnuca",1.4],["infreg","infrega",2.6],["infest","infesta",-0.4]]){
  near(SR.S[key].v[k],expected,0.05001);
  const a=SR.S[key].v.slice(k-11,k+1);assert(a.every(Number.isFinite));
  near(SR.S[annual].v[k],100*Math.expm1(a.reduce((s,v)=>s+Math.log1p(v/100),0)));
}
const at=(key,i)=>{const s=D[key],j=SR.idx[i]-E.mi(s.start);return s.v[j]??null;};
const ipc=at("ipc",k);
if(at("sal",k)!=null)near(SR.S.salr.v[k],100*(at("sal",k)/ipc)/(at("sal",0)/at("ipc",0)));
else assert(SR.S.salr.v[k]===null);
if(at("badlar",k)!=null)near(SR.S.treal.v[k],100*((1+at("badlar",k)/1200)**12/(1+SR.S.infm.v[k]/100)**12-1));
else assert(SR.S.treal.v[k]===null);
console.log("IPC: tasas nacionales, composición anual, salario real y BADLAR real contrastados");
