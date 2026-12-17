"""Offline integration fixture. Only the INDEC transport is replaced.

Generate artificial people and baskets in a temporary directory. Rebuild two
consecutive quarters, including the first after the fixed historical baskets,
then reconstruct the last quarter independently. No output is published.
"""
import argparse
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"tools-beta"))
import promover_eph_candidato as candidate
import replay_eph
from canastas_eph import IDS, SOURCE
from manifiesto_eph import sha, write_manifest
from preparar_sitio import verificar
from vigencia_eph import audit, INDEX

AG = [2,3,4,5,6,7,8,9,10,12,13,14,15,17,18,19,20,22,23,25,26,27,29,30,31,32,33,34,36,38,91,93]
RG = [1,40,41,42,43,44]
HEADER = ("CODUSU;NRO_HOGAR;COMPONENTE;ANO4;TRIMESTRE;AGLOMERADO;REGION;PONDERA;CH03;CH04;CH06;"
          "NIVEL_ED;ESTADO;CAT_OCUP;PP07H;P21;PONDIIO;PP3E_TOT;PP3F_TOT;PP10A;IPCF;PONDIH;ITF;"
          "V2_M;V2_01_M;V2_02_M;V2_03_M;V5_M;V5_01_M")

def quarter(q):
    rows = [HEADER]
    for i in range(12600):
        state = (1,1,1,2,3)[(i//7+q)%5]
        income = q*1000+i*23 if state==1 else 0
        ag = i%len(AG)
        values = [f"H{i}",1,1,2026,q,AG[ag],RG[ag%6],2,1,1+i%2,14+(i//2)%62,5,
                  state,3,1+(i//7)%2,income,3,38,0,2,100*i,3,100*i,0,0,0,0,0,0]
        rows.append(";".join(map(str,values)))
    return ("\n".join(rows)+"\n").encode()

def run(motor, root):
    base, raw, quarantine, dest = [root/k for k in ("motor","raw","quarantine","candidate")]
    for d in (base,raw,quarantine,base/"microdatos"):
        d.mkdir()
    for f in ("procesar_eph.py","eph_panel.py","datos_extra.py"):
        shutil.copyfile(motor/f, base/f)
    downloads = {}
    for i in (1,2,3):
        data = quarter(i)
        if i==1:
            (raw/"individual_2026T1.txt").write_bytes(data)
        archive = io.BytesIO()
        with zipfile.ZipFile(archive,"w") as z:
            z.writestr("individual.txt",data)
        downloads[f"https://www.indec.gob.ar/ftp/cuadros/menusuperior/eph/EPH_usu_{i}_Trim_2026_txt.zip"] = archive.getvalue()
    downloads[INDEX] = "".join(f'<a href="{url}">TXT</a>' for url in downloads).encode()
    env = dict(os.environ, ECOARG_EPH=str(raw), ECOARG_OUT=str(base),
               EPH_POB_QUARTERS='["2026T1"]', PYTHONPATH=str(base))
    processor = Path(candidate.__file__).with_name("procesar_pobreza_actualizable.py")
    for args in ([base/"procesar_eph.py"],[base/"eph_panel.py","2026T1"],[processor,raw,base]):
        subprocess.run([sys.executable,"-B",*args], check=True, env=env)
    for name in candidate.FIXED:
        (base/name).write_bytes(b"[]")
    write_manifest(base, {f.relative_to(base).as_posix():sha(f.read_bytes()) for f in base.rglob("*.js")})
    initial = verificar(base)
    ref = candidate.read_js(base/"eph_series.js","EPH_SERIES")
    report = audit(downloads[INDEX].decode(), ref, quarantine, fetch=downloads.__getitem__)
    assert [item["trimestre"] for item in report["nuevos"]] == ["2026T2","2026T3"]
    (quarantine/"vigencia.json").write_text(json.dumps(report))
    # Simulate an already checked snapshot. The independent historical
    # comparison against official observations belongs to canastas_eph.py.
    series = {k:{r:{f"2026-{m:02d}":v+100*m+int(r) for m in (7,8,9)} for r in IDS[k]}
              for k,v in (("CBA",200000),("CBT",500000))}
    baskets = quarantine/"canastas-oficiales.json"
    baskets.write_text(json.dumps({"fixture":True,"fuente":SOURCE,"ids":IDS,"series":series,
                                   "contraste":{"aprobado":True}}))
    with patch.dict(os.environ, EPH_CANASTAS_ARCHIVO=str(baskets), EPH_CANASTAS_SHA256=sha(baskets.read_bytes())):
        assert candidate.stage(base,quarantine,dest,fetch=downloads.__getitem__)
        manifest = candidate.verify_candidate(base,quarantine,dest)
        assert verificar(base)==initial
        poverty = candidate.read_js(dest/"eph_pobreza.js","EPH_POB")
        assert poverty["meta"]["cbt"]["2026T3"]=={str(r):500800+r for r in RG}
        assert set(poverty["sem"])=={"2026S1"}
        for f in dest.rglob("*.js"):
            shutil.copyfile(f,base/f.relative_to(dest))
        assert verificar(base)==manifest["id"]
        with patch.object(replay_eph,"download",side_effect=downloads.__getitem__):
            replay_eph.replay(base,root/"replay")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--motor", type=Path, required=True)
    args=parser.parse_args()
    print("EPH_SINTETICA · 3 archivos ZIP artificiales, 12.600 filas por trimestre",flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        run(args.motor,Path(tmp))
    print("EPH_SINTETICA OK")
