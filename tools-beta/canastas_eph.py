"""Strict monthly regional baskets -> quarterly averages; no interpolation.
Input is an explicitly mapped and sourced JSON with twelve series:
{"fuente": "...", "series": {"CBA": {"1": {"2026-07": 123, ...}, ...}, "CBT": {...}}}.
The source adapter is intentionally separate from the aggregation.
"""
import math, json
REGIONS={1,40,41,42,43,44}
def quarterly(payload, quarters):
    if not isinstance(payload.get("fuente"),str) or not payload["fuente"].strip(): raise ValueError("Fuente de canastas ausente")
    s=payload["series"]
    if set(s)!={"CBA","CBT"}: raise ValueError("Se requieren CBA y CBT")
    out={}
    for kind in ("CBA","CBT"):
        if set(map(int,s[kind]))!=REGIONS or len(s[kind])!=6:raise ValueError("Cobertura regional incompleta")
        out[kind]={}
        for region,obs in s[kind].items():
            out[kind][int(region)]={}
            for q in quarters:
                if len(q)!=6 or q[4]!="T" or q[-1] not in "1234":raise ValueError("Trimestre inválido")
                months=[f"{q[:4]}-{m:02d}" for m in range(3*int(q[-1])-2,3*int(q[-1])+1)]
                values=[obs.get(m) for m in months]
                if any(type(v) not in (int,float) or not math.isfinite(v) or v<=0 for v in values):raise ValueError(f"Canasta incompleta: {kind} {region} {q}")
                out[kind][int(region)][q]=sum(values)/3
    for r in REGIONS:
        for q in quarters:
            if out["CBT"][r][q]<out["CBA"][r][q]:raise ValueError("CBT inferior a CBA")
    return out

def fetch_official():
    """Discover official regional series using metadata; reject ambiguous matches."""
    import urllib.request, urllib.parse, unicodedata, re
    def norm(s):
        return "".join(c for c in unicodedata.normalize("NFKD",s.lower()) if not unicodedata.combining(c))
    def get(endpoint,params):
        url="https://apis.datos.gob.ar/series/api/"+endpoint+"?"+urllib.parse.urlencode(params)
        with urllib.request.urlopen(url,timeout=45) as response:
            return json.load(response)
    regions={1:("gran buenos aires","gba"),40:("noroeste","noa"),41:("noreste","nea"),42:("cuyo",),43:("pampeana",),44:("patagonia","patagonica")}
    payload={"fuente":"INDEC / API Series de Tiempo de Datos Argentina","series":{},"ids":{}}
    for kind,dataset in (("CBA","445.1"),("CBT","446.1")):
        found=get("search",{"q":"canasta basica "+("alimentaria" if kind=="CBA" else "total")+" regiones","limit":100})
        items=found.get("data",found.get("results",[]))
        mapping={}
        for item in items:
            if not isinstance(item,dict): continue
            text=norm(json.dumps(item,ensure_ascii=False))
            sid=item.get("id") or item.get("series_id")
            if not isinstance(sid,str):continue
            if not sid.startswith(dataset+"_"):continue
            if "adulto equivalente" not in text or "peso" not in text:continue
            hits=[r for r,names in regions.items() if any(re.search(r"\b"+name+r"\b",text) for name in names)]
            if len(hits)!=1:continue
            r=hits[0]
            if r in mapping and mapping[r]!=sid:raise ValueError("Canasta regional ambigua")
            mapping[r]=sid
        if set(mapping)!=REGIONS:raise ValueError("No se identificaron las seis series oficiales de "+kind+": "+str(mapping))
        payload["series"][kind]={};payload["ids"][kind]=mapping
        for r,sid in mapping.items():
            rows=get("series",{"ids":sid,"start_date":"2016-04-01","limit":1000})["data"]; obs={}
            for date,value in rows:
                month=date[:7]
                if month in obs:raise ValueError("Mes duplicado")
                obs[month]=value
            payload["series"][kind][str(r)]=obs
    return payload
