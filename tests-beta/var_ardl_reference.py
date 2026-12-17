"""Independent least-squares verification of the native VAR and ARDL adapters."""
import itertools,json,pathlib,subprocess
import numpy as np
ROOT=pathlib.Path(__file__).resolve().parents[1]
cases=[]
for seed,k,p in itertools.product((13,47,91),(2,4,6),(1,2,4)):
    rng=np.random.default_rng(seed)
    A=rng.normal(0,.07,(k,k));Y=np.zeros((150,k))
    for t in range(1,len(Y)):Y[t]=A@Y[t-1]+rng.normal(size=k)
    dates=[f"{2000+i//12:04d}-{1+i%12:02d}-01" for i in range(len(Y))]
    ss=[{"meta":{"id":str(j),"frecuencia":"R/P1M"},"observaciones":list(map(list,zip(dates,Y[:,j].tolist())))} for j in range(k)]
    X=np.array([[1]+np.concatenate([Y[t-l] for l in range(1,p+1)]).tolist() for t in range(p,len(Y))])
    B=np.linalg.lstsq(X,Y[p:],rcond=None)[0].T
    C=np.zeros((k*p,k*p));C[:k,:]=B[:,1:]
    if p>1:C[k:,:-k]=np.eye(k*(p-1))
    rho=max(abs(np.linalg.eigvals(C)))
    cases.append(dict(method="VAR",series=ss,op=dict(p=p),reference=B.tolist(),rho=float(rho),dates=dates[p:]))
for seed,k,p,q in itertools.product((17,59),(1,3),(1,3),(0,2)):
    rng=np.random.default_rng(seed);Y=rng.normal(size=(130,k+1))
    for t in range(1,len(Y)):Y[t,0]+=.4*Y[t-1,0]+.7*Y[t,1]
    dates=[f"{2001+i//12:04d}-{1+i%12:02d}-01" for i in range(len(Y))]
    # gaps test exact calendar lag construction, not compressed row shifts
    missing={23,64,89};ss=[{"meta":{"id":str(j),"frecuencia":"R/P1M"},"observaciones":[[d,None if i in missing else float(Y[i,j])] for i,d in enumerate(dates)]} for j in range(k+1)]
    use=[t for t in range(max(p,q),len(Y)) if not any(t-l in missing for l in range(max(p,q)+1))]
    X=np.array([[1]+[Y[t-l,0] for l in range(1,p+1)]+[Y[t-l,j] for j in range(1,k+1) for l in range(q+1)] for t in use])
    y=Y[use,0];b=np.linalg.lstsq(X,y,rcond=None)[0];e=y-X@b;B=np.linalg.inv(X.T@X);V=B@(X.T@(e[:,None]**2*X))@B*len(y)/(len(y)-X.shape[1])
    cases.append(dict(method="ARDL",series=ss,op=dict(p=p,q=q,se="hc1"),reference=b.tolist(),se=np.sqrt(np.diag(V)).tolist(),dates=[dates[i] for i in use]))
script="""global.window=global;require(process.argv[1]+'/core.js');global.ECO_ESTRUCTURA=require(process.argv[1]+'/estructura_datos.js');const N=require(process.argv[1]+'/motor_nativo.js'),fs=require('fs');console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(c=>c.method==='VAR'?N.estimarVAR(ECO,c.series,[],c.op):N.estimarARDL(ECO,c.series,[],c.op))))"""
actual=json.loads(subprocess.check_output(["node","-e",script,str(ROOT)],input=json.dumps(cases).encode()))
for c,a in zip(cases,actual,strict=True):
    assert a["fechas"]==c["dates"]
    r=a["resultado"]
    if c["method"]=="VAR":
        np.testing.assert_allclose(r["B"],c["reference"],rtol=1e-9,atol=1e-9)
        np.testing.assert_allclose(r["rho"],c["rho"],rtol=.002,atol=.0002)
    else:
        np.testing.assert_allclose(r["b"],c["reference"],rtol=1e-9,atol=1e-9)
        np.testing.assert_allclose(r["se"],c["se"],rtol=1e-9,atol=1e-9)
print("VAR y ARDL: 43 contrastes independientes de coeficientes, calendario, radio espectral y HC1 OK")
