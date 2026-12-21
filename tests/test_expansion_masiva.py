"""Regresiones focalizadas del descubrimiento y la incorporación por lotes."""

import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor import expansion_masiva, fuente_bcra
from motor.importacion_masiva import SCHEMA


class Expansion(unittest.TestCase):
    def test_bcra_catalogo_informa_restantes_y_serie_informa_total(self):
        def lista(offset):
            count = 5 - offset
            return {"status": 200, "metadata": {"resultset": {"count": count,
                    "offset": offset}}, "results": list(range(offset, min(5, offset + 2)))}

        def consulta(url):
            offset = int(url.rsplit("=", 1)[-1])
            return json.dumps(lista(offset)).encode(), {"sha256": "x"}

        pages = list(fuente_bcra.paginas(consulta, lambda n: f"?offset={n}",
                                        lambda raw, j: j["results"], cuenta_restantes=True))
        self.assertEqual([row for rows, _ in pages for row in rows], list(range(5)))

    def test_conservar_series_validas_ante_fallo_de_otro_recurso(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = root / "series.sqlite"
            with sqlite3.connect(database) as db:
                db.executescript(SCHEMA)
                db.executescript("""CREATE VIEW disponibilidad AS SELECT s.id,s.frecuencia,s.unidad,
                    count(o.valor) AS n,min(o.fecha) AS inicio,max(o.fecha) AS fin,'importada' AS estado
                    FROM serie s LEFT JOIN observacion o ON s.id=o.id GROUP BY s.id;""")
            item = (("indec-a", "INDEC", "indec", "precios", "cuadro.csv", "Precio A",
                     "Serie A", "Índice", "R/P1M"),
                    {"fuente": "indec", "familia": "Precios", "recurso": "cuadro.csv",
                     "naturaleza": "Índice"},
                    [["2024-01-01", 100], ["2024-02-01", 102]])
            with patch.object(expansion_masiva, "muestras", return_value=iter([item])):
                _, report = expansion_masiva.incorporar(database, root, root / "sin-previo",
                                                         {"otro-recurso": "HTTP 503"})
            self.assertEqual(report["conteos"]["series_nuevas"], 1)
            self.assertEqual(report["fallos_fuente"]["otro-recurso"], "HTTP 503")
            with sqlite3.connect(database) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM observacion").fetchone()[0], 2)


if __name__ == "__main__":
    unittest.main()
