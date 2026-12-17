"""Independent weighted saturated-regression reference for repeated cross sections."""
import itertools,json,pathlib,subprocess
import numpy as np
ROOT=pathlib.Path(__file__).resolve().parents[1]
cases=[]
for seed,outcome in itertools.product((5,19,83),("ocupado","activo","desocupado","informal","ingreso")):
    rng=np.random.default_rng(seed);bases={};X=[];Y=[];W=[]
    for t,q in enumerate(("2019T1","2021T1")):
        data={k:[] for k in ("ed","sx","rg","ag","es","co","fo","y","w","wi")}
        for g in (0,1):
            n=500;ed=rng.integers(14,85,n);sx=rng.integers(1,3,n);es=rng.choice([1,2,3],size=n,p=[.6+.06*t*g,.15,.25-.06*t*g]);co=np.full(n,3);fo=rng.integers(1,3,n);income=rng.integers(1,100,n)*(1+t);w=rng.integers(1,12,n);wi=rng.integers(1,16,n)
            for k,v in zip(data,(ed,sx,np.full(n,1 if g else 43),np.full(n,32 if g else 4),es,co,fo,income,w,wi)):data[k].extend(v.tolist())
            mask=(ed>=18)&(ed<=65)&(sx==2)
            if outcome=="ocupado":y=100*(es==1)
            elif outcome=="activo":y=100*(es!=3)
            elif outcome=="desocupado":mask&=es!=3;y=100*(es==2)
            elif outcome=="informal":mask&=es==1;y=100*(fo==2)
            else:mask&=es==1;y=income;w=wi
            Y.extend(y[mask]);W.extend(w[mask]);X.extend([[1,g,t,g*t]]*int(mask.sum()))
        bases[q]=data
    op=dict(pre="2019T1",post="2021T1",resultado=outcome,tratadas=[1],control=[43],sexo=2,edadMin=18,edadMax=65,gruposComparables=True)
    X=np.asarray(X);Y=np.asarray(Y);W=np.sqrt(W)
    b=np.linalg.lstsq(X*W[:,None],Y*W,rcond=None)[0]
    cases.append(dict(bases=bases,op=op,reference=float(b[-1])))
script="""const D=require(process.argv[1]),fs=require('fs');console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(c=>D.estimar(c.bases,c.op))))"""
actual=json.loads(subprocess.check_output(["node","-e",script,str(ROOT/"did_cortes.js")],input=json.dumps(cases).encode()))
for c,a in zip(cases,actual,strict=True):
    np.testing.assert_allclose(a["att"],c["reference"],rtol=1e-9,atol=1e-9)
    assert a["se"] is None and a["estructura"]["tipo"]=="cortes_repetidos" and not a["estructura"]["identidad_longitudinal"]
print(f"DiD cortes repetidos: {len(cases)} contrastes independientes WLS saturado OK")
