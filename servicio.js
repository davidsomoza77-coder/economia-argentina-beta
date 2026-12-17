/* Cliente del motor Python local (revisión 12, punto 110). La página no estima ARIMA ni VECM: le envía al servicio local
   (python motor/servicio.py, solo en 127.0.0.1) una especificación ya validada, sigue el progreso sin bloquear la navegación,
   puede cancelar y, al terminar, vuelve a validar el resultado (contrato, huella y vigencia frente a los datos publicados) antes
   de mostrarlo. No envía datos: el servicio lee las series publicadas en la misma computadora. Sin servicio, queda la línea de
   comandos (motor/estimar.py y motor/estimar_vecm.py). */
(function (C) {
  "use strict";
  const LS = "ecoarg-beta.motor_local";
  const leer = () => { try { return JSON.parse(sessionStorage.getItem(LS) || "null") || {}; } catch (e) { return {}; } };
  const guardar = o => { try { sessionStorage.setItem(LS, JSON.stringify(o)); } catch (e) { /* sin almacenamiento */ } };
  const DIRECCION = /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/;
  const estado = Object.assign({ url: "http://127.0.0.1:8765", token: "" }, leer(), { conectado: false, capacidades: null });
  if(!DIRECCION.test(estado.url)){estado.url="http://127.0.0.1:8765";estado.token="";}

  async function pedir(ruta, opciones, ms) {
    if(!DIRECCION.test(estado.url))throw Error("Dirección del motor local inválida");
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 10000);
    try {
      const r = await fetch(estado.url + ruta, Object.assign({ signal: ctl.signal, mode: "cors", credentials: "omit", cache: "no-store", redirect:"error", referrerPolicy:"no-referrer" }, opciones || {}, {
        headers: Object.assign({ Authorization: "Bearer " + estado.token }, (opciones && opciones.body) ? { "Content-Type": "application/json" } : {}) }));
      const txt = await r.text(); let j = null;
      try { j = txt ? JSON.parse(txt) : {}; } catch (e) { throw new Error("el motor local respondió algo que no es JSON"); }
      if (!r.ok) {
        const det = j && Array.isArray(j.detalle) ? ": " + j.detalle.slice(0, 4).map(d => (d.ruta ? d.ruta + ": " : "") + d.motivo).join("; ") : j && j.motivo ? ": " + j.motivo : "";
        const e = new Error(((j && j.error) || "error " + r.status) + det); e.status = r.status; e.detalle = j && j.detalle; e.cuerpo = j; throw e;
      }
      return j;
    } catch (e) {
      if (e.name === "AbortError") throw new Error("el motor local no respondió a tiempo");
      if (e instanceof TypeError) throw new Error("no se pudo conectar con el motor local en " + estado.url + ": ¿está corriendo python motor/servicio.py?");
      throw e;
    } finally { clearTimeout(t); }
  }

  /* Revisión 13, punto 129: la misma validación de la solicitud que hace el motor (esquema versionado y reglas cruzadas),
     antes de enviar nada. */
  C.validarSolicitud = function (tipo, sp) {
    const ver = tipo === "arima" ? "arima-spec-v1" : "vecm-spec-v1", E = window.ECO_ESQUEMAS;
    if (!sp || typeof sp !== "object" || Array.isArray(sp)) return ["especificacion: no es un objeto"];
    const limpio = {}; for (const k of Object.keys(sp)) if (sp[k] !== null && sp[k] !== undefined) limpio[k] = sp[k];
    const err = C.validarEsquema(limpio, E.solicitudes[ver]);
    if (err.length) return err;
    if (limpio.desde && limpio.hasta && limpio.desde > limpio.hasta) err.push("desde: posterior a hasta (fechas invertidas)");
    if (tipo === "arima") {
      if (!!limpio.serie === !!limpio.formula) err.push("serie: hay que indicar una serie o una fórmula, no las dos");
      if (limpio.seleccion === "manual" && limpio.orden == null) err.push("orden: la selección manual necesita el orden (p, d, q)");
    } else {
      const vs = limpio.variables.map(v => v.serie);
      if (new Set(vs).size !== vs.length) err.push("variables: una variable aparece dos veces");
      if (limpio.rango != null && limpio.rango > vs.length) err.push("rango: mayor que la cantidad de variables (" + vs.length + ")");
    }
    return err;
  };

  C.motorLocal = {
    get conectado() { return estado.conectado; },
    get capacidades() { return estado.capacidades; },
    estado,
    async conectar(url, token) {
      if (!DIRECCION.test(url)) throw new Error("la dirección tiene que ser http://127.0.0.1:PUERTO o http://localhost:PUERTO (el motor solo corre en esta computadora)");
      estado.url = url; estado.token = String(token || "").trim(); estado.conectado = false;
      const cap = await pedir("/v1/capacidades");
      if (!cap.motores) throw new Error("el token local no coincide: copialo de la consola del servicio o de motor/.servicio_token");
      estado.conectado = true; estado.capacidades = cap; guardar({ url: estado.url, token: estado.token });
      const datos = (window.ECO_MANIF || {}).id || null;
      return { capacidades: cap, mismos_datos: cap.datos === datos, datos_pagina: datos };
    },
    /* Revisión 13, punto 137: pide un plan al proveedor de IA configurado en el motor local (la clave no pasa por la página). */
    async planificar(consulta, herramientas) {
      if (!estado.conectado) throw new Error("conectá primero el motor local");
      const j = await pedir("/v1/asistente/plan", { method: "POST", body: JSON.stringify({ consulta, herramientas }) }, 60000);
      return { pasos: j.pasos, uso: j.uso };
    },
    /* Envía un trabajo y espera el resultado. opciones.progreso(texto) informa; opciones.senal (AbortSignal) cancela. */
    async estimar(tipo, especificacion, opciones) {
      opciones = opciones || {};
      if (!estado.conectado) throw new Error("conectá primero el motor local");
      const avisar = t => { if (opciones.progreso) opciones.progreso(t); };
      const ev = C.validarSolicitud(tipo, especificacion);
      if (ev.length) throw new Error("la especificación no es válida: " + ev.slice(0, 4).join("; "));
      const t = await pedir("/v1/trabajos", { method: "POST", body: JSON.stringify({ tipo, especificacion }) });
      let espera = 700, e = null;
      const cancelar = () => pedir("/v1/trabajos/" + t.id + "/cancelar", { method: "POST", body: "{}" }).catch(() => null);
      if (opciones.senal) opciones.senal.addEventListener("abort", cancelar, { once: true });
      for (;;) {
        if (opciones.senal && opciones.senal.aborted) throw new Error("cancelado");
        await new Promise(r => setTimeout(r, espera)); espera = Math.min(3000, espera * 1.4);
        e = await pedir("/v1/trabajos/" + t.id);
        avisar(e.progreso + (e.segundos ? " · " + e.segundos + " s" : ""));
        if (!["en cola", "corriendo"].includes(e.estado)) break;
      }
      if (e.estado === "cancelado") throw new Error("cancelado");
      if (e.estado !== "listo") throw new Error((e.estado === "obsoleto" ? "resultado obsoleto: " : "") + (e.error || e.estado));
      let r;
      try { r = await pedir("/v1/trabajos/" + t.id + "/resultado", null, 30000); }
      catch (x) { if (x.status === 409 && x.cuerpo && x.cuerpo.error === "obsoleto") throw new Error("resultado obsoleto: " + x.cuerpo.motivo); throw x; }
      const mot = await C.verificarContrato(r, tipo, true);
      if (mot.length) throw new Error("el resultado no pasa la validación de la página: " + mot.slice(0, 3).join("; "));
      const SR = C.buildSeries(window.ECO_DATA, window.ECO_CAT);
      const vg = tipo === "arima" ? await C.vigenciaArima(r, SR, window.ECO_CAT, r.version_motor || ((window.ECO_LAB || {}).version_motor) || "")
                                  : await C.vigenciaVecm(r, SR, window.ECO_CAT, Object.assign({}, window.ECO_COINT || {}, { version: (window.ECO_COINT || {}).version }));
      if (vg.estado !== "vigente") throw new Error("resultado obsoleto: " + vg.texto);
      return { resultado: r, trabajo: e, vigencia: vg };
    }
  };

  /* Revisión 15 (176): recorrido guiado para usar el motor desde el sitio publicado. El servicio sigue escuchando solo en
     127.0.0.1 y exige el token; el sitio publicado tiene que estar autorizado como origen exacto al arrancarlo. */
  C.guiaMotorLocal = function () {
    const origen = typeof location !== "undefined" ? location.origin : "", local = /^(http:\/\/(localhost|127\.0\.0\.1)(:\d+)?|null|file:\/\/.*)?$/.test(origen || "");
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "", safari = /Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua);
    const cmd = local ? "python motor/servicio.py" : "python motor/servicio.py --origen " + origen;
    return `<details class="small" style="margin:6px 0"><summary>Cómo conectar el motor local${local ? "" : " desde este sitio"}</summary>
      <ol style="margin:6px 0 6px 18px;padding:0">
        <li>Descargá el paquete del proyecto y descomprimilo en tu computadora.</li>
        <li>En Windows, abrí <code>motor\\iniciar_motor_windows.bat</code>: instala las dependencias fijadas la primera vez y arranca el motor${local ? "" : " autorizando este sitio"}. En otro sistema, corré <code>${cmd}</code>.</li>
        <li>Copiá el token que muestra la consola y pegalo arriba, con la dirección <code>http://127.0.0.1:8765</code>; después, «Conectar».</li>
        <li>Si el navegador pide permiso para acceder a dispositivos de la red local, aceptalo: el motor corre solo en esta computadora.</li>
      </ol>
      <p class="mute" style="margin:0">Probado con Chromium (Chrome y Edge) y Firefox. ${safari ? "<b>Safari bloquea la conexión de un sitio https con el motor local:</b> usá otro navegador o trabajá con la página guardada en tu computadora." : "Safari bloquea la conexión de un sitio https con el motor local."} Si no se puede conectar, las estimaciones del navegador siguen disponibles y los resultados se pueden exportar e importar como JSON.</p></details>`;
  };

  /* Bloque de conexión reutilizable: dirección, token, botón y estado. */
  C.widgetMotorLocal = function (cont, alConectar) {
    const id = cont.id;
    cont.innerHTML = `<p class="small" style="margin:8px 0 2px"><b>Motor local</b> <span class="mute">(opcional: corre en tu computadora con <code>python motor/servicio.py</code>)</span></p>
      <div class="two"><label>Dirección<input id="${id}U" type="text" value=""></label><label>Token local<input id="${id}T" type="password" autocomplete="off" placeholder="lo muestra la consola del servicio"></label></div>
      <p style="margin:4px 0"><button class="btn alt" id="${id}B">Conectar</button> <span class="note" id="${id}E"></span></p>${C.guiaMotorLocal()}`;
    const $ = s => document.getElementById(s);
    $(id + "U").value = estado.url; $(id + "T").value = estado.token;
    const pintar = (t, warn) => { const e = $(id + "E"); e.textContent = t; e.className = warn ? "note warn" : "note"; };
    if (estado.conectado) pintar("Conectado.");
    $(id + "B").addEventListener("click", async () => {
      pintar("Conectando…");
      try {
        const c = await C.motorLocal.conectar($(id + "U").value.trim(), $(id + "T").value);
        pintar("Conectado: motor " + c.capacidades.motores.arima.version_motor + " (ARIMA) y " + c.capacidades.motores.vecm.version + " (VECM)." + (c.mismos_datos ? " Usa los mismos datos que esta página." : " Atención: el motor tiene otros datos (" + c.capacidades.datos + ") que esta página (" + c.datos_pagina + "); los resultados se van a rechazar por obsoletos."), !c.mismos_datos);
        if (alConectar) alConectar();
      } catch (e) { pintar(e.message, true); }
    });
  };
})(window.ECO);
