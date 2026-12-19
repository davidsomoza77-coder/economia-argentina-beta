"""Comprobar las respuestas individuales y sellar el primer contraste por distribución."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path

from continuidad import encode, FREQ


def inicial(motor,carpeta,salida):
    registro=json.loads((motor/"beta_conciliacion.json").read_bytes())
    cat={m["id"]:m for m in json.loads((motor/"series-masivas/catalogo.json").read_bytes())}
    ids={k for k,r in registro["series"].items() if r["resultado"]=="historia"}
    for item in json.loads((carpeta/"vacias.json").read_bytes()):
        key=item["id"]
        if key not in ids:
            raise ValueError(key)
        r=registro["series"][key]
        m=cat[key]
        name=item["archivo"]
        if name not in (key+"_0.json",key+"_1.json"):
            raise ValueError(name)
        raw=(carpeta/name).read_bytes()
        body=json.loads(raw)
        meta=body["meta"][1]
        field=meta["field"]
        if not (hashlib.sha256(raw).hexdigest()==item["sha256"] and body["count"]==0 and body["data"]==[]
                and field["id"]==key and m["fuente"]==meta["dataset"]["source"] and field["units"]==m["unidad"]
                and meta["distribution"]["downloadURL"]==registro["fuentes"][r["distribucion"]]["url"]
                and field["description"]==m["descripcion"] and body["meta"][0]["frequency"]==FREQ[m["frecuencia"]]):
            raise ValueError("Respuesta incompatible "+key)
        if name.endswith("_1.json"):
            if not (field["title"]==m["titulo"] and field["time_index_end"]==m["fin"]
                    and int(field["time_index_size"])==m["n"]==r["comunes"]):
                raise ValueError("Índice incompatible "+key)
        r.setdefault("vacias",{})[name[-6]]={k:item[k] for k in ("consulta","url","sha256")}
    if len(ids)!=11 or any(set(registro["series"][k]["vacias"])!={"0","1"} for k in ids):
        raise ValueError("Faltan pruebas del control inicial")
    salida.write_bytes(gzip.compress(encode(registro).encode(),mtime=0))
    print("CSV_VERIFICADOS",len(ids),sum(registro["series"][k]["comunes"] for k in ids))


if __name__=="__main__":
    p=argparse.ArgumentParser()
    for n in ("motor","carpeta","salida"):
        p.add_argument(n,type=Path)
    a=p.parse_args()
    inicial(a.motor,a.carpeta,a.salida)
