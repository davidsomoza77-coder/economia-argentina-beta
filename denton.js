/* Núcleo experimental: Denton de primeras diferencias y variante sin anclaje inicial (Denton-Cholette). El motor nativo verifica el calendario de origen y de destino. */
(function(root){'use strict';
function denton({benchmarks,indicator,ratio,aggregation,method="cholette",mode="additive",allowNegative=false}){
 if(![2,3,4,6,12].includes(ratio)||!["sum","mean","last","first"].includes(aggregation)||!["denton","cholette"].includes(method)||!["additive","proportional"].includes(mode))throw Error("Configuración no admitida");
 if(!Array.isArray(benchmarks)||!benchmarks.length||!benchmarks.every(Number.isFinite))throw Error("Benchmarks completos y finitos requeridos");
 const k=benchmarks.length,n=k*ratio,N=n+k;if(n>600)throw Error("Máximo 600 períodos por cálculo");
 if(!Array.isArray(indicator)||indicator.length!==n||!indicator.every(Number.isFinite))throw Error("Indicador completo y alineado requerido");
 if(mode==="proportional"&&indicator.some(x=>x<=0))throw Error("Indicador estrictamente positivo requerido");
 const scale=Math.max(1,...indicator.map(Math.abs),...benchmarks.map(Math.abs));
 const p=indicator.map(x=>x/scale), w=mode==="proportional"?p:Array(n).fill(1);
 const A=Array.from({length:N},()=>new Float64Array(N+1));
 // Solve for adjustments z: x=p+w*z. Denton anchors initial adjustment; Cholette removes anchor.
 if(method==="denton")A[0][0]=1;
 for(let i=1;i<n;i++){A[i][i]++;A[i-1][i-1]++;A[i][i-1]--;A[i-1][i]--;}
 const c=j=>aggregation==="sum"?1:aggregation==="mean"?1/ratio:aggregation==="first"?+(j===0):+(j===ratio-1);
 for(let b=0;b<k;b++){let base=0;for(let j=0;j<ratio;j++){const i=b*ratio+j;A[i][n+b]=A[n+b][i]=c(j)*w[i];base+=c(j)*p[i];}A[n+b][N]=benchmarks[b]/scale-base;}
 for(let i=0;i<N;i++){let pivot=i;for(let j=i+1;j<N;j++)if(Math.abs(A[j][i])>Math.abs(A[pivot][i]))pivot=j;if(Math.abs(A[pivot][i])<1e-14)throw Error("Sistema singular o mal condicionado");[A[i],A[pivot]]=[A[pivot],A[i]];for(let j=i+1;j<N;j++){const f=A[j][i]/A[i][i];if(!f)continue;A[j][i]=0;for(let l=i+1;l<=N;l++)A[j][l]-=f*A[i][l];}}
 const z=new Float64Array(N);for(let i=N-1;i>=0;i--){let s=A[i][N];for(let j=i+1;j<N;j++)s-=A[i][j]*z[j];z[i]=s/A[i][i];}
 const values=p.map((v,i)=>(v+w[i]*z[i])*scale);
 if(values.some(v=>!Number.isFinite(v)||(!allowNegative&&v<0)))throw Error("Resultado no finito o negativo; revisar método e indicador");
 let maxError=0;for(let b=0;b<k;b++){let s=0;for(let j=0;j<ratio;j++)s+=c(j)*values[b*ratio+j];const error=Math.abs(s-benchmarks[b])/Math.max(1,Math.abs(benchmarks[b]));maxError=Math.max(maxError,error);if(error>1e-8)throw Error("No se conserva benchmark");}
 return {values,method,mode,aggregation,ratio,estimated:true,benchmarkCount:k,maxError,warning:"Observaciones estimadas, no oficiales. No aumentan la información independiente; pueden inducir autocorrelación y alterar la inferencia. No usar automáticamente en regresiones."};
}
function selfTest(){
 const assert=(x,m)=>{if(!x)throw Error(m)};
 for(const method of ["denton","cholette"])for(const mode of ["additive","proportional"])for(const aggregation of ["sum","mean","first","last"]){const r=denton({benchmarks:[120,150],indicator:[10,20,30,40,50,60],ratio:3,aggregation,method,mode,allowNegative:true});assert(r.maxError<1e-9,"restricción");assert(r.estimated,"etiqueta");}
 const r=denton({benchmarks:[60,120],indicator:[10,20,30,20,40,60],ratio:3,aggregation:"sum",mode:"proportional"});assert(r.values.every((x,i)=>Math.abs(x-[10,20,30,20,40,60][i])<1e-9),"identidad");
 const q=denton({benchmarks:[12],indicator:[1,1,1],ratio:3,aggregation:"sum",mode:"proportional"});assert(q.values.every(x=>Math.abs(x-4)<1e-9),"Cholette constante");
 let rejected=0;for(const indicator of [[1,0,1],[1,2],[1,null,3]])try{denton({benchmarks:[12],indicator,ratio:3,aggregation:"sum",mode:"proportional"})}catch{rejected++}assert(rejected===3,"entradas inválidas");
 return 21;
}
if(typeof module==='object'&&module.exports){module.exports={denton,selfTest};if(require.main===module)console.log('Fixtures Denton OK',selfTest());}else root.ECO_DENTON={denton};
})(typeof window!=='undefined'?window:globalThis);
