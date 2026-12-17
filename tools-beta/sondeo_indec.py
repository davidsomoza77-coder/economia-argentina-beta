"""Diagnóstico de fuentes primarias: conserva bytes y describe estructura, no modifica series."""
import hashlib, io, json, pathlib, urllib.request
import pandas as pd
URLS={
"ipc_csv":"https://www.indec.gob.ar/ftp/cuadros/economia/serie_ipc_divisiones.csv",
"ipc_xls":"https://www.indec.gob.ar/ftp/cuadros/economia/sh_ipc_divisiones.xls",
"emae_xls":"https://www.indec.gob.ar/ftp/cuadros/economia/sh_emae_mensual_base2004.xls",
"ipi_xls":"https://www.indec.gob.ar/ftp/cuadros/economia/sh_ipi_manufacturero_2026.xls",
}
out=pathlib.Path("evidencia-indec");out.mkdir(exist_ok=True);fallos=[]
for k,url in URLS.items():
    try:
        req=urllib.request.Request(url,headers={"User-Agent":"ECONOMIA-Argentina-Beta/1.0"})
        with urllib.request.urlopen(req,timeout=90) as r:
            b=r.read(60*1024*1024+1)
        if len(b)>60*1024*1024:raise ValueError("archivo demasiado grande")
        (out/(k+"."+k.rsplit("_",1)[1])).write_bytes(b)
        print("\nFUENTE",k,url,len(b),"SHA256",hashlib.sha256(b).hexdigest(),flush=True)
        if k.endswith("_csv"):
            for enc in ("utf-8-sig","cp1252"):
                try:
                    df=pd.read_csv(io.BytesIO(b),sep=None,engine="python",encoding=enc);break
                except UnicodeDecodeError:pass
            print("COLUMNAS",list(df.columns),"FILAS",len(df));print("INICIO",df.head(3).to_string(index=False));print("FIN",df.tail(3).to_string(index=False))
        else:
            x=pd.ExcelFile(io.BytesIO(b));print("HOJAS",x.sheet_names)
            for s in x.sheet_names[:12]:
                df=pd.read_excel(x,sheet_name=s,header=None)
                print("HOJA",s,"DIMENSION",df.shape)
                print(df.iloc[:12,:12].to_string(index=False,header=False))
                print("ULTIMAS",df.iloc[-10:,:12].to_string(index=False,header=False))
    except Exception as e:
        fallos.append(k);print("ERROR",k,type(e).__name__,str(e))
print("Fuentes con error:",fallos)
raise SystemExit(bool(fallos))
