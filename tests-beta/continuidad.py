import datetime as dt
import json
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools-beta"))
from tempfile import TemporaryDirectory
from unittest.mock import patch
from consultar_cobertura import prioritize, download, obtain
from continuidad import build, carry, check_response, contrast, sha


class Control(unittest.TestCase):
    def setUp(self):
        self.raw=[[f"{2020+i//12:04d}-{1+i%12:02d}-01",i] for i in range(36)]
        self.latest=self.raw+[["2023-01-01",0],["2023-02-01",7],["2023-03-01",15]]
        self.m=dict(id="uno",frecuencia="R/P1M",unidad="pesos",fuente="Instituto",dataset_titulo="Indicadores",
                    distribucion_titulo="Mensual",descripcion="Prueba",inicio="2020-01-01",fin="2022-12-01",calidad={"constante":False})
        self.field=dict(field=dict(id="uno",representation_mode="value",description="Prueba",units="pesos"),
                        dataset=dict(title="Indicadores",source="Instituto"),distribution=dict(title="Mensual"))

    def test_extension(self):
        result=self.probe()
        self.assertEqual(result["extra"],self.latest[36:38])
        self.assertEqual(result["comunes"],36)
        self.assertEqual(self.probe(self.raw)["control"],"coincide")
        self.assertEqual(self.probe(self.raw[:-1])["control"],"api_anterior")
        self.assertEqual(self.probe(paired=True)["control"],"con_original")
        self.assertEqual(self.probe(self.latest[:36]+[["2023-01-01",None]]+self.latest[37:])["control"],"hueco")
        self.assertEqual(self.probe(self.latest[:-1]+[self.latest[-2]])["control"],"calendario")

    def probe(self,data=None,paired=False):
        return contrast(self.m,self.raw,self.field,self.latest if data is None else data,dt.date(2023,3,12),paired)

    def test_cambio(self):
        for other in [None,1.1,0]:
            z=self.latest.copy()
            z[1]=["2020-02-01",other]
            self.assertEqual(self.probe(z)["control"],"revision")
        for k,v in (("units","reales"),("id","dos"),("description","Otra"),("representation_mode","change")):
            old=self.field["field"][k];self.field["field"][k]=v
            self.assertEqual(self.probe()["control"],"metadatos")
            self.field["field"][k]=old
        self.assertEqual(self.probe(self.latest[:-1]+[["2023-03-01",False]])["control"],"respuesta_invalida")

    def test_resguardo(self):
        earlier={**self.probe(),"base":"hash","sha256":"old"}
        keep=carry({"control":"sin_respuesta"},earlier,"hash",self.raw)
        self.assertTrue(keep["sin_revalidar"])
        conflict=carry({"control":"ampliable","extra":[["2023-01-01",11]]},earlier,"hash",self.raw)
        self.assertEqual(conflict["control"],"revision_previa")
        self.assertNotIn("extra",conflict)
        self.assertNotIn("extra",carry({"control":"sin_respuesta"},earlier,"changed",self.raw))
        self.assertEqual(carry({"control":"coincide"},earlier,"changed",self.latest),{"control":"coincide"})
        self.assertEqual(carry(self.probe(),conflict,"hash",self.raw)["extra"],earlier["extra"])

    def test_reintento(self):
        with TemporaryDirectory() as temp:
            path=Path(temp)
            (path/"bloques").mkdir()
            raw=json.dumps({"uno":self.raw,"dos":self.raw})
            m={**self.m, "calidad":{"constante":False,"ultimo":"2022-12-01","calendario_valido":True},
               "catalogo":"sspm","dataset":"grupo","bloque":"aa"}
            (path/"bloques/aa.json").write_text(raw)
            (path/"manifiesto.json").write_text(json.dumps({"id":"ed1","archivos":{"bloques/aa.json":{"sha256":sha(raw)}}}))
            (path/"catalogo.json").write_text(json.dumps([m,{**m,"id":"dos"}]))
            (path/"calidad.json").write_text('{"fecha":"2023-03-11"}')
            (path/"alias.json").write_text("{}")
            def batch(key):
                field={**self.field,"field":{**self.field["field"],"id":key}}
                doc={"params":{"ids":key,"identifiers":[{"id":key}]},"count":len(self.latest),
                     "meta":[{"frequency":"month","end_date":self.latest[-1][0]},field],"data":self.latest}
                text=json.dumps(doc)
                return {"fecha":"2023-03-11T15:30:00+00:00","f":"R/P1M","ids":[key],"texto":text,"sha256":sha(text)}
            first=build(path,{"masivo":"ed1","lotes":[{"ids":["dos"],"f":"R/P1M","error":"timeout"},batch("uno")]})
            self.assertEqual(first["resumen"]["sin_respuesta"],1)
            self.assertEqual(first["resumen"]["nuevos"],2)
            valid={"masivo":"ed1","lotes":[batch("dos")]}
            for invalid in [[],[batch("uno")],[batch("dos")]*2]:
                with self.assertRaises(ValueError):build(path,{"masivo":"ed1","lotes":invalid},first,pending=True)
            with self.assertRaises(ValueError):build(path,valid,{**first,"masivo":"ed2"},pending=True)
            postponed={"masivo":"ed1","lotes":[{"ids":["dos"],"f":"R/P1M","error":"interrumpido por disponibilidad"}]}
            next_try=build(path,postponed,first,pending=True)
            self.assertEqual(next_try["resumen"]["sin_respuesta"],1)
            self.assertEqual(next_try["resumen"]["omitidas"],0)
            no_time=build(path,{"masivo":"ed1","lotes":[batch("uno")]+postponed["lotes"]})
            self.assertEqual(no_time["resumen"]["omitidas"],1)
            self.assertEqual(no_time["resumen"]["sin_respuesta"],0)
            updated=build(path,valid,first,pending=True)
            self.assertEqual(updated["resumen"]["nuevos"],4)
            self.assertEqual(updated["resumen"]["sin_respuesta"],0)
            self.assertEqual(updated["lotes"][updated["series"]["uno"]["lote"]],first["lotes"][1])
            self.assertEqual(updated["series"]["dos"]["extra"],self.latest[36:38])
            stable=build(path,{"masivo":"ed1","lotes":[]},updated,pending=True)
            self.assertEqual(stable,updated)
            with self.assertRaises(ValueError):build(path,valid,first,pending=False)

    def test_plazo(self):
        jobs=[("R/P1M",[k]) for k in ("reciente","pendiente","nueva","anterior")]
        prior={"reciente":{"control":"coincide"},"pendiente":{"control":"sin_respuesta"},
               "anterior":{"control":"ampliable","sin_revalidar":True}}
        self.assertEqual(prioritize(jobs,prior),jobs[1:]+jobs[:1])
        prior["anterior"]["diferida"]=True
        self.assertEqual(prioritize(jobs,prior)[0],jobs[3])
        started=[]
        def once(batch):
            started.append(batch)
            return {"f":batch[0],"ids":batch[1],"texto":"ok"}
        rows=download(jobs,30,workers=1,request=once,clock=lambda: 40 if started else 0)
        self.assertEqual(started,jobs[:1])
        self.assertEqual([r["ids"] for r in rows],[b[1] for b in jobs])
        self.assertEqual([r.get("error") for r in rows],[None]+["interrumpido por disponibilidad"]*3)
        self.assertEqual(download([],5),[])
        with self.assertRaises(ValueError):download(jobs,0)

    def test_desagrupar(self):
        with TemporaryDirectory() as temp:
            path=Path(temp)
            (path/"manifiesto.json").write_text('{"id":"local"}')
            prior=path/"anterior.json"
            prior.write_text(json.dumps({"series":{k:{"control":"sin_respuesta"} for k in ("a","b","c")}}))
            jobs=[("R/P1M",["a","b"]),("R/P1M",["c"])]
            def replies(batch, seconds):
                return [dict(f=f,ids=ids,**({"texto":"real"} if len(ids)==1 else {"error":"identidad, calendario o paginación"})) for f,ids in batch]
            with patch("consultar_cobertura.batches",return_value=jobs), patch("consultar_cobertura.download",side_effect=replies):
                obtain(path,path/"salida.json",pending=prior,seconds=5)
            calls=json.loads((path/"salida.json").read_text())["lotes"]
            self.assertEqual(sorted(k for lot in calls for k in lot["ids"]),["a","b","c"])
            self.assertTrue(all("texto" in lot for lot in calls))

    def test_identidad(self):
        j={"params":{"ids":"uno","identifiers":[{"id":"uno"}]},"count":36,
           "meta":[{"frequency":"month","end_date":"2022-12-01"},self.field],"data":self.raw}
        def check():
            raw=json.dumps(j)
            return check_response({"texto":raw,"ids":["uno"],"sha256":sha(raw),"f":"R/P1M"})
        self.assertEqual(check(),j)
        j["count"]=35
        with self.assertRaises(ValueError):check()
        j["count"]=36
        j["meta"][0]["frequency"]="quarter"
        with self.assertRaises(ValueError):check()
        j["meta"][0]["frequency"]="month"; j["params"]["ids"]="dos"
        with self.assertRaises(ValueError):check()

if __name__=="__main__":
    unittest.main()
