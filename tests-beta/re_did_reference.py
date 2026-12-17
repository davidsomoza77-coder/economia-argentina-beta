"""Independent balanced random effects GLS and 2x2 longitudinal DiD."""
import itertools,json,pathlib,subprocess
import numpy as np
ROOT=pathlib.Path(__file__).resolve().parents[1]
cases=[]
for seed,g,t,alpha_scale,constant in itertools.product((13,31),(12,25),(4,7),(0.,2.),(False,True)):
    rng=np.random.default_rng(seed)
    a=rng.normal(size=g)*alpha_scale
    w=rng.normal(size=(g,t,2))
    if constant:w[:,:,1]=rng.normal(size=g)[:,None]
    y=1.4+w@np.array([.8,-.6])+a[:,None]+rng.normal(size=(g,t))
    rows=[dict(id=str(i),periodo=str(j),y=float(y[i,j]),x=w[i,j].tolist()) for i in range(g) for j in range(t)]
    cases.append(dict(rows=rows,op=dict(identidadVerificada=True,fuenteIdentidad="fixture"),g=g,t=t,constant=constant))
script="""global.window=global;require(process.argv[1]);const P=require(process.argv[2]),fs=require('fs');console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(c=>P.estimarRE(ECO,c.rows,c.op))))"""
actual=json.loads(subprocess.check_output(["node","-e",script,str(ROOT/"core.js"),str(ROOT/"panel_universal.js")],input=json.dumps(cases).encode()))
for c,a in zip(cases,actual,strict=True):
    g,t=c["g"],c["t"]
    y=np.array([r["y"] for r in c["rows"]]).reshape(g,t)
    x=np.array([r["x"] for r in c["rows"]]).reshape(g,t,2)
    w=y-y.mean(axis=1,keepdims=True)
    X=x-x.mean(axis=1,keepdims=True)
    k=1 if c["constant"] else 2
    X=X[:,:,:k].reshape(g*t,k)
    resid=w.ravel()-X@np.linalg.lstsq(X,w.ravel(),rcond=None)[0]
    ve=resid@resid/(g*t-g-k)
    B=np.column_stack((np.ones(g),x.mean(axis=1)))
    be=y.mean(axis=1)-B@np.linalg.lstsq(B,y.mean(axis=1),rcond=None)[0]
    va=max(0,be@be/(g-3)-ve/t)
    O=ve*np.eye(t)+va*np.ones((t,t))
    Oi=np.linalg.inv(O)
    z=np.concatenate((np.ones((g,t,1)),x),axis=2)
    H=sum(q.T@Oi@q for q in z); Hinv=np.linalg.inv(H)
    b=Hinv@sum(q.T@Oi@v for q,v in zip(z,y))
    np.testing.assert_allclose(a["b"],b,rtol=1e-8,atol=1e-9)
    np.testing.assert_allclose([a["sigma_e2"],a["sigma_alpha2"]],[ve,va],rtol=1e-8,atol=1e-9)
    if g>=20:
        score=np.array([q.T@Oi@(v-q@b) for q,v in zip(z,y)])
        V=Hinv@score.T@score@Hinv*g/(g-1)*(g*t-1)/(g*t-3)
        np.testing.assert_allclose(a["V"],V,rtol=1e-7,atol=1e-9)
    else:assert a["se"] is None
print(f"Panel RE: {len(cases)} contrastes independientes GLS por bloques/CR1 OK")
# DiD: difference regression and HC2 covariance equivalent to separate group sample variances.
rng=np.random.default_rng(2026);ds=[]
for n0,n1 in [(5,7),(10,12),(25,40)]:
    r=[]
    for g,n in enumerate([n0,n1]):
        for i in range(n):
            base=rng.normal();delta=.5+2*g+rng.normal()
            r.extend([dict(id=f"{g}-{i}",periodo="pre",tratado=g,y=base),dict(id=f"{g}-{i}",periodo="post",tratado=g,y=base+delta)])
    ds.append(dict(rows=r,op=dict(identidadVerificada=True,fuenteIdentidad="fixture",pre="pre",post="post")))
script="""const P=require(process.argv[1]),fs=require('fs');console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(c=>P.estimarDiD(c.rows,c.op))))"""
actual=json.loads(subprocess.check_output(["node","-e",script,str(ROOT/"panel_universal.js")],input=json.dumps(ds).encode()))
for c,a in zip(ds,actual,strict=True):
    d=np.array([c["rows"][i+1]["y"]-c["rows"][i]["y"] for i in range(0,len(c["rows"]),2)])
    g=np.array([r["tratado"] for r in c["rows"][::2]])
    X=np.column_stack((np.ones(len(g)),g));B=np.linalg.inv(X.T@X)
    b=B@X.T@d;e=d-X@b
    h=np.sum((X@B)*X,axis=1);V=B@(X.T@np.diag(e**2/(1-h))@X)@B
    np.testing.assert_allclose(a["att"],b[1],rtol=1e-9)
    if min(sum(g==0),sum(g==1))>=10:np.testing.assert_allclose(a["se"],np.sqrt(V[1,1]),rtol=1e-9)
    else:assert a["se"] is None
print(f"DiD longitudinal: {len(ds)} contrastes independientes diferencias/HC2 OK")
