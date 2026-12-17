"""Contraste de motores de la plataforma con implementaciones independientes en scipy.

Resuelve con scipy los mismos problemas que resuelven los motores en JavaScript, con otro método (sistema completo de ecuaciones
u optimización numérica), y compara. Requiere node. Uso: python tests/contraste_scipy.py
"""
import json, os, subprocess, sys
import numpy as np
from scipy import optimize

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OK, FAIL = [], []


def check(n, c, d=""):
    (OK if c else FAIL).append(n); print(("  ok    " if c else "  FALLA ") + n + ("" if c else f"  → {d}"))


def js(expr):
    code = ("const fs=require('fs'),vm=require('vm');const ctx={};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);"
            "for(const f of ['core.js','core2.js','core3.js','core4.js','core5.js'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx);"
            f"const E=ctx.ECO;console.log(JSON.stringify({expr}));")
    return json.loads(subprocess.run(["node", "-e", code], cwd=HERE, capture_output=True, text=True, check=True).stdout)


# Harberger: sistema completo (r, QX, QY) con vaciamiento de capital y trabajo y demanda CES, sin pasar por la ecuación reducida
def cost(a, s, w, r):
    if abs(s - 1) < 1e-9:
        c = (r / a) ** a * (w / (1 - a)) ** (1 - a); return c, a * c / r, (1 - a) * c / w
    c = (a ** s * r ** (1 - s) + (1 - a) ** s * w ** (1 - s)) ** (1 / (1 - s))
    return c, a ** s * (c / r) ** s, (1 - a) ** s * (c / w) ** s


def harb_scipy(q):
    def F(x):
        r, QX, QY = np.exp(x)
        cX, kX, lX = cost(q["aX"], q["sX"], 1, r * (1 + q["tau"])); cY, kY, lY = cost(q["aY"], q["sY"], 1, r)
        return [kX * QX + kY * QY - q["K"], lX * QX + lY * QY - q["L"], np.log(QX / QY) - np.log(q["b"] / (1 - q["b"]) * (cX / cY) ** (-q["eps"]))]
    sol = optimize.root(F, np.log([1.0, 50.0, 50.0]), method="hybr", tol=1e-13)
    return sol.success, np.exp(sol.x)


rng = np.random.default_rng(56)
casos = [dict(sX=1, sY=1, eps=1, aX=0.5, aY=0.5, b=0.5, K=100, L=100, tau=0)]
for _ in range(25):
    casos.append(dict(sX=float(rng.uniform(0.3, 1.9)), sY=float(rng.uniform(0.3, 1.9)), eps=float(rng.uniform(0.3, 2.8)), aX=float(rng.uniform(0.15, 0.85)),
                      aY=float(rng.uniform(0.15, 0.85)), b=0.5, K=100, L=100, tau=float(rng.uniform(0, 1))))
res = js("[" + ",".join(f"E.harberger({json.dumps(c)})" for c in casos) + "].map(r=>r.err?null:[r.s1.r,r.s1.QX,r.s1.QY])")
peor = 0; nf = 0
for c, rj in zip(casos, res):
    ok, xs = harb_scipy(c)
    if not ok or rj is None:
        nf += 1; continue
    peor = max(peor, max(abs(a - b) / abs(b) for a, b in zip(rj, xs)))
check(f"Harberger: {len(casos) - nf} equilibrios coinciden con el sistema completo resuelto por scipy (diferencia relativa máxima {peor:.1e})", peor < 1e-7 and nf == 0, (peor, nf))
check("Harberger con tecnologías iguales (caso simétrico): r = 1, precios 2, QX = QY = 50", abs(res[0][0] - 1) < 1e-9 and abs(res[0][1] - 50) < 1e-7 and abs(res[0][2] - 50) < 1e-7, res[0])

# Ramsey: minimizar la pérdida total sujeta a la recaudación con SLSQP
eps = [0.3, 0.8, 1.6]; A = 100.0; R = 30.0
def cs(e, t): return A * np.log(1 + t) if abs(e - 1) < 1e-12 else A * ((1 + t) ** (1 - e) - 1) / (1 - e)
def rev(t): return sum(ti * A * (1 + ti) ** (-e) for ti, e in zip(t, eps))
def dwl(t): return sum(cs(e, ti) - ti * A * (1 + ti) ** (-e) for ti, e in zip(t, eps))
sol = optimize.minimize(dwl, [0.1, 0.1, 0.1], constraints=[{"type": "eq", "fun": lambda t: rev(t) - R}], bounds=[(0, 5)] * 3, method="SLSQP", options={"ftol": 1e-14, "maxiter": 500})
rj = js(f"E.ramseyTax({{eps:{eps},A:[100,100,100],R:{R}}}).tR")
check("Ramsey: las alícuotas coinciden con la optimización numérica de scipy", sol.success and max(abs(a - b) for a, b in zip(rj, sol.x)) < 1e-5, (rj, list(sol.x)))

# Stackelberg: maximización del líder con scipy (acotada) sobre la respuesta del seguidor
peor = 0
for _ in range(60):
    a, b, c1, c2 = rng.uniform(10, 200), rng.uniform(0.2, 3), rng.uniform(0, 120), rng.uniform(0, 120)
    br2 = lambda q: max(0.0, (a - c2 - b * q) / (2 * b))
    f = lambda q: -((a - b * (q + br2(q)) - c1) * q)
    grid = np.linspace(0, a / b * 1.2, 4001); q0 = grid[np.argmin([f(x) for x in grid])]
    s = optimize.minimize_scalar(f, bounds=(max(0, q0 - a / b / 1000), q0 + a / b / 1000), method="bounded", options={"xatol": 1e-10})
    vs = max(0.0, -s.fun)
    vj = js(f"E.stackelberg({{a:{a},b:{b},c1:{c1},c2:{c2}}}).pi1")
    peor = max(peor, vs - vj)
check(f"Stackelberg: el beneficio del líder nunca queda por debajo del óptimo numérico de scipy (máximo faltante {peor:.1e})", peor < 1e-6, peor)

print(f"\n{len(OK)} pasaron, {len(FAIL)} fallaron.")
sys.exit(1 if FAIL else 0)
