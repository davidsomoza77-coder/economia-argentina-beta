/* Panel identificado: efectos fijos mediante transformación within, sin pseudopanel individual. */
(function(root){"use strict";
const S=root.ECO_ESTRUCTURA||(typeof module==="object"&&module.exports?require("./estructura_datos.js"):null);
const finite=Number.isFinite,dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),mat=(n,m)=>Array.from({length:n},()=>Array(m).fill(0));
function estimar(E,rows,op={}){
 if(!Array.isArray(rows)||rows.length>50000||rows.length<8)throw Error("Panel: se requieren entre 8 y 50000 filas");
 const e=S.panel(rows,op);S.validar(e,"PANEL_FE");if(op.agregado&&op.unidadGeografica==="aglomerado")e.unidad="aglomerado-periodo";
 const k=rows[0]?.x?.length;
 if(!Number.isInteger(k)||k<1||k>12||rows.some(r=>!finite(r.y)||!Array.isArray(r.x)||r.x.length!==k||r.x.some(v=>!finite(v))))throw Error("Panel: columnas numéricas completas requeridas; no se imputan datos");
 const groups=new Map(),times=new Map(),z=rows.map(r=>[r.y,...r.x]);
 rows.forEach((r,i)=>{if(!groups.has(r.id))groups.set(r.id,[]);groups.get(r.id).push(i);if(!times.has(r.periodo))times.set(r.periodo,[]);times.get(r.periodo).push(i);});
 if([...groups.values()].some(g=>g.length<2))throw Error("Panel: cada unidad debe tener al menos dos períodos completos");
 const tw=op.tiempo===true;
 if(tw&&!e.balanceado)throw Error("Efectos fijos dobles: esta implementación requiere panel balanceado; no se rellenan faltantes");
 const n=rows.length,g=groups.size,t=times.size,df=n-g-(tw?t-1:0)-k;if(df<=0)throw Error("Panel: grados de libertad insuficientes");
 const mean=idx=>Array.from({length:k+1},(_,j)=>idx.reduce((a,i)=>a+z[i][j],0)/idx.length);
 const gm=new Map([...groups].map(([id,idx])=>[id,mean(idx)])),tm=new Map([...times].map(([id,idx])=>[id,mean(idx)])),grand=mean(rows.map((_,i)=>i));
 const within=z.map((r,i)=>r.map((v,j)=>v-gm.get(rows[i].id)[j]-(tw?tm.get(rows[i].periodo)[j]-grand[j]:0)));
 const X=within.map(r=>r.slice(1)),y=within.map(r=>r[0]);
 for(let j=0;j<k;j++){let a=0,b=0;for(let i=0;i<n;i++){a+=X[i][j]**2;b+=z[i][j+1]**2;}if(!(a>0)||a<=b*1e-24)throw Error("Regresor "+(j+1)+" absorbido por efectos fijos o sin variación");}
 const fit=E.lsq(X,y);if(fit.err||!finite(fit.cond)||fit.cond>1e8||fit.b.some(v=>!finite(v)))throw Error(fit.err||"Panel: diseño mal condicionado");
 const resid=y.map((v,i)=>v-dot(X[i],fit.b)),rss=dot(resid,resid),tss=dot(y,y);
 if(!(tss>0))throw Error("Panel: dependiente sin variación within");
 let V=null,se=null;const infer=g>=20;
 if(infer){const meat=mat(k,k);for(const idx of groups.values()){const score=Array(k).fill(0);for(const i of idx)for(let j=0;j<k;j++)score[j]+=X[i][j]*resid[i];for(let a=0;a<k;a++)for(let b=0;b<k;b++)meat[a][b]+=score[a]*score[b];}
 const factor=g/(g-1)*(n-1)/df;V=mat(k,k);for(let a=0;a<k;a++)for(let b=0;b<k;b++)for(let j=0;j<k;j++)for(let l=0;l<k;l++)V[a][b]+=factor*fit.B[a][j]*meat[j][l]*fit.B[l][b];if(V.some((r,i)=>!finite(r[i])||r[i]<-1e-12))throw Error("Covarianza cluster inválida");se=V.map((r,i)=>Math.sqrt(Math.max(0,r[i])));}
 return {metodo:"PANEL_FE",estructura:e,efectos:tw?"unidad_y_tiempo":"unidad",n,k,g,t,df,b:fit.b,se,V,r2_within:1-rss/tss,cond:fit.cond,inferencia:infer?"CR1_por_unidad":"omitida_pocos_clusters",advertencias:["Asociación condicional, no identificación causal automática.","CR1 supone independencia entre unidades; no corrige dependencia transversal ni diseño complejo EPH.","Umbral preventivo de 20 clusters; no garantiza validez asintótica."]};
}
/* Balanced random intercept feasible GLS, Swamy-Arora moments. */
function estimarRE(E,rows,op={}){
 if(op.tiempo)throw Error("RE: efectos temporales no habilitados en esta implementación");
 if(!Array.isArray(rows)||rows.length<8||rows.length>50000)throw Error("RE: tamaño de panel inválido");
 const e=S.panel(rows,op);S.validar(e,"PANEL_RE");if(op.agregado&&op.unidadGeografica==="aglomerado")e.unidad="aglomerado-periodo";
 if(!e.balanceado)throw Error("RE: se requiere panel balanceado; no se imputan observaciones");
 const k=rows[0]?.x?.length,n=rows.length,g=e.unidades,t=e.periodos;
 if(!Number.isInteger(k)||k<1||k>12||rows.some(r=>!finite(r.y)||!Array.isArray(r.x)||r.x.length!==k||r.x.some(v=>!finite(v))))throw Error("RE: columnas numéricas completas requeridas");
 if(g<=k+1||n-g-k<=0)throw Error("RE: grados de libertad insuficientes");
 const groups=new Map();rows.forEach((r,i)=>{if(!groups.has(r.id))groups.set(r.id,[]);groups.get(r.id).push(i);});
 const means=new Map([...groups].map(([id,idx])=>[id,[...Array(k+1)].map((_,j)=>idx.reduce((a,i)=>a+(j===0?rows[i].y:rows[i].x[j-1]),0)/idx.length)]));
 const wy=rows.map(r=>r.y-means.get(r.id)[0]),wx=rows.map(r=>r.x.map((v,j)=>v-means.get(r.id)[j+1]));
 function solve(X,y){const f=E.lsq(X,y);if(f.err||!finite(f.cond)||f.cond>1e8||f.b.some(v=>!finite(v)))throw Error(f.err||"RE: diseño mal condicionado");return f;}
 // Time-invariant variables are excluded only from the within variance fit.
 const varying=Array.from({length:k},(_,j)=>j).filter(j=>{let a=0,b=0;for(let i=0;i<n;i++){a+=wx[i][j]**2;b+=rows[i].x[j]**2;}return a>0&&a>b*1e-24;});
 const wX=wx.map(r=>varying.map(j=>r[j])),wfit=varying.length?solve(wX,wy):null,we=wy.map((v,i)=>v-(wfit?dot(wX[i],wfit.b):0)),sigmaE=dot(we,we)/(n-g-varying.length);
 const by=[...means.values()].map(r=>r[0]),bx=[...means.values()].map(r=>[1,...r.slice(1)]),bf=solve(bx,by),be=by.map((v,i)=>v-dot(bx[i],bf.b)),raw=dot(be,be)/(g-k-1)-sigmaE/t,sigmaA=Math.max(0,raw);
 if(!(sigmaE>0)||!finite(sigmaA))throw Error("RE: componentes de varianza inválidos o residuo within nulo");
 const theta=1-Math.sqrt(sigmaE/(sigmaE+t*sigmaA)),X=rows.map(r=>[1-theta,...r.x.map((v,j)=>v-theta*means.get(r.id)[j+1])]),y=rows.map(r=>r.y-theta*means.get(r.id)[0]),f=solve(X,y),res=y.map((v,i)=>v-dot(X[i],f.b)),df=n-k-1;
 let V=null,se=null;
 if(g>=20){const m=mat(k+1,k+1);for(const idx of groups.values()){const score=Array(k+1).fill(0);for(const i of idx)for(let j=0;j<=k;j++)score[j]+=X[i][j]*res[i];for(let a=0;a<=k;a++)for(let b=0;b<=k;b++)m[a][b]+=score[a]*score[b];}V=mat(k+1,k+1);for(let a=0;a<=k;a++)for(let b=0;b<=k;b++)for(let j=0;j<=k;j++)for(let l=0;l<=k;l++)V[a][b]+=g/(g-1)*(n-1)/df*f.B[a][j]*m[j][l]*f.B[l][b];if(V.some((r,i)=>!finite(r[i])||r[i]<-1e-12))throw Error("RE: covarianza inválida");se=V.map((r,i)=>Math.sqrt(Math.max(0,r[i])));}
 return {metodo:"PANEL_RE",estructura:e,efectos:"intercepto_aleatorio",n,k:k+1,g,t,df,b:f.b,se,V,theta,sigma_e2:sigmaE,sigma_alpha2:sigmaA,varianza_truncada:raw<0,cond:f.cond,inferencia:se?"CR1_por_unidad":"omitida_pocos_clusters",advertencias:["RE exige ortogonalidad entre efecto individual y regresores; no es una alternativa automáticamente válida a FE.","Componentes de varianza estimados por momentos Swamy-Arora (panel balanceado); varianza individual negativa truncada a cero.","CR1 supone independencia entre unidades; no incorpora incertidumbre de diseño EPH."]};
}
/* Canonical 2x2 DiD for longitudinal units. No staggered treatment or repeated cross-section pooling. */
function estimarDiD(rows,op={}){
 if(!Array.isArray(rows)||rows.length<8||rows.length>50000)throw Error("DiD: tamaño inválido");
 const e=S.panel(rows,op);S.validar(e,"DID_PANEL");
 if(!e.balanceado||e.periodos!==2||typeof op.pre!=="string"||typeof op.post!=="string"||op.pre===op.post)throw Error("DiD: requiere exactamente dos períodos balanceados, pre y post explícitos");
 const units=new Map();for(const r of rows){if(!finite(r.y)||![0,1].includes(r.tratado)||![op.pre,op.post].includes(r.periodo))throw Error("DiD: resultado, grupo o período inválido");if(!units.has(r.id))units.set(r.id,new Map());units.get(r.id).set(r.periodo,r);}
 const d=[[],[]],levels=[[0,0],[0,0]];
 for(const v of units.values()){const a=v.get(op.pre),b=v.get(op.post);if(!a||!b||a.tratado!==b.tratado)throw Error("DiD: el grupo de tratamiento debe ser constante por unidad");const g=a.tratado;d[g].push(b.y-a.y);levels[g][0]+=a.y;levels[g][1]+=b.y;}
 if(d.some(v=>v.length<2))throw Error("DiD: al menos dos unidades por grupo");
 const mean=v=>v.reduce((a,b)=>a+b,0)/v.length,mu=d.map(mean),variance=(v,m)=>v.reduce((a,b)=>a+(b-m)**2,0)/(v.length-1),infer=d.every(v=>v.length>=10),se=infer?Math.sqrt(d.reduce((a,v,i)=>a+variance(v,mu[i])/v.length,0)):null;
 return {metodo:"DID_PANEL",estructura:e,pre:op.pre,post:op.post,n:rows.length,unidades:units.size,n_control:d[0].length,n_tratado:d[1].length,medias:levels.map((v,i)=>v.map(x=>x/d[i].length)),cambios:mu,att:mu[1]-mu[0],se,inferencia:infer?"diferencias_independientes_por_unidad":"omitida_pocos_grupos",advertencias:["ATT causal requiere tendencias paralelas, ausencia de anticipación, interferencia y cambios diferenciales de composición.","Dos períodos no permiten contrastar tendencias previas.","Error estándar por unidad independiente; no válido si la política se asigna a un nivel superior sin corregir agrupamiento."]};
}
function desdeEPH(data,y,x,op={}){
 if(!Array.isArray(data)||!Array.isArray(x)||x.includes(y)||new Set(x).size!==x.length||!["act","emp","des","inf","y_oc","y_med","y_f","y_i","y_cp","gini","ipcf_med"].includes(y)||x.some(k=>!["act","emp","des","inf","y_oc","y_med","y_f","y_i","y_cp","gini","ipcf_med"].includes(k)))throw Error("Indicadores de aglomerado incompatibles");
 const valid=data.filter(r=>r.q>= (op.desde||"0000T1")&&r.q<=(op.hasta||"9999T4"));
 if(valid.some(r=>!/^\d{4}T[1-4]$/.test(r.q)||!Number.isInteger(r.ag)))throw Error("Clave EPH de aglomerado inválida");
 const rows=valid.filter(r=>[y,...x].every(k=>finite(r[k]))).map(r=>({id:String(r.ag),periodo:r.q,y:r[y],x:x.map(k=>r[k])}));
 return {rows,excluidas:valid.length-rows.length,op:{identidadVerificada:true,fuenteIdentidad:"EPH_AGLO: código de aglomerado INDEC; unidad geográfica, no persona",agregado:true,unidadGeografica:"aglomerado",tiempo:op.tiempo===true}};
}
const api={estimar,estimarRE,estimarDiD,desdeEPH};if(typeof module==="object"&&module.exports)module.exports=api;else root.ECO_PANEL=api;
})(typeof window!=="undefined"?window:globalThis);
