"""Independent dummy-variable least squares and cluster sandwich reference."""
import itertools,json,pathlib,subprocess
import numpy as np
ROOT=pathlib.Path(__file__).resolve().parents[1]
cases=[]
for seed,g,t,k,tw in itertools.product((8,37),(12,31),(5,9),(1,3),(False,True)):
    rng=np.random.default_rng(seed)
    rows=[]
    alpha=rng.normal(size=g); tau=rng.normal(size=t)
    for i in range(g):
        for j in range(t):
            x=rng.normal(size=k)+.3*alpha[i]+.2*tau[j]
            y=x@np.linspace(.6,1.4,k)+alpha[i]+tau[j]+rng.normal()
            rows.append(dict(id=str(i),periodo=str(j),y=float(y),x=x.tolist()))
    cases.append(dict(rows=rows,op=dict(identidadVerificada=True,fuenteIdentidad="fixture",tiempo=tw)))
# Unbalanced one-way panels.
for seed in (7,17):
    rng=np.random.default_rng(seed)
    rows=[dict(id=str(i),periodo=str(j),y=float(rng.normal()),x=rng.normal(size=2).tolist())
          for i in range(24) for j in range(7) if j<3 or rng.random()>.35]
    cases.append(dict(rows=rows,op=dict(identidadVerificada=True,fuenteIdentidad="fixture",tiempo=False)))
script="""global.window=global;require(process.argv[1]);const P=require(process.argv[2]),fs=require('fs');console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(c=>P.estimar(ECO,c.rows,c.op))))"""
actual=json.loads(subprocess.check_output(["node","-e",script,str(ROOT/"core.js"),str(ROOT/"panel_universal.js")],input=json.dumps(cases).encode()))
for c,a in zip(cases,actual,strict=True):
    rows=c["rows"]; y=np.array([r["y"] for r in rows]); X=np.array([r["x"] for r in rows]); n,k=X.shape
    ids=np.array([r["id"] for r in rows]); times=np.array([r["periodo"] for r in rows])
    u=np.unique(ids); t=np.unique(times); g=len(u)
    D=np.column_stack([ids==i for i in u]+([times==j for j in t[1:]] if c["op"]["tiempo"] else [])).astype(float)
    W=np.column_stack((X,D)); b=np.linalg.lstsq(W,y,rcond=None)[0]; e=y-W@b
    yw=y-D@np.linalg.lstsq(D,y,rcond=None)[0]
    df=n-W.shape[1]
    np.testing.assert_allclose(a["b"],b[:k],rtol=1e-8,atol=1e-9)
    np.testing.assert_allclose(a["r2_within"],1-e@e/(yw@yw),rtol=1e-8,atol=1e-9)
    assert a["df"]==df and a["g"]==g
    if g<20:
        assert a["se"] is None
    else:
        B=np.linalg.inv(W.T@W)
        score=np.array([W[ids==i].T@e[ids==i] for i in u])
        V=B@score.T@score@B*g/(g-1)*(n-1)/df
        np.testing.assert_allclose(a["V"],V[:k,:k],rtol=1e-7,atol=1e-9)
        np.testing.assert_allclose(a["se"],np.sqrt(np.diag(V)[:k]),rtol=1e-7,atol=1e-9)
print(f"Panel FE: {len(cases)} contrastes independientes LSDV/CR1 OK")
