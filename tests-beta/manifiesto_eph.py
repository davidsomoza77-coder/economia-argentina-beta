"""Offline integrity and failure tests. The real INDEC reconstruction runs in replay_eph.py."""
import argparse
import hashlib
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"tools-beta"))
import promover_eph_candidato as candidate
from preparar_sitio import verificar
from replay_eph import index_through
from vigencia_eph import discover
from canastas_eph import IDS, SOURCE

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def write_manifest(base, hashes):
    ident = sha(json.dumps(hashes, sort_keys=True).encode())[:20]
    payload = json.dumps({"id":ident, "archivos":hashes})
    (base/candidate.MANIFEST).write_text("// Generado por reconstruir.py\nwindow.ECO_MANIF = "+payload+";\n")

def fixture_delta(motor, quarantine, dest, report, fetch):
    """Only replace the expensive raw-data aggregation, never the verification."""
    (dest/"microdatos").mkdir(parents=True)
    for name in candidate.AGGREGATES:
        shutil.copyfile(motor/name, dest/name)
    for name in ("eph", "hog"):
        (dest/f"microdatos/{name}_2026T3.js").write_text("[]")
    candidate.write_js(dest/"eph_series.js","EPH_SERIES",{"q":["2026T2","2026T3"]})
    candidate.write_js(dest/"eph_pobreza.js","EPH_POB",{"micro":["2026T2","2026T3"],"q":["2026T2","2026T3"]})

class Tests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.base, self.quarantine, self.dest = root/"motor", root/"quarantine", root/"candidate"
        self.args = self.base, self.quarantine, self.dest
        (self.base/"microdatos").mkdir(parents=True)
        self.quarantine.mkdir()
        for name in candidate.AGGREGATES | candidate.FIXED:
            (self.base/name).write_text("[]")
        for name in ("eph","hog"):
            (self.base/f"microdatos/{name}_2026T2.js").write_text("[]")
        candidate.write_js(self.base/"eph_series.js","EPH_SERIES",{"q":["2026T2"]})
        candidate.write_js(self.base/"eph_pobreza.js","EPH_POB",{"micro":["2026T2"],"q":["2026T2"]})
        self.hashes = {f.relative_to(self.base).as_posix():sha(f.read_bytes()) for f in self.base.rglob("*.js")}
        write_manifest(self.base, self.hashes)
        self.report = {
            "estado":"candidatos_pendientes_revision","ultimo_certificado":"2026T2","ultimo_oficial":"2026T3",
            "ultimo_contraste":{"trimestre":"2026T2","coincide":True},
            "nuevos":[{"trimestre":"2026T3","estado":"candidato_en_cuarentena","sha256_compacto":sha(b"[]")}]
        }
        (self.quarantine/"eph_2026T3.json").write_bytes(b"[]")
        self.baskets = self.quarantine/"canastas-oficiales.json"
        self.baskets.write_text(json.dumps({"fuente":SOURCE,"ids":IDS,"contraste":{"aprobado":True}}))
        self.pin = sha(self.baskets.read_bytes())
        self.environment = patch.dict(os.environ, EPH_CANASTAS_ARCHIVO=str(self.baskets), EPH_CANASTAS_SHA256=self.pin)
        self.environment.start()
        self.addCleanup(self.environment.stop)
        self.save()

    def save(self):
        (self.quarantine/"vigencia.json").write_text(json.dumps(self.report))

    def test_desempate_no_puede_cambiar_entre_calculo_e_integracion(self):
        self.stage()
        path = self.dest/"promocion.json"
        data = json.loads(path.read_text())
        data["desempate_ipcf"] = {}
        path.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError,"Evidencia"):
            candidate.verify_candidate(*self.args)

    def stage(self):
        with patch.object(candidate,"build",side_effect=fixture_delta):
            self.assertTrue(candidate.stage(*self.args))

    def test_hashes_match_site_verifier(self):
        old = verificar(self.base)
        self.stage()
        checked = candidate.verify_candidate(*self.args)
        self.assertEqual(old, verificar(self.base))
        self.assertNotEqual(old,checked["id"])
        for name in set(self.hashes)-candidate.AGGREGATES:
            self.assertEqual(checked["archivos"][name], self.hashes[name])
        for f in self.dest.rglob("*.js"):
            shutil.copyfile(f, self.base/f.relative_to(self.dest))
        self.assertEqual(checked["id"], verificar(self.base))
        self.assertEqual(checked, candidate.verified_base(self.base))

    def test_no_new_period(self):
        self.report.update(estado="vigente", ultimo_oficial="2026T2", nuevos=[])
        self.save()
        self.assertFalse(candidate.stage(*self.args))
        self.assertFalse(self.dest.exists())

    def test_missing_manifest(self):
        (self.base/candidate.MANIFEST).unlink()
        with self.assertRaises(ValueError): candidate.stage(*self.args)

    def test_invalid_identity(self):
        m = self.base/candidate.MANIFEST
        m.write_text(m.read_text().replace(verificar(self.base), "wrong"))
        with self.assertRaises(ValueError): candidate.verified_base(self.base)

    def test_duplicate_key_or_executable(self):
        p = self.base/candidate.MANIFEST
        for raw in ('window.ECO_MANIF={"a":1,"a":2};','run();window.ECO_MANIF={};','window.ECO_MANIF={};run();'):
            p.write_text(raw)
            with self.assertRaises(ValueError): candidate.read_js(p,"ECO_MANIF")

    def test_forged_inventory(self):
        for name in ("../outside.js","/tmp/other.js","microdatos/unknown.js"):
            write_manifest(self.base,{**self.hashes,name:sha(b"")})
            with self.assertRaises(ValueError): candidate.verified_base(self.base)

    def test_missing_pair_even_if_rehashed(self):
        key = "microdatos/hog_2026T2.js"
        (self.base/key).unlink()
        del self.hashes[key]
        write_manifest(self.base,self.hashes)
        with self.assertRaises(ValueError): candidate.verified_base(self.base)

    def test_altered_certified_data(self):
        (self.base/"prov.js").write_text("changed")
        with self.assertRaises(ValueError): candidate.stage(*self.args)

    def test_symlink(self):
        p = self.base/"prov.js"
        p.unlink()
        p.symlink_to(self.base/"data.js")
        with self.assertRaises(ValueError): candidate.verified_base(self.base)

    def test_reject_colliding_destinations(self):
        self.dest.mkdir()
        for dest in (self.dest,self.base/"staging"):
            with self.assertRaises(ValueError): candidate.stage(self.base,self.quarantine,dest)

    def test_partial_output_discarded(self):
        def fail(*args):
            fixture_delta(*args)
            raise RuntimeError("interrupted")
        with patch.object(candidate,"build",side_effect=fail), self.assertRaises(RuntimeError):
            candidate.stage(*self.args)
        self.assertFalse(self.dest.exists())
        self.assertEqual(set(self.base.parent.iterdir()), {self.base,self.quarantine})

    def test_report_change_during_build(self):
        def change(*args):
            fixture_delta(*args)
            self.report["fecha"]="changed"
            self.save()
        with patch.object(candidate,"build",side_effect=change), self.assertRaises(ValueError):
            candidate.stage(*self.args)
        self.assertFalse(self.dest.exists())

    def test_mismatched_quarantine(self):
        for field,val in (("trimestre","2026T4"),("estado","error"),("sha256_compacto","wrong")):
            item = self.report["nuevos"][0]
            old, item[field] = item[field], val
            self.save()
            with self.assertRaises(ValueError): candidate.stage(*self.args)
            item[field] = old

    def test_altered_candidate(self):
        self.stage()
        (self.dest/"eph_trans.js").write_bytes(b"altered")
        with self.assertRaises(ValueError): candidate.verify_candidate(*self.args)

    def test_tamper_after_stage(self):
        self.stage()
        (self.quarantine/"eph_2026T3.json").write_bytes(b"altered")
        with self.assertRaises(ValueError): candidate.verify_candidate(*self.args)

    def test_recheck_baskets_without_ci_environment(self):
        self.stage()
        self.assertEqual(json.loads((self.dest/"promocion.json").read_text())["sha256_canastas"], self.pin)
        with patch.dict(os.environ, EPH_CANASTAS_ARCHIVO="", EPH_CANASTAS_SHA256=""):
            candidate.verify_candidate(*self.args)
            self.baskets.write_bytes(b"changed")
            with self.assertRaises(ValueError): candidate.verify_candidate(*self.args)

    def test_missing_pin_or_tampered_baskets(self):
        for path,pin in (("",""),(str(self.baskets),""),("",self.pin),(str(self.baskets),"wrong")):
            with patch.dict(os.environ, EPH_CANASTAS_ARCHIVO=path, EPH_CANASTAS_SHA256=pin):
                with self.assertRaises(ValueError): candidate.stage(*self.args)
        self.baskets.write_bytes(b"changed")
        with self.assertRaises(ValueError): candidate.stage(*self.args)

    def test_reject_extra_or_missing_files(self):
        self.stage()
        extra = self.dest/"injected.js"
        extra.write_text("unexpected")
        with self.assertRaises(ValueError): candidate.verify_candidate(*self.args)
        extra.unlink()
        (self.dest/"microdatos/eph_2026T3.js").unlink()
        with self.assertRaises(ValueError): candidate.verify_candidate(*self.args)

    def test_replay_cutoff_does_not_change_detection(self):
        raw = "".join(f'<a href="/ftp/cuadros/menusuperior/eph/EPH_usu_{q}_Trim_2026_txt.zip"></a>' for q in (1,2,3)).encode()
        self.assertEqual(list(discover(index_through(raw,"2026T2").decode())),["2026T1","2026T2"])
        self.assertEqual(max(discover(raw.decode())),"2026T3")
        with self.assertRaises(ValueError): index_through(raw,"2026T4")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--motor",type=Path)
    args = parser.parse_args()
    if args.motor:
        m = candidate.verified_base(args.motor)
        if m["id"] != verificar(args.motor):
            raise ValueError("El publicador y el actualizador discrepan sobre la identidad de datos")
        print("EPH_BASE_VERIFICADA",m["id"],len(m["archivos"]),flush=True)
    unittest.main(argv=[sys.argv[0]])
