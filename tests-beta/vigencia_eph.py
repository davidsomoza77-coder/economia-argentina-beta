import sys,pathlib,tempfile,unittest
from unittest.mock import patch
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"tools-beta"))
import vigencia_eph as V
def link(name):return '<a href="/ftp/cuadros/menusuperior/eph/'+name+'">TXT</a>'
base=link("EPH_usu_2_Trim_2026_txt.zip")
new=link("EPH_usu_3_Trim_2026_txt.zip")
def fixture():
    n=12000
    rows={"ed":[30]*n,"rg":[[1,40,41,42,43,44][i%6] for i in range(n)],"ag":[[2,3,4,5,6,7,8,9,10,12,13,14,15,17,18,19,20,22,23,25,26,27,29,30,31,32,33,34,36,38,91,93][i%32] for i in range(n)],"sx":[1]*n,"es":[1]*n,"w":[2]*n,"wi":[3]*n}
    metrics={"n_total":15000,"n_compacto":n,"n_inc":n,"y_oc":100.,"y_med":90.}
    return rows,metrics
ref={"q":["2026T2"],"nat":[{"n":15000,"n_inc":12000,"y_oc":100.,"y_med":90.}]}
class Tests(unittest.TestCase):
    def test_links(self):
        h=base+new+link("EPH_usu_2doTrim_2016_txt.zip")+link("EPH_total_urbano_3_Trim_2026_txt.zip")+link("EPH_usu_4_Trim_2026_xls.zip")+'<a href="https://evil.test/ftp/cuadros/menusuperior/eph/EPH_usu_4_Trim_2026_txt.zip">TXT</a>'
        self.assertEqual(set(V.discover(h)),{"2016T2","2026T2","2026T3"})
        with self.assertRaises(ValueError):V.discover("<p>no links</p>")
    def test_rollover(self):
        self.assertEqual(V.nextq("2026T4"),"2027T1")
    def test_current_and_candidate(self):
        with tempfile.TemporaryDirectory() as d,patch.object(V,"convert",side_effect=lambda *a:fixture()):
            p=pathlib.Path(d)
            r=V.audit(base,ref,p,lambda u:b"zip")
            self.assertEqual(r["estado"],"vigente")
            r=V.audit(base+new,ref,p,lambda u:b"zip")
            self.assertEqual(r["estado"],"candidatos_pendientes_revision")
            self.assertTrue((p/"eph_2026T3.json").exists())
    def test_gap(self):
        with tempfile.TemporaryDirectory() as d,patch.object(V,"convert",side_effect=lambda *a:fixture()):
            r=V.audit(base+link("EPH_usu_4_Trim_2026_txt.zip"),ref,pathlib.Path(d),lambda u:b"zip")
            self.assertEqual(r["estado"],"revision_requerida")
            self.assertIn("salto",r["nuevos"][0]["error"])
    def test_revision(self):
        rows,m=fixture();m["y_oc"]=101.
        with tempfile.TemporaryDirectory() as d,patch.object(V,"convert",return_value=(rows,m)):
            self.assertEqual(V.audit(base,ref,pathlib.Path(d),lambda u:b"zip")["estado"],"revision_oficial_pendiente")
    def test_invalid_coverage(self):
        rows,m=fixture();rows["rg"]=[1]*m["n_compacto"]
        with self.assertRaises(ValueError):V.validate_new(rows,m)
if __name__=="__main__":unittest.main()
