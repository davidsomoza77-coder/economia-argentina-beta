"""Offline runner for the universal temporal-sample contract."""
import argparse
import json
import math
from datetime import date
from pathlib import Path
import numpy as np
import statsmodels
from statsmodels.tsa.arima.model import ARIMA
from statsmodels.tsa.vector_ar.vecm import VECM

def run(req):
    if req.get("version") != 1 or req.get("contrato_muestra") != "ecoarg-muestra-temporal-v1":
        raise ValueError("Contrato no admitido")
    method = req["metodo"]
    if method not in ("ARIMA", "VECM"):
        raise ValueError("Método no admitido")
    y = np.asarray(req["filas"], dtype=float)
    if y.ndim != 2 or not 30 <= len(y) <= 10000 or not np.isfinite(y).all():
        raise ValueError("Muestra inválida")
    n,k = y.shape
    if any(np.all(y[:,j] == y[0,j]) for j in range(k)):
        raise ValueError("Alguna variable es constante en la muestra efectiva")
    if (method == "ARIMA" and k != 1) or (method == "VECM" and not 2 <= k <= 6):
        raise ValueError("Dimensión incompatible")
    dates = [date.fromisoformat(v) for v in req["fechas"]]
    f = req["frecuencia"]
    steps = {"R/P1M":1,"R/P3M":3,"R/P6M":6,"R/P1Y":12}
    if len(dates) != n or f not in steps:
        raise ValueError("Frecuencia no admitida por el ejecutor")
    months = [d.year*12+d.month for d in dates]
    if any(d.day != 1 for d in dates) or any(b-a != steps[f] for a,b in zip(months,months[1:])):
        raise ValueError("Calendario discontinuo")
    if len(req["variables"]) != k:
        raise ValueError("Metadatos incompatibles")
    risk=req.get("riesgo_metodologico")
    estimated=any((v.get("conversion") or {}).get("naturaleza")=="estimado" or (v.get("conversion") or {}).get("cobertura_no_verificada") is True or bool(v.get("revision_frecuencia")) for v in req["variables"])
    if estimated and not (risk and risk.get("aceptacion_explicita") is True):
        raise ValueError("Falta consentimiento explícito")
    infer=not estimated or risk.get("inferencia")=="convencional_condicional_no_validada"
    p=req["parametros"]
    def integer(key,lo,hi):
        v=p[key]
        if type(v) is not int or not lo<=v<=hi:
            raise ValueError("Orden inválido: "+key)
        return v
    if method=="ARIMA":
        order=(integer("p",0,12),integer("d",0,2),integer("q",0,12))
        if n < 5*(order[0]+order[2]+1):
            raise ValueError("Muestra insuficiente para el orden")
        fit=ARIMA(y[:,0],order=order).fit()
        if not fit.mle_retvals.get("converged",False):
            raise ValueError("ARIMA no convergió")
        result={"n":n,"parametros":dict(zip(fit.param_names,fit.params.tolist())),"aic":float(fit.aic),"bic":float(fit.bic),"pronostico_12":fit.forecast(12).tolist()}
        if infer: result["errores_estandar"]=fit.bse.tolist()
    else:
        lag=integer("k_ar_diff",0,12)
        rank=integer("rank",1,k-1)
        if p.get("deterministic")!="ci" or n<5*(k*(lag+1)+1):
            raise ValueError("Especificación VECM no admitida o muestra insuficiente")
        fit=VECM(y,k_ar_diff=lag,coint_rank=rank,deterministic="ci").fit()
        result={"n":int(fit.nobs),"alpha":fit.alpha.tolist(),"beta":fit.beta.tolist(),"gamma":fit.gamma.tolist(),"constante_cointegracion":fit.const_coint.tolist(),"pronostico_12":fit.predict(steps=12).tolist()}
        if infer: result["errores_estandar_alpha"]=fit.stderr_alpha.tolist()
    return {"version":1,"metodo":method,"motor":"statsmodels "+statsmodels.__version__,"solicitud":req,"resultado":result,"advertencia":"No prueba causalidad ni valida automáticamente estacionariedad o rango de cointegración."}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("entrada",type=Path)
    parser.add_argument("salida",type=Path)
    args=parser.parse_args()
    result=run(json.loads(args.entrada.read_text(encoding="utf-8")))
    args.salida.write_text(json.dumps(result,ensure_ascii=False,allow_nan=False),encoding="utf-8")
if __name__=="__main__":
    main()
