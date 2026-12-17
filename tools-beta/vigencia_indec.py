"""Contrasta publicación primaria INDEC con el período realmente incorporado; no infiere niveles."""
import argparse, datetime as dt, json, pathlib, re, urllib.request
from html.parser import HTMLParser

MESES={m:i+1 for i,m in enumerate("enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split())}
FUENTES={
"ipc":("https://www.indec.gob.ar/Nivel4/Tema/3/5/31","2026-11"),
"emae":("https://www.indec.gob.ar/Nivel4/Tema/3/9/48","2026-09"),
"ipi":("https://www.indec.gob.ar/Nivel4/Tema/3/6/14","2026-10"),
}
class Texto(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.partes=[];self.ignorar=0
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style"):self.ignorar+=1
    def handle_endtag(self,tag):
        if tag in ("script","style") and self.ignorar:self.ignorar-=1
    def handle_data(self,d):
        if not self.ignorar:self.partes.append(d)
def periodos(texto):
    return [f"{y}-{MESES[m]:02d}" for m,y in re.findall(r"\b("+"|".join(MESES)+r")\s+de\s+(20\d{2})\b",texto.lower())]
def periodo_oficial(clave,html,minimo):
    p=Texto();p.feed(html);t=re.sub(r"\s+"," "," ".join(p.partes)).lower()
    if clave=="ipc":
        # La serie histórica especifica mes y año; se excluye el calendario de próximas publicaciones.
        candidates=re.findall(r"diciembre de 2016\s*[-–—a]+\s*("+ "|".join(MESES)+r")\s+de\s+(20\d{2})",t)
        ps=[f"{y}-{MESES[m]:02d}" for m,y in candidates]
    else:
        a=t.find("informes técnicos");b=t.find("próximo informe técnico",a)
        if a<0 or b<0:raise ValueError("no se reconoce sección de informe vigente")
        ps=periodos(t[a:b])
    if not ps or max(ps)<minimo:raise ValueError("no se acredita un período oficial reciente")
    return max(ps)
def main():
    p=argparse.ArgumentParser();p.add_argument("--motor",type=pathlib.Path,required=True);p.add_argument("--estricto",action="store_true");a=p.parse_args()
    meta=json.loads((a.motor/"datos_meta.js").read_text(encoding="utf-8").split("window.ECO_META = ",1)[1].strip().rstrip(";"))
    out={}
    for k,(url,minimo) in FUENTES.items():
        incorporado=meta["series"][k].get("ultimo_periodo")
        try:
            req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0"})
            with urllib.request.urlopen(req,timeout=45) as r:html=r.read(8*1024*1024).decode("utf-8",errors="replace")
            oficial=periodo_oficial(k,html,minimo);error=None
        except Exception as exc:
            oficial=minimo;error=f"{type(exc).__name__}: {exc}"
        vigente=error is None and incorporado is not None and incorporado>=oficial
        out[k]={"fuente":url,"periodo_oficial":oficial,"incorporado":incorporado,"vigente":vigente,"error":error}
        print(k, json.dumps(out[k],ensure_ascii=False),flush=True)
    informe={"fecha":dt.datetime.now(dt.timezone.utc).isoformat(),"series":out,"vigente":all(x["vigente"] for x in out.values())}
    (a.motor/"beta_vigencia_indec.json").write_text(json.dumps(informe,ensure_ascii=False,indent=2),encoding="utf-8")
    if a.estricto and not informe["vigente"]:raise SystemExit("Vigencia INDEC no acreditada: no publicar candidato macro.")
if __name__=="__main__":main()
