/* Guías breves de los cálculos disponibles en la BETA. El índice es local. */
(function () {
  "use strict";

  const destinos = {
    vigencia: ["#observatorio/cat", "vigTexto", "Ver la vigencia de las series"],
    frecuencias: ["#observatorio/cat", "freqBuscar", "Abrir el comparador de frecuencias"],
    catalogo: ["#observatorio/cat", "masivoQ", "Buscar en el catálogo ampliado"],
    series: ["#econometria/ts", "masivoMetodo", "Ir al selector de estimador"],
    ingresos: ["#econometria/ts", "masivoEphEst", "Construir un indicador de ingresos"],
    real: ["#econometria/ts", "masivoEphIndicador", "Elegir indicador y trimestre base"],
    micro: ["#microdatos/constructor", "miMetodo", "Abrir el constructor individual"],
    pobreza: ["#microdatos/pob", "pbU", "Consultar pobreza e indigencia"],
    panel: ["#econometria/pan", "puMetodo", "Abrir el panel universal"],
    longitudinal: ["#econometria/pan", "duDatos", "Abrir DiD de panel"],
    cortes: ["#econometria/did", "dcPre", "Comparar cortes de la EPH"],
    eventos: ["#econometria/stg", "deDatos", "Abrir el estudio de eventos"]
  };
  const indec = ["Bases de la EPH en el INDEC", "https://www.indec.gob.ar/indec/web/Institucional-Indec-BasesDeDatos-3"];
  const guias = [];
  function guia(categoria, nombre, alias, destino, paso, limite, archivo, fuente) {
    guias.push({categoria, nombre, alias, destino, paso, limite, archivo, fuente, detalle: paso + " " + limite});
  }

  // Las cuatro primeras cubren los cuatro temas de entrada.
  guia("Series", "Comprobar la vigencia de una serie", "fuentes actualización revisiones calendario duplicados ampliación API", "vigencia",
    "Buscá el indicador y abrí «Fuente y controles». Revisá el último período, la fecha de consulta y las diferencias detectadas. Elegí «Con ampliación por API» y «Comparar con ampliación» para incluir los períodos adicionales sin cambiar la versión de origen.",
    "«Reciente por antigüedad» solo describe la distancia al último dato. «Al día con la fuente consultada» indica coincidencia con el corte de esa fuente. El organismo productor puede publicar antes que el portal de datos.",
    "vigencia_ui.js");
  guia("EPH", "Calcular la mediana de ingresos", "salarios PONDIIO Kish percentiles ponderadores series trimestrales", "ingresos",
    "Elegí la población y los filtros. El cálculo incluye ocupados con ingreso positivo declarado de la ocupación principal y peso PONDIIO positivo. La mediana es el primer ingreso ordenado que alcanza el 50 % del peso acumulado.",
    "El constructor personalizado deja el trimestre sin dato si hay menos de 30 casos válidos o si el tamaño efectivo de Kish, (Σw)² / Σw², es menor que 20. Este control usa los pesos y no reconstruye el diseño muestral completo.",
    "motor_nativo.js", indec);
  guia("Econometría", "Elegir errores estándar en MCO", "OLS mínimos cuadrados HAC Newey West HC1", "series",
    "Elegí MCO y revisá la muestra común después de transformar las series. HC1 admite heterocedasticidad. HAC también admite dependencia temporal débil y tiene en cuenta la distancia de calendario entre filas completas.",
    "Ambas opciones modifican la incertidumbre estimada. Si un regresor está correlacionado con el error, cambiar la covarianza no resuelve el sesgo.",
    "motor_nativo.js");
  guia("Evaluación", "Comparar dos cortes de la EPH con DiD", "diferencias en diferencias grupos política PONDERA", "cortes",
    "Elegí un período previo y uno posterior. Asigná regiones distintas al grupo tratado y al de control. Restá al cambio del grupo tratado el cambio del control. Las tasas usan PONDERA y el ingreso positivo de la ocupación principal usa PONDIIO.",
    "La comparación es descriptiva y omite inferencia. Revisá cambios de composición, anticipación y efectos sobre el control. Dos cortes no alcanzan para examinar si las tendencias previas eran paralelas.",
    "did_cortes.js", indec);

  guia("Series", "Unir historia de dos fuentes", "empalmes armonización escala alias cobertura vintage", "catalogo",
    "Abrí «Armonización con catálogo original». Cuando hay un empalme habilitado, contrastá el gráfico de origen con el armonizado y descargá el CSV con la procedencia de cada observación.",
    "Antes de extender la historia, comprobá definición, cobertura, base, unidad, escala y solapamiento. Una coincidencia de valores puede corresponder a dos conceptos diferentes.",
    "tools-beta/armonizar.cjs");
  guia("Series", "Comparar series de distintas frecuencias", "comparador mensual trimestral semestral anual superponer gráfico escala base 100 común", "frecuencias",
    "Elegí dos a siete series y una frecuencia común. Definí la regla de cada una y elegí la escala. En base 100 se divide cada nivel por el de la primera fecha común del intervalo y se multiplica por 100. El ejemplo combina el ingreso nominal medio de los ocupados en la EPH con el promedio trimestral del IPC nacional.",
    "Los índices comparan cambios relativos. Para medir poder adquisitivo necesitás deflactar. Una base nula o negativa impide la comparación en base 100. Los huecos quedan visibles. Preparar MCO conserva las transformaciones y usa los períodos completos.",
    "comparador_frecuencias.js");
  guia("Series", "Distribuir una tasa efectiva en subperíodos", "tasa equivalente capitalización mensual trimestral semestral anual", "frecuencias",
    "Elegí una frecuencia más detallada y la regla de tasa efectiva equivalente. Con una variación efectiva r, en porcentaje, y n subperíodos se usa 100 × [(1 + r / 100)^(1/n) − 1]. Por ejemplo, una variación efectiva semestral se distribuye en seis meses o dos trimestres.",
    "Se supone una tasa constante dentro del período. Verificá la convención de tasas nominales antes de usarlas. Las variaciones interanuales móviles se superponen. Los datos estimados requieren aceptación expresa para estimar y la inferencia queda omitida por defecto.",
    "motor_nativo.js");
  guia("Series", "Pasar de meses a trimestres", "periodicidad agregación inflación acumulada IPC flujos stocks", "catalogo",
    "En «Cambiar periodicidad» sumá flujos, elegí el cierre para un saldo al final del período o promediá niveles mensuales. Para acumular tasas porcentuales mensuales, usá capitalización, 100 × [∏(1 + tasa / 100) − 1].",
    "La variación entre dos promedios trimestrales del IPC mide algo distinto de la inflación acumulada entre cierres. La agregación mensual estricta deja sin dato los trimestres incompletos.",
    "motor_nativo.js");
  guia("Series", "Desagregar una serie anual", "Denton Cholette Chow Lin interpolación indicador auxiliar", "series",
    "Añadí la serie anual al modelo y abrí la desagregación con indicador auxiliar. Denton y Denton-Cholette aproximan el movimiento del indicador. Chow-Lin estima una relación con los auxiliares. Revisá la restricción de agregación elegida.",
    "Los subperíodos estimados comparten información. El análisis requiere aceptación expresa y omite por defecto la inferencia convencional. Si activás esa inferencia, explicá que sus errores estándar pueden subestimar la incertidumbre.",
    "motor_nativo.js");

  guia("EPH", "Expresar ingresos en pesos constantes", "IPC INDEC deflactación salario real series trimestrales", "real",
    "Elegí un ingreso, la opción de pesos constantes y un trimestre base. Se multiplica el ingreso nominal por el IPC nacional medio del trimestre base y se divide por el IPC medio del trimestre analizado.",
    "Cada promedio exige los tres índices mensuales de nivel. La aproximación trimestral puede diferir de ajustar cada ingreso por su mes de referencia. Usar el mismo IPC como regresor introduce una relación mecánica.",
    "motor_nativo.js", indec);
  guia("EPH", "Combinar microdatos y variables macro", "cortes repetidos trimestre regresión individual logit probit", "micro",
    "En el constructor individual podés combinar hasta tres variables macro nacionales con cortes repetidos. Se exigen al menos dos trimestres más que variables macro, cobertura completa y variación temporal.",
    "La muestra cuenta personas por trimestre en los aglomerados relevados. Un valor nacional repetido en miles de filas aporta una sola observación macro por trimestre. El ajuste conjunto omite inferencia convencional.",
    "micro_laboratorio.js", indec);
  guia("EPH", "Leer pobreza e indigencia en hogares y personas", "CBA CBT canastas regionales PONDIH brecha", "pobreza",
    "La réplica compara el ingreso total familiar con el costo regional de la canasta por adulto equivalente multiplicado por los adultos equivalentes del hogar. La CBA define la línea de indigencia y la CBT, la de pobreza.",
    "La tasa por hogares usa PONDIH. Para personas se multiplica ese peso por la cantidad de integrantes incluidos. Las líneas trimestrales usan canastas promedio y cubren los aglomerados urbanos de la EPH. Distinguí la réplica de los puntos oficiales semestrales.",
    "tools-beta/procesar_pobreza_actualizable.py", indec);

  guia("Econometría", "Evaluar instrumentos en 2SLS", "IV variables instrumentales primera etapa endogeneidad Wald", "series",
    "Elegí «Variables instrumentales (2SLS)» y asigná un rol a cada X. Para cada regresor endógeno, el contraste de primera etapa evalúa si los coeficientes de los instrumentos excluidos son conjuntamente cero, dados los controles.",
    "Una primera etapa significativa no descarta instrumentos débiles ni demuestra exogeneidad. Justificá por qué los instrumentos afectan al resultado solo a través de los regresores instrumentados y son ortogonales al error.",
    "motor_nativo.js");
  guia("Econometría", "Elegir errores robustos en 2SLS", "HC1 HAC Bartlett autocorrelación pares rezagos calendario", "series",
    "HC1 admite heterocedasticidad. Para errores con dependencia temporal débil, seleccioná HAC y revisá cuántos pares completos aporta cada rezago. El kernel de Bartlett reduce el peso con la distancia de calendario. Si falta febrero, enero y marzo quedan a dos rezagos.",
    "El ajuste usa los residuos estructurales y los regresores proyectados. Compará ventanas de rezagos y documentá la elegida. Cambiar la covarianza no corrige endogeneidad residual, identificación débil ni dependencia creada por interpolación.",
    "core2.js");
  guia("Econometría", "Modelar la heterocedasticidad con FGLS", "mínimos cuadrados generalizados ponderados varianza", "series",
    "Elegí FGLS para estimar una varianza condicional log-lineal y ponderar la regresión. Compará los coeficientes con MCO sobre las mismas observaciones.",
    "La inferencia HC1 ponderada no corrige la autocorrelación temporal ni la endogeneidad. Revisá la sensibilidad a la especificación de la varianza.",
    "motor_nativo.js");
  guia("Econometría", "Examinar la dinámica con VAR o ARDL", "rezagos estabilidad radio espectral autorregresión", "series",
    "Elegí VAR reducido para modelar conjuntamente varias series en una ventana continua y revisá el radio espectral. En ARDL, p determina los rezagos de Y y q el máximo rezago de cada X, que también entra en el período actual.",
    "La estabilidad dinámica de un VAR no identifica un shock causal. Un ajuste ARDL en niveles tampoco demuestra cointegración. Revisá órdenes de integración antes de interpretar el largo plazo.",
    "motor_nativo.js");
  guia("Econometría", "Interpretar impulsos y descomposición de varianza", "IRF FEVD Cholesky shock orden recursivo VAR", "series",
    "En VAR reducido, activá impulso-respuesta y elegí el orden de Cholesky. La IRF muestra la trayectoria ante una innovación ortogonal de un desvío estándar desde el impacto. La FEVD atribuye a cada innovación una fracción de la varianza del error de pronóstico, desde el primer período.",
    "Las variables anteriores en el orden pueden afectar a las posteriores dentro del período. Invertí el orden para evaluar sensibilidad. Los gráficos presentan estimaciones puntuales y requieren estabilidad y una matriz de covarianza definida positiva. La interpretación causal exige justificar las restricciones contemporáneas.",
    "motor_nativo.js");
  guia("Econometría", "Leer los multiplicadores de largo plazo", "ARDL estabilidad Schur equilibrio denominador", "series",
    "Al estimar un ARDL, sumá los coeficientes contemporáneo y rezagados de cada X y dividí por uno menos la suma de los coeficientes rezagados de Y. La respuesta corresponde a un cambio permanente de una unidad de X en la escala elegida, con el resto de los regresores fijos.",
    "El motor exige estabilidad de todos los rezagos de Y con un margen de 0,999 y omite cocientes mal condicionados. El multiplicador es puntual. Para interpretar un equilibrio en niveles con series integradas, primero se necesita evidencia de cointegración.",
    "motor_nativo.js");
  guia("Econometría", "Preparar ARIMA y VECM para Python", "pronóstico cointegración statsmodels exportar JSON", "series",
    "Elegí ARIMA para una serie o VECM para un sistema con rango de cointegración justificado. Exportá la solicitud, ejecutá el archivo estimar_universal.py en un entorno Python e importá el JSON de resultados en el mismo modelo.",
    "El modelo personalizado se procesa fuera de la página. Requiere al menos 30 períodos completos y consecutivos. Órdenes altos pueden exigir una muestra mayor.",
    "tools-beta/estimar_universal.py");
  guia("Econometría", "Elegir efectos fijos o aleatorios en panel", "FE RE CR1 aglomerados clusters", "panel",
    "Verificá que cada par unidad y período sea único. Los efectos fijos usan variación dentro de cada unidad. Los aleatorios requieren que el efecto individual sea ortogonal a los regresores. Con la EPH agregada, la unidad es geográfica.",
    "Esta implementación requiere panel balanceado para efectos fijos dobles o aleatorios. Con menos de 20 unidades omite la inferencia agrupada. Alcanzar ese umbral tampoco garantiza independencia entre grupos.",
    "panel_universal.js");

  guia("Evaluación", "Estimar DiD con un panel propio", "diferencias en diferencias longitudinal 2x2", "longitudinal",
    "Cargá las mismas unidades antes y después con grupo fijo. Se compara la media de los cambios individuales de las unidades tratadas con la de los controles.",
    "Justificá tendencias paralelas sin tratamiento, ausencia de anticipación y ausencia de efectos sobre el control. Si el tratamiento se asignó a grupos, las unidades de un mismo grupo pueden compartir errores.",
    "panel_universal.js");
  guia("Evaluación", "Estudiar una adopción escalonada", "DiD estudio de eventos cohortes ATT", "eventos",
    "Cargá un panel balanceado y la primera fecha de tratamiento de cada unidad. Para cada cohorte, la referencia es el período anterior a la adopción. Como controles podés usar unidades nunca tratadas o todavía sin tratar en ambos períodos comparados.",
    "Cada horizonte pondera por cantidad de unidades tratadas con soporte. La composición puede cambiar entre horizontes. Los contrastes previos son diagnósticos y el gráfico presenta estimaciones puntuales sin intervalos.",
    "did_escalonado.js");

  function palabras(s) {
    return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").match(/[\p{L}\p{N}]+/gu) || [];
  }
  const terminos = new Map(guias.map(g=>[g,palabras([g.nombre,g.alias,g.detalle,g.categoria].join(" "))]));
  function buscar(motor, texto, tema) {
    const entradas = tema ? guias.filter(g => g.categoria === tema) : guias;
    const consulta = palabras(texto);
    if (!consulta.length) return texto.trim() ? [] : entradas;
    // Mantenemos el orden del buscador común. Las aproximaciones sólo entran
    // cuando no hay coincidencias literales (p. ej. "eventos" y "efectos").
    const literal = entradas.filter(g=>consulta.every(w=>terminos.get(g).some(t=>t.startsWith(w))));
    return motor.buscar(literal.length ? literal : entradas, texto.trim());
  }

  if (typeof module === "object" && module.exports) {
    module.exports = {guias, destinos, buscar};
    return;
  }
  const A = window.APP, host = document.getElementById("ayudaCont");
  if (!host || !A?.E?.buscar || document.getElementById("bibliotecaBeta")) return;

  const el = (tag, texto) => {
    const n = document.createElement(tag);
    if (texto !== undefined) n.textContent = texto;
    return n;
  };
  const css = el("style", `
    #bibliotecaBeta{margin-bottom:16px;overflow-wrap:anywhere}
    #bibliotecaBeta .blCab{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
    #bibliotecaBeta .blFiltros{display:grid;grid-template-columns:minmax(0,1fr) minmax(155px,24%) auto;gap:10px;align-items:end;margin:12px 0}
    #bibliotecaBeta label{font-size:13px;font-weight:700;display:grid;gap:4px}
    #bibliotecaBeta input,#bibliotecaBeta select{font-size:16px;font-weight:400}
    #bibliotecaBeta details{border-top:1px solid var(--line)}
    #bibliotecaBeta summary{cursor:pointer;font-weight:700;font-size:15px;padding:11px 5px;min-height:46px;scroll-margin-top:72px}
    #bibliotecaBeta summary:hover,#bibliotecaBeta details[open]{background:var(--panel)}
    #bibliotecaBeta summary small{color:var(--mute);font-weight:600;margin-left:8px}
    #bibliotecaBeta article{padding:0 14px 12px;font-size:15px}
    #bibliotecaBeta article p{max-width:80ch;margin:0 0 10px}
    #bibliotecaBeta .blAcciones{display:flex;gap:8px 18px;align-items:center;flex-wrap:wrap}
    #bibliotecaBeta a,.blAcceso{min-height:44px;display:inline-flex;align-items:center;text-underline-offset:3px;font-size:14px}
    #bibliotecaBeta a:not(.btn),.blAcceso{color:inherit}
    #bibliotecaBeta a.btn{text-decoration:none}
    #bibliotecaBetaMas{margin-top:8px}
    @media(max-width:590px){#bibliotecaBeta .blFiltros{grid-template-columns:minmax(0,1fr) auto}
      #bibliotecaBeta .blFiltros label:first-child{grid-column:1/-1}
      #bibliotecaBeta summary small{display:block;margin-left:16px}
      #bibliotecaBeta article{padding-inline:8px}}
  `);
  document.head.append(css);
  const box = el("div");
  box.id = "bibliotecaBeta";
  box.className = "card";
  box.setAttribute("role","region");
  box.setAttribute("aria-labelledby","bibliotecaBetaTitulo");
  box.innerHTML = `
    <div class="blCab"><h3 id="bibliotecaBetaTitulo">Biblioteca metodológica</h3>
      <span class="small mute" id="bibliotecaBetaEstado" role="status" aria-atomic="true"></span></div>
    <div class="blFiltros">
      <label>Buscar una guía<input id="bibliotecaBetaQ" type="search" maxlength="120" autocomplete="off"
        placeholder="Mediana, IPC, instrumentos…" aria-controls="bibliotecaBetaLista"></label>
      <label>Tema<select id="bibliotecaBetaTema" aria-controls="bibliotecaBetaLista"><option value="">Todos los temas</option></select></label>
      <button class="btn alt" type="button" id="bibliotecaBetaReset">Restablecer</button>
    </div>
    <div id="bibliotecaBetaLista"></div>
    <button class="btn alt" type="button" id="bibliotecaBetaMas" aria-controls="bibliotecaBetaLista"></button>`;
  host.prepend(box);
  const q = box.querySelector("input"), tema = box.querySelector("select");
  const lista = box.querySelector("#bibliotecaBetaLista"), estado = box.querySelector("[role=status]");
  const mas = box.querySelector("#bibliotecaBetaMas"), inicio = 4;
  for (const t of new Set(guias.map(g => g.categoria))) tema.add(new Option(t,t));

  // El enrutador de la aplicación muestra la vista. Sólo abrimos los desplegables
  // del destino y movemos el foco, sin sustituir variables ni estimaciones.
  function enfocar(n) {
    if (!n) return;
    const padres=[];
    for (let p=n.parentElement; p; p=p.parentElement) if (p.tagName==="DETAILS") padres.unshift(p);
    // El constructor EPH contiene otro desplegable para el cálculo personalizado.
    for (const p of padres) if (!p.open) p.open=true;
    n.focus({preventScroll:true});
    n.scrollIntoView({block:"center"});
  }
  function alLlegar(hash, fn) {
    if (location.hash === hash) fn();
    else window.addEventListener("hashchange", () => { if (location.hash===hash) fn(); }, {once:true});
  }
  function seguir(a, fn) {
    a.addEventListener("click", e => {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.defaultPrevented) return;
      alLlegar(a.hash, fn);
    });
  }
  function externo([nombre, url]) {
    const a=el("a",nombre);
    a.href=url;
    a.target="_blank";
    a.rel="noopener noreferrer";
    return a;
  }
  function ficha(g) {
    const d=el("details"), summary=el("summary",g.nombre), cuerpo=el("article"), acciones=el("div");
    summary.append(el("small",g.categoria));
    const limite=el("p");
    limite.append(el("strong","Qué revisar. "),document.createTextNode(g.limite));
    const [hash, id, texto]=destinos[g.destino], ir=el("a",texto);
    ir.href=hash;
    ir.className="btn";
    seguir(ir,()=>enfocar(document.getElementById(id)));
    acciones.className="blAcciones";
    acciones.append(ir);
    if (g.fuente) acciones.append(externo(g.fuente));
    acciones.append(externo(["Ver implementación en GitHub", "https://github.com/davidsomoza77-coder/economia-argentina-beta/blob/main/" + g.archivo]));
    cuerpo.append(el("p",g.paso),limite,acciones);
    d.append(summary,cuerpo);
    return d;
  }
  function pintar(todo=false) {
    const r=buscar(A.E,q.value,tema.value);
    const parcial=!q.value.trim()&&!tema.value&&r.length>inicio;
    const actual=parcial&&!todo ? r.slice(0,inicio) : r;
    lista.replaceChildren(...actual.map(ficha));
    estado.textContent = actual.length===r.length ? r.length+(r.length===1?" guía":" guías") : actual.length+" de "+r.length+" guías";
    if (!r.length) lista.append(el("p","Sin coincidencias. Probá otra palabra o restablecé los filtros."));
    mas.hidden=!parcial;
    mas.setAttribute("aria-expanded",String(todo));
    mas.textContent=todo?"Mostrar menos":"Ver las "+r.length+" guías";
  }
  function reset(t="") {
    q.value="";
    tema.value=t;
    pintar();
    enfocar(q);
  }
  q.addEventListener("input",()=>pintar());
  tema.addEventListener("change",()=>pintar());
  box.querySelector("#bibliotecaBetaReset").addEventListener("click",()=>reset());
  q.addEventListener("keydown",e=>{
    if (e.isComposing) return;
    if (e.key==="Enter") {
      e.preventDefault();
      const d=lista.querySelector("details");
      if(d){d.open=true;enfocar(d.firstElementChild);}
    }
    if(e.key==="Escape"){e.preventDefault();reset();}
  });
  mas.addEventListener("click",()=>{
    const expandir=mas.getAttribute("aria-expanded")!=="true";
    pintar(expandir);
    enfocar(expandir?lista.children[inicio].firstElementChild:mas);
  });
  pintar();

  for(const [id,t,label] of [["microdatos","EPH","Guías de la EPH"],["econometria","","Guías de métodos"],["observatorio","","Guías de métodos"]]) {
    const a=el("a",label);
    a.href="#ayuda";
    a.className="blAcceso";
    seguir(a,()=>reset(t));
    document.querySelector("#"+id+" > .head")?.append(a);
  }
  A.registrarVistaGlobal?.({t:"Biblioteca metodológica",d:"Metodología y ayuda",ir:()=>{
    alLlegar("#ayuda",()=>reset());
    location.hash="#ayuda";
  }});
  for(const g of guias) A.registrarVistaGlobal?.({
    t:"Guía · "+g.nombre, d:"Biblioteca metodológica · "+g.categoria, alias:g.alias,
    ir:()=>{
      alLlegar("#ayuda",()=>{
        tema.value=g.categoria;
        q.value=g.nombre;
        pintar();
        const d=lista.querySelector("details");
        if(d){d.open=true;enfocar(d.firstElementChild);}
      });
      location.hash="#ayuda";
    }
  });
})();
