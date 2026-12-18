"""Paquete mínimo sintético. La publicación construye y verifica otro con datos reales."""
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools-beta"))
import verificar_paquete as auditor
from preparar_sitio import construir, digest, leer_js
from preparar_eph_historica import preparar
from promover_eph_candidato import FIXED, AGGREGATES, write_js


def put(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf8")
    return {"bytes": path.stat().st_size, "sha256": digest(path)}


class Package(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        web, motor, site = self.web, self.motor, self.site = root/"web", root/"motor", root/"sitio"
        q = ["2025T4", "2026T1"]
        for name in FIXED | AGGREGATES | {"manifiesto_datos.js"}:
            put(web/name, "[]")
            put(motor/name, "[]")
        for prefix in ("eph", "hog"):
            put(motor/"microdatos"/(prefix+"_"+q[-1]+".js"), "[]")
        put(motor/"microdatos/eph_2026T1.json", "{}")
        put(motor/"nativas/embi.js", "[]")
        put(web/"vendor/LICENSE-Chartjs.md", "Texto")
        put(motor/"releases/ACTUAL", "20260401")
        write_js(motor/"eph_series.js", "EPH_SERIES", {"q":q,"nat":[{},{}]})
        write_js(motor/"eph_pobreza.js", "EPH_POB", {"q":q,"micro":q[1:]})
        files = {f.relative_to(motor).as_posix():digest(f) for f in motor.rglob("*.js")
                 if f.name != "manifiesto_datos.js" and f.parent.name != "nativas"}
        ident = hashlib.sha256(json.dumps(files,sort_keys=True).encode()).hexdigest()[:20]
        write_js(motor/"manifiesto_datos.js", "ECO_MANIF", {"id":ident, "archivos":files})
        for f,name in (("catalogo.js","ECO_CAT"),("datos_meta.js","ECO_META")):
            write_js(motor/f,name,{"release":"20260401","series":{"ipc":{}}})
        for f,name in (("laboratorio_series.js","ECO_LAB"),("cointegracion_resultados.js","ECO_COINT")):
            write_js(motor/f,name,{"version":"1","version_motor":"1","clasificacion":"prueba","datos":ident})
        mass = motor/"series-masivas"
        block = hashlib.sha256(b"id").hexdigest()[:2]
        payload = {"catalogo.json":[{"id":"id","bloque":block}], "alias.json":{},
                   "calidad.json":{"auditadas":1,"vigencia":{"reciente":1},"fecha":"2026-01-01"},
                   f"bloques/{block}.json":{"id":[["2025-01-01",200]]}}
        m = {"archivos":{f:put(mass/f,json.dumps(obj)) for f,obj in payload.items()},"fuentes":{}}
        bulk = hashlib.sha256(json.dumps(m, sort_keys=True, separators=(",",":")).encode()).hexdigest()
        put(mass/"manifiesto.json",json.dumps({**m,"series":1,"id":bulk,"version":2,"estado":"prueba"}))
        arm = {"version":1,"original":ident,"masivo":bulk,"conteos":{}}
        report = json.dumps({**arm,"detalle":[],"canonicas":{},"universo_masivo":1,"alias_registrados":0})
        metadata = {"bytes": len(report.encode()),"sha256":hashlib.sha256(report.encode()).hexdigest()}
        write_js(web/"estado_publico.js","ECO_ESTADO",{"version":1,"eph":{"bases":q[1:]},
                 "armonizacion":{**arm, **metadata,"alias":0,"pilotos":0}})
        put(web/"index.html",'<script src="data.js"></script><script src="manifiesto_datos.js"></script>'
             '<script src="estado_publico.js"></script>')
        construir(web, motor, site, "prueba")
        # Igual que armonizar.cjs, completar el estado al cierre de la construcción.
        state=leer_js(site/"estado_publico.js","ECO_ESTADO")
        self.assertEqual(state["eph"]["trimestres"],q)
        self.assertTrue(all(m["misma_base"] for m in state["modelos"].values()))
        old=digest(site/"estado_publico.js")
        state["armonizacion"]={**arm,**metadata,"alias":0,"pilotos":0}
        write_js(site/"estado_publico.js","ECO_ESTADO",state)
        put(site/"index.html",(site/"index.html").read_text().replace(old[:16],digest(site/"estado_publico.js")[:16]))
        put(site/"armonizacion.json",report)
        approval = web/"tools-beta/eph_historica_aprobada.json"
        data = '{"x":[1,2]}'
        sha = hashlib.sha256(data.encode()).hexdigest()
        put(root/"cache"/(sha+".json"),data)
        put(approval,json.dumps({"version":1,"auditoria":1,"archivos":{q[0]:{
            "url":"https://www.indec.gob.ar/ftp/cuadros/menusuperior/eph/test.zip",
            "n":2,"sha256_compacto":sha,"sha256_zip":"e"*64}}}))
        preparar(approval, root/"cache",site/"eph-historica")

    def verify(self):
        return auditor.verify(self.site,self.motor,self.web)

    def test_mixed_release(self):
        write_js(self.motor/"datos_meta.js","ECO_META",{"release":"20260101","series":{}})
        with self.assertRaisesRegex(ValueError,"otra actualización"):
            construir(self.web,self.motor,self.site.parent/"mezcla","prueba")

    def test_evidence(self):
        evidence = self.verify()
        self.assertEqual(evidence["eph"]["trimestres"],2)
        self.assertEqual(evidence["sha256"]["index.html"],digest(self.site/"index.html"))
        self.assertEqual(evidence["archivos"],len(evidence["sha256"]))
        auditor.save(evidence,self.site.parent/"privado/paquete.json",self.site)
        with self.assertRaisesRegex(ValueError,"fuera"):
            auditor.save(evidence,self.site/"paquete.json",self.site)

    def test_extra(self):
        for path in ("datos.env","login.js","crudos/original.csv","vendor/extra.txt","microdatos/eph_2026T2.json"):
            with self.subTest(path=path):
                f = self.site/path
                put(f,"adjunto")
                with self.assertRaises(ValueError):
                    self.verify()
                f.unlink()
                if path.startswith("crudos/"):
                    f.parent.rmdir()
        (self.site/"enlace").symlink_to(self.motor)
        with self.assertRaisesRegex(ValueError,"Enlace"):
            self.verify()

    def test_corruption(self):
        for name in ("microdatos/hog_2026T1.js","microdatos/eph_2026T1.json",
                     "eph-historica/eph_2025T4.json","series-masivas/catalogo.json",
                     "series-masivas/manifiesto.json","nativas/embi.js","armonizacion.json",
                     "estado_publico.js","datos.env.js"):
            with self.subTest(name=name):
                f = self.site/name
                previous = f.read_bytes() if f.exists() else None
                f.write_bytes((previous or b"")+b" ")
                with self.assertRaises(ValueError):
                    self.verify()
                if previous:
                    f.write_bytes(previous)
                else:
                    f.unlink()

    def test_cross_versions(self):
        for name, old, new in (("estado_publico.js","20260401","20260501"),
                               ("eph-historica/manifiesto.json","2025T4","2025T3"),
                               ("estado_publico.js","2026T1","2026T2")):
            with self.subTest(name=name):
                f = self.site/name
                original = f.read_text()
                put(f, original.replace(old, new))
                with self.assertRaisesRegex(ValueError,"Versión de datos|histórico|Calendario"):
                    self.verify()
                put(f, original)

    def test_script_integrity(self):
        f = self.site/"index.html"
        original = f.read_text()
        for text in (original.replace("?v=", "?v=0"), original+original,
                     original.replace("data.js", "https://externo.invalid/data.js"),
                     original+'<script>0</script>', original.replace("data.js?v="+digest(self.site/"data.js")[:16],
                                                                    "data.js?v="+"e"*16)):
            put(f, text)
            with self.assertRaises(ValueError):
                self.verify()


if __name__ == "__main__":
    unittest.main()
