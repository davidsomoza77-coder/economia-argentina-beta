"""Compatibilidad del motor con las versiones de statsmodels admitidas (revisión 09, punto 89).

statsmodels 0.15 agregó el argumento result_object a acf; 0.14 no lo acepta. Este módulo centraliza la llamada para que una
instalación admitida dé el mismo resultado y no se degrade en silencio: si la API cambia de una forma que no se reconoce, la
llamada falla con un error explícito en lugar de tomarse como "sin estacionalidad".
"""
import inspect

import numpy as np
import statsmodels
from statsmodels.tsa import stattools as _st

SOPORTADAS = ("0.14", "0.15")  # versiones probadas (matriz de compatibilidad en tests/test_motor.py y en la integración continua)
_ACF = inspect.signature(_st.acf).parameters


def version_soportada():
    v = statsmodels.__version__
    return any(v.startswith(x + ".") or v == x for x in SOPORTADAS), v


def acf(x, nlags, alpha=None):
    """ACF con fft=False. Devuelve el arreglo, o (arreglo, intervalos) si se pide alpha, en cualquier versión admitida."""
    kw = {"nlags": int(nlags), "fft": False}
    if alpha is not None:
        kw["alpha"] = alpha
    if "result_object" in _ACF:
        kw["result_object"] = False
    r = _st.acf(np.asarray(x, dtype=float), **kw)
    if alpha is None and not isinstance(r, np.ndarray):
        raise TypeError(f"statsmodels {statsmodels.__version__}: acf devolvió {type(r).__name__}; se esperaba un arreglo")
    return r


def pacf(x, nlags):
    return _st.pacf(np.asarray(x, dtype=float), nlags=int(nlags), method="ywm")
