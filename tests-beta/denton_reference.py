"""Independent null-space least squares reference; run from any directory."""
import itertools,json,pathlib,subprocess
import numpy as np
from scipy.linalg import null_space
ROOT=pathlib.Path(__file__).resolve().parents[1]
cases=[]
for ratio,agg,method,mode in itertools.product((2,3,4,6,12),("sum","mean","first","last"),("denton","cholette"),("additive","proportional")):
    n=ratio*3
    p=10+np.arange(n)*.3+np.sin(np.arange(n))*2
    C=np.zeros((3,n))
    for b in range(3):
        C[b,b*ratio:(b+1)*ratio]=dict(sum=np.ones(ratio),mean=np.ones(ratio)/ratio,first=np.eye(ratio)[0],last=np.eye(ratio)[-1])[agg]
    y=(C@p)*np.array([1.13,.87,1.24])
    # Solve in the original x-space, eliminate exact constraints with SVD.
    D=np.diff(np.eye(n),axis=0)
    if method=="denton": D=np.vstack((np.eye(n)[0],D))
    if mode=="proportional": D=D/p
    x0=np.linalg.lstsq(C,y,rcond=None)[0]
    Z=null_space(C)
    expected=x0+Z@np.linalg.lstsq(D@Z,D@(p-x0),rcond=None)[0]
    cases.append((dict(benchmarks=y.tolist(),indicator=p.tolist(),ratio=ratio,aggregation=agg,method=method,mode=mode,allowNegative=True),expected))
script="const fs=require('fs'),d=require(process.argv[1]);console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(d.denton)))"
actual=json.loads(subprocess.check_output(["node","-e",script,str(ROOT/"denton.js")],input=json.dumps([c[0] for c in cases]).encode()))
for (spec,expected),got in zip(cases,actual,strict=True):
    np.testing.assert_allclose(got["values"],expected,rtol=1e-8,atol=1e-8,err_msg=str(spec))
print(f"Denton: {len(cases)} contrastes independientes SVD OK")
