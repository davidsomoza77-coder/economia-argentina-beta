"""Verificación HTTP sin publicar ni consultar la red."""
import hashlib
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools-beta"))
from verificar_despliegue import REQUIRED, verify


class TestPages(unittest.TestCase):
    def setUp(self):
        self.report = {"datos": "fixture", "catalogo":"prueba",
                       "sha256": {k: hashlib.sha256(k.encode()).hexdigest() for k in REQUIRED}}

    def test_no_entry(self):
        del self.report["sha256"]["data.js"]
        with self.assertRaisesRegex(ValueError, "data.js"):
            verify(self.report, lambda k,_:k.encode(), ())

    def test_mixed(self):
        def mixed(k, _):
            return b"antiguo" if k == "motor_nativo.js" else k.encode()
        with self.assertRaisesRegex(ValueError, "motor_nativo.js"):
            verify(self.report, mixed, (0,))

    def test_unavailable(self):
        def down(k, _):
            if k.endswith(".json"):
                raise TimeoutError("sin respuesta")
            return k.encode()
        with self.assertRaisesRegex(ValueError, "manifiesto.json"):
            verify(self.report, down, ())

    def test_propagation(self):
        counts = {k:0 for k in REQUIRED}
        def ready(k, _):
            counts[k] += 1
            return b"cache" if counts[k] == 1 and k=="index.html" else k.encode()
        result = verify(self.report, ready, (0,))
        self.assertEqual(result["intento"], 2)
        self.assertEqual(result["verificados"], len(REQUIRED))
        self.assertEqual(set(counts.values()), {2})


if __name__ == "__main__":
    unittest.main()
