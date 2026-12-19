"""Pruebas de identidad, vigencia y faltantes del cruce de tres canales."""
import json
import gzip
import io
import csv
import sys
from pathlib import Path
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools-beta"))
from contraste_csv import SEED, tabla, columna, distribucion, comparar, evaluar, vigente, BASE


class Contraste(unittest.TestCase):
    def test_fuentes(self):
        self.assertEqual(distribucion(BASE+"75/distribution/75.3/download/exportaciones-mensual.csv"),"75.3")
        for url in ("http://example.com/a.csv",BASE+"75/distribution/71.1/download/x.csv",
                    BASE+"75/distribution/75.3/download/../x.csv",BASE+"75/distribution/75.3/download/x.csv?y"):
            with self.assertRaises(ValueError):distribucion(url)
        for data in ("x,y\n2020-01-01,1","indice_tiempo,x,x\n2020-01-01,0,0","indice_tiempo,x\n2020-01-01,0\n2020-01-01,1"):
            with self.assertRaises(ValueError):tabla(data.encode())

    def test_faltantes(self):
        for v,result in [(0,"archivo"),(1,"api"),(None,"sin_valor"),(3,"otro")]:
            self.assertEqual(evaluar(0,1,{"t":v},"t"),result)
        self.assertEqual(evaluar(None,1,{},"t"),"sin_fecha")
        self.assertEqual(evaluar(None,1,{"t":0},"t"),"otro")
        self.assertEqual(evaluar(1,1.0000015,{"t":1.0000008},"t"),"ambos")

    def test_historia(self):
        a,b="2020-01-01","2021-01-01"
        m={"titulo":"m","frecuencia":"R/P1Y","inicio":a,"fin":b,"id":"demo"}
        r=columna(tabla(b"indice_tiempo,m\n2020-01-01,0\n2021-01-01,56"),m)
        self.assertEqual(comparar(m,{},r,None,r,None)["comunes"],2)
        for x in ({a:0},{a:1,b:56}):
            with self.assertRaises(ValueError):comparar(m,{},r,None,x,None)
        result=comparar(m,{"diferencias":2,"ejemplo":[a,0,None]},r,{a:None,b:10},{a:0,b:10},csv.writer(io.StringIO()))
        self.assertEqual(result["resultado"],"mixto")
        for x in (b"2020-02-01,1",b"2020-01-01,NaN"):
            with self.assertRaises(ValueError):columna(tabla(b"indice_tiempo,m\n"+x),m)

    def test_vigencia(self):
        report=json.loads(gzip.decompress(SEED.read_bytes()))
        self.assertEqual(len(report["series"]),990)
        self.assertEqual(sum(r.get("comunes",0) for r in report["series"].values()),676)
        self.assertEqual(sum(sum(r.get("conteos",{}).values()) for r in report["series"].values()),37788)
        self.assertFalse(vigente(report,{"masivo":"otro"})["series"])
        key=next(k for k,v in report["series"].items() if v["resultado"]=="api")
        proof={"masivo":report["masivo"],"series":{key:{"control":"revision","lote":0}},"lotes":[{"sha256":"distinta"}]}
        self.assertFalse(vigente(report,proof)["series"])

if __name__=="__main__":
    unittest.main()
