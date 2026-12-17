/* Riesgo país diario: observación del proveedor, nunca cierre mensual ni dato de hoy inventado. */
(function(C){
"use strict";
const URL="https://api.argentinadatos.com/v1/finanzas/indices/riesgo-pais";
const hoy=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
C.riesgoDiarioUltimo=function(rows,fecha=hoy()){
  if(!Array.isArray(rows))return null;
  const m=new Map(),conflictos=new Set();
  for(const x of rows){const d=Array.isArray(x)?x[0]:x?.fecha,v=Array.isArray(x)?x[1]:x?.valor;
    if(typeof d!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d)||d>fecha||!Number.isFinite(v)||v<0||v>20000)continue;
    const t=new Date(d+"T00:00:00Z");if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==d)continue;
    if(m.has(d)&&m.get(d)!==v)conflictos.add(d);else m.set(d,v);
  }
  const ds=[...m.keys()].sort();const d=ds.at(-1);if(!d||conflictos.has(d))return null;
  return {fecha:d,valor:m.get(d),fuente:"ArgentinaDatos (EMBI de JP Morgan)"};
};
const base=()=>C.riesgoDiarioUltimo(window.ECO_NAT?.embi?.obs);
let actual=base(),intento=0,pendiente=null,estado="corte publicado";
C.riesgoDiarioEstado=()=>actual?{...actual,estado}:null;
C.riesgoDiarioConsultar=async function(){
  if(pendiente)return pendiente;
  if(Date.now()-intento<300000)return C.riesgoDiarioEstado();
  intento=Date.now();
  pendiente=(async()=>{try{
    const res=await fetch(URL,{cache:"no-store",signal:AbortSignal.timeout(10000)});
    if(!res.ok)throw Error("HTTP "+res.status);
    const x=C.riesgoDiarioUltimo(await res.json());
    if(!x||actual&&x.fecha<actual.fecha)throw Error("fuente incompleta o atrasada");
    actual=x;estado="último dato informado por la fuente";
  }catch(e){estado="consulta no disponible; último dato conservado";}
  return C.riesgoDiarioEstado();})();
  try{return await pendiente;}finally{pendiente=null;}
};
C.pintarRiesgoDiario=function(){
  for(const e of document.querySelectorAll("[data-riesgo-diario]")){
    const v=C.riesgoDiarioEstado(),title=e.querySelector(".l"),num=e.querySelector(".v"),desc=e.querySelector(".d");
    if(!title||!num||!desc)continue;
    title.textContent="Riesgo país (EMBI)"+(v?", "+v.fecha:"");
    num.textContent=v?new Intl.NumberFormat("es-AR").format(v.valor)+" pb":"No disponible";
    desc.textContent=v?v.fuente+" · "+v.estado+(v.fecha===hoy()?"":" · no es un dato de hoy"):"No se sustituye por un cierre mensual.";
  }
};
C.tarjetaRiesgoDiario=()=>'<div class="tile extra" data-riesgo-diario><div class="l">Riesgo país (EMBI)</div><div class="v">–</div><div class="d">Consultando último dato disponible</div></div>';
C.actualizarRiesgoDiario=()=>{C.pintarRiesgoDiario();return C.riesgoDiarioConsultar().then(C.pintarRiesgoDiario);};
})(window.ECO);
