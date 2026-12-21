"""Referencias independientes para MAT-001. Ejecutar con NumPy, SciPy y statsmodels."""
import json
import pathlib
import subprocess
import sys

import numpy as np
import scipy
import statsmodels
import statsmodels.api as sm
from scipy.stats import chi2, t
from statsmodels.stats.outliers_influence import OLSInfluence

ROOT = pathlib.Path(__file__).resolve().parents[1]
tolerances = {
    "coef": (1e-10, 1e-8), "cov": (1e-10, 1e-8), "ee": (1e-10, 1e-8),
    "leverage": (1e-10, 1e-8), "vif": (1e-9, 1e-7), "vif_casi_colineal": (1e-9, 1e-7), "student": (1e-9, 1e-7),
    "cook": (1e-9, 1e-7), "LM": (1e-8, 1e-7), "p": (1e-8, 1e-6),
}
max_errors = {}

def compare(kind, actual, reference):
    atol, rtol = tolerances[kind]
    np.testing.assert_allclose(actual, reference, atol=atol, rtol=rtol)
    error = float(np.max(np.abs(np.asarray(actual) - np.asarray(reference))))
    max_errors[kind] = max(max_errors.get(kind, 0), error)

def design(*cols):
    return np.column_stack([np.ones(len(cols[0])), *cols])

def fixture(X, y=None, **kw):
    return {"X": X.tolist(), "y": (np.zeros(len(X)) if y is None else y).tolist(),
            "names": ["Constante", *[f"x{j}" for j in range(1, X.shape[1])]], **kw}

rng = np.random.default_rng(817)
X = design(np.arange(5))
cases = {"elemental": fixture(X, np.array([1, 3, 2, 5, 4]), linear=True, ids=[2, 4, 6, 7, 10], groups=[1, 2, 3, 1, 2])}
x = np.array([-1., -1., 1., 1., -1., -1., 1., 1.])
z = np.array([-1., 1., -1., 1., -1., 1., -1., 1.])
for key, col in {"r08": .8*x+.6*z, "ortogonal": z, "casi": x+1e-5*z, "duplicado": x, "constante": np.ones(8)}.items():
    cases[key] = fixture(design(x, col))
cases["escalas"] = fixture(design(x*1e-100, (.8*x+.6*z)*1e100))
cases["redundante"] = fixture(design(x, -x, z, np.ones_like(x)))
cases["dummies"] = fixture(design((x + 1)/2, (1 - x)/2, z))

X = design(np.linspace(-3, 4, 96), rng.normal(size=96))
for key, w in (("mcp", np.linspace(.2, 3, 96)), ("uniforme", np.ones(96)), ("invalidos", np.r_[-1., np.ones(95)])):
    y = X @ np.array([1., 2., -3.]) + np.sin(X[:, 1])
    cases[key] = fixture(X, y, w=w.tolist(), linear=True, groups=(np.arange(96)%8).tolist())
cases["mcp_escalado"] = {**cases["mcp"], "w": (5 * np.array(cases["mcp"]["w"])).tolist()}

for key, step, n, holes, rho in [
    ("mensual", 1, 120, [], 0), ("AR1", 1, 500, [], .92),
    ("trimestral", 3, 100, [7, 71], .45), ("huecos", 1, 110, [1, 9, 10, 49, 88], .35),
]:
    kept = [i for i in range(n) if i not in holes]
    time = (24002 + step*np.array(kept)).tolist()
    noise = rng.normal(size=n)
    for i in range(1, n):
        noise[i] += rho * noise[i-1]
    X = design(rng.normal(size=n), rng.normal(size=n))[kept]
    X[-1, 1] *= 18
    noise[kept[-2]] *= 9
    y = X @ np.array([1., 2., -3.]) + noise[kept]
    cases[key] = fixture(X, y, linear=True, order=4 if step == 3 else 1, step=step, time=time,
                         ids=time, groups=(np.arange(len(X))%7).tolist())
base = cases["huecos"]
cases["duplicado_t"] = {**base, "time": [base["time"][1], *base["time"][1:]]}
cases["desorden_t"] = {**base, "time": [base["time"][1], base["time"][0], *base["time"][2:]]}
cases["orden_invalido"] = {**base, "order": 300}
cases["sin_rezagos"] = {**base, "time": list(range(0, 2*len(base["X"]), 2))}
# Los tres residuos no nulos están aislados. En el tramo contiguo, el rezago
# residual es combinación lineal de la constante y el regresor lineal.
cases["aux_singular"] = fixture(design(np.arange(12)), np.r_[1., -2., 1., np.zeros(9)],
                                linear=True, step=1, order=1, time=[0, 2, 4, *range(7, 16)])
cases["perfecto"] = fixture(design(np.arange(8)), 2+3*np.arange(8), linear=True, time=list(range(8)), order=1, step=1)
cases["varianza_pequena"] = fixture(design(np.arange(8)), (2+3*np.arange(8))*1e-9 + z*1e-15, linear=True)
cases["unitario"] = fixture(design(np.r_[1., np.zeros(7)]), np.arange(8)**2, linear=True)

NODE = r"""
global.window=global;
require('./core.js');require('./core2.js');
const cases=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const result={};
for(const [key,{X,y,w,names,ids,groups,time,step,order,linear}] of Object.entries(cases)){
  const g=result[key]={vif:ECO.vif(X,names,{w}), fits:{}};
  if(!linear)continue;
  for(const se of ['clasico','hc1','hc2','hc3','hac','cluster']){
    if(se==='cluster'&&!groups)continue;
    const r=ECO.ols(y,X,{w,se,influence:true,cl:groups,time:step===3?time.map(t=>Math.round(t/3)):time,lags:4});
    if(!r){g.fits[se]={error:ECO.olsErr};continue;}
    g.fits[se]=r;
    if(se==='hc1'&&!w){
      g.influence=ECO.influence(r,y,ids||y.map((_,i)=>i));
      if(time)g.bg=ECO.bgTest(r,X,time,step,order);
    }
    if((key==='elemental'&&['hc2','hc3','cluster'].includes(se)) ||
       (key==='mcp'&&se==='hc3') || (key==='trimestral'&&se==='hac')){
      const bg=time?ECO.bgTest(r,X,time,step,order):null;
      g.fits[se].python=ECO.reproScript({y,X,w,names,b:r.b,V:r.V,se,lags:4,
        timeStep:step,time,ids,cl:se==='cluster'?groups:null,
        diagnostics:{vif:g.vif,...(!w?{influence:ECO.influence(r,y,ids)}:{}),...(bg?{bg}:{} )}});
    }
  }
}
const csv=ECO.parseCSV('y,x,t\r\n1,0,"una\r\nnota"\r\n\r\n3,,falta\r\n9,8,x,extra\r\n4,2,fin\r\n');
result.csv={lines:csv.rowLines,bad:csv.badRows,x:csv.cols.x.v};
result.tail=ECO.pChi2(120, 1);
console.log(JSON.stringify(result));
"""
actual = json.loads(subprocess.check_output(["node", "-e", NODE], cwd=ROOT, input=json.dumps(cases).encode()))

for key, case in cases.items():
    a = actual[key]
    X, y = np.asarray(case["X"]), np.asarray(case["y"])
    n, k = X.shape
    w = np.array(case["w"]) if "w" in case else np.ones(n)
    if key == "invalidos":
        assert a["vif"]["err"] and a["fits"]["hc2"]["error"]
        continue
    for j, row in enumerate(a["vif"]["rows"], 1):
        if key in {"duplicado", "constante", "redundante", "dummies"}:
            if key != "constante" and j <= 2:
                assert row["vif"] is None and row["tolerance"] == 0
            elif j == k - 1 and key in {"constante", "redundante"}:
                assert row["vif"] is None and "constante" in row["status"]
            else:
                compare("vif", row["vif"], 1.)
            continue
        Z = X[:, 1:] / np.max(np.abs(X[:, 1:]), axis=0)
        centered = (Z - np.average(Z, axis=0, weights=w)) * np.sqrt(w)[:, None]
        target, others = centered[:, j-1], np.delete(centered, j-1, axis=1)
        e = target - others @ np.linalg.lstsq(others, target, rcond=None)[0]
        ref = (target @ target)/(e @ e)
        compare("vif_casi_colineal" if key == "casi" else "vif", row["vif"], ref)
        compare("vif", row["tolerance"], 1/ref)
    if not case.get("linear"):
        continue
    model = sm.WLS(y, X, weights=w) if "w" in case else sm.OLS(y, X)
    plain = model.fit()
    hs = OLSInfluence(plain) if "w" not in case else None
    for mode, fit in a["fits"].items():
        if key == "unitario" and mode in {"hc2", "hc3"}:
            assert "leverage unitario" in fit["error"]
            continue
        compare("coef", fit["b"], plain.params)
        assert fit["b"] == a["fits"]["clasico"]["b"]
        assert fit["resid"] == a["fits"]["clasico"]["resid"]
        assert fit["fitted"] == a["fits"]["clasico"]["fitted"]
        if mode == "hac":
            time = np.array(case.get("time", range(n)))
            if case.get("step") == 3:
                time = (time + 1)//3
            score = plain.model.wexog * plain.wresid[:, None]
            dist = time[:, None] - time
            lower = np.tril(np.where(dist > 0, np.maximum(0, 1 - dist/5), 0.), -1)
            kernel = np.eye(n) + lower + lower.T
            B = plain.normalized_cov_params
            V = (B @ score.T @ kernel @ score @ B) * n/(n-k)
        elif mode == "cluster":
            V = model.fit(cov_type="cluster", cov_kwds={"groups": case["groups"]}).cov_params()
        elif mode in {"hc2", "hc3"} and "w" in case:
            sqrt = np.sqrt(w)
            V = sm.OLS(y*sqrt, X*sqrt[:, None]).fit(cov_type=mode.upper()).cov_params()
        elif mode != "clasico":
            V = model.fit(cov_type=mode.upper()).cov_params()
        else:
            V = plain.cov_params()
        compare("cov", fit["V"], V)
        compare("ee", fit["se"], np.sqrt(np.diag(V)))
        df = len(set(case["groups"])) - 1 if mode == "cluster" else n-k
        assert fit["df"] == df
        if key not in {"perfecto", "unitario"}:
            compare("p", fit["p"], 2*t.sf(np.abs(plain.params/np.sqrt(np.diag(V))), df))
        if "python" in fit:
            out = subprocess.check_output([sys.executable, "-c", fit["python"]], text=True)
            diag = json.loads(next(line.split("=", 1)[1] for line in out.splitlines() if line.startswith("DIAGNOSTICOS=")))
            assert "RESULTADO: replica" in out
            compare("vif", [r["vif"] for r in diag["vif"]], [r["vif"] for r in a["vif"]["rows"]])
            if "bg" in diag:
                compare("LM", diag["bg"]["LM"], a["bg"]["LM"])
                assert diag["bg"]["periods"] == a["bg"]["periods"]
    if not hs:
        continue
    influences = a["influence"]["rows"]
    compare("leverage", [r["leverage"] for r in influences], hs.hat_matrix_diag)
    compare("leverage", sum(r["leverage"] for r in influences), k)
    assert [r["id"] for r in influences] == case.get("ids", list(range(n)))
    if key == "perfecto":
        assert a["influence"]["err"] and all(r["cook"] is None for r in influences)
    elif key == "unitario":
        assert influences[0]["status"] == "Leverage unitario" and influences[0]["studentized"] is None
    else:
        precision_sensitive = key == "varianza_pequena"
        if precision_sensitive:
            assert not a["influence"]["err"] and all(np.isfinite(r["cook"]) for r in influences)
        else:
            compare("student", [r["studentized"] for r in influences], hs.resid_studentized_internal)
            compare("cook", [r["cook"] for r in influences], hs.cooks_distance[0])
    if "bg" not in a:
        continue
    bg = a["bg"]
    if key in {"duplicado_t", "desorden_t", "orden_invalido", "sin_rezagos", "aux_singular", "perfecto"}:
        assert bg.get("err"), key
        if key == "aux_singular":
            assert "auxiliar es singular" in bg["err"]
        continue
    time, step, order = case["time"], case["step"], case["order"]
    lookup = {p: i for i, p in enumerate(time)}
    periods = [p for p in time if all(p - lag*step in lookup for lag in range(1, order+1))]
    positions = [lookup[p] for p in periods]
    lags = [[plain.resid[lookup[p-lag*step]] for lag in range(1, order+1)] for p in periods]
    aux = sm.OLS(plain.resid[positions], np.column_stack([X[positions], lags])).fit()
    lm = len(periods)*aux.rsquared
    compare("LM", bg["LM"], lm)
    compare("p", bg["p"], chi2.sf(lm, order))
    assert bg["df"] == order and bg["periods"] == periods and bg["nAux"] == len(periods) and bg["n"] == n
    if key == "AR1":
        assert bg["p"] > 0
        np.testing.assert_allclose(bg["p"], chi2.sf(lm, order), rtol=1e-8, atol=0)

elemental = actual["elemental"]["fits"]["hc3"]
compare("coef", elemental["b"], [1.4, 0.8])
compare("coef", np.dot(elemental["e"], elemental["e"]), 3.6)
compare("coef", elemental["r2"], .64)
assert elemental["df"] == 3
compare("vif", actual["r08"]["vif"]["rows"][0]["vif"], 1/(1-.8**2))
for mode in ["hc2", "hc3"]:
    compare("cov", actual["mcp"]["fits"][mode]["V"], actual["mcp_escalado"]["fits"][mode]["V"])
    a = np.array(cases["uniforme"]["X"])
    b = cases["uniforme"]["y"]
    compare("cov", actual["uniforme"]["fits"][mode]["V"], sm.OLS(b, a).fit(cov_type=mode.upper()).cov_params())

for a, b in zip(actual["mcp"]["vif"]["rows"], actual["mcp_escalado"]["vif"]["rows"], strict=True):
    compare("vif", a["vif"], b["vif"])
assert actual["csv"] == {"lines": [2, 5, 7], "bad": [{"line": 6, "n": 4, "fix": "descartada"}], "x": [0, None, 2]}
np.testing.assert_allclose(actual["tail"], chi2.sf(120, 1), atol=0, rtol=1e-9)
print(f"NumPy {np.__version__}; SciPy {scipy.__version__}; statsmodels {statsmodels.__version__}")
print(f"{len(cases)} casos de contraste; discrepancias absolutas máximas: {json.dumps(max_errors, sort_keys=True)}")
