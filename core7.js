// v30 · cotizaciones: dólar diario y en vivo, soberanos en dólares y acciones. Funciones puras (sin DOM), probadas en
// tests/test_cotizaciones.js. La página las usa en Mercados y finanzas y en el Panorama.
(function (C) {
  "use strict";
  // Tasas de la submuestra 14+: población con estado laboral válido y peso positivo.
  C.ephEstadoValido = e => [1,2,3,4].includes(e);
  C.ephPesoValido = w => Number.isFinite(w) && w>0;
  C.ephTasas14 = (Q,filtro=()=>true) => {let P=0,A=0,O=0,D=0,n=0,sinEstado=0,sinPeso=0;for(let i=0;i<Q.ed.length;i++){if(Q.ed[i]<14||!filtro(i))continue;n++;let e=Q.es[i],w=Q.w[i];if(!C.ephEstadoValido(e)){sinEstado++;continue;}if(!C.ephPesoValido(w)){sinPeso++;continue;}P+=w;if(e===1||e===2)A+=w;if(e===1)O+=w;if(e===2)D+=w;}return {n,sinEstado,sinPeso,P,A,O,D,act:P?100*A/P:null,emp:P?100*O/P:null,des:A?100*D/A:null};};
  C.COT_CASAS = [
    { k: "oficial", n: "Oficial (Banco Nación)", c: "Cotización minorista del Banco Nación, que informa Ámbito" },
    { k: "mayorista", n: "Mayorista", c: "Mercado de cambios mayorista" },
    { k: "bolsa", n: "MEP (bolsa)", c: "Dólar implícito en bonos que se compran en pesos y se venden en dólares en el país" },
    { k: "contadoconliqui", n: "Contado con liquidación", c: "Dólar implícito en títulos que se venden en dólares en el exterior" },
    { k: "blue", n: "Blue", c: "Mercado informal" }];
  C.COT_NOMBRE = k => (C.COT_CASAS.find(x => x.k === k) || { n: k }).n;
  const DIA = 864e5, iso = t => new Date(t).toISOString().slice(0, 10);

  const positivo = x => Number.isFinite(x) && x > 0;
  C.fechaCotValida = (f, ahora = Date.now()) => { if (typeof f !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(f)) return false; const t=Date.parse(f+"T00:00:00Z"); return Number.isFinite(t) && iso(t)===f && f<=iso(ahora-3*36e5); };
  C.estadoCotizacion = (d, ahora=Date.now()) => !d ? "No disponible" : d.origen!=="vivo" ? "Cierre histórico" : !d.hora||!Number.isFinite(Date.parse(d.hora)) ? "Hora de fuente no verificable" : ahora-Date.parse(d.hora)>15*60000 ? "Cotización atrasada" : "Cotización reciente";
  C.cotValida = (d, ahora=Date.now()) => !!d && positivo(d.venta) && C.fechaCotValida(d.fecha, ahora) && (!d.hora || (Number.isFinite(Date.parse(d.hora)) && Date.parse(d.hora)<=ahora+60000 && C.fechaAR(d.hora)===d.fecha));
  // Serie diaria de una casa a partir del formato compacto {base, casas: {k: {d: días desde base, v}}}
  C.serieDolar = function (cot, casa) {
    const D = cot && cot.dolar, s = D && D.casas && D.casas[casa];
    if (!s) return { f: [], v: [] };
    const b = Date.parse(D.base + "T00:00:00Z");
    return { f: s.d.map(d => iso(b + d * DIA)), v: s.v.slice() };
  };

  // Serie compacta {d: días desde la base, v} → {f: fechas AAAA-MM-DD, v}
  C.serieCompacta = function (base, s) {
    if (!s || !s.d) return { f: [], v: [] };
    const b = Date.parse((base || "2017-01-01") + "T00:00:00Z");
    return { f: s.d.map(d => iso(b + d * DIA)), v: s.v.slice() };
  };

  // Une varias series en un eje de fechas común (desde «desde» inclusive); donde una casa no cotizó queda null
  C.alinearDolar = function (cot, casas, desde) {
    const S = {}, fechas = new Set();
    for (const k of casas) { const s = C.serieDolar(cot, k); S[k] = new Map(s.f.map((f, i) => [f, s.v[i]])); s.f.forEach(f => { if (!desde || f >= desde) fechas.add(f); }); }
    const F = [...fechas].sort();
    return { fechas: F, valores: Object.fromEntries(casas.map(k => [k, F.map(f => S[k].has(f) ? S[k].get(f) : null)])) };
  };

  // Brecha porcentual de a sobre b, fecha por fecha; solo si las dos cotizaron ese día
  C.brechaSerie = (a, b) => a.map((x, i) => Number.isFinite(x) && x>0 && Number.isFinite(b[i]) && b[i] > 0 ? (x / b[i] - 1) * 100 : null);

  // Índice base 100 en el primer valor disponible del rango
  C.indiceBase100 = a => { const i0 = a.findIndex(positivo); return i0 < 0 ? a.map(() => null) : a.map(x => positivo(x) && Number.isFinite(x / a[i0] * 100) ? x / a[i0] * 100 : null); };

  // Fecha de inicio para un rango («1M», «3M», «6M», «1A», «2A», «5A», «MAX») contado desde la última fecha
  C.rangoDesde = function (ultima, cod) {
    if (!ultima || cod === "MAX") return null;
    const m = { "1M": 1, "3M": 3, "6M": 6, "1A": 12, "2A": 24, "5A": 60 }[cod]; if (!m) return null;
    const d = new Date(ultima + "T00:00:00Z"), dia=d.getUTCDate(); if(!Number.isFinite(+d))return null;d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-m);d.setUTCDate(Math.min(dia,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));return iso(+d);
  };

  // Fecha y hora de Argentina (UTC−3, sin horario de verano) de un instante ISO; sin zona explícita se toma como UTC
  C.horaAR = function (s, conFecha) {
    if (!s) return null;
    const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + "Z"); if (!isFinite(t)) return null;
    const d = new Date(t - 3 * 36e5), p = n => String(n).padStart(2, "0");
    const h = p(d.getUTCHours()) + ":" + p(d.getUTCMinutes());
    return conFecha === false ? h : p(d.getUTCDate()) + "/" + p(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear() + " " + h;
  };
  C.fechaAR = s => { const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + "Z"); return isFinite(t) ? iso(t - 3 * 36e5) : null; };

  // Respuesta de DolarApi → {casa: {compra, venta, hora (ISO), fecha (AAAA-MM-DD en Argentina)}}; descarta valores no válidos
  C.vivoDolar = function (lista) {
    const out = {};
    for (const r of Array.isArray(lista) ? lista : []) {
      const casa = Array.isArray(r) ? r[0] : r && r.casa, compra = Array.isArray(r) ? r[2] : r && r.compra, venta = Array.isArray(r) ? r[3] : r && r.venta, hora = Array.isArray(r) ? r[4] : r && r.fechaActualizacion;
      const d={compra:positivo(compra)?compra:null,venta,hora:hora||null,fecha:hora?C.fechaAR(hora):null}; if(casa && C.cotValida(d))out[casa]=d;
    }
    return out;
  };

  // Variación de la cotización en vivo contra el último cierre anterior a su fecha (en Argentina)
  C.variacionDia = function (cot, casa, vivo) {
    if (!C.cotValida(vivo)) return null;
    const s = C.serieDolar(cot, casa); if (!s.f.length) return null;
    let i = s.f.length - 1; while (i >= 0 && vivo.fecha && s.f[i] >= vivo.fecha) i--;
    if (i < 0 || !positivo(s.v[i])) return null;
    return { previo: s.v[i], fechaPrevio: s.f[i], var: (vivo.venta / s.v[i] - 1) * 100 };
  };

  C.brechaComparable = (a,b) => C.cotValida(a)&&C.cotValida(b)&&a.fecha===b.fecha?(a.venta/b.venta-1)*100:null;
  // Último valor de cada casa: la cotización en vivo si es más nueva que la serie diaria; si no, el último cierre
  C.ultimoDolar = function (cot, casa, vivo) {
    const s = C.serieDolar(cot, casa), n = s.f.length;
    let hist = null; for(let i=n-1;i>=0;i--) { const d={venta:s.v[i],fecha:s.f[i],origen:"cierre"}; if(C.cotValida(d)){hist=d;break;} }
    if (C.cotValida(vivo) && (!hist || vivo.fecha >= hist.fecha)) return { venta: vivo.venta, compra: vivo.compra, fecha: vivo.fecha, hora: vivo.hora, origen: "vivo" };
    return hist;
  };

  // Agrega a la serie diaria el valor en vivo de una fecha posterior (no reemplaza cierres)
  C.conVivo = function (s, vivo) {
    if (!C.cotValida(vivo) || (s.f.length && vivo.fecha <= s.f[s.f.length - 1])) return { f: s.f.slice(), v: s.v.slice(), vivo: false };
    return { f: s.f.concat([vivo.fecha]), v: s.v.concat([vivo.venta]), vivo: true };
  };

  // Cierres de una acción {f, v} desde una fecha; en dólares si se pasa la serie del CCL (mismo día, sin rellenar huecos)
  C.serieAccion = function (s, desde, ccl) {
    const m = ccl ? new Map(ccl.f.map((f, i) => [f, ccl.v[i]])) : null, f = [], v = [];
    (s.f || []).forEach((d, i) => { if (desde && d < desde) return; const p = s.v[i]; f.push(d); const z = positivo(p) && C.fechaCotValida(d) ? (m ? (positivo(m.get(d)) ? p/m.get(d) : null) : p) : null; v.push(positivo(z)?z:null); });
    return { f, v };
  };

  // Resumen del panel: cantidad que sube, baja y queda igual; mayor suba y mayor baja del día
  C.resumenPanel = function (filas) {
    const ok = (filas || []).filter(r => Number.isFinite(r[2]));
    if (!ok.length) return null;
    const s = ok.slice().sort((a, b) => b[2] - a[2]);
    return { suben: ok.filter(r => r[2] > 0).length, bajan: ok.filter(r => r[2] < 0).length, iguales: ok.filter(r => r[2] === 0).length, mejor: s[0], peor: s[s.length - 1], mediana: (s[Math.floor(s.length / 2)][2]+s[Math.floor((s.length-1)/2)][2])/2 };
  };
})(window.ECO);
