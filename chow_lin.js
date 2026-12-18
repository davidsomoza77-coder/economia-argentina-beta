/* Chow-Lin experimental: GLS, AR(1) estacionario y máxima verosimilitud perfilada por grilla. */
(function(root){"use strict";
function chowLin({benchmarks,indicators,ratio,aggregation="sum",rho=null,allowNegative=false}){
 if(!Array.isArray(benchmarks)||!benchmarks.every(Number.isFinite)||![2,3,4,6,12].includes(ratio)||!["sum","mean","first","last"].includes(aggregation))throw Error("Configuración inválida");
 const k=benchmarks.length,n=k*ratio;
 if(!Array.isArray(indicators)||!indicators.length||indicators.length>5||indicators.some(x=>!Array.isArray(x)||x.length!==n||!x.every(Number.isFinite)))throw Error("Indicadores completos requeridos");
 const p=indicators.length+1;if(k<p+3||n>600)throw Error("Muestra insuficiente o superior a 600 períodos");
 const ys=Math.max(1,...benchmarks.map(Math.abs)),y=benchmarks.map(v=>v/ys);
 const scales=indicators.map(x=>Math.max(...x.map(Math.abs)));if(scales.some(x=>x===0))throw Error("Indicador constante cero");
 const X=Array.from({length:n},(_,i)=>[1,...indicators.map((x,j)=>x[i]/scales[j])]);
 const weights=Array.from({length:ratio},(_,j)=>aggregation==="sum"?1:aggregation==="mean"?1/ratio:aggregation==="first"?+(j===0):+(j===ratio-1));
 const XL=Array.from({length:k},(_,b)=>Array.from({length:p},(_,j)=>weights.reduce((s,w,i)=>s+w*X[b*ratio+i][j],0)));
 const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
 function chol(A){const m=A.length,L=Array.from({length:m},()=>Array(m).fill(0));for(let i=0;i<m;i++)for(let j=0;j<=i;j++){let v=A[i][j];for(let h=0;h<j;h++)v-=L[i][h]*L[j][h];if(i===j){if(!(v>1e-12*Math.max(1,Math.abs(A[i][i]))))throw Error("Matriz singular o mal condicionada");L[i][j]=Math.sqrt(v);}else L[i][j]=v/L[j][j];}return L;}
 function solve(L,b){const m=b.length,z=[],x=Array(m);for(let i=0;i<m;i++){let v=b[i];for(let j=0;j<i;j++)v-=L[i][j]*z[j];z.push(v/L[i][i]);}for(let i=m-1;i>=0;i--){let v=z[i];for(let j=i+1;j<m;j++)v-=L[j][i]*x[j];x[i]=v/L[i][i];}return x;}
 function fit(r){
  if(!Number.isFinite(r)||Math.abs(r)>=.99)throw Error("rho debe estar entre -0.99 y 0.99 (excluidos)");
  const powers=Array.from({length:n},(_,i)=>r**i);
  // R is the stationary AR(1) correlation; scalar variance cancels in GLS and correction.
  const B=Array.from({length:n},(_,i)=>Array.from({length:k},(_,b)=>weights.reduce((s,w,j)=>s+w*powers[Math.abs(i-b*ratio-j)],0)));
  const V=Array.from({length:k},(_,a)=>Array.from({length:k},(_,b)=>weights.reduce((s,w,j)=>s+w*B[a*ratio+j][b],0)));
  const L=chol(V),iy=solve(L,y),cols=Array.from({length:p},(_,j)=>XL.map(row=>row[j])),ix=cols.map(c=>solve(L,c));
  const G=cols.map(c=>ix.map(d=>dot(c,d))),beta=solve(chol(G),cols.map(c=>dot(c,iy)));
  const residual=y.map((v,i)=>v-dot(XL[i],beta)),ir=solve(L,residual),rss=dot(residual,ir);
  const score=k*Math.log(Math.max(rss/k,1e-30))+2*L.reduce((s,row,i)=>s+Math.log(row[i]),0);
  return {r,beta,B,ir,rss,score};
 }
 let best;
 if(rho!==null)best=fit(rho);
 else{
  for(let j=0;j<=100;j++){const z=fit(-.989+1.978*j/100);if(!best||z.score<best.score)best=z;}
  for(let step of [.004,.0008,.00016,.000032]){const center=best.r;for(let j=-5;j<=5;j++){const r=Math.max(-.989,Math.min(.989,center+j*step));const z=fit(r);if(z.score<best.score)best=z;}}
  if(best.rss<1e-24)throw Error("Ajuste casi exacto: rho no identificable; especificar rho fijo");
 }
 const values=X.map((row,i)=>(dot(row,best.beta)+dot(best.B[i],best.ir))*ys);
 if(values.some(v=>!Number.isFinite(v)||(!allowNegative&&v<0)))throw Error("Resultado no finito o negativo");
 let maxError=0;for(let b=0;b<k;b++){const a=weights.reduce((s,w,j)=>s+w*values[b*ratio+j],0);maxError=Math.max(maxError,Math.abs(a-benchmarks[b])/Math.max(1,Math.abs(benchmarks[b])));}
 if(maxError>1e-8)throw Error("Restricción no conservada");
 return {values,method:"chow_lin",rho:best.r,rhoMode:rho===null?"profile_ml_grid":"fixed",rhoBoundary:Math.abs(best.r)>.97,beta:best.beta.map((v,j)=>v*ys/(j?scales[j-1]:1)),aggregation,ratio,estimated:true,benchmarkCount:k,maxError,warning:"Datos estimados, no oficiales. No generan información independiente. La inferencia convencional puede ser inválida."};
}
if(typeof module==="object"&&module.exports)module.exports={chowLin};else root.ECO_CHOW_LIN={chowLin};
})(typeof window!=="undefined"?window:globalThis);
