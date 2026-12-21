"""Contraste del candidato PIB con la publicación del 16/12/2026."""
import math, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from actualizar_datos import leer_publicado
def value(s, year, quarter):
    start=int(s["start"][:4])*4+(int(s["start"][5:7])-1)//3
    return s["v"][year*4+quarter-1-start]
n,_=leer_publicado("pibn",str(ROOT/"data.js"))
r,_=leer_publicado("pibr",str(ROOT/"data.js"))
assert math.isclose(value(n,2026,3),1164386485,abs_tol=1,rel_tol=0)
assert math.isclose(value(r,2026,3),727541.1390599515,rel_tol=1e-8)
assert round(100*(value(r,2026,3)/value(r,2025,3)-1),1)==-1.3
assert r["start"] <= n["start"]
assert value(r, 2026, 3) == r["v"][-1] and value(n, 2026, 3) == n["v"][-1]
print("PIB oficial 2026T3: niveles nominal y real, revisión y tasa interanual contrastados")
