"""Independent NumPy FGLS reference for the log-linear variance model."""
import itertools,json,pathlib,subprocess
import numpy as np
ROOT=pathlib.Path(__file__).resolve().parents[1]
cases=[]
for seed,n,k in itertools.product((19,52),(80,240),(2,4,6)):
    rng=np.random.default_rng(seed)
    X=np.column_stack((np.ones(n),rng.normal(size=(n,k-1))))
    y=X@np.linspace(.5,2,k)+np.exp(.3*X[:,1])*rng.normal(size=n)
    cases.append(dict(y=y.tolist(),X=X.tolist()))
script="""global.window=global;require(process.argv[1]);require(process.argv[2]);const fs=require('fs');console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(c=>ECO.fgls(c.y,c.X))))"""
actual=json.loads(subprocess.check_output(["node","-e",script,str(ROOT/"core.js"),str(ROOT/"core2.js")],input=json.dumps(cases).encode()))
for c,g in zip(cases,actual,strict=True):
    X=np.asarray(c["X"]); y=np.asarray(c["y"]); n,k=X.shape
    b0=np.linalg.lstsq(X,y,rcond=None)[0]
    gamma=np.linalg.lstsq(X,np.log((y-X@b0)**2+1e-12),rcond=None)[0]
    w=np.exp(-X@gamma); H=X*np.sqrt(w)[:,None]
    b=np.linalg.lstsq(H,y*np.sqrt(w),rcond=None)[0]
    B=np.linalg.inv(H.T@H); score=X*(w*(y-X@b))[:,None]
    V=B@(score.T@score)@B*n/(n-k)
    np.testing.assert_allclose(g["b"],b,rtol=1e-7,atol=1e-8)
    np.testing.assert_allclose(g["se"],np.sqrt(np.diag(V)),rtol=1e-7,atol=1e-8)
print(f"FGLS: {len(cases)} contrastes independientes NumPy/HC1 OK")
