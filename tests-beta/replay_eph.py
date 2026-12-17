"""Replay the last certified EPH quarter as if it were newly released."""
import argparse, json, shutil, tempfile, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools-beta"))
from promover_eph_candidato import read_js,write_js,stage
from vigencia_eph import audit,INDEX
from recuperar_eph import download

def replay(motor,out):
    out.mkdir(parents=True,exist_ok=True)
    series=read_js(motor/"eph_series.js","EPH_SERIES")
    aglo=read_js(motor/"eph_aglo.js","EPH_AGLO")
    trans=read_js(motor/"eph_trans.js","EPH_TRANS")
    des=read_js(motor/"eph_desoc.js","EPH_DESOC")
    q=series["q"][-1]; prev=series["q"][-2]
    assert des["qs"]==series["q"]
    with tempfile.TemporaryDirectory() as td:
        base=Path(td); quarantine=base/"quarantine";quarantine.mkdir()
        for f in ("procesar_eph.py","eph_panel.py","datos_extra.py"):shutil.copy2(motor/f,base/f)
        ref={"q":series["q"][:-1],"nat":series["nat"][:-1]}
        write_js(base/"eph_series.js","EPH_SERIES",ref)
        write_js(base/"eph_aglo.js","EPH_AGLO",[a for a in aglo if a["q"]!=q])
        write_js(base/"eph_trans.js","EPH_TRANS",[a for a in trans if a["q"]<prev])
        keep=[i for i,k in enumerate(des["q"]) if k<len(ref["q"])-1]
        write_js(base/"eph_desoc.js","EPH_DESOC",{k:([v[i] for i in keep] if k!="qs" else v[:-1]) for k,v in des.items()})
        pob=read_js(motor/"eph_pobreza.js","EPH_POB")
        import copy
        p=copy.deepcopy(pob)
        for k in ("q","nat","reg"):p[k].pop()
        p["agl"]=[a for a in p["agl"] if a["q"]!=q]
        p["micro"].remove(q)
        for k in ("cbt","pob"):p["meta"][k].pop(q)
        p["meta"]["ref"]=prev
        if q[-1] in "24":p["sem"].pop(q[:4]+"S"+("1" if q[-1]=="2" else "2"),None)
        write_js(base/"eph_pobreza.js","EPH_POB",p)
        report=audit(download(INDEX).decode("utf8",errors="replace"),ref,quarantine)
        (out/"deteccion.json").write_text(json.dumps(report,indent=2),encoding="utf8")
        assert report["estado"]=="candidatos_pendientes_revision", report
        assert [x["trimestre"] for x in report["nuevos"]]==[q], "Replay requires exactly one candidate"
        (quarantine/"vigencia.json").write_text(json.dumps(report),encoding="utf8")
        dest=base/"candidate"
        assert stage(base,quarantine,dest)
        checks={}
        for f,name,expected in [("eph_series.js","EPH_SERIES",series),("eph_aglo.js","EPH_AGLO",aglo),("eph_trans.js","EPH_TRANS",trans),("eph_desoc.js","EPH_DESOC",des)]:
            actual=read_js(dest/f,name)
            if f=="eph_aglo.js":
                key=lambda x:(x["q"],x["ag"])
                assert len({key(x) for x in actual})==len(actual)
                assert len({key(x) for x in expected})==len(expected)
                actual,expected=sorted(actual,key=key),sorted(expected,key=key)
            checks[f]=actual==expected
        old=(motor/"microdatos"/f"eph_{q}.js").read_text()
        new=(dest/"microdatos"/f"eph_{q}.js").read_text()
        checks["microdatos_ampliados"]=json.loads(old.split("]=",1)[-1].strip().rstrip(";"))==json.loads(new.split("]=",1)[-1].strip().rstrip(";"))
        pp=read_js(dest/"eph_pobreza.js","EPH_POB")
        for x in (pp,pob):x["agl"].sort(key=lambda a:(a["q"],a["ag"]))
        checks["pobreza"]=pp==pob
        def hog(p):return json.loads(p.read_text().split("]=",1)[1].strip().rstrip(";"))
        checks["hogares"]=hog(dest/"microdatos"/f"hog_{q}.js")==hog(motor/"microdatos"/f"hog_{q}.js")
        result={"trimestre":q,"controles":checks,"aprobado":all(checks.values())}
        (out/"replay.json").write_text(json.dumps(result,indent=2),encoding="utf8")
        print("EPH_REPLAY",json.dumps(result),flush=True)
        assert result["aprobado"],result
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--motor",type=Path,required=True);p.add_argument("--out",type=Path,required=True)
    a=p.parse_args();replay(a.motor,a.out)
