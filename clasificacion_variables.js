/* Perfil descriptivo reproducible. Nunca reemplaza un identificador por una coincidencia. */
(function(root){
"use strict";
const norm=x=>String(x||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replaceAll("_"," ");
const temas=[
 ["Mercado laboral e ingresos",/empleo|asalari|desocup|trabaj|salario|remuner|ocupad|laboral|pobreza|indigencia|ingreso per capita/],
 ["Sector externo",/importac|exportac|aduan|comercio exterior|balanza|cuenta corriente|internacional/],
 ["Precios",/precios|inflacion|\bipc\b|canasta/],["Moneda y finanzas",/prestamo|monetari|deposit|banc|credito|interes|cambiari|tipo de cambio|bonos/],
 ["Sector público",/fiscal|tribut|impuesto|recaud|public[oa]|presupuest|deuda|gasto/],
 ["Actividad",/producc|producto|consumo|inversion|industrial|construcc|activid|oferta|demanda|\bpib\b|servicios/],
 ["Población",/poblacion|demograf|nacimientos/]];
const tipos=[["acumulado",/acumulad/],["tasa o variación",/variacion|\btasa\b|crecimiento/],
 ["proporción",/participacion|proporcion|porcentaje/],["índice",/indice|\bipc\b/],
 ["precio",/\bprecio (medio|promedio|de|por|internacional)|cotizacion|tipo de cambio|us\$ por tonelada/],["saldo",/saldo|existencia|stock/],
 ["flujo",/exportac|importac|recaudacion|produccion|consumo|gasto|ventas|inversion bruta|valor agregado|\bpib\b|producto (bruto|interno)|recursos tributarios/]];
function ficha(m,b={},c={},edicion){
 const v=m.vigencia||{},q=b.calidad||{},grupo=q.coincidencia_valores?.grupo||null;
 const definicion=c.descripcion||b.descripcion||m.titulo,fuente=m.fuente||b.fuente||v.fuente||null;
 const texto=norm([definicion,b.dataset_titulo,m.titulo].join(" "));
 const tema=c.categoria||b.procedencia?.familia|| (m.origen==="eph"?"EPH":temas.find(([,re])=>re.test(texto))?.[0]||b.dataset_titulo||null);
 const tipoCatalogo=({"indice":"índice","stock":"saldo","tasa":"tasa o variación"})[c.tipo]||c.tipo;
 const tipoEPH=m.origen==="eph"?(/^eph:y_|^eph:ipcf/.test(m.id)?"ingreso":m.id.startsWith("eph:gini:")?"índice":"tasa o variación"):null;
 const tipo=tipoEPH||b.procedencia?.naturaleza||(tipoCatalogo&&tipoCatalogo!=="sin clasificar"?tipoCatalogo:tipos.find(([,re])=>re.test(norm([definicion,m.titulo,m.unidad].join(" "))))?.[0]||null);
 const revision=[];
 if(!m.unidad)revision.push("unidad sin declarar");
 if(!tema)revision.push("tema sin determinar");
 if(!tipo)revision.push("naturaleza sin determinar");
 if(!fuente||q.alertas?.includes("fuente_primaria_no_declarada"))revision.push("fuente primaria por confirmar");
 if(!c.descripcion&&!b.descripcion&&m.origen==="masiva")revision.push("solo título");
 if(grupo)revision.push("coincidencia numérica en el archivo de origen, falta validar concepto y cobertura");
 if(q.calendario_valido===false||b.revision_frecuencia)revision.push("revisar calendario de origen");
 if(v.csv||v.api?.suspendida)revision.push("discrepancia entre canales");
 const central=!!m.clave_original||m.origen==="eph"||!!v.oficial;
 return {id:m.id,titulo:m.titulo,origen:m.origen,clave_anterior:m.clave_original||null,alias:c.etiquetas||[],
  definicion,tema,naturaleza:tipo,criterio_naturaleza:b.procedencia?.naturaleza?"metadatos de origen":tipoEPH?"indicador EPH":c.tipo&&c.tipo!=="sin clasificar"?"catálogo":tipo?"estimada por texto":"pendiente",
  prioridad:central?"principal":"complementaria",criterio:central?"indicador de referencia, EPH o contraste oficial":"apertura de catálogo",
  estructura:"serie_temporal",unidad:m.unidad||null,escala:c.escala??null,frecuencia:m.frecuencia,
  inicio:m.inicio,fin:m.fin,n:m.n,fuente,canal:b.catalogo||c.fuente||m.origen,edicion,consulta:v.consulta||null,
  vigencia:v.estado||"sin evaluar",alertas_origen:q.alertas||[],faltantes_pct_origen:q.faltantes_pct??null,
  calidad:revision.length?"en revisión":q.alertas?.length?"con alertas de origen":"sin alertas detectadas",
  revision,grupo_candidato:grupo,operaciones:["consultar","descargar",...(!b.revision_frecuencia?["transformar con control de dominio"]:["revisar frecuencia antes de estimar"])],
  restricciones:"Toda conversión requiere calendario compatible y regla económica explícita. Los modelos dependen de la muestra."};
}
if(typeof module==="object"&&module.exports)module.exports={ficha};else root.ECO_CLASIFICAR={ficha};
})(globalThis);
