"""Reconstruye las columnas exportadas y contrasta el MCO-HAC con statsmodels."""

import json
from pathlib import Path
import re
import sys

import numpy as np
import statsmodels.api as sm


def contraste(path):
    ajuste = json.loads(path.read_text(encoding="utf-8"))
    muestra = ajuste["muestra"]
    detalle = muestra["detalle"]
    fechas = ajuste["fechas"]
    columnas = []
    for serie in detalle["series"]:
        niveles = {d: v for d, v, _ in serie["procedencia"]}
        resultado = {}
        for fecha, ref in zip(detalle["fechas"], serie["referencias"], strict=True):
            if fecha not in fechas:
                continue
            valor = np.mean([niveles[d] for d in ref["periodos"]])
            if serie["transformacion"] == "vi":
                anterior = np.mean([niveles[d] for d in ref["periodos_referencia"]])
                valor = 100 * (valor / anterior - 1)
            else:
                assert serie["transformacion"] == "niv"
            resultado[fecha] = valor
        columnas.append([resultado[d] for d in fechas])
    y, *xs = np.array(columnas)
    np.testing.assert_allclose(np.column_stack(columnas), muestra["filas"], atol=1e-9, rtol=0)
    periodos = np.array(fechas, dtype="datetime64[M]").astype(int) // 3
    assert np.all(np.diff(periodos) == 1), "Usar un contraste HAC que mantenga los huecos del calendario."
    lag = int(re.search(r"(\d+) rezagos", ajuste["resultado"]["tipo"])[1])
    ref = sm.OLS(y, sm.add_constant(np.column_stack(xs))).fit(
        cov_type="HAC", cov_kwds={"maxlags": lag, "use_correction": True}, use_t=True
    )
    agregado = ajuste["resultado"]
    for campo, esperado in (("b", ref.params), ("se", ref.bse), ("V", ref.cov_params())):
        np.testing.assert_allclose(agregado[campo], esperado, atol=1e-9, rtol=1e-11 if campo == "V" else 0)
    return {"desde": fechas[0], "hasta": fechas[-1], "n": len(fechas), "rezagos": lag,
            "coeficientes": ref.params.tolist(), "errores_estandar": ref.bse.tolist()}


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    resultados = {k: contraste(folder / f"data003-{k}.json") for k in ("principal", "eph")}
    (folder / "data003-statsmodels.json").write_text(json.dumps(resultados, indent=2), encoding="utf-8")
    print(json.dumps(resultados))
