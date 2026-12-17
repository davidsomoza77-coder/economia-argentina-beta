"""Comprueba que la última observación nativa coincida con la fuente diaria consultada.
No confunde último dato de la fuente con un cierre de rueda de hoy."""
import datetime as dt,json,pathlib,re,urllib.request
from zoneinfo import ZoneInfo
p=pathlib.Path("nativas/embi.js")
s=p.read_text(encoding="utf-8")
m=re.search(r'\["embi"\]\s*=\s*(\{.*\});',s,re.S)
if not m:raise SystemExit("Formato nativo EMBI desconocido")
n=json.loads(m.group(1))["obs"]
url="https://api.argentinadatos.com/v1/finanzas/indices/riesgo-pais"
req=urllib.request.Request(url,headers={"User-Agent":"ECONOMIA-Argentina-Beta/1.0","Accept":"application/json"})
with urllib.request.urlopen(req,timeout=45) as response: rows=json.load(response)
hoy=dt.datetime.now(ZoneInfo("America/Argentina/Buenos_Aires")).date()
def validar(rows):
    d={}
    for f,v in rows:
        if isinstance(v,bool) or not isinstance(v,(float,int)) or not 0<=v<=20000:raise ValueError("Valor EMBI inválido")
        fecha=dt.date.fromisoformat(f)
        if fecha>hoy:raise ValueError("EMBI futuro")
        if fecha in d and d[fecha]!=v:raise ValueError("Observaciones contradictorias")
        d[fecha]=v
    if not d:raise ValueError("Sin observaciones")
    return max(d),d[max(d)]
f,v=validar([(x["fecha"],x["valor"]) for x in rows]);g,w=validar(n)
if (f,v)!=(g,w):raise SystemExit(f"Desfase EMBI: fuente {(f,v)} / nativa {(g,w)}")
dias=(hoy-f).days
print(f"EMBI verificado: {f.isoformat()}, {v} pb; {dias} días desde observación")
if dias>7:raise SystemExit("Fuente EMBI atrasada más de 7 días; revisar proveedor")
pathlib.Path("beta_vigencia_embi.json").write_text(json.dumps({"fecha_observacion":f.isoformat(),"valor":v,"fuente":url,"dias_desde_observacion":dias,"consulta":dt.datetime.now(dt.timezone.utc).isoformat()},ensure_ascii=False))
