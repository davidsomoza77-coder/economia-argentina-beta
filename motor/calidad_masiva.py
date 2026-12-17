"""Perfil estadístico reproducible. Señales exploratorias, no certificación metodológica.
No elimina series ni altera valores. Las series diarias no tienen calendario hábil verificado.
"""
import datetime as dt, hashlib, json, math, re, statistics as st, unicodedata
from collections import Counter,defaultdict
STEP={"R/P1M":1,"R/P3M":3,"R/P6M":6,"R/P1Y":12}
LAG={"R/P1D":14,"R/P1M":4,"R/P3M":3,"R/P6M":3,"R/P1Y":2}
MIN={"R/P1D":250,"R/P1M":120,"R/P3M":40,"R/P6M":20,"R/P1Y":20}
def norm(x):
    return " ".join(re.findall(r"\w+",unicodedata.normalize("NFKD",str(x or "")).encode("ascii","ignore").decode().lower()))
def unidad_norm(x):
    # No quitar símbolos: % y $ son unidades distintas.
    return " ".join(unicodedata.normalize("NFC",str(x or "")).casefold().split())
def period(d,f):
    if f=="R/P1D":return d.toordinal()
    return (d.year*12+d.month-1)//STEP[f]
def aligned(d,f):
    return f=="R/P1D" or (f in STEP and d.day==1 and (d.month-1)%STEP[f]==0)
def profile(obs,f,hoy):
    f=(f or "").upper().strip()
    known=f in LAG
    parsed=[(dt.date.fromisoformat(d),v) for d,v in obs]
    valid=[(d,v) for d,v in parsed if v is not None]
    n=len(valid);start,end=valid[0][0],valid[-1][0]
    calendar_ok=known and all(aligned(d,f) for d,_ in parsed)
    expected=period(end,f)-period(start,f)+1 if calendar_ok else None
    unique_periods=len({period(d,f) for d,_ in valid}) if calendar_ok else None
    if calendar_ok and unique_periods!=n:calendar_ok=False;expected=None
    missing=(expected-n)/expected if expected and f!="R/P1D" else None
    calendar_gap=(expected-n)/expected if expected else None
    age=(hoy-end).days
    lag=period(hoy,f)-period(end,f) if known else None
    freshness="no_evaluable" if not calendar_ok else ("reciente" if lag<=LAG[f] else "historica")
    changes=[]
    if calendar_ok:
        for (d,a),(e,b) in zip(valid,valid[1:]):
            if period(e,f)-period(d,f)==1:
                delta=b-a
                if math.isfinite(delta):changes.append(delta)
    anomalies=None
    if len(changes)>=12:
        med=st.median(changes);dev=[abs(v-med) for v in changes];mad=st.median(dev)
        tol=max(1e-12,abs(med)*1e-10)
        anomalies=sum(v>max(8*1.4826*mad,tol) for v in dev)
    constant=all(v==valid[0][1] for _,v in valid)
    flags=[]
    if not calendar_ok:flags.append("calendario_no_validado")
    if n<MIN.get(f,20):flags.append("muestra_corta")
    if missing is not None and missing>0.05:flags.append("faltantes_mayor_5pct")
    if n>1 and constant:flags.append("constante")
    if anomalies:flags.append("saltos_atipicos")
    if f=="R/P1D":flags.append("calendario_habil_desconocido")
    if freshness=="historica":flags.append("antiguedad")
    return dict(n=n,dias_historia=(end-start).days,ultimo=end.isoformat(),dias_desde_ultimo=age,
                rezago_periodos=lag,vigencia=freshness,calendario_valido=calendar_ok,periodos_esperados=expected,
                faltantes_pct=round(100*missing,4) if missing is not None else None,
                huecos_calendario_pct=round(100*calendar_gap,4) if calendar_gap is not None else None,
                nulos_explicitos=len(parsed)-n,constante=constant,saltos_atipicos=anomalies,
                cambios_evaluados=len(changes),alertas=flags,patron_fechas=sorted({f"{d.month:02d}-{d.day:02d}" for d,_ in parsed})[:32] if not calendar_ok else None)
def auditar(db,catalog,hoy=None):
    hoy=hoy or dt.date.today()
    exact=defaultdict(list);semantic=defaultdict(list);Q={};counts=Counter();byfreq=defaultdict(Counter);bycat=defaultdict(Counter);sources=Counter();doc=Counter()
    for m in catalog:
        id=m["id"];f=m["frecuencia"];obs=list(db.execute("SELECT fecha,valor FROM observacion WHERE id=? ORDER BY fecha",(id,)))
        p=profile(obs,f,hoy);Q[id]=p
        bycat[m["catalogo"] or "sin_catalogo"]["total"]+=1
        bycat[m["catalogo"] or "sin_catalogo"][p["vigencia"]]+=1
        sources[m["fuente"] or "sin_fuente_declarada"]+=1
        for field in ("fuente","responsable","dataset_titulo","descripcion","distribucion_titulo"):
            if str(m.get(field) or "").strip():doc[field]+=1
        if not str(m.get("fuente") or "").strip():p["alertas"].append("fuente_primaria_no_declarada")
        if not str(m.get("descripcion") or "").strip():p["alertas"].append("descripcion_no_declarada")
        for prop,actual in (("inicio_declarado",m["inicio"]),("fin_declarado",m["fin"])):
            stated=m.get(prop)
            if stated and str(stated)[:10]!=actual:p["alertas"].append(prop+"_distinto")
        if p["n"]>=3:
            # Misma unidad, frecuencia y secuencia observada; no prueba equivalencia conceptual.
            key=(unidad_norm(m["unidad"]),f,hashlib.sha256(json.dumps([[d,0.0 if v==0 else v] for d,v in obs if v is not None],separators=(",",":"),allow_nan=False).encode()).hexdigest())
            exact[key].append(id)
        title=norm(m["titulo"])
        if title:semantic[(title,unidad_norm(m["unidad"]),f)].append(id)
        counts[p["vigencia"]]+=1
        byfreq[f][p["vigencia"]]+=1
        byfreq[f]["total"]+=1
    for label,groups in (("coincidencia_valores",exact),("coincidencia_titulo",semantic)):
        for key,ids in groups.items():
            if len(ids)<2:continue
            group=hashlib.sha256(json.dumps(key,ensure_ascii=False).encode()).hexdigest()[:16]
            for id in ids:
                Q[id][label]={"grupo":group,"cantidad":len(ids)}
                Q[id]["alertas"].append(label)
    alerts=Counter(a for p in Q.values() for a in p["alertas"])
    research=sum(p["n"]>=120 and p["vigencia"]=="reciente" and p["faltantes_pct"] is not None and p["faltantes_pct"]<=5 and not p["constante"] for p in Q.values())
    return Q,{"version":1,"fecha":hoy.isoformat(),"auditadas":len(Q),"vigencia":dict(counts),"frecuencias":{f:dict(c) for f,c in byfreq.items()},
              "alertas":dict(alerts),"catalogos":{k:dict(v) for k,v in bycat.items()},"fuentes_primarias":dict(sources),"metadatos_presentes":dict(doc),"grupos_coincidencia_valores":sum(len(v)>1 for v in exact.values()),"grupos_coincidencia_titulo":sum(len(v)>1 for v in semantic.values()),
              "recientes_120_obs_max5pct_no_constantes":research,"mensuales_recientes_120_obs_max5pct_no_constantes":sum(m["frecuencia"]=="R/P1M" and Q[m["id"]]["n"]>=120 and Q[m["id"]]["vigencia"]=="reciente" and Q[m["id"]]["faltantes_pct"] is not None and Q[m["id"]]["faltantes_pct"]<=5 and not Q[m["id"]]["constante"] for m in catalog),
              "criterios":{"rezago_max_periodos":LAG,"muestra_orientativa":MIN,"faltantes":"entre primera y última observación no nulas; diarias sin calendario hábil no evaluables","saltos":"diferencias consecutivas, mediana y 8 MAD escaladas; mínimo 12 cambios; señal exploratoria","duplicados":"coincidencia exacta de valores no nulos, fechas, unidad y frecuencia (mínimo 3); título normalizado igual es candidato, no equivalencia","vigencia":"reciente/histórica según umbral orientativo; no verifica calendario real de publicación","alcance":"perfil estructural y exploratorio; no certifica calidad económica ni metodología"}}
