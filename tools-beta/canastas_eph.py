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
