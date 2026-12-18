"""Orden reproducible de los empates del IPCF.

El registro de orden sólo depende de la entrada, la definición del universo y
argsort. No lee participaciones, cuantiles ni agregados de referencia.
"""
import hashlib
import json
from pathlib import Path

ZIP_2026T2 = "2190e090829da9a967c346a64a28fea2a7db6be28a7e11a67b8ad905e4c5f715"
FIRMA = "e6c32ed838d552bc511052c2fe62556a282d422bc7046e49ddf8b47d2d2df9c0"


def firma():
    import numpy as np
    x = np.random.default_rng(123).integers(80, size=40000).astype(float)
    return hashlib.sha256(np.argsort(x).astype("<i8").tobytes()).hexdigest()


def universos(path):
    import pandas as pd
    cols = {"REGION", "IPCF", "PONDIH"}
    d = pd.read_csv(path, sep=";", dtype=str, encoding="latin1",
                    usecols=lambda c: c.strip().upper() in cols)
    d.columns = [c.strip().upper() for c in d.columns]
    if set(d.columns) != cols:
        raise ValueError("Faltan variables para los deciles")
    for c in cols:
        d[c] = pd.to_numeric(d[c].str.strip().str.replace(",", ".", regex=False), errors="coerce")
    for k, sub in [("total", d), *d.groupby("REGION")]:
        h = sub[(sub.PONDIH > 0) & (sub.IPCF >= 0)]
        if len(h) > 100:
            yield str(k), h.IPCF.values, h.PONDIH.values


def cruces(x, w, indices):
    """Límites dentro de un grupo empatado, definidos antes de desempatar."""
    import numpy as np
    xs = x[indices]
    if not (np.isfinite(xs).all() and np.isfinite(w).all() and (w > 0).all()
            and (w == np.floor(w)).all() and w.astype(float).sum() < 2**53):
        raise ValueError("Pesos o ingresos inválidos para ordenar deciles")
    acumulado = np.cumsum(w[indices]) / w.sum()
    grupos = set()
    for j in range(1, 10):
        i = np.searchsorted(acumulado * 10, j)
        a, b = np.searchsorted(xs, xs[i], side="left"), np.searchsorted(xs, xs[i], side="right")
        if b - a > 1:
            grupos.add((int(a), int(b)))
    return sorted(grupos)


def registro(path, zip_sha):
    """Posiciones locales dentro de cada empate, sin montos, pesos ni identificadores."""
    import numpy as np
    if zip_sha != ZIP_2026T2 or np.__version__ != "2.3.5" or firma() != FIRMA:
        raise ValueError("El archivo o el algoritmo no corresponden a la ordenación histórica")
    data = {}
    for k, x, w in universos(path):
        nativo = np.argsort(x)
        estable = np.argsort(x, kind="stable")
        assert np.array_equal(x[nativo], x[estable])
        data[k] = []
        for a, b in cruces(x, w, estable):
            rank = np.searchsorted(estable[a:b], nativo[a:b])
            if not np.array_equal(estable[a:b][rank], nativo[a:b]):
                raise ValueError("Permutación incompatible")
            data[k].append(rank.tolist())
    return {"zip_sha256": zip_sha, "firma": FIRMA, "orden": data}
