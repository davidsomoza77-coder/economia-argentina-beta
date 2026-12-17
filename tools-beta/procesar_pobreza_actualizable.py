"""Pobreza e indigencia con las bases individuales de la EPH y las canastas regionales del INDEC.
Genera:
 - eph_pobreza.js: tasas trimestrales y semestrales (personas y hogares), brecha y severidad, por región y aglomerado
 - microdatos/hog_YYYYTq.js: hogares de los trimestres recientes para simular transferencias en el navegador
Método: hogar pobre si su ingreso total familiar (ITF) es menor que la CBT regional promedio del trimestre
multiplicada por los adultos equivalentes del hogar (tabla del INDEC). Ponderador PONDIH.
"""
import glob, json, os, re, sys
import numpy as np, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from datos_extra import CBT, CBA
from canastas_eph import quarterly, fetch_official

# Uso: python procesar_pobreza.py [carpeta con las bases de la EPH] [carpeta de salida]
# Por defecto: ./eph_raw (o la variable de entorno ECOARG_EPH) y la carpeta del script.
RAW = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("ECOARG_EPH", os.path.join(HERE, "eph_raw"))
OUT = sys.argv[2] if len(sys.argv) > 2 else HERE
# Puntos oficiales del INDEC (pobreza de personas, semestral) para cuantificar la diferencia con la réplica
OFICIAL = {"2016S2": 30.3, "2023S2": 41.7, "2024S1": 52.9, "2024S2": 38.1, "2025S1": 31.6, "2025S2": 28.2, "2026S1": 32.3}
MICRO_Q = ["2024T2", "2024T3", "2024T4", "2025T1", "2025T2", "2025T3", "2025T4", "2026T1", "2026T2"]
COLS = ["CODUSU", "NRO_HOGAR", "ANO4", "TRIMESTRE", "AGLOMERADO", "REGION", "CH03", "CH04", "CH06", "ESTADO", "CAT_OCUP", "PP07H",
        "ITF", "PONDIH", "V2_M", "V2_01_M", "V2_02_M", "V2_03_M", "V5_M", "V5_01_M"]
QS = []  # 2T2016 ... 2T2026
y, t = 2016, 2
while (y, t) <= (2026, 2):
    QS.append(f"{y}T{t}"); t += 1
    if t == 5: y, t = y + 1, 1
cbt = {r: dict(zip(QS, map(float, s.split()))) for r, s in CBT.items()}
cba = {r: dict(zip(QS, map(float, s.split()))) for r, s in CBA.items()}

wanted=json.loads(os.environ.get("EPH_POB_QUARTERS","[]"))
extra=[q for q in wanted if q not in QS]
if extra:
    baskets=quarterly(fetch_official(),extra)
    for r in cbt:
        cbt[r].update(baskets["CBT"][r]); cba[r].update(baskets["CBA"][r])
    QS=sorted(set(QS+extra))
MICRO_Q=sorted(set(MICRO_Q+wanted))

# Tabla de adulto equivalente del INDEC (varones, mujeres)
def ae(sex, age):
    if age < 1: return 0.35
    if age <= 9: return [0.37, 0.46, 0.51, 0.55, 0.60, 0.64, 0.66, 0.68, 0.69][age - 1]
    if age <= 17:
        v = {10: (0.79, 0.70), 11: (0.82, 0.72), 12: (0.85, 0.74), 13: (0.90, 0.76), 14: (0.96, 0.76), 15: (1.00, 0.77), 16: (1.03, 0.77), 17: (1.04, 0.77)}[age]
    elif age <= 29: v = (1.02, 0.76)
    elif age <= 45: v = (1.00, 0.77)
    elif age <= 60: v = (1.00, 0.76)
    elif age <= 75: v = (0.83, 0.67)
    else: v = (0.74, 0.63)
    return v[0] if sex == 1 else v[1]

def load(path):
    df = pd.read_csv(path, sep=";", dtype=str, encoding="latin1", usecols=lambda c: c.strip().upper() in COLS)
    df.columns = [c.strip().upper() for c in df.columns]
    df["CODUSU"] = df.CODUSU.str.strip()
    for c in COLS:
        if c == "CODUSU": continue
        if c not in df: df[c] = np.nan
        else: df[c] = pd.to_numeric(df[c].str.strip().str.replace(",", ".", regex=False), errors="coerce")
    return df

def households(d):
    d = d[d.CH03 != 9].copy()  # se excluye el servicio doméstico con cama adentro, como en la metodología oficial
    d["AE"] = [ae(int(s), int(a) if a == a else 30) for s, a in zip(d.CH04, d.CH06)]
    d["JUB"] = (d[["V2_M", "V2_01_M", "V2_02_M", "V2_03_M"]].fillna(0) > 0).any(axis=1).astype(int)
    d["FORM"] = ((d.ESTADO == 1) & (d.CAT_OCUP == 3) & (d.PP07H == 1)).astype(int)
    d["PAT"] = ((d.ESTADO == 1) & (d.CAT_OCUP == 1)).astype(int)
    d["K18"] = (d.CH06 < 18).astype(int); d["K14"] = (d.CH06 < 15).astype(int); d["MAY"] = (d.CH06 >= 65).astype(int)  # K14: 0 a 14 años, el mismo corte que la serie histórica
    g = d.groupby(["CODUSU", "NRO_HOGAR"]).agg(rg=("REGION", "first"), ag=("AGLOMERADO", "first"), itf=("ITF", "first"), w=("PONDIH", "first"),
        ae=("AE", "sum"), n=("AE", "size"), k=("K18", "sum"), k14=("K14", "sum"), may=("MAY", "sum"), jub=("JUB", "sum"), form=("FORM", "sum"), pat=("PAT", "sum")).reset_index()
    g = g[(g.w > 0) & (g.itf >= 0)]
    return g, d

def rates(g, d, q):
    lp = g.rg.map(lambda r: cbt[int(r)][q]) * g.ae; li = g.rg.map(lambda r: cba[int(r)][q]) * g.ae
    poor = g.itf < lp; ind = g.itf < li
    wp = g.w * g.n  # personas
    gap = np.clip(1 - g.itf / lp, 0, None)
    out = {"p": float((wp * poor).sum() / wp.sum() * 100), "i": float((wp * ind).sum() / wp.sum() * 100),
           "ph": float((g.w * poor).sum() / g.w.sum() * 100), "ih": float((g.w * ind).sum() / g.w.sum() * 100),
           "fgt1": float((wp * gap).sum() / wp.sum() * 100), "fgt2": float((wp * gap ** 2).sum() / wp.sum() * 100),
           "brecha": float(((lp - g.itf) * g.w * poor).sum() / (lp * g.w * poor).sum() * 100) if poor.any() else 0.0}
    # pobreza de 0 a 14 años y de mayores de 65
    key = g.set_index(["CODUSU", "NRO_HOGAR"])
    dd = d.join(key[["itf"]].assign(lp=lp.values, li=li.values), on=["CODUSU", "NRO_HOGAR"], how="inner")
    dd = dd[dd.PONDIH > 0]
    for nm, m in (("p014", dd.CH06 < 15), ("p65", dd.CH06 >= 65), ("p1529", (dd.CH06 >= 15) & (dd.CH06 < 30)), ("p3064", (dd.CH06 >= 30) & (dd.CH06 < 65))):
        s = dd[m]; out[nm] = float((s.PONDIH * (s.itf < s.lp)).sum() / s.PONDIH.sum() * 100)
    return out, poor, wp

files = sorted(set(glob.glob(RAW + "/**/*", recursive=True)))
files = [f for f in files if os.path.isfile(f) and re.search(r"(individual|personas)", os.path.basename(f), re.I)]
res, reg, agl, pool, popE = {}, {}, [], {}, {}
for f in files:
    d = load(f)
    y, t = int(d.ANO4.mode()[0]), int(d.TRIMESTRE.mode()[0]); q = f"{y}T{t}"
    if q not in QS or q in res: continue
    g, dd = households(d)
    res[q], poor, wp = rates(g, dd, q)
    reg[q] = {}
    for r, gg in g.groupby("rg"):
        o, _, _ = rates(gg, dd[dd.REGION == r], q); reg[q][int(r)] = {k: o[k] for k in ("p", "i", "p014")}
    for a, gg in g.groupby("ag"):
        lp = gg.rg.map(lambda r: cbt[int(r)][q]) * gg.ae; w = gg.w * gg.n
        agl.append({"q": q, "ag": int(a), "p": round(float((w * (gg.itf < lp)).sum() / w.sum() * 100), 2)})
    pool[q] = (g.assign(q=q), dd.assign(Q=q))
    popE[q] = float((g.w * g.n).sum())
    if q in MICRO_Q:
        elig = ((g.form == 0) & (g.pat == 0) & (g.k > 0)).astype(int)
        rec = {"rg": g.rg.astype(int).tolist(), "ag": g.ag.astype(int).tolist(), "itf": g.itf.round(0).astype(int).tolist(),
               "ae": (g.ae * 100).round(0).astype(int).tolist(), "n": g.n.astype(int).tolist(), "k": g.k.astype(int).tolist(),
               "k14": g.k14.astype(int).tolist(), "may": g.may.astype(int).tolist(), "jub": g.jub.astype(int).tolist(),
               "el": elig.tolist(), "w": g.w.astype(int).tolist(),
               "cbt": {int(r): cbt[int(r)][q] for r in cbt}, "cba": {int(r): cba[int(r)][q] for r in cba}}
        os.makedirs(OUT + "/microdatos", exist_ok=True)
        with open(f"{OUT}/microdatos/hog_{q}.js", "w") as fh:
            fh.write(f"window.EPH_HOG=window.EPH_HOG||{{}};window.EPH_HOG['{q}']=" + json.dumps(rec, separators=(",", ":")) + ";\n")
    print(q, "pobreza", round(res[q]["p"], 1), "indigencia", round(res[q]["i"], 1), "niños", round(res[q]["p014"], 1), flush=True)

order = [q for q in QS if q in res]
# Semestres: se juntan los dos trimestres, como hace el INDEC
sem = {}
for q in order:
    y, t = int(q[:4]), int(q[-1]); s = f"{y}S{1 if t <= 2 else 2}"; sem.setdefault(s, []).append(q)
semr = {}
for s, qs in sem.items():
    if len(qs) < 2: continue
    gs = pd.concat([pool[q][0] for q in qs]); ds = pd.concat([pool[q][1] for q in qs])
    lp = np.array([cbt[int(r)][q] for r, q in zip(gs.rg, gs.q)]) * gs.ae.values
    li = np.array([cba[int(r)][q] for r, q in zip(gs.rg, gs.q)]) * gs.ae.values
    wp = (gs.w * gs.n).values
    semr[s] = {"p": float((wp * (gs.itf.values < lp)).sum() / wp.sum() * 100), "i": float((wp * (gs.itf.values < li)).sum() / wp.sum() * 100),
               "ph": float((gs.w.values * (gs.itf.values < lp)).sum() / gs.w.sum() * 100)}
    # Sensibilidad a la línea: pobreza con la canasta 1% y 2% más baja o más alta, y factor de la línea que iguala el dato oficial
    rate = lambda f: float((wp * (gs.itf.values < lp * f)).sum() / wp.sum() * 100)
    semr[s]["sens"] = {str(f): round(rate(f), 2) for f in (0.98, 0.99, 1.01, 1.02)}
    if s in OFICIAL:
        lo, hi = 0.8, 1.2
        for _ in range(50):
            mid = (lo + hi) / 2
            if rate(mid) < OFICIAL[s]: lo = mid
            else: hi = mid
        semr[s]["fxp"] = round(((lo + hi) / 2 - 1) * 100, 2)  # % en que habría que subir la canasta para igualar el dato oficial
    print(s, {k: (round(v, 1) if isinstance(v, float) else v) for k, v in semr[s].items()})
r4 = lambda o: {k: (round(v, 2) if isinstance(v, float) else v) for k, v in o.items()}
# Metadatos de referencia que no dependen de cargar un trimestre: canasta de cada región por trimestre
# y población representada por los hogares con ingresos válidos (suma de PONDIH por miembros)
meta = {"cbt": {q: {int(r): cbt[int(r)][q] for r in cbt} for q in order}, "pob": {q: popE[q] for q in order if q in popE}, "ref": [q for q in MICRO_Q if q in res][-1]}
outj = {"q": order, "nat": [r4(res[q]) for q in order], "reg": [{str(k): r4(v) for k, v in reg[q].items()} for q in order],
        "sem": {s: r4(v) for s, v in semr.items()}, "agl": agl, "micro": [q for q in MICRO_Q if q in res], "meta": meta}
with open(OUT + "/eph_pobreza.js", "w") as fh:
    fh.write("window.EPH_POB=" + json.dumps(outj, separators=(",", ":")) + ";\n")
