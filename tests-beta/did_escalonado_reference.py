"""Independent saturated 2x2 regressions for cohort-time contrasts."""
import itertools,json,pathlib,subprocess
import numpy as np
ROOT=pathlib.Path(__file__).resolve().parents[1]
cases=[]
for seed,control,never in itertools.product((11,37,95),("nunca","no_tratado_aun"),(True,False)):
    if control=="nunca" and not never:continue
    rng=np.random.default_rng(seed);periods=[str(x) for x in range(7)]
    adoption=[2]*7+[3]*9+[5]*8+([None]*11 if never else [])
    rows=[]
    for i,g in enumerate(adoption):
        alpha=rng.normal()
        for t,p in enumerate(periods):
            y=alpha+.4*t+rng.normal()+((t-g+1)*(g/3) if g is not None and t>=g else 0)
            rows.append(dict(id=str(i),periodo=p,adopcion=None if g is None else str(g),y=y))
    op=dict(periodos=periods,control=control,identidadVerificada=True,fuenteIdentidad="fixture",disenoConfirmado=True)
    cases.append(dict(rows=rows,op=op))
script="""const D=require(process.argv[1]),fs=require('fs');console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(c=>D.estimar(c.rows,c.op))))"""
actual=json.loads(subprocess.check_output(["node","-e",script,str(ROOT/"did_escalonado.js")],input=json.dumps(cases).encode()))
count=0
for c,a in zip(cases,actual,strict=True):
    rows=c["rows"];ctrl=c["op"]["control"];expected={}
    for cell in a["celdas"]:
        g=int(cell["cohorte"]);t=int(cell["periodo"]);base=g-1
        treated={r["id"] for r in rows if r["adopcion"]==str(g)}
        controls={r["id"] for r in rows if r["adopcion"] is None or (ctrl=="no_tratado_aun" and r["adopcion"]!=str(g) and int(r["adopcion"])>max(t,base))}
        assert len(treated)==cell["n_tratado"] and len(controls)==cell["n_control"]
        if len(controls)<2:
            assert cell["att"] is None;continue
        if t==base:ref=0.
        else:
            sel=[r for r in rows if r["id"] in treated|controls and r["periodo"] in (str(t),str(base))]
            X=np.array([[1,int(r["id"] in treated),int(r["periodo"]==str(t)),int(r["id"] in treated and r["periodo"]==str(t))] for r in sel])
            y=np.array([r["y"] for r in sel])
            ref=np.linalg.lstsq(X,y,rcond=None)[0][-1]
        np.testing.assert_allclose(cell["att"],ref,rtol=1e-9,atol=1e-9)
        expected.setdefault(t-g,[]).append((ref,len(treated)));count+=1
    for e in a["eventos"]:
        v=expected.get(e["evento"],[])
        if not v:assert e["att"] is None
        else:np.testing.assert_allclose(e["att"],sum(x*w for x,w in v)/sum(w for _,w in v),rtol=1e-9,atol=1e-9)
    assert a["se"] is None
print(f"DiD escalonado: {len(cases)} paneles, {count} contrastes grupo-tiempo independientes OK")
