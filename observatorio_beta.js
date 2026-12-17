/* Coyuntura. Contrastes descriptivos mensuales sobre las series originales del paquete.
   El calendario, las transformaciones y el explorador son los comunes de la plataforma. */
(function (root) {
  "use strict";
  const temas = {
    salarios: {
      titulo: "Salarios y precios", claves: ["sal", "ipc"],
      nombres: ["Salarios registrados", "IPC nacional"],
      resultado: "Variación del salario real registrado", unidad: "%",
      metodo: "Se divide el crecimiento bruto del índice salarial por el del IPC nacional. El resultado mide el cambio en el poder de compra del salario registrado.",
      formula: "100 × [(salario actual / salario base) / (IPC actual / IPC base) − 1]"
    },
    industria: {
      titulo: "Industria y actividad", claves: ["ipi", "emae"],
      nombres: ["IPI manufacturero", "EMAE"],
      resultado: "Diferencia de crecimiento entre IPI y EMAE", unidad: "p.p.",
      metodo: "Los dos índices están desestacionalizados. La industria forma parte de la actividad agregada. La diferencia entre sus tasas no mide el aporte industrial al crecimiento."
    },
    cambio: {
      titulo: "Dólar y precios", claves: ["tc", "ipc"],
      nombres: ["Dólar mayorista promedio", "IPC nacional"],
      resultado: "Variación del dólar menos inflación", unidad: "p.p.",
      metodo: "El dólar mayorista se mide en pesos por dólar y se promedia en el mes. La diferencia entre las tasas no estima el efecto causal del tipo de cambio en los precios."
    },
    comercio: {
      titulo: "Comercio exterior", claves: ["expo", "impo"],
      nombres: ["Exportaciones FOB", "Importaciones CIF"],
      resultado: "Crecimiento de exportaciones menos el de importaciones", unidad: "p.p.",
      metodo: "Se comparan los cambios de los valores corrientes en dólares. Intervienen cantidades y precios. Las importaciones incluyen seguro y flete. La comparación mensual puede reflejar estacionalidad."
    }
  };
  function preparar(entorno, tema, tr) {
    if (!Object.hasOwn(temas, tema) || !["vp", "vi"].includes(tr)) throw Error("Comparación desconocida.");
    const { ECO_NATIVO: motor, ECO_DATA, ECO_CAT, ECO_META, ECO_MANIF } = entorno;
    if (!motor || !ECO_MANIF?.id) throw Error("Falta el motor o la identificación de los datos.");
    const t = temas[tema];
    const series = t.claves.map(k => {
      const meta = ECO_META?.series?.[k], cat = ECO_CAT?.series?.[k], raw = ECO_DATA?.[k];
      if (!meta || raw?.f !== "M" || cat?.f !== "M") throw Error("Sin serie mensual documentada para " + k + ".");
      const s = motor.desdeOriginal(k, raw, cat, meta, ECO_MANIF.id);
      // Mantener los huecos en los meses señalados por cualquiera de los registros.
      const excluir = new Set([raw.pp, cat.parcial?.periodo, meta.parcial?.periodo,
        ...Object.keys(meta.imputados || {})].filter(Boolean).map(p => p.slice(0, 7)));
      s.observaciones = s.observaciones.map(([d,v]) => [d, excluir.has(d.slice(0,7)) ? null : v]);
      return s;
    });
    const meses = motor.alinear(series).fechas.map(d => d.slice(0, 7));
    if (!meses.length) throw Error("No hay meses completos en común para estas series.");
    const insumos = series.map(s => ({
      s, niveles: new Map(s.observaciones), origen: new Map(s.procedencia),
      cambios: new Map(motor.transformar(s, tr)),
      ultimo: s.observaciones.findLast(([,v]) => Number.isFinite(v))[0].slice(0,7)
    }));
    function evaluar(mes) {
      if (!meses.includes(mes)) throw Error("El mes elegido no está disponible en ambas series.");
      const fecha = mes + "-01", b = new Date(fecha + "T00:00:00Z");
      b.setUTCMonth(b.getUTCMonth() - (tr === "vi" ? 12 : 1));
      const base = b.toISOString().slice(0, 10);
      const filas = insumos.map(({s, niveles, origen, cambios, ultimo}, i) => {
        const dato = d => ({
          periodo: d.slice(0,7), valor: niveles.get(d) ?? null,
          origen: niveles.get(d) == null || origen.get(d) === s.meta.id ? null : origen.get(d) ?? null
        });
        return {
          clave: t.claves[i], indicador: t.nombres[i], titulo: s.meta.titulo, unidad: s.meta.unidad,
          fuente: s.meta.fuente, ultimo, base: dato(base), actual: dato(fecha), variacion_pct: cambios.get(fecha)
        };
      });
      const [a, c] = filas;
      let valor = null;
      if (filas.every(x => Number.isFinite(x.variacion_pct))) {
        if (tema !== "salarios") valor = a.variacion_pct - c.variacion_pct;
        else if (c.actual.valor > 0 && c.base.valor > 0 && a.base.valor > 0)
          valor = ((a.actual.valor / a.base.valor) / (c.actual.valor / c.base.valor) - 1) * 100;
      }
      return {
        version: 1, datos: ECO_MANIF.id, release: ECO_META.release || null, tema,
        frecuencia: "M", transformacion: tr, periodo: mes, base: base.slice(0, 7),
        ultimo_comun: meses.at(-1), series: filas, indicador: t.resultado,
        valor: Number.isFinite(valor) ? valor : null, unidad: t.unidad, metodo: t.metodo,
        formula: t.formula || "Variación porcentual de " + t.nombres[0] + " menos la de " + t.nombres[1]
      };
    }
    return { meses, evaluar };
  }
  if (typeof module === "object" && module.exports) {
    module.exports = { preparar, temas };
    return;
  }
  const referencia = document.getElementById("coyTiles");
  if (!referencia || document.getElementById("obsCorte")) return;
  const crear = (tag, texto, clase) => {
    const e = document.createElement(tag);
    if (texto != null) e.textContent = texto;
    if (clase) e.className = clase;
    return e;
  };
  const estilo = crear("style", `
    #obsCorte{margin:0 0 16px;padding:0;background:var(--bg);overflow-wrap:anywhere;font-size:14px}
    #obsCorte summary{cursor:pointer;padding:12px 16px;font-weight:750;min-height:44px}
    #obsCorte summary:focus-visible{outline:3px solid var(--skyd);outline-offset:2px}
    #obsCorte>summary span{font-weight:500;margin-left:8px}
    #obsCorte .obs-bloque{border-top:1px solid var(--line);padding:16px;display:grid;gap:14px}
    #obsCorte .obs-filtros{display:grid;gap:10px;grid-template-columns:1.4fr 1fr 1fr}
    #obsCorte label{font-weight:700;font-size:13px;display:grid;gap:4px}
    #obsCorte select{font-size:16px;font-weight:500}
    #obsCorte .obs-res{background:var(--info);border-radius:8px;padding:12px 14px;font-variant-numeric:tabular-nums}
    #obsCorte .obs-res strong{font-size:22px;line-height:1.25;display:block;margin:3px 0}
    #obsCorte .obs-fila{display:grid;align-items:center;gap:8px;grid-template-columns:1.35fr 1fr 1fr .7fr;padding:10px 0;border-bottom:1px solid var(--line)}
    #obsCorte .obs-fila span{font-variant-numeric:tabular-nums;text-align:right}
    #obsCorte small{font-size:12px;font-weight:500;display:block;color:var(--mute)}
    #obsCorte .obs-acciones{display:flex;flex-wrap:wrap;gap:8px}
    #obsCorte .obs-acciones .btn{font-size:14px}
    #obsCorte details summary{padding:10px 0}
    #obsCorte p{margin:4px 0}
    @media(max-width:840px){
      #obsCorte .obs-filtros{grid-template-columns:1fr}
      #obsCorte .obs-fila{grid-template-columns:1fr 1fr}
      #obsCorte .obs-fila span:nth-child(2){grid-row:2;grid-column:1;text-align:left}
      #obsCorte .obs-fila span:last-child{grid-row:1;grid-column:2}
      #obsCorte>summary span{display:block;margin:4px 0 0}
    }
  `);
  document.head.append(estilo);
  const panel = crear("details", null, "card");
  panel.id = "obsCorte";
  const resumen = crear("summary", "Comparar en un mismo mes");
  const vista = crear("span", "Salarios, precios, actividad y comercio", "mute");
  resumen.append(vista);
  const cuerpo = crear("div", null, "obs-bloque"), filtros = crear("div", null, "obs-filtros");
  function selector(id, texto, opciones) {
    const etiqueta = crear("label", texto), select = crear("select");
    select.id = id;
    for (const [k,n] of Object.entries(opciones)) select.add(new Option(n,k));
    etiqueta.append(select); filtros.append(etiqueta);
    return select;
  }
  const tema = selector("obsTema", "Indicadores", Object.fromEntries(Object.entries(temas).map(([k,v]) => [k,v.titulo])));
  const cambio = selector("obsCambio", "Variación", { vi: "Interanual", vp: "Mensual" });
  const mes = selector("obsMes", "Mes en común", {});
  const resultado = crear("div"), filas = crear("div"), metodos = crear("details"), acciones = crear("div", null, "obs-acciones");
  resultado.id = "obsResultado";
  resultado.setAttribute("role", "status");
  resultado.setAttribute("aria-atomic","true");
  const explorar = crear("button", "Ver series en el explorador", "btn");
  const exportar = crear("button", "Descargar cálculo JSON", "btn alt");
  explorar.type = exportar.type = "button";
  acciones.append(explorar, exportar);
  cuerpo.append(filtros, resultado, filas, metodos, acciones);
  panel.append(resumen, cuerpo);
  referencia.after(panel);
  const fecha = new Intl.DateTimeFormat("es-AR", {month:"short",year:"numeric",timeZone:"UTC"});
  const etiquetaMes = d => fecha.format(new Date(d + "-01T00:00:00Z"));
  const formato = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 });
  const signo = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay:"exceptZero" });
  const variacion = (v, unidad) => v == null ? "Sin base válida" : signo.format(v) + " " + unidad;
  let modelo, ficha;
  function pintar() {
    ficha = modelo.evaluar(mes.value);
    vista.textContent = temas[ficha.tema].titulo + " · " + etiquetaMes(ficha.periodo);
    resultado.className = "obs-res";
    resultado.replaceChildren(crear("b",ficha.indicador), crear("strong",variacion(ficha.valor, ficha.unidad)),
      crear("span",etiquetaMes(ficha.periodo) + " frente a " + etiquetaMes(ficha.base) +
      (ficha.periodo === ficha.ultimo_comun ? " · Último mes en común" : " · Último mes en común en " + etiquetaMes(ficha.ultimo_comun))));
    if (ficha.valor == null) resultado.append(crear("p","Falta una referencia válida. El cálculo no toma otro mes como reemplazo."));
    filas.replaceChildren();
    metodos.replaceChildren(crear("summary","Cómo se calcula y de dónde sale cada dato"),
      crear("p",ficha.metodo),crear("p",ficha.formula),
      crear("p","Las comparaciones usan meses de referencia exactos y excluyen períodos parciales o imputados. Cada serie puede tener datos posteriores al último mes en común."));
    for (const s of ficha.series) {
      const fila = crear("div", null, "obs-fila"), titulo = crear("b", s.indicador);
      titulo.append(crear("small",s.unidad)); fila.append(titulo);
      for (const d of [s.base,s.actual]) {
        const celda = crear("span");
        celda.append(crear("small",etiquetaMes(d.periodo)),document.createTextNode(d.valor == null ? "Sin dato" : formato.format(d.valor)));
        fila.append(celda);
      }
      const tasa = crear("span");
      tasa.append(crear("small",cambio.selectedOptions[0].textContent),crear("b",variacion(s.variacion_pct,"%")));
      fila.append(tasa); filas.append(fila);
      const p = crear("p");
      p.append(crear("b",s.titulo + " · " + s.clave), crear("small", (s.fuente || "Sin organismo indicado") + " · Datos hasta " + etiquetaMes(s.ultimo)));
      for (const d of [s.base,s.actual])
        p.append(crear("small",d.periodo + " · " + (d.valor == null ? "Sin dato" : d.origen || "Sin origen detallado")));
      metodos.append(p);
    }
    metodos.append(crear("p","Identificador de datos " + ficha.datos + (ficha.release ? " · Versión " + ficha.release : ""), "note"));
    acciones.hidden = metodos.hidden = false;
  }
  function cargar(mantener) {
    const anterior = mes.value;
    try {
      modelo = preparar(root,tema.value,cambio.value);
      mes.replaceChildren(...modelo.meses.slice().reverse().map((d,i) => new Option(etiquetaMes(d) + (i ? "" : " · Último"),d)));
      mes.disabled = false;
      if (mantener && modelo.meses.includes(anterior)) mes.value = anterior;
      pintar();
    } catch(e) {
      modelo = ficha = null;
      mes.replaceChildren(); mes.disabled = true;
      filas.replaceChildren(); acciones.hidden = metodos.hidden = true;
      vista.textContent = temas[tema.value].titulo;
      resultado.className = "msg warn"; resultado.textContent = e.message;
    }
  }
  panel.addEventListener("toggle", () => { if (panel.open && !modelo) cargar(false); });
  tema.onchange = () => cargar(false);
  cambio.onchange = () => cargar(true);
  mes.onchange = pintar;
  exportar.onclick = () => {
    if (!ficha) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(ficha,null,2)],{type:"application/json"}));
    const enlace = crear("a");
    enlace.href = url;
    enlace.download = "coyuntura_" + ficha.tema + "_" + ficha.periodo + "_" + ficha.transformacion + ".json";
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };
  explorar.onclick = () => {
    if (!ficha) return;
    const sp = { version:2, frecuencia:"M", meses:0, transformacion:ficha.transformacion,
      series:ficha.series.map(s => ({k:s.clave,tr:ficha.transformacion})) };
    if (!root.APP?.xpRestaurar?.(sp)) {
      resultado.textContent = "No se pudo abrir esta combinación en el explorador.";
      return;
    }
    const destino = "#observatorio/cat";
    const mostrar = () => {
      if (location.hash !== destino) return;
      document.getElementById("xpTr").value = sp.transformacion;
      const grafico = document.querySelector('#xpTabs [data-x="gra"]');
      grafico.click(); grafico.focus({preventScroll:true});
      document.getElementById("xpSel").scrollIntoView({block:"center"});
    };
    if (location.hash === destino) mostrar();
    else {
      root.addEventListener("hashchange", mostrar, {once:true});
      location.hash = destino;
    }
  };
})(typeof window === "undefined" ? globalThis : window);
