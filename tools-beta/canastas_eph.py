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
    import urllib.request, urllib.parse
    regions={1:"GBA",40:"Noroeste",41:"Noreste",42:"Cuyo",43:"Pampeana",44:"Patagonia"}
    payload={"fuente":"INDEC / API Series de Tiempo de Datos Argentina","series":{},"ids":{}}
    for kind,prefix in (("CBA","BARI A".replace(" ","")),("CBT","batot")):
        mapping={r:"444.1_CANASTA_"+prefix+name+"_0_0_26_47" for r,name in regions.items()}
        payload["series"][kind]={};payload["ids"][kind]=mapping
        for r,sid in mapping.items():
            url="https://apis.datos.gob.ar/series/api/series/?"+urllib.parse.urlencode({"ids":sid,"start_date":"2016-04-01","limit":1000})
            request=urllib.request.Request(url,headers={"User-Agent":"ECONOMIA-Argentina/actualizador","Accept":"application/json"})
            with urllib.request.urlopen(request,timeout=45) as response:
                result=json.load(response)
            rows=result["data"]; obs={}
            if not rows:raise ValueError("Serie oficial vacía: "+sid)
            for date,value in rows:
                month=date[:7]
                if month in obs:raise ValueError("Mes duplicado")
                obs[month]=value
            payload["series"][kind][str(r)]=obs
    return payload

if __name__=="__main__":
    import argparse, pathlib
    p=argparse.ArgumentParser();p.add_argument("--out",type=pathlib.Path,required=True);p.add_argument("--quarter",default="2026T2")
    a=p.parse_args();payload=fetch_official();result=quarterly(payload,[a.quarter])
    a.out.parent.mkdir(parents=True,exist_ok=True)
    a.out.write_text(json.dumps({"ids":payload["ids"],"quarter":a.quarter,"values":result},indent=2))
    print("CANASTAS_OFICIALES",json.dumps(result),flush=True)
