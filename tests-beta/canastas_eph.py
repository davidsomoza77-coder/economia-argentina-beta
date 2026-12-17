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
if __name__=="__main__":unittest.main()
