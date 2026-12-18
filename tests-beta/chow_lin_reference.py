"""Independent SciPy GLS reference for fixed and estimated AR(1) Chow-Lin."""
import itertools,json,pathlib,subprocess
import numpy as np
from scipy.linalg import cholesky,solve_triangular
from scipy.optimize import minimize_scalar
ROOT=pathlib.Path(__file__).resolve().parents[1]
cases=[]
def ref(spec,rho):
    y=np.array(spec["benchmarks"]); r=spec["ratio"]; k=len(y); n=k*r
    X=np.column_stack([np.ones(n),*spec["indicators"]])
    weights={"sum":np.ones(r),"mean":np.ones(r)/r,"first":np.eye(r)[0],"last":np.eye(r)[-1]}[spec["aggregation"]]
    C=np.kron(np.eye(k),weights.reshape(1,-1))
    R=rho**np.abs(np.arange(n)[:,None]-np.arange(n)[None,:])
    V=C@R@C.T; L=cholesky(V,lower=True)
    Z=solve_triangular(L,C@X,lower=True); w=solve_triangular(L,y,lower=True)
    beta=np.linalg.lstsq(Z,w,rcond=None)[0]
    e=y-C@X@beta; er=solve_triangular(L,e,lower=True)
    score=k*np.log(er@er/k)+2*np.log(np.diag(L)).sum()
    return X@beta+R@C.T@np.linalg.solve(V,e),beta,score
for r,agg,rho,m in itertools.product((2,3,4,6,12),("sum","mean","first","last"),(0.,.6,-.4,None),(1,2)):
    n=9*r;t=np.arange(n)
    ind=[10+.2*t+np.sin(t),3+np.cos(t/3)+.003*t*t][:m]
    spec=dict(benchmarks=(50+3*np.arange(9)+4*np.cos(np.arange(9))).tolist(),indicators=[v.tolist() for v in ind],ratio=r,aggregation=agg,rho=rho,allowNegative=True)
    cases.append(spec)
script="const fs=require('fs'),m=require(process.argv[1]);console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(m.chowLin)))"
actual=json.loads(subprocess.check_output(["node","-e",script,str(ROOT/"chow_lin.js")],input=json.dumps(cases).encode()))
for s,g in zip(cases,actual,strict=True):
    v,b,score=ref(s,g["rho"])
    np.testing.assert_allclose(g["values"],v,rtol=1e-8,atol=1e-8)
    np.testing.assert_allclose(g["beta"],b,rtol=1e-7,atol=1e-7)
    if s["rho"] is None:
        grid=np.linspace(-.989,.989,101); scores=[ref(s,r)[2] for r in grid]
        i=int(np.argmin(scores)); lo=grid[max(0,i-1)]; hi=grid[min(100,i+1)]
        opt=minimize_scalar(lambda r:ref(s,r)[2],bounds=(lo,hi),method="bounded")
        assert score<=min(opt.fun,min(scores))+0.02,(s,score,opt.fun)
    else: assert g["rho"]==s["rho"]
    assert g["maxError"]<1e-8 and g["estimated"]
print(f"Chow-Lin: {len(cases)} contrastes GLS/SciPy OK")
