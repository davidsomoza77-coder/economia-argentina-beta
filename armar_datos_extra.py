import json
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from datos_extra import MON, FIS1, FIS2, PROV
from datajs import upsert
mon = [list(map(float, r.split(","))) for r in MON.strip().split("\n")]
f1 = [list(map(float, r.split(","))) for r in FIS1.strip().split("\n")]
f2 = [list(map(float, r.split(","))) for r in FIS2.strip().split("\n")]
assert len(mon) == len(f1) == len(f2) == 117
col = lambda m, j: "[" + ",".join(f"{r[j]:g}" for r in m) + "]"
S = [("m2p", "90.1_AMTMA_0_0_39", "M2 privado (millones de pesos)", "BCRA", mon, 0), ("depp", "90.1_DTPPRI_0_0_31", "Depósitos privados en pesos (millones de pesos)", "BCRA", mon, 1),
     ("depu", "90.1_DTDPRI_0_0_33", "Depósitos privados en dólares (millones de pesos al tipo de cambio de cada mes)", "BCRA", mon, 2), ("prestp", "91.1_DETALLE_PRPOT_0_0_25", "Préstamos al sector privado en pesos (millones de pesos)", "BCRA", mon, 3),
     ("circ", "90.1_BMCMP_0_0_44", "Circulante en poder del público (millones de pesos)", "BCRA", mon, 4),
     ("rprim", "452.3_RESULTADO_RIO_0_M_18_54", "Resultado primario del SPNF, base caja (millones de pesos)", "Secretaría de Hacienda", f1, 0), ("rfin", "452.3_RESULTADO_ERO_0_M_20_25", "Resultado financiero del SPNF, base caja (millones de pesos)", "Secretaría de Hacienda", f1, 1),
     ("iva", "452.2_IVA_NETO_RROS_0_T_19_67", "IVA neto de reintegros (millones de pesos)", "Secretaría de Hacienda", f1, 2), ("gan", "452.2_GANANCIASIAS_0_T_9_51", "Impuesto a las Ganancias (millones de pesos)", "Secretaría de Hacienda", f2, 0),
     ("dex", "452.2_DERECHOS_EION_0_T_20_42", "Derechos de exportación (millones de pesos)", "Secretaría de Hacienda", f2, 1), ("apor", "452.2_APORTES_COIAL_0_T_39_29", "Aportes y contribuciones a la seguridad social (millones de pesos)", "Secretaría de Hacienda", f2, 2)]
out = ",\n" + ",\n".join(f'  {k}: {{ id: "{i}", nombre: "{n}", fuente: "{fu}", start: "2017-01", f: "M", v: {col(m, j)} }}' for k, i, n, fu, m, j in S) + "\n"
upsert(out)
prov = {k: [float(x) for x in v.split()] for k, v in PROV.items()}
assert all(len(v) == 42 for v in prov.values()), {k: len(v) for k, v in prov.items()}
open(os.path.join(HERE, "prov.js"), "w", encoding="utf-8").write("// Asalariados registrados del sector privado por provincia (SIPA, desestacionalizado, miles, promedio trimestral). Fuente: Ministerio de Capital Humano vía datos.gob.ar.\nwindow.ECO_PROV=" + json.dumps({"q0": "2016T1", "v": prov}, ensure_ascii=False, separators=(",", ":")) + ";\n")
print("ok")
