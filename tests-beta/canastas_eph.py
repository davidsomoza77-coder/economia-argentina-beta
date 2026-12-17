import pathlib,sys,unittest,copy
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"tools-beta"))
from canastas_eph import quarterly,REGIONS
class Tests(unittest.TestCase):
 def fixture(self):
  return {"fuente":"fixture sintética","series":{k:{str(r):{"2026-07":v,"2026-08":v+3,"2026-09":v+6} for r in REGIONS} for k,v in (("CBA",100),("CBT",200))}}
 def test_mean(self): self.assertEqual(quarterly(self.fixture(),["2026T3"])["CBA"][1]["2026T3"],103)
 def test_missing(self):
  p=self.fixture();del p["series"]["CBT"]["44"]["2026-08"]
  with self.assertRaises(ValueError):quarterly(p,["2026T3"])
 def test_bad_region(self):
  p=self.fixture();del p["series"]["CBA"]["40"]
  with self.assertRaises(ValueError):quarterly(p,["2026T3"])
 def test_inversion(self):
  p=self.fixture();p["series"]["CBT"]["1"]={k:1 for k in p["series"]["CBT"]["1"]}
  with self.assertRaises(ValueError):quarterly(p,["2026T3"])
 def test_nan(self):
  p=self.fixture();p["series"]["CBA"]["1"]["2026-07"]=float("nan")
  with self.assertRaises(ValueError):quarterly(p,["2026T3"])
 def test_inversion_en_un_mes(self):
  p=self.fixture();p["series"]["CBT"]["40"]["2026-08"]=80
  with self.assertRaisesRegex(ValueError,"mensual"): quarterly(p,["2026T3"])
 def test_invalid_quarter(self):
  for qs in (["2026T3","2026T3"],["abcdT3"],[],["2026T5"],[None]):
   with self.assertRaises(ValueError): quarterly(self.fixture(),qs)
 def test_api(self):
  from canastas_eph import parse_response
  def response(rows): return {"data":rows,"meta":[{},{"field":{"id":"serie"}}]}
  r=response([["2026-07-01",100]])
  self.assertEqual(parse_response(r,"serie"),{"2026-07":100})
  for x in ([],[["2026-13-01",1]],[["2026-07-11",1]],[["2026-07-01",True]],r["data"]*2):
   with self.assertRaises(ValueError): parse_response(response(x),"serie")
  with self.assertRaises(ValueError): parse_response(r,"otra")
  with self.assertRaises(ValueError): parse_response({**r,"count":1001},"serie")
 def test_precision(self):
  from canastas_eph import compare
  values=quarterly(self.fixture(),["2026T3"])
  for k,tol in (("CBA",0.005),("CBT",0.5)):
   history=copy.deepcopy(values)
   history[k][1]["2026T3"]+=tol
   self.assertTrue(compare(values,history)["aprobado"])
   history[k][1]["2026T3"]+=0.001
   self.assertEqual(len(compare(values,history)["diferencias"]),1)
 def test_snapshot(self):
  from canastas_eph import fetch_official, IDS, SOURCE
  import hashlib, tempfile, os, json
  from unittest.mock import patch
  with tempfile.TemporaryDirectory() as tmp:
   path=pathlib.Path(tmp)/"snapshot.json"
   report={**self.fixture(),"ids":IDS,"fuente":SOURCE,"contraste":{"aprobado":True}}
   path.write_text(json.dumps(report))
   env={"EPH_CANASTAS_ARCHIVO":str(path),"EPH_CANASTAS_SHA256":hashlib.sha256(path.read_bytes()).hexdigest()}
   with patch.dict(os.environ,env):
    self.assertEqual(fetch_official(),report)
    path.write_bytes(path.read_bytes()+b" ")
    with self.assertRaisesRegex(ValueError,"cambió"): fetch_official()
   report["contraste"]["aprobado"]=False
   path.write_text(json.dumps(report))
   env["EPH_CANASTAS_SHA256"]=hashlib.sha256(path.read_bytes()).hexdigest()
   with patch.dict(os.environ,env), self.assertRaisesRegex(ValueError,"sin contraste"): fetch_official()
if __name__=="__main__":unittest.main()
