"""2SLS temporal. Referencia independiente con proyecciones QR y kernel denso por distancia."""
from datetime import date, timedelta
import itertools
import json
from pathlib import Path
import subprocess

import numpy as np
from scipy.stats import chi2, t

ROOT = Path(__file__).resolve().parents[1]
CASES = []
EXPECTED = []


def sample_date(i, step):
    if not step:
        return (date(2000, 2, 1) + timedelta(days=i)).isoformat()
    return date(1900 + step * i // 12, 1 + step * i % 12, 1).isoformat()


def sandwich(H, u, kernel):
    n, k = H.shape
    S = H * u[:, None]
    B = np.linalg.inv(H.T @ H)
    return (B @ (S.T @ kernel @ S) @ B) * n / (n-k)


for no, (step, nend, missing, lags) in enumerate(itertools.product(
        (0, 1, 3, 6, 12), (1, 2), (False, True), (None, 0, 1, 6))):
    rng = np.random.default_rng(43807+no)
    size = 75
    nex, nz = (2 if missing else 0), nend + step % 2
    z = rng.normal(size=(size, nz))
    ex = rng.normal(size=(size, nex))
    u = rng.normal(size=size) * (1+.25*np.abs(z[:, 0]))
    for i in range(1, size):
        u[i] += .65*u[i-1]
    en = .4*z[:, :nend] + .35*u[:, None] + rng.normal(size=(size, nend))
    X = np.column_stack((np.ones(size), ex, en))
    Z = np.column_stack((np.ones(size), ex, z))
    y = X @ np.linspace(-.2, .2, X.shape[1]) + u
    dates = [sample_date(i, step) for i in range(size)]
    freq = {0: "R/P1D", 1: "R/P1M", 3: "R/P3M", 6: "R/P6M", 12: "R/P1Y"}[step]
    series = [dict(serie=dict(meta=dict(id=str(j), frecuencia=freq),
                              observaciones=[[d, x] for d, x in zip(dates, v.tolist(), strict=True)]))
              for j, v in enumerate(np.column_stack((y, ex, en, z)).T)]
    keep = np.ones(size, dtype=bool)
    if missing:
        for i in [1, 5, 8, 9, 10, 19, 22, 24, 41, 58, 67]:
            keep[i] = False
            series[-1]["serie"]["observaciones"][i][1] = None
    CASES.append(dict(spec=dict(y=series[0], exogenas=series[1:1+nex],
                                endogenas=series[1+nex:1+nex+nend], instrumentos=series[-nz:]),
                      op=dict(se="hac", lags=lags)))
    X, Z, y = X[keep], Z[keep], y[keep]
    n, k = X.shape
    times = np.flatnonzero(keep)
    L = int(4*(n/100)**(2/9)) if lags is None else lags
    delta = np.abs(np.subtract.outer(times, times))
    pairs = [n] + [int((delta == h).sum() // 2) for h in range(1, L+1)]
    K = np.maximum(0, 1-delta/(L+1))
    Q, _ = np.linalg.qr(Z, mode="reduced")
    H = Q @ (Q.T @ X)
    b = np.linalg.lstsq(H, y, rcond=None)[0]
    V = sandwich(H, y-X@b, K)
    se = np.sqrt(np.diag(V))
    wald = []
    for vec in X[:, -nend:].T:
        a = np.linalg.lstsq(Z, vec, rcond=None)[0]
        S = sandwich(Z, vec-Z@a, K)[-nz:, -nz:]
        W = a[-nz:] @ np.linalg.solve(S, a[-nz:])
        wald.append([W, nz, chi2.sf(W, nz)])
    EXPECTED.append((dict(b=b, V=V, se=se, t=b/se, p=2*t.sf(abs(b/se), n-k)), wald, L, pairs))


SCRIPT = """
global.window=global;
const root=process.argv[1], assert=require('node:assert/strict');
require(root+'/core.js');require(root+'/core2.js');
const N=require(root+'/motor_nativo.js');
const cs=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const spec=cs[0].spec, fit=(op,s=spec)=>N.estimarIV(ECO,s,op).resultado;
for(const lags of [-1,1.5,75,121,'1',NaN])assert.throws(()=>fit({se:'hac',lags}),/rezagos HAC/);
assert.throws(()=>fit({se:'hc1',lags:1}),/requieren HAC/);
assert.throws(()=>fit({se:'clasico'}),/HC1 o HAC/);
assert.deepEqual(fit({se:'hc1'}).V,fit({se:'hac',lags:0}).V);
const c=structuredClone(spec);
c.instrumentos[0].serie.meta.conversion={naturaleza:'estimado',desde:'R/P1Y',regla:'nivel_constante'};
assert.throws(()=>fit({se:'hac'},c),/aceptá expresamente/);
assert.deepEqual(Object.keys(fit({se:'hac',exploratorio:true},c)),['b']);
const conditional=fit({se:'hac',exploratorio:true,inferenciaConvencional:true},c);
assert.ok(conditional.se.every(Number.isFinite));assert.equal(conditional.primera_etapa,undefined);
const y=[1,0,2,7,5,-2,4,3], X=y.map((v,i)=>[1,(-1)**i]), Z=y.map((v,i)=>[1,i%4<2?1:-1]);
assert.equal(ECO.tsls(y,X,Z),null);assert.match(ECO.olsErr,/rango/);
for(const time of [undefined,[0],[0,1,2,2,3,4,5,6],[0,1,3,2,4,5,6,7],[0,1,2,3.5,4,5,6,7]]){
 assert.equal(ECO.tsls(y,X,X,null,{se:'hac',time}),null);assert.match(ECO.olsErr,/calendario/);
}
const far=ECO.tsls(y,X,X,null,{se:'hac',time:y.map((_,i)=>10*i),lags:3});
assert.deepEqual(far.V,ECO.tsls(y,X,X).V);assert.match(far.warn.join(' '),/Sin pares/);
console.log(JSON.stringify(cs.map(c=>fit(c.op,c.spec))));
"""
actual = json.loads(subprocess.check_output(["node", "-e", SCRIPT, str(ROOT)],
                                          input=json.dumps(CASES).encode()))
for r, (vals, wald, L, pairs), c in zip(actual, EXPECTED, CASES, strict=True):
    cov = r["covarianza"]
    assert cov["tipo"] == "hac" and cov["kernel"] == "Bartlett" and cov["rezagos"] == L
    assert cov["automatico"] == (c["op"]["lags"] is None)
    assert cov["pares_por_rezago"] == pairs
    for key, value in vals.items():
        np.testing.assert_allclose(r[key], value, rtol=1e-8, atol=1e-10)
    for stage, ref in zip(r["primera_etapa"], wald, strict=True):
        w = stage["wald_exclusion"]
        assert w["covarianza"] == "hac"
        np.testing.assert_allclose([w["chi2"], w["gl"], w["p"]], ref, rtol=1e-8, atol=1e-10)
print(f"2SLS HAC y Wald por ecuación · {len(actual)} contrastes independientes, controles negativos y consentimiento OK")
