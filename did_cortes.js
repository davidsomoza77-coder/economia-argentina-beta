/* Weighted 2x2 repeated cross sections; no longitudinal individual identity or design-based inference. */
(function(root){"use strict";
const S=root.ECO_ESTRUCTURA||(typeof module==="object"&&module.exports?require("./estructura_datos.js"):null);
const finite=Number.isFinite,regions=[1,40,41,42,43,44];
const outcomes={activo:{nombre:"Tasa de actividad (14+)",unidad:"puntos porcentuales",w:"w",f:(q,i)=>[1,2,3].includes(q.es[i])?100*+(q.es[i]!==3):null},ocupado:{nombre:"Tasa de empleo (14+)",unidad:"puntos porcentuales",w:"w",f:(q,i)=>[1,2,3].includes(q.es[i])?100*+(q.es[i]===1):null},desocupado:{nombre:"Tasa de desempleo (PEA)",unidad:"puntos porcentuales",w:"w",f:(q,i)=>[1,2].includes(q.es[i])?100*+(q.es[i]===2):null},informal:{nombre:"Asalariados sin descuento jubilatorio",unidad:"puntos porcentuales",w:"w",f:(q,i)=>q.es[i]===1&&q.co[i]===3&&[1,2].includes(q.fo[i])?100*+(q.fo[i]===2):null},ingreso:{nombre:"Ingreso positivo de ocupación principal",unidad:"ARS corrientes",w:"wi",f:(q,i)=>q.es[i]===1&&finite(q.y[i])&&q.y[i]>0?q.y[i]:null}};
function estimar(bases,op={}){
 const {pre,post,resultado,tratadas,control}=op,def=outcomes[resultado];
 if(!/^\d{4}T[1-4]$/.test(pre)||!/^\d{4}T[1-4]$/.test(post)||pre>=post||!def||!Array.isArray(tratadas)||!Array.isArray(control)||!tratadas.length||!control.length||new Set([...tratadas,...control]).size!==tratadas.length+control.length||[...tratadas,...control].some(r=>!regions.includes(r)))throw Error("DiD: períodos cronológicos y grupos geográficos disjuntos requeridos");
 if(op.gruposComparables!==true)throw Error("DiD: confirmar definición estable de grupos y población comparable");
 const sexo=op.sexo??0,edadMin=op.edadMin??14,edadMax=op.edadMax??120;
 if(![0,1,2].includes(sexo)||!Number.isInteger(edadMin)||!Number.isInteger(edadMax)||edadMin<14||edadMax>120||edadMin>edadMax)throw Error("Filtros inválidos");
 const cells=[];let total=0;
 for(const k of [pre,post]){
  const q=bases[k],required=["ed","sx","rg","ag","es","co","fo","y",def.w],n=q?.ed?.length;
  if(!Number.isInteger(n)||required.some(v=>!Array.isArray(q[v])||q[v].length!==n))throw Error("Base EPH inválida: "+k);
  const cs=[0,1].map(g=>({periodo:k,grupo:g,n:0,universo:0,peso:0,w2:0,wy:0,ag:new Set()}));
  for(let i=0;i<n;i++){
   const g=tratadas.includes(q.rg[i])?1:control.includes(q.rg[i])?0:-1;
   if(g<0||!finite(q.ed[i])||q.ed[i]<edadMin||q.ed[i]>edadMax||![1,2].includes(q.sx[i])||(sexo&&q.sx[i]!==sexo))continue;
   const c=cs[g],y=def.f(q,i),w=q[def.w][i];if(y===null)continue;c.universo++;
   if(!finite(y)||!finite(w)||w<=0||!Number.isInteger(q.ag[i]))continue;
   c.n++;c.peso+=w;c.w2+=w*w;c.wy+=w*y;c.ag.add(q.ag[i]);
  }
  for(const c of cs){const kish=c.w2>0?c.peso*c.peso/c.w2:0;if(c.n<30||kish<20||!finite(c.wy)||!finite(c.peso))throw Error("DiD: muestra insuficiente en "+k+" grupo "+c.grupo);total+=c.n;cells.push({periodo:k,grupo:c.grupo,n:c.n,universo:c.universo,excluidos:c.universo-c.n,peso:c.peso,kish,media:c.wy/c.peso,aglomerados:[...c.ag].sort((a,b)=>a-b)});}
 }
 for(let g=0;g<2;g++)if(JSON.stringify(cells[g].aglomerados)!==JSON.stringify(cells[g+2].aglomerados))throw Error("DiD: cobertura de aglomerados cambia entre cortes; restringir a grupos comparables");
 const estructura=S.eph([pre,post],total);S.validar(estructura,"DID_CORTES");
 const cambios=[cells[2].media-cells[0].media,cells[3].media-cells[1].media],att=cambios[1]-cambios[0];
 return {metodo:"DID_CORTES",estructura,especificacion:{pre,post,resultado,tratadas:[...tratadas],control:[...control],sexo,edadMin,edadMax,ponderador:def.w==="wi"?"PONDIIO":"PONDERA"},unidad:def.unidad,celdas:cells,cambios,att,se:null,inferencia:"omitida_diseno_muestral_y_asignacion",advertencias:["Contraste descriptivo ponderado de cortes repetidos, sin identidad individual.","Interpretación causal requiere tendencias paralelas, ausencia de anticipación, interferencia y cambios diferenciales de composición. Dos períodos no permiten verificar tendencias previas.","Inferencia omitida: faltan variables del diseño complejo y del nivel de asignación; los individuos no son clusters independientes.","La cobertura geográfica coincidente no garantiza comparabilidad poblacional; revisar cambios de cuestionario y relevamiento. ",...(resultado==="ingreso"?["Ingresos nominales: inflación y selección por ingreso positivo afectan la interpretación; no mide salarios reales."]:[])]};
}
const api={estimar,outcomes};if(typeof module==="object"&&module.exports)module.exports=api;else root.ECO_DID_CORTES=api;
})(typeof window!=="undefined"?window:globalThis);
