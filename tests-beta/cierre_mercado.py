"""Pruebas del control poscierre con el mismo formato que el actualizador."""
import datetime as dt
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools-beta"))
from cierre_mercado import actualizar, rueda_esperada, validar

FECHA = dt.date(2026,12,18)
HORA = dt.datetime(2026,12,18,21,5)
CAL = SimpleNamespace(habil=lambda d: d.weekday()<5 and d.day!=25,estado=lambda d:"oficial")


def caso():
    foto = {"estadoMercado":{"partes":{}}}
    historia = {"base":"2017-01-01"}
    ids = {}
    for k,count in (("acciones",10),("soberanos",6)):
        foto['estadoMercado']['partes'][k]={"rueda":str(FECHA),"codigo":0}
        foto[k]={"rueda":str(FECHA),"filas":[[str(i),100,84.35,-0.25] for i in range(count)]}
        ids[k]={str(i) for i in range(count+1)}
        historia[k]={str(i):{"d":[(FECHA-dt.date(2017,1,1)).days],"v":[100 if k=="acciones" else -0.25]} for i in range(count)}
    return foto,historia,ids


class Caso(unittest.TestCase):
    def test_calendario(self):
        for d,correcto in [("2026-12-18T17:29",17),("2026-12-18T17:30",18),
                           ("2026-12-20T00:40",18),("2026-12-25T21:05",24)]:
            self.assertEqual(rueda_esperada(dt.datetime.fromisoformat(d),CAL,dt.time(17,30)).day,correcto)

    def test_aislar(self):
        foto,historia,ids=caso()
        r=validar(foto,historia,{},FECHA,ids)
        self.assertEqual(r['soberanos']['excluidos'],['6'])
        for k in ('acciones','soberanos'):
            for cambio in ('rueda','precio','pocos','duplicada','vieja','parte','futuro'):
                f,h,_=caso()
                if cambio=='rueda': f[k]['rueda']='2026-12-17'
                if cambio=='precio': h[k]['0']['v'][0]=999
                if cambio=='pocos': f[k]['filas'].pop()
                if cambio=='duplicada': f[k]['filas'].append(f[k]['filas'][0])
                if cambio=='vieja': h[k]['0']['d'][0]-=1
                if cambio=='parte': f['estadoMercado']['partes'][k]['codigo']=1
                if cambio=='futuro': h[k]['0']['d'][0]+=1
                with self.subTest(k=k,cambio=cambio),self.assertRaises(ValueError):
                    validar(f,h,{},FECHA,ids)
            with self.assertRaises(ValueError):
                validar(foto,historia,{k:{"rueda":"2026-12-21"}},FECHA,ids)

    def test_reintentar(self):
        def leer(p):
            return json.loads(Path(p).read_text())
        for recuperar in (True,False):
            with TemporaryDirectory() as tmp:
                m,s,dest=[Path(tmp)/p for p in ['mercado.js','cotizaciones.js','control.json']]
                m.write_text('{}')
                s.write_text('{}')
                foto,historia,ids=caso()
                calls=[]
                def simular(argv):
                    am=Path(argv[1])
                    ac=Path(argv[3])
                    self.assertEqual((leer(am),leer(ac)), ({},{}))
                    calls.append(True)
                    am.write_text(json.dumps(foto))
                    ac.write_text(json.dumps(historia))
                    return 0 if recuperar and len(calls)>1 else 1
                am=SimpleNamespace(ARCH=m,Calendario=lambda:CAL,leer_actual=leer,HORA_POSCIERRE=dt.time(17,30))
                cliente=SimpleNamespace(AM=am,COT=s,PANEL=ids['acciones'],cargar_flujos=lambda:{"bonos":ids['soberanos']},main=simular,leer_cot=leer)
                args=(cliente,dest,(1,),lambda _:None,lambda:HORA)
                if recuperar:
                    actualizar(*args)
                    self.assertEqual((leer(m),leer(s)),(foto,historia))
                else:
                    with self.assertRaises(RuntimeError): actualizar(*args)
                    self.assertEqual((leer(m),leer(s)),({},{}))
                self.assertEqual(len(leer(dest)['intentos']),2)

if __name__=="__main__":
    unittest.main()
