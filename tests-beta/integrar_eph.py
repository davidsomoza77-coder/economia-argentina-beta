"""Integración local sin red. Usar el último corte real como delta conocido."""
import argparse
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"tools-beta"))
import promover_eph_candidato as candidate
from integrar_eph import compact_hashes, integrate, micro, validate_history
from manifiesto_eph import sha
from recuperar_eph import FIELDS
from replay_eph import previous_quarter
from preparar_sitio import verificar


class Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        root = Path(tmp.name)
        cls.base, cls.qdir, cls.delta, cls.out = [root/k for k in ("base","quarantine","delta","out")]
        cls.qdir.mkdir()
        cls.delta.mkdir()
        (cls.delta/"microdatos").mkdir()
        tables = [candidate.read_js(motor/f"eph_{file}.js", "EPH_"+var) for file,var in
                  [("series","SERIES"),("aglo","AGLO"),("trans","TRANS"),("desoc","DESOC"),("pobreza","POB")]]
        ref, cls.original = previous_quarter(motor, cls.base, *tables)
        series = tables[0]
        cls.q = q = series["q"][-1]
        nat = series["nat"][-1]
        people = micro(motor, q, "eph")
        compact = json.dumps({k:people[k] for k in [*FIELDS,"h"]}).encode()
        (cls.qdir/f"eph_{q}.json").write_bytes(compact)
        last = ref["q"][-1]
        cls.report = {"estado":"candidatos_pendientes_revision", "ultimo_certificado":last, "ultimo_oficial":q,
                      "ultimo_contraste":{"trimestre":last,"coincide":True},
                      "nuevos":[{"trimestre":q,"estado":"candidato_en_cuarentena","sha256_compacto":sha(compact),
                                  "n_total":nat["n"],"n_inc":nat["n_inc"],"n_compacto":len(people["w"]),
                                  "y_oc":nat["y_oc"],"y_med":nat["y_med"]}]}
        vigencia = json.dumps(cls.report).encode()
        (cls.qdir/"vigencia.json").write_bytes(vigencia)
        for name in candidate.AGGREGATES | candidate.micro_files([q]) | {candidate.MANIFEST}:
            shutil.copyfile(motor/name, cls.delta/name)
        cls.initial = verificar(cls.base)
        # Bind the offline fixture to its certified household file. The live workflow
        # supplies the independently downloaded monthly basket snapshot instead.
        source = (motor/f"microdatos/hog_{q}.js").read_bytes()
        (cls.qdir/"canastas-oficiales.json").write_bytes(source)
        proof = {"base":last,"manifiesto_base":cls.initial,"nuevos":[q],"estado":"candidato_agregado_no_publicado",
                 "desempate_ipcf":candidate.reglas_deciles(cls.report),
                 "sha256_vigencia":sha(vigencia),"sha256_canastas":sha(source),"manifiesto_candidato":cls.original["id"]}
        (cls.delta/"promocion.json").write_text(json.dumps(proof))
        cls.args = cls.base, cls.qdir, cls.delta, cls.out

    def tearDown(self):
        self.assertEqual(verificar(self.base), self.initial)
        self.assertFalse(self.out.exists())

    def test_separate_copy(self):
        proof = integrate(*self.args)
        self.assertEqual(verificar(self.out), self.original["id"])
        self.assertEqual(proof, json.loads((self.out/"integracion_eph.json").read_text()))
        self.assertGreater(proof["altas"][self.q]["personas"],0)
        self.assertNotEqual(self.out/"data.js",self.base/"data.js")
        self.assertFalse((self.out/"data.js").samefile(self.base/"data.js"))
        shutil.rmtree(self.out)

    def test_changed_base(self):
        file = self.base/"data.js"
        raw = file.read_bytes()
        try:
            file.write_bytes(raw + b" ")
            with self.assertRaisesRegex(ValueError, "divergente"):
                integrate(*self.args)
        finally:
            file.write_bytes(raw)

    def test_foreign_files(self):
        for file in (self.base/"microdatos/otro.txt", self.delta/"extra.js"):
            file.write_text("unexpected")
            try:
                with self.assertRaisesRegex(ValueError,"ajenos"):
                    integrate(*self.args)
            finally:
                file.unlink()

    def test_existing_or_nested_destination(self):
        for folder in (self.base, self.base/"nuevo", self.qdir/"nuevo", self.delta/"nuevo"):
            with self.assertRaisesRegex(ValueError,"destino"):
                integrate(*self.args[:3],folder)

    def test_foreign_compact(self):
        q = self.report["ultimo_certificado"]
        path = self.base/f"microdatos/eph_{q}.json"
        old = path.read_bytes() if path.exists() else None
        try:
            path.write_bytes(b"{}")
            with self.assertRaisesRegex(ValueError, "Compacto divergente"):
                compact_hashes(self.base,candidate.verified_base(self.base))
        finally:
            if old is None:
                path.unlink()
            else:
                path.write_bytes(old)

    def test_rollback(self):
        with patch("integrar_eph.validate_history", side_effect=ValueError("fallo simulado")):
            with self.assertRaisesRegex(ValueError, "fallo simulado"):
                integrate(*self.args)

    def test_modified_history(self):
        p = self.delta/"eph_series.js"
        raw = p.read_bytes()
        try:
            s = candidate.read_js(p,"EPH_SERIES")
            s["nat"][0]["n"] += 1
            candidate.write_js(p,"EPH_SERIES",s)
            with self.assertRaisesRegex(ValueError,"históricas"):
                validate_history(self.base, self.delta, self.qdir, self.report)
        finally:
            p.write_bytes(raw)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--motor", type=Path, required=True)
    motor = parser.parse_args().motor
    unittest.main(argv=[sys.argv[0]])
