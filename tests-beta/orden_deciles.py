"""Pruebas de orden y pesos de deciles sin depender de datos de producción."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"tools-beta"))
from deciles_eph import cargar_orden, cruces, ordenar, participaciones
import numpy as np
from fractions import Fraction


def referencia(x, w, orden):
    total = sum(int(z) for z in w)
    grupos = [0]*10
    previo = 0
    for j in orden:
        grupos[min(9, 10*previo//total)] += int(x[j])*int(w[j])
        previo += int(w[j])
    return [round(float(Fraction(100*z, sum(grupos))),4) for z in grupos]


def test():
    for p in cargar_orden()["orden"].values():
        for perm in p:
            assert sorted(perm) == list(range(len(perm)))
    rng = np.random.default_rng(42)
    for n in range(101, 201):
        x = rng.integers(0, 17, size=n)
        w = rng.integers(1, 50, size=n)
        indices = ordenar(x, w)
        assert list(indices) == sorted(range(n), key=lambda j:x[j])
        assert participaciones(x,w,indices) == referencia(x,w,indices)
        limites = cruces(x,w,indices)
        perm = [rng.permutation(b-a).tolist() for a,b in limites]
        custom = ordenar(x,w,perm)
        assert np.array_equal(x[custom],x[indices])
        assert sorted(custom) == list(range(n))
        assert participaciones(x,w,custom) == referencia(x,w,custom)
    x = np.ones(12)
    w = np.ones(12)
    for regla in [[], [[0]*12], [list(range(11))], [[True]+list(range(1,12))]]:
        try:
            ordenar(x, w, regla)
        except ValueError:
            pass
        else:
            raise AssertionError("Desempate inválido admitido")
    for peso in [0, -1, .5, float("inf"), float("nan")]:
        w[0]=peso
        try:
            ordenar(x,w)
        except ValueError:
            pass
        else:
            raise AssertionError("Ponderador inválido admitido")
    print("DECILES_EPH 100 muestras, 200 contrastes con acumulación entera y fracciones, 9 rechazos OK")


if __name__ == "__main__":
    test()
