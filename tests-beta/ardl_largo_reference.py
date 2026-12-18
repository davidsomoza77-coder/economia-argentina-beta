"""Equilibrium response via independent companion-matrix solves; no bounds inference."""
import itertools
import json
from pathlib import Path
import subprocess
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
cases, expected = [], []
for p,q,nx,gaps in itertools.product((1,2,4,12),(0,2,5),(1,3),(False,True)):
    rng = np.random.default_rng(902+len(cases))
    n = 190
    data = rng.normal(size=(n,1+nx))
    for i in range(1,n):
        data[i,0] += .32*data[i-1,0] + .64*data[i,1]
    missing = {43,95} if gaps else set()
    dates = [f"{2001+t//12}-{1+t%12:02}-01" for t in range(n)]
    series = [dict(meta=dict(id=str(j),frecuencia="R/P1M"),
                   observaciones=[[d,None if i in missing else float(data[i,j])] for i,d in enumerate(dates)])
              for j in range(nx+1)]
    use = [i for i in range(max(p,q),n) if not missing.intersection(range(i-max(p,q),i+1))]
    design = np.column_stack([np.ones(len(use))]+[data[np.array(use)-k,0] for k in range(1,p+1)]
                             +[data[np.array(use)-k,j] for j in range(1,nx+1) for k in range(q+1)])
    b = np.linalg.lstsq(design,data[use,0],rcond=None)[0]
    companion = np.eye(p,k=-1)
    companion[0] = b[1:p+1]
    assert max(abs(np.linalg.eigvals(companion))) < .999
    shocks = np.zeros((p,nx))
    shocks[0] = b[p+1:].reshape(nx,q+1).sum(axis=1)
    expected.append(np.linalg.solve(np.eye(p)-companion,shocks)[0])
    cases.append(dict(series=series,op=dict(p=p,q=q,se="hc1")))
# Also test unstable complex roots, alternating explosive roots, exact unit
# roots and a well-defined coefficient ratio with a numerically tiny denominator.
phis = [[1.],[-1.02],[0.,-1.21],[.999],[.998],[-.4,.3],[1.3,-.8],
        [float(x) for x in -np.poly([.99]*4)[1:]]]
for p in range(1,13):
    phis.extend(np.random.default_rng(p).normal(0,.4,(7,p)).tolist())
script = r"""
const assert=require("node:assert/strict"),dir=process.argv[1];
global.window=global;require(dir+"/core.js");
const N=require(dir+"/motor_nativo.js");
const {cases,phis}=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
const out=cases.map(({series,op})=>N.estimarARDL(ECO,series,[],op).resultado.largo_plazo);
const series=cases[0].series;
const fixed=(phi,cond=1)=>N.estimarARDL({ols:()=>({b:[1,...phi,1],r2:.5,cond})},series,[],{p:phi.length,q:0}).resultado.largo_plazo;
assert.equal(fixed([.4],1e12).estado,"omitido");
const decisions=phis.map(phi=>fixed(phi).estado);
const constructed=structuredClone(series);
constructed[1].meta.conversion={naturaleza:"estimado",desde:"R/P1Y"};
assert.throws(()=>N.estimarARDL(ECO,constructed),/aceptá expresamente/);
const r=N.estimarARDL(ECO,constructed,[],{exploratorio:true}).resultado;
for(const k of ["V","p","t","se"])assert.equal(r[k],undefined);
assert.equal(r.largo_plazo.inferencia,"omitida");
const delta=N.estimarARDL(ECO,series,["dif","dif"],{}).resultado.largo_plazo;
assert.equal(delta.escala_y,"dif");assert.equal(delta.multiplicadores[0].escala_x,"dif");
console.log(JSON.stringify({out,decisions}));
"""
payload = json.dumps(dict(cases=cases,phis=phis)).encode()
actual = json.loads(subprocess.check_output(["node","-e",script,str(ROOT)],input=payload))
for ref,d in zip(expected,actual["out"],strict=True):
    assert d["estado"]=="calculado"
    np.testing.assert_allclose([z["valor"] for z in d["multiplicadores"]],ref,rtol=1e-8,atol=1e-10)
for phi,d in zip(phis,actual["decisions"],strict=True):
    companion=np.eye(len(phi),k=-1)
    companion[0]=phi
    ok=max(abs(np.linalg.eigvals(companion)))<.999 and 1-sum(phi)>1e-6*(1+sum(map(abs,phi)))
    assert (d=="calculado")==ok, (phi,d)
print(f"ARDL · {len(cases)} contrastes de equilibrio, {len(phis)} decisiones de estabilidad y denominador, límites de inferencia OK")
