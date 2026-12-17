"""Genera datos de prueba y valores de referencia con statsmodels y linearmodels (tests/golden.json).
Uso: python tests/make_golden.py   (requiere numpy, pandas, statsmodels y linearmodels)"""
import json, os
import numpy as np, pandas as pd
import statsmodels.api as sm
from statsmodels.tsa.stattools import adfuller, kpss
from statsmodels.tsa.api import VAR
from linearmodels.panel import PanelOLS

rng = np.random.default_rng(12345)
G = {}
# MCO: clásico, HC1, clusterizado y HAC
n = 400; X = np.column_stack([np.ones(n), rng.normal(size=n), rng.normal(size=n) * 3 + 1]); g = rng.integers(0, 25, size=n)
e = rng.normal(size=n) * (1 + np.abs(X[:, 1])) + rng.normal(size=25)[g]
y = X @ np.array([1.0, 0.5, -0.25]) + e
m = sm.OLS(y, X)
G["ols"] = {"y": y.tolist(), "X": X.tolist(), "g": g.tolist(),
            "b": m.fit().params.tolist(), "se_cl": m.fit().bse.tolist(), "se_hc1": m.fit(cov_type="HC1").bse.tolist(),
            "se_cluster": m.fit(cov_type="cluster", cov_kwds={"groups": g}).bse.tolist(),
            "se_hac3": m.fit(cov_type="HAC", cov_kwds={"maxlags": 3, "use_correction": True}).bse.tolist()}
# Diseño mal condicionado: polinomio de grado 6 en x en [100, 101]
x = np.linspace(100, 101, 60); Xp = np.column_stack([(x - 100.5) ** j * 10 ** j for j in range(7)]); yp = np.sin(x) + rng.normal(size=60) * 0.01
G["illcond"] = {"y": yp.tolist(), "X": Xp.tolist(), "b": np.linalg.lstsq(Xp, yp, rcond=None)[0].tolist(), "cond": float(np.linalg.cond(Xp))}
# Logit y probit con errores robustos (HC1)
n = 800; Xb = np.column_stack([np.ones(n), rng.normal(size=n), rng.integers(0, 2, size=n)]); z = Xb @ np.array([-0.3, 0.8, 0.5])
yb = (rng.uniform(size=n) < 1 / (1 + np.exp(-z))).astype(float)
lg = sm.Logit(yb, Xb).fit(disp=0, cov_type="HC1"); pb = sm.Probit(yb, Xb).fit(disp=0, cov_type="HC1")
G["binary"] = {"y": yb.tolist(), "X": Xb.tolist(), "logit_b": lg.params.tolist(), "logit_se": lg.bse.tolist(), "probit_b": pb.params.tolist(), "probit_se": pb.bse.tolist()}
# Raíz unitaria
w = np.cumsum(rng.normal(size=200)); s = np.zeros(200)
for t in range(1, 200): s[t] = 0.5 * s[t - 1] + rng.normal()
G["ur"] = {"walk": w.tolist(), "stat": s.tolist(), "adf_walk": float(adfuller(w, maxlag=2, autolag=None, regression="c")[0]), "adf_stat": float(adfuller(s, maxlag=2, autolag=None, regression="c")[0]),
           "kpss_walk": float(kpss(w, regression="c", nlags=int(4 * (200 / 100) ** 0.25))[0]), "kpss_stat": float(kpss(s, regression="c", nlags=int(4 * (200 / 100) ** 0.25))[0])}
# VAR(2) estable
T = 300; Y = np.zeros((T, 2)); A1 = np.array([[0.5, 0.1], [0.2, 0.3]]); A2 = np.array([[-0.2, 0.0], [0.1, 0.1]])
for t in range(2, T): Y[t] = A1 @ Y[t - 1] + A2 @ Y[t - 2] + rng.normal(size=2)
v = VAR(Y).fit(2, trend="c")
G["var"] = {"Y": Y.tolist(), "coefs": v.params.T.tolist(), "rho": float(np.max(np.abs(np.linalg.eigvals(np.block([[v.coefs[0], v.coefs[1]], [np.eye(2), np.zeros((2, 2))]]))))), "stable": bool(v.is_stable())}
# Panel con efectos fijos de unidad
U, Tt = 30, 12; rows = []
a = rng.normal(size=U)
for u in range(U):
    for t in range(Tt):
        x1 = rng.normal() + a[u]; x2 = rng.normal()
        rows.append({"u": u, "s": t, "x": [x1, x2], "y": 1 + 0.7 * x1 - 0.4 * x2 + 2 * a[u] + rng.normal()})
df = pd.DataFrame([{"u": r["u"], "s": r["s"], "y": r["y"], "x1": r["x"][0], "x2": r["x"][1]} for r in rows]).set_index(["u", "s"])
fe = PanelOLS(df.y, df[["x1", "x2"]], entity_effects=True).fit(cov_type="clustered", cluster_entity=True)
G["panel"] = {"rows": rows, "fe_b": fe.params.tolist()}
json.dump(G, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "golden.json"), "w"))
print("ok", {k: list(v.keys())[:4] for k, v in G.items()})
