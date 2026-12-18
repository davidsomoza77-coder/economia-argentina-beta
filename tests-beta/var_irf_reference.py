"""Comparar la recursión JS con potencias de la compañera y Cholesky NumPy."""
from pathlib import Path
import itertools
import json
import subprocess

import numpy as np

root = Path(__file__).resolve().parents[1]
cases = []
references = []
# Períodos civiles continuos. Dos escalas físicas, órdenes directos e inversos,
# p = 1, 2, 4 y dimensiones distintas. Innovaciones correlacionadas.
for k, p, reverse, scale in itertools.product((2, 3, 6), (1, 2, 4), (False, True), (1., 1.e-8)):
    rng = np.random.default_rng(7000 + k*100 + p)
    H = 12
    Y = np.zeros((240, k))
    A = rng.normal(scale=.06, size=(k,k)) + np.eye(k)*.35
    for t in range(2, len(Y)):
        Y[t] = A @ Y[t-1] + .18*Y[t-2] + rng.normal(size=k) + rng.normal()*.8
    factors = np.ones(k)
    factors[0] = scale
    dates = [f"{1995+i//12}-{i%12+1:02d}-01" for i in range(len(Y))]
    series = [dict(meta=dict(id=str(i), frecuencia="R/P1M"),
                   observaciones=list(zip(dates,(Y[:,i]*factors[i]).tolist()))) for i in range(k)]
    order = list(range(k))
    if reverse:
        order.reverse()
    cases.append(dict(series=series, op=dict(p=p, impulsos=dict(horizonte=H, orden=order))))
    # La referencia vuelve a estimar en el orden recursivo. Las conversiones
    # de unidad se aplican al final, separadas del cálculo de la dinámica.
    Z = Y[:,order]
    X = np.column_stack([np.ones(len(Z)-p)] + [Z[p-r:-r] for r in range(1,p+1)])
    B = np.linalg.lstsq(X,Z[p:],rcond=None)[0]
    err = Z[p:] - X@B
    cov = err.T@err/(len(err)-X.shape[1])
    C = np.zeros((k*p,k*p))
    C[:k,:] = B[1:,:].T
    if p > 1:
        C[k:,:-k] = np.eye(k*(p-1))
    L = np.linalg.cholesky(cov)
    irf = np.array([np.linalg.matrix_power(C,h)[:k,:k] @ L for h in range(H+1)])
    cum = np.cumsum(irf[:-1]**2,axis=0)
    fevd = cum / cum.sum(axis=2,keepdims=True)
    references.append((cov,irf,fevd,factors[order],order))

script = r"""
const assert=require("node:assert/strict"),dir=process.argv[1];
global.window=global;require(dir+"/core.js");
const N=require(dir+"/motor_nativo.js");
const cases=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
const calc=({series,op})=>N.estimarVAR(ECO,series,[],op);
const {series,op}=cases[0];
assert.equal(calc({series,op:{}}).resultado.dinamica,undefined);
for(const h of [0,121,1.5,NaN,Infinity,"2"])
 assert.throws(()=>calc({series,op:{impulsos:{horizonte:h,orden:[0,1]}}}),/horizonte/);
for(const ord of [[1,1],[-1,0],[2,1],[0],["0",1],[0,,],null])
 assert.throws(()=>calc({series,op:{impulsos:{horizonte:1,orden:ord}}}),/orden recursivo/);
const gap=structuredClone(series);gap[1].observaciones[16][1]=null;
assert.throws(()=>calc({series:gap,op}),/huecos/);
const constructed=structuredClone(series);
constructed[0].meta.conversion={naturaleza:"estimado",desde:"R/P1Y"};
assert.throws(()=>calc({series:constructed,op}),/aceptá expresamente/);
const q=calc({series:constructed,op:{...op,exploratorio:true,inferenciaConvencional:true}});
assert.equal(q.riesgo_metodologico.inferencia,"omitida");
assert.equal(q.resultado.dinamica.estado,"calculada");
const unstable=structuredClone(series);
unstable[1].observaciones.forEach((r,i)=>{r[1]=1.04**i+r[1]});
const u=calc({series:unstable,op}).resultado;
assert.equal(u.stable,false);assert.equal(u.dinamica.estado,"omitida");assert.equal(u.dinamica.irf,undefined);
// Dos procesos diferenciados con el mismo shock escalar => residuos de rango uno.
const singular=structuredClone(series);let a=0,b=0;
for(let i=0;i<series[0].observaciones.length;i++){
 const x=series[0].observaciones[i][1];
 singular[0].observaciones[i][1]=a=.6*a+x;
 singular[1].observaciones[i][1]=b=-.2*b+2*x;
}
const d=calc({series:singular,op}).resultado.dinamica;
assert.equal(d.estado,"omitida");assert.match(d.motivo,/singular/);assert.equal(d.fevd,undefined);
console.log(JSON.stringify(cases.map(c=>calc(c).resultado.dinamica)));
"""
actual = json.loads(subprocess.check_output(["node", "-e", script, str(root)], input=json.dumps(cases).encode()))
for d,(cov,irf,fevd,factors,order) in zip(actual,references,strict=True):
    assert d["estado"] == "calculada", d
    assert d["orden"] == order
    assert d["variables"] == ["V"+str(i+1) for i in order]
    np.testing.assert_allclose(np.array(d["covarianza_residual"])/np.outer(factors,factors),cov,rtol=1e-9,atol=1e-10)
    np.testing.assert_allclose(np.array(d["irf"])/factors[None,:,None],irf,rtol=1e-9,atol=1e-10)
    np.testing.assert_allclose(d["fevd"],fevd,rtol=1e-9,atol=1e-10)
    np.testing.assert_allclose(np.sum(d["fevd"],axis=2),1,rtol=0,atol=1e-12)
    assert np.min(d["fevd"])>=0 and np.max(d["fevd"])<=1
print(f"VAR · {len(actual)} contrastes conjuntos de IRF y FEVD frente a NumPy, órdenes, escalas, estabilidad y singularidad OK")
