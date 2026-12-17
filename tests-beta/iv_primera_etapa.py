import json, pathlib, subprocess, numpy as np
root=pathlib.Path(__file__).resolve().parents[1]
cases=[]
for seed in (1,7,19):
 for strength in (.05,.5,2):
  for ne in (1,2):
   rng=np.random.default_rng(seed); n=160
   ex=rng.normal(size=(n,1)); z=rng.normal(size=(n,ne+1))
   en=strength*z[:,:ne]+.4*ex+rng.normal(size=(n,ne))
   y=en.sum(axis=1)+ex[:,0]+rng.normal(size=n)
   vals=np.column_stack((y,ex,en,z)); dates=[f"{2000+i//12:04d}-{i%12+1:02d}-01" for i in range(n)]
   ss=[dict(serie=dict(meta=dict(id=str(j),frecuencia="R/P1M"),observaciones=list(zip(dates,v.tolist())))) for j,v in enumerate(vals.T)]
   cases.append(dict(spec=dict(y=ss[0],exogenas=ss[1:2],endogenas=ss[2:2+ne],instrumentos=ss[2+ne:]),expected=[]))
   R=np.column_stack((np.ones(n),ex)); Z=np.column_stack((R,z))
   for v in en.T:
    sr=np.sum((v-R@np.linalg.lstsq(R,v,rcond=None)[0])**2); su=np.sum((v-Z@np.linalg.lstsq(Z,v,rcond=None)[0])**2)
    cases[-1]["expected"].append([(sr-su)/sr,(sr-su)/z.shape[1]/(su/(n-Z.shape[1]))])
script="""global.window=global;const p=process.argv[1];require(p+'/core.js');require(p+'/core2.js');const N=require(p+'/motor_nativo.js');const fs=require('fs');console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(c=>N.estimarIV(ECO,c.spec).resultado.primera_etapa)))"""
actual=json.loads(subprocess.check_output(["node","-e",script,str(root)],input=json.dumps(cases).encode()))
for c,a in zip(cases,actual,strict=True):
 np.testing.assert_allclose([[v["r2_parcial"],v["F_clasico"]] for v in a],c["expected"],rtol=1e-8,atol=1e-9)
print("Primera etapa IV: 18 contrastes independientes OK")
