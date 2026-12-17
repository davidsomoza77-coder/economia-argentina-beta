"""Materializa únicamente cortes aprobados, con verificación de ambas huellas."""
import argparse, hashlib, json, re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit
from recuperar_eph import download, convert

def digest(raw): return hashlib.sha256(raw).hexdigest()

def preparar(manifest, cache, dest):
    m=json.loads(manifest.read_text(encoding="utf8"))
    if m.get("version")!=1 or not m.get("archivos"): raise ValueError("Manifiesto EPH inválido")
    cache.mkdir(parents=True,exist_ok=True)
    dest.mkdir(parents=True,exist_ok=True)
    def one(item):
        k,a=item
        if not re.fullmatch(r"20\d{2}T[1-4]",k) or not all(re.fullmatch(r"[a-f0-9]{64}",a[f]) for f in ("sha256_zip","sha256_compacto")): raise ValueError("Entrada EPH inválida")
        u=urlsplit(a["url"])
        if u.scheme!="https" or u.hostname!="www.indec.gob.ar" or not u.path.startswith("/ftp/cuadros/menusuperior/eph/"): raise ValueError("Origen EPH no permitido")
        f=cache/(a["sha256_compacto"]+".json")
        if f.is_file() and digest(f.read_bytes())==a["sha256_compacto"]: raw=f.read_bytes()
        else:
            zipraw=download(a["url"])
            if digest(zipraw)!=a["sha256_zip"]: raise ValueError(k+": cambió ZIP oficial; nueva auditoría requerida")
            rows,metrics=convert(zipraw,int(k[:4]),int(k[-1]))
            if metrics["n_compacto"]!=a["n"]: raise ValueError(k+": N incompatible")
            raw=json.dumps(rows,separators=(",",":"),allow_nan=False).encode()
            if digest(raw)!=a["sha256_compacto"]: raise ValueError(k+": compacto divergente")
            f.write_bytes(raw)
        rows=json.loads(raw)
        if any(len(v)!=a["n"] for v in rows.values()): raise ValueError(k+": columnas incompatibles")
        name=f"eph_{k}.json"
        (dest/name).write_bytes(raw)
        return k,{"archivo":"eph-historica/"+name,"sha256":digest(raw),"bytes":len(raw),"n":a["n"],"fuente":a["url"]}
    with ThreadPoolExecutor(max_workers=3) as pool: entries=dict(pool.map(one,sorted(m["archivos"].items())))
    public={"version":1,"auditoria":m["auditoria"],"id":digest(manifest.read_bytes()),"archivos":entries}
    (dest/"manifiesto.json").write_text(json.dumps(public,ensure_ascii=False,separators=(",",":")),encoding="utf8")
    print("EPH_HISTORICA_CANDIDATO",len(entries),sum(x["n"] for x in entries.values()),public["id"],flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    for k in ("manifest","cache","dest"): p.add_argument("--"+k,type=Path,required=True)
    a=p.parse_args();preparar(a.manifest,a.cache,a.dest)
