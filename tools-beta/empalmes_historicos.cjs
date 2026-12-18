// Decisiones de cobertura y evidencia cuantitativa. No se alteran los datos fuente.
"use strict";
const hash=s=>require("node:crypto").createHash("sha256").update(JSON.stringify(s)).digest("hex");
const reglas={
 ipp:{
  id:"450.1_NIVEL_GENERAL_0_0_13_92",titulo:"nivel_general",descripcion:"IPIM Nivel general",
  distribucion:"Índice de Precios Internos Básicos del Productor. Dic-2015 = 100",
  nombre:"Índice de precios internos básicos del productor (IPP), nivel general (dic. 2015=100)",
  canonico:"Índice de precios básicos del productor (IPP), nivel general (dic. 2015=100)",
  fuente:"Instituto Nacional de Estadística y Censos (INDEC)",unidad:"Índice Dic-2015=100",original:"índice dic-2015=100",
  tipo:"indice",frecuencia:"M",escala:1,min:128,rel:1e-6,allowTail:false,
  inicio:"2015-12-01",n:1,huella:"82ef7f77357858092d766b37ca1b2ff10b11bf8ebad77e74c0e347e0ddba3468",
  nota:"Solo se incorpora la base de diciembre de 2015. La descripción menciona IPIM, pero la distribución corresponde al IPP. En diciembre de 2025 la serie reproduce el 2,43 % mensual y el 28,0 % interanual del IPP.",
  referencias:[["INDEC · SIPM, diciembre de 2025, cuadros 1 y 5","https://www.indec.gob.ar/uploads/informesdeprensa/ipm_01_26E8B4A5F8B3.pdf"]]
 },
 recaud_dim:{
  id:"142.3_DEREC_2001_M_26",titulo:"derechos_importacion_otros",
  descripcion:"Derechos importacion otros de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
  distribucion:"Recursos tributarios totales y por tributo. Valores mensuales.",
  nombre:"Recaudación tributaria: derechos de importación",
  canonico:"Recaudación por derechos de importación y otros (incluye tasa de estadística)",
  fuente:"Secretaría de Hacienda, Ministerio de Economía",unidad:"Millones de pesos",original:"$ millones",
  tipo:"flujo",frecuencia:"M",escala:1,min:129,rel:1e-6,allowTail:false,
  inicio:"1997-01-01",n:228,huella:"9d265fc9686da800792c4b87dcbe2cd81d55f9dcf926f55359668cd238a8fcf9",
  nota:"Se conserva el agregado «derechos de importación y otros» de Hacienda. Incluye la tasa de estadística. Los totales de 2014 y 2015 y diciembre de 2024 permiten distinguirlo de los derechos puros.",
  referencias:[["Hacienda · Recaudación de 2015, cuadro 1","https://www.mecon.gov.ar/sip/rec_trib/4trim2015.pdf"],["Hacienda · Recaudación de diciembre de 2024","https://www.argentina.gob.ar/sites/default/files/recaudacion_-_completa_-_2024-12_250102_192625.pdf"]]
 }
};
// Verificación adicional al contraste completo. La precisión impresa de cada
// cuadro rige solo para las referencias externas, nunca para unir observaciones.
function validarTramo(k,c,meta,old,bulk,partial){
 const p=reglas[k],fallos=[];
 const exigir=(ok,razon)=>{if(!ok)fallos.push(razon)};
 const actual=new Map(old),archivo=new Map(bulk),prefijo=bulk.filter(([d])=>d<old[0][0]);
 exigir(c.nombre===p.nombre&&c.tipo===p.tipo&&c.unidad_fuente===p.unidad&&
  c.fuente_texto===p.fuente&&c.procedencia?.descripcion===p.descripcion,"definición original");
 exigir(c.fuentes.length===1&&meta?.origen?.length===1&&meta.origen[0].fuente==="datosgob:"+p.id&&
  meta.origen[0].desde==="2016-01"&&meta.origen[0].hasta>=old.at(-1)[0].slice(0,7),"procedencia");
 exigir(prefijo.length===p.n&&hash(prefijo)===p.huella,"huella de historia");
 exigir(!partial||partial>bulk.at(-1)[0].slice(0,7),"período parcial en la fuente ampliada");
 const continuidad=(rows,inicio)=>rows[0]?.[0]===inicio&&rows.every(([d,v],i)=>{
  const fecha=new Date(inicio);fecha.setUTCMonth(fecha.getUTCMonth()+i);
  return d===fecha.toISOString().slice(0,10)&&Number.isFinite(v)&&v>0;
 });
 exigir(continuidad(old,"2016-01-01")&&continuidad(bulk,p.inicio),"calendario o valores");
 const pruebas=[];
 function verificar(concepto,calculado,publicado,margen){
  const pasa=Number.isFinite(calculado)&&Math.abs(calculado-publicado)<=margen;
  pruebas.push({concepto,calculado,publicado,margen,pasa});
  exigir(pasa,concepto);
 }
 if(k==="ipp"){
  verificar("Base diciembre de 2015",archivo.get(p.inicio),100,0);
  for(const [etiqueta,m] of [["original",actual],["masivo",archivo]]){
   const cambio=d=>100*(m.get("2025-12-01")/m.get(d)-1);
   verificar("IPP mensual dic. 2025 · "+etiqueta,cambio("2025-11-01"),2.43,.005);
   verificar("IPP interanual dic. 2025 · "+etiqueta,cambio("2024-12-01"),28,.05);
  }
 }else{
  const anual=y=>prefijo.filter(([d])=>d.startsWith(y+"-")).reduce((n,[,v])=>n+v,0);
  // Dos componentes publicados a una décima de millón, cada uno con ±0,05.
  verificar("Derechos más tasa 2014",anual(2014),29482.3+576.5,.1);
  verificar("Derechos más tasa 2015",anual(2015),34821.7+692.1,.1);
  verificar("Diciembre 2024 · original",actual.get("2024-12-01"),400468,.5);
  verificar("Diciembre 2024 · masivo",archivo.get("2024-12-01"),400468,.5);
 }
 return {fallos,pruebas,huella_previa:hash(prefijo)};
}
const exclusiones={
 hmin:{id:"58.1_MP_0_M_13",criterio:"Referencia normativa",
  detalle:"La resolución ANSES 298/2016, art. 5, fija $5.661,16 desde septiembre de 2016. También hay cambios de denominación monetaria previos a 1992.",
  requiere:"Conciliar el haber con ANSES y documentar las conversiones monetarias antes de unir 1971–2016.",
  referencias:[["ANSES · Resolución 298/2016","https://www.argentina.gob.ar/normativa/nacional/resoluci%C3%B3n-298-2016-265104/texto"],["BCRA · Emisiones anteriores","https://www.bcra.gob.ar/billetes-y-monedas-emisiones-anteriores/"]]},
 recaud_pais:{id:"142.3_IMPUESTO_PAIS_0_M_13_92",criterio:"Fuera de vigencia",
  detalle:"El tributo entró en vigencia el 23 de diciembre de 2019. Los ceros previos a su creación no representan recaudación observada del impuesto.",
  requiere:"Conservar el registro fuente. Para analizar recaudación, delimitar su vigencia y distinguir los cobros posteriores.",
  referencias:[["Economía · Vigencia del impuesto PAIS","https://www.argentina.gob.ar/sites/default/files/no-2023-145731495-apn-dnimec.pdf"]]},
 issp_agua:{id:"302.3_ELEC_GAS_A_M3_0_S_30",criterio:"Unidad y frecuencia contradictorias",
  detalle:"El recurso indica miles de m³, unidad 2004=100 y distribución semanal con fechas mensuales. El cuadro de INDEC informa 162.466 miles de m³ para diciembre de 2012.",
  requiere:"Verificar cobertura del prestador, revisión del volumen y unidad antes de interpretar la serie como índice o caudal.",
  referencias:[["Datos Argentina · Recurso 302.3","https://datos.gob.ar/ar/dataset/sspm-estadisticas-servicios-publicos/archivo/sspm_302.3"],["INDEC · Servicios públicos, cuadro 7","https://www.indec.gob.ar/uploads/informesdeprensa/esp_01_14.pdf#page=7"]]},
 tpm:{id:"89.1_IR_BCRARIA_0_M_34",criterio:"Cambio de instrumento",
  detalle:"En enero de 2017 la referencia pasó de LEBAC a 35 días al centro del corredor de pases a 7 días. La serie original comienza en el cambio de régimen.",
  requiere:"Analizar 2016 por separado. Una serie de regímenes requiere identificar los instrumentos y verificar el promedio de cada mes.",
  referencias:[["BCRA · Informe de Política Monetaria de abril de 2017","https://www.bcra.gob.ar/archivos/Pdfs/PoliticaMonetaria/ipom_abril_2017.pdf#page=44"]]}
};
module.exports={reglas,validarTramo,exclusiones};

const familias={
 "Precios al consumidor":["148.3","173.1"],"Salarios":["149.1","153.1"],"Canastas":["150.1"],
 "Industria":["453.1","453.2","330.3"],"Construcción":["33.2","33.4"],"Actividad y PIB":["11.3","143.3","4.2","4.4"],
 "Precios mayoristas":["450.1"],"Jubilaciones":["58.1"],"Recaudación":["142.3"],"Política monetaria":["89.1"],
 "Servicios públicos":["302.3"],"Moneda y depósitos":["90.1"],"Empleo registrado":["151.1","154.2","155.2"],
 "Energía":["364.3","367.3"],"Comercio exterior":["74.3","75.3"],"Índices de comercio exterior":["81.2","82.2"],
 "Comercio interno":["458.1","455.1","456.1"],"Faena":["40.3"]
};
const familia=new Map(Object.entries(familias).flatMap(([nombre,ids])=>ids.map(id=>[id,nombre])));
const pautas={
 "148.3":"Cotejar mes, región, cobertura y categoría del IPC con la planilla del INDEC.",
 "173.1":"Recalcular la variación con dos niveles consecutivos del mismo índice y la misma región.",
 "33.4":"Contrastar las versiones de la desestacionalización por insumo del ISAC.",
 "11.3":"Revisar el cuadro sectorial del EMAE de cada publicación y las revisiones de meses previos.",
 "154.2":"Cotejar las publicaciones del SIPA por provincia y verificar la asignación territorial.",
 "155.2":"Distinguir puestos de personas y comprobar la apertura por actividad.",
 "151.1":"Contrastar la modalidad ocupacional y la revisión del padrón de trabajadores.",
 "90.1":"Verificar promedios mensuales, moneda, sector y días cubiertos contra el BCRA.",
 "81.2":"Cotejar los trimestres de los cuadros de precios y cantidades del INDEC.",
 "82.2":"Recalcular el cociente de precios de exportación e importación del mismo trimestre y base.",
 "302.3":"Resolver la unidad del campo y la frecuencia del recurso contra el ISSP.",
 "74.3":"Revisar la actualización del intercambio comercial, rubro y valuación.",
 "75.3":"Comparar las publicaciones mensuales del mismo rubro de exportación.",
 "453.2":"Revisar la división o subclase del IPI y la versión de la serie.",
 "364.3":"Conciliar los volúmenes, destinatarios y fechas de cierre de la estadística de gas."
};
const meses=d=>Number(d.slice(0,4))*12+Number(d.slice(5,7))-1;
function mover(d,n){
 const t=meses(d)+n;
 return Math.floor(t/12)+"-"+String(t%12+1).padStart(2,"0")+"-01";
}
const igual=(v,w)=>Number.isFinite(v)&&Number.isFinite(w)&&Math.abs(v-w)<=1e-6*Math.max(1,Math.abs(v),Math.abs(w));
// Se registra la secuencia desplazada más larga. No se reordena ningún período.
function desfase(difs,old,paso){
 let mejor=null;
 for(let salto=-24;salto<=24;salto++){
  if(!salto)continue;
  let tramo=null;
  for(const [fecha,,v] of difs){
   const destino=mover(fecha,salto*paso);
   if(!igual(v,old.get(destino))){tramo=null;continue}
   if(!tramo||mover(tramo.hasta,paso)!==fecha)tramo={desde:fecha,periodos:salto,cantidad:0,original_desde:destino};
   tramo.cantidad++;tramo.hasta=fecha;tramo.original_hasta=destino;
   if(tramo.cantidad>=3&&tramo.cantidad>(mejor?.cantidad||0))mejor={...tramo};
  }
 }
 return mejor;
}
function diagnosticar(r,c,old,bulk,validacion,aceptado){
 const {clave:k,id,estadisticas:e}=r,grupo=id.split("_")[0],a=new Map(old),b=new Map(bulk);
 const paso=c.f==="M"?1:3;
 const d={familia:familia.get(grupo)||c.categoria||"Otros",decision:aceptado?"unir":"separar",
  criterio:"Validación pendiente",referencias:[],accion:"Contrastar definición, fuente, escala, cobertura y versión antes de unir."};
 if(e.comunes){
  const fecha=e.fecha_max_rel||e.inicio_comun;
  d.maximo={fecha,original:a.get(fecha),masivo:b.get(fecha)};
 }
 const p=reglas[k];
 if(p&&p.id===id){
  d.bloque=3;
  Object.assign(d,validacion,{referencias:p.referencias});
  if(aceptado){
   d.criterio="Historia contrastada";
   d.motivo=p.nota;
   d.accion="Conservar todos los valores originales y revalidar el tramo anterior en cada actualización.";
   d.titulo=p.canonico;
   return d;
  }
  if(!e.diferencias){
   d.motivo="La política de extensión quedó suspendida. Revisar "+(d.fallos?.join(", ")||"metadatos o cobertura común")+".";
   return d;
  }
 }
 if(aceptado){
  d.criterio="Identidad verificada";
  d.motivo=r.nota_politica||"Solapamiento y metadatos compatibles según la política de esta serie.";
  d.accion="Revalidar la política en cada actualización.";
  return d;
 }
 const ex=exclusiones[k];
 if(ex&&ex.id===id){
  d.bloque=3;d.criterio=ex.criterio;d.accion=ex.requiere;d.referencias=ex.referencias;
  d.motivo=ex.detalle;
  if(k==="hmin"||k==="issp_agua"){
   const fecha=k==="hmin"?"2016-09-01":"2012-12-01";
   d.control_externo={fecha,archivo:b.get(fecha)??null,referencia:k==="hmin"?5661.16:162466};
  }
  if(k==="recaud_pais"){
   const previas=bulk.filter(([t,v])=>t<old[0][0]&&t<"2019-12-01"&&v!=null);
   d.ceros_previos=previas.filter(([,v])=>v===0).length;
   d.motivo+=" Se verificaron "+d.ceros_previos+" ceros en "+previas.length+" datos anteriores a ambas fechas.";
  }
  if(!e.diferencias)return d;
 }
 if(!e.diferencias){
  d.motivo=r.revision||"Falta identidad o cobertura común verificada.";
  return d;
 }
 const difs=[],tramos=[];
 let inicial=0,final=0;
 for(const [t,v] of old){
  const w=b.get(t);
  if(v==null||w==null)continue;
  if(igual(v,w)){if(!difs.length)inicial++;final++;continue}
  final=0;difs.push([t,v,w]);
  const ultimo=tramos.at(-1);
  if(ultimo&&mover(ultimo.hasta,paso)===t){ultimo.hasta=t;ultimo.n++}
  else tramos.push({desde:t,hasta:t,n:1});
 }
 if(difs.length!==e.diferencias)throw Error("Diferencias incompatibles "+k);
 const corrida=desfase(difs,a,paso);
 const tramoFinal=meses(e.fin_comun)-meses(e.primera_diferencia)<12;
 const patron=corrida?"desfase":difs.length===1?"puntual":difs.length===e.comunes?"total":
  tramoFinal?"reciente":final?"interior":"dispersa";
 const razon={desfase:"Posible desfase de fechas",puntual:"Una diferencia",total:"Diferencias en toda la ventana",
  reciente:"Últimos doce meses comunes",interior:"Diferencias con cierre coincidente",dispersa:"Diferencias repartidas"};
 Object.assign(d,{patron,tramos,desfase:corrida,inicial,final,criterio:razon[patron],
  motivo:difs.length+" de "+e.comunes+" fechas difieren en "+tramos.length+" tramo"+(tramos.length!==1?"s":"")+". "+
   (d.motivo||"No se atribuye la causa a una revisión sin evidencia de la publicación."),
  accion:ex?ex.requiere:(pautas[grupo]||"Conciliar el cuadro de origen y las fechas que difieren en ambas publicaciones.")});
 if(corrida){
  d.motivo="Los "+corrida.cantidad+" valores del catálogo ampliado entre "+corrida.desde+" y "+corrida.hasta+
   " coinciden dentro de tolerancia con el original entre "+corrida.original_desde+" y "+corrida.original_hasta+". No se desplazaron fechas.";
 }
 // Señalar si un único factor podría explicar la diferencia. Nunca se aplica.
 if(k==="depu"&&id==="90.1_DTDPRI_0_0_33"){
  d.motivo+=" El original se expresa en pesos y el recurso declara dólares.";
  d.accion="Comprobar la valuación y la unidad a lo largo de la serie. No aplicar otra conversión sin verificar la moneda de cada tramo.";
 }
 if(grupo==="302.3")d.motivo+=" El recurso se titula semanal y las fechas son mensuales. La distribución combina índices y magnitudes físicas.";
 if(k==="pibr"||k==="pibn"){
  d.motivo+=" El original prioriza el cuadro de INDEC y la otra versión proviene de la distribución de Datos Argentina.";
  d.accion="Contrastar las dos publicaciones de Cuentas Nacionales en la misma fecha de corte.";
 }
 const razones=old.filter(([t,v])=>v!=null&&b.get(t)!=null&&b.get(t)!==0).map(([t,v])=>v/b.get(t));
 const factor=razones[0];
 d.factor_constante=razones.length>=3&&Number.isFinite(factor)&&factor>0&&old.every(([t,v])=>v==null||b.get(t)==null||igual(v,b.get(t)*factor))?factor:null;
 return d;
}
module.exports.diagnosticar=diagnosticar;
module.exports.desfase=desfase;
