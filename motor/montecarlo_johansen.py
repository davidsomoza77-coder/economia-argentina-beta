"""Informe Monte Carlo del contraste de Johansen (revisión 10, punto 105).

Mide tamaño y potencia de la traza al 5%, con los valores críticos tabulados (resultado estándar) y, cuando corresponde, con los
valores críticos simulados para series sin deriva (alternativa experimental). Diseños: paseos aleatorios con y sin deriva,
innovaciones correlacionadas, tres variables, rango verdadero 1 (tamaño del contraste r ≤ 1 y potencia), ajuste lento, ruptura
en la relación de largo plazo y los tres términos determinísticos. Cada diseño tiene su semilla; las tasas van con intervalos
de Wilson del 95%. No es una garantía general: vale para estos procesos generadores, tamaños y rezagos.
Uso: python motor/montecarlo_johansen.py [--replicas 500]  → motor/montecarlo_johansen.json
"""
import json, math, os, sys, time, warnings

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cointegracion as C  # noqa: E402

warnings.simplefilter("ignore")


def wilson(k, n, z=1.959964):
    p = k / n; d = 1 + z * z / n; c = (p + z * z / (2 * n)) / d; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(c - h, 4), round(c + h, 4)]


def rw(g, T, K, deriva=0.0, rho=0.0):
    S = np.full((K, K), rho) + np.eye(K) * (1 - rho)
    e = g.normal(size=(T, K)) @ np.linalg.cholesky(S).T
    return np.cumsum(e + deriva, axis=0)


def coint(g, T, phi=0.5, beta=2.0, ruptura=0.0, deriva=0.0):
    x = np.cumsum(g.normal(size=T) + deriva); u = np.zeros(T); e = g.normal(size=T)
    for t in range(1, T):
        u[t] = phi * u[t - 1] + e[t]
    if ruptura:
        u[T // 2:] += ruptura
    return np.column_stack([beta * x + u, x])


def coint3(g, T, deriva=0.0):
    x1, x2 = np.cumsum(g.normal(size=T) + deriva), np.cumsum(g.normal(size=T) + deriva); u = np.zeros(T); e = g.normal(size=T)
    for t in range(1, T):
        u[t] = 0.5 * u[t - 1] + e[t]
    return np.column_stack([x1 + 0.5 * x2 + u, x1, x2])


DISENOS = [
    ("tamaño · 2 paseos sin deriva · T = 100", "tamaño", 0, lambda g: rw(g, 100, 2), "co", 101),
    ("tamaño · 2 paseos sin deriva · T = 240", "tamaño", 0, lambda g: rw(g, 240, 2), "co", 102),
    ("tamaño · 2 paseos con deriva · T = 240", "tamaño", 0, lambda g: rw(g, 240, 2, deriva=0.3), "co", 103),
    ("tamaño · innovaciones correlacionadas (ρ = 0,6) sin deriva · T = 240", "tamaño", 0, lambda g: rw(g, 240, 2, rho=0.6), "co", 104),
    ("tamaño · 3 paseos sin deriva · T = 240", "tamaño", 0, lambda g: rw(g, 240, 3), "co", 105),
    ("tamaño de r ≤ 1 · 3 variables con rango verdadero 1 · T = 240", "tamaño", 1, lambda g: coint3(g, 240), "co", 106),
    ("potencia · rango 1, ajuste φ = 0,5 · T = 100", "potencia", 0, lambda g: coint(g, 100), "co", 107),
    ("potencia · rango 1, ajuste φ = 0,5 · T = 240", "potencia", 0, lambda g: coint(g, 240), "co", 108),
    ("potencia · rango 1, ajuste lento φ = 0,9 · T = 240", "potencia", 0, lambda g: coint(g, 240, phi=0.9), "co", 109),
    ("potencia · rango 1 con ruptura de 3 desvíos a mitad de muestra · T = 240", "potencia", 0, lambda g: coint(g, 240, ruptura=3.0), "co", 110),
    ("tamaño · sin términos determinísticos, paseos sin deriva · T = 240", "tamaño", 0, lambda g: rw(g, 240, 2), "n", 111),
    ("tamaño · constante y tendencia, paseos con deriva · T = 240", "tamaño", 0, lambda g: rw(g, 240, 2, deriva=0.3), "lo", 112),
]


def main():
    R = int(sys.argv[sys.argv.index("--replicas") + 1]) if "--replicas" in sys.argv else 500
    t0 = time.time(); filas = []
    for nombre, clase, r0, gen, det, semilla in DISENOS:
        g = np.random.default_rng(semilla); est = sim = nsim = 0
        for _ in range(R):
            Y = gen(g)
            _, filas_, rt, _ = C.decidir_rango(Y, 1, det)
            est += rt > r0
            if r0 == 0:
                _, alt = C.rango_simulado(Y, 1, det)
                if alt:
                    nsim += 1; sim += alt["traza_5"] > 0
        f = {"diseno": nombre, "medida": clase, "hipotesis_nula": f"r ≤ {r0}", "deterministico": det, "semilla": semilla, "replicas": R,
             "rechazo_estandar": round(est / R, 4), "ic95_estandar": wilson(est, R)}
        if nsim:
            f.update({"replicas_con_alternativa": nsim, "rechazo_simulado": round(sim / nsim, 4), "ic95_simulado": wilson(sim, nsim)})
        filas.append(f)
        print(f"{nombre}: estándar {f['rechazo_estandar']:.1%} {f['ic95_estandar']}" + (f" · simulado {f['rechazo_simulado']:.1%} en {nsim}" if nsim else ""), flush=True)
    out = {"generado": time.strftime("%Y-%m-%d %H:%M"), "motor": C.VERSION, "rezagos_k_ar_diff": 1, "nivel": 0.05, "segundos": round(time.time() - t0, 1), "disenos": filas,
           "nota": "Tamaño = tasa de rechazo con la hipótesis nula verdadera (ideal 5%); potencia = tasa de rechazo con la nula falsa. La alternativa simulada se aplica solo al contraste de rango 0 cuando ninguna variable tiene deriva significativa."}
    json.dump(out, open(os.path.join(C.HERE, "montecarlo_johansen.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"{len(filas)} diseños, {R} réplicas cada uno, {out['segundos']} s")


if __name__ == "__main__":
    main()
