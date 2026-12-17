"""Independent SVD/QR reference for existing JS 2SLS and structural HC1."""
import itertools,json,pathlib,subprocess
import numpy as np
from scipy.stats import t
ROOT=pathlib.Path(__file__).resolve().parents[1]
cases=[]
for seed,n,ne,nex,extra,weighted in itertools.product((17,42),(80,240),(1,2),(0,2),(0,2),(False,True)):
    rng=np.random.default_rng(seed)
    z=rng.normal(size=(n,ne+extra))
    ex=rng.normal(size=(n,nex))
    u=rng.normal(size=n)*(1+.3*np.abs(z[:,0]))
    endogenous=z[:,:ne]+.35*u[:,None]+rng.normal(size=(n,ne))*.5
    X=np.column_stack((np.ones(n),ex,endogenous))
    Z=np.column_stack((np.ones(n),ex,z))
    y=X@np.linspace(.5,2,X.shape[1])+u
    w=rng.uniform(.5,2,n) if weighted else np.ones(n)
    cases.append(dict(y=y.tolist(),X=X.tolist(),Z=Z.tolist(),w=w.tolist() if weighted else None))
script="""global.window=global;require(process.argv[1]);require(process.argv[2]);const fs=require('fs');console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(c=>ECO.tsls(c.y,c.X,c.Z,c.w))))"""
actual=json.loads(subprocess.check_output(["node","-e",script,str(ROOT/"core.js"),str(ROOT/"core2.js")],input=json.dumps(cases).encode()))
for c,g in zip(cases,actual,strict=True):
    assert g is not None
    y,X,Z=map(np.asarray,(c["y"],c["X"],c["Z"]))
    n,k=X.shape
    w=np.ones(n) if c["w"] is None else np.asarray(c["w"])
    sw=np.sqrt(w)
    Q,_=np.linalg.qr(Z*sw[:,None],mode="reduced")
    Xw=X*sw[:,None]
    H=Q@(Q.T@Xw)
    b=np.linalg.lstsq(H,y*sw,rcond=None)[0]
    e=y-X@b
    B=np.linalg.inv(H.T@H)
    scores=H*(sw*e)[:,None]
    V=B@(scores.T@scores)@B*n/(n-k)
    se=np.sqrt(np.diag(V))
    np.testing.assert_allclose(g["b"],b,rtol=1e-8,atol=1e-9)
    np.testing.assert_allclose(g["se"],se,rtol=1e-7,atol=1e-9)
    np.testing.assert_allclose(g["p"],2*t.sf(abs(b/se),n-k),rtol=1e-5,atol=1e-7)
print(f"2SLS: {len(cases)} contrastes independientes QR/SVD/HC1 OK")
