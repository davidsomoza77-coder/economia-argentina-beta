import datetime as dt
import json
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools-beta"))
from continuidad import carry, check_response, contrast, sha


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
