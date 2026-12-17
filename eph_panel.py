"""Segunda pasada sobre las bases de la EPH:
 - microdatos/eph_YYYYTq.js con variables adicionales (hijos en el hogar, parentesco, tiempo de búsqueda, jubilación)
 - eph_trans.js: matrices de transición laboral entre trimestres consecutivos (personas que se repiten en la muestra)
 - eph_desoc.js: panel de desocupados en t observados en t+1 (duración del desempleo en tiempo discreto)
"""
import glob, json, os, re, sys
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.environ.get("ECOARG_EPH", os.path.join(HERE, "eph_raw")); OUT = os.environ.get("ECOARG_OUT", HERE)
MICRO_Q = sys.argv[1].split(",")
COLS = ["CODUSU", "NRO_HOGAR", "COMPONENTE", "ANO4", "TRIMESTRE", "AGLOMERADO", "REGION", "PONDERA", "CH03", "CH04", "CH06", "NIVEL_ED",
        "ESTADO", "CAT_OCUP", "PP07H", "P21", "PONDIIO", "PP3E_TOT", "PP3F_TOT", "PP10A", "V2_M", "V2_01_M", "V2_02_M", "V2_03_M"]
NUM = [c for c in COLS if c != "CODUSU"]

def load(path):
    df = pd.read_csv(path, sep=";", dtype=str, encoding="latin1", usecols=lambda c: c.strip().upper() in COLS)
    df.columns = [c.strip().upper() for c in df.columns]
    df["CODUSU"] = df.CODUSU.str.strip()
    for c in NUM:
        if c in df: df[c] = pd.to_numeric(df[c].str.strip().str.replace(",", ".", regex=False), errors="coerce")
    for c in ["PP10A", "V2_M", "V2_01_M", "V2_02_M", "V2_03_M"]:
        if c not in df: df[c] = np.nan
    df["JUB"] = (df[["V2_M", "V2_01_M", "V2_02_M", "V2_03_M"]].fillna(0) > 0).any(axis=1).astype(int)
    return df

def state(d):  # 0 formal, 1 informal asalariado, 2 independiente, 3 desocupado, 4 inactivo
    s = pd.Series(np.nan, index=d.index)
    oc = d.ESTADO == 1
    s[oc & (d.CAT_OCUP == 3) & (d.PP07H == 1)] = 0
    s[oc & (d.CAT_OCUP == 3) & (d.PP07H == 2)] = 1
    s[oc & s.isna()] = 2
    s[d.ESTADO == 2] = 3; s[d.ESTADO == 3] = 4
    return s

files = [f for f in glob.glob(RAW + "/**/*", recursive=True) if os.path.isfile(f) and re.search(r"(individual|personas)", os.path.basename(f), re.I)]
Q = {}
for f in files:
    d = load(f); key = f"{int(d.ANO4.mode()[0])}T{int(d.TRIMESTRE.mode()[0])}"
    if key in Q: continue
    d["HH"] = d.CODUSU + "_" + d.NRO_HOGAR.astype(int).astype(str)
    d["PID"] = d.HH + "_" + d.COMPONENTE.astype(int).astype(str)
    g = d.groupby("HH").CH06
    d["K5"] = g.transform(lambda a: int((a < 6).sum())); d["K14"] = g.transform(lambda a: int((a < 14).sum()))
    d["ST"] = state(d)
    Q[key] = d
    print("cargado", key, len(d), flush=True)

order = sorted(Q, key=lambda k: (int(k[:4]), int(k[-1])))
def nxt(k): y, t = int(k[:4]), int(k[-1]); return f"{y + (t == 4)}T{1 if t == 4 else t + 1}"

# Microdatos ampliados
for key in MICRO_Q:
    d = Q[key]; m = d[d.CH06 >= 14]
    hrs = (m.PP3E_TOT.where(m.PP3E_TOT < 999).fillna(0) + m.PP3F_TOT.where(m.PP3F_TOT < 999).fillna(0))
    hh_codes = {h: i for i, h in enumerate(m.HH.unique())}
    rec = {
        "ag": m.AGLOMERADO.astype(int).tolist(), "rg": m.REGION.astype(int).tolist(), "sx": m.CH04.astype(int).tolist(),
        "ed": m.CH06.astype(int).tolist(), "ne": m.NIVEL_ED.fillna(9).astype(int).tolist(), "es": m.ESTADO.astype(int).tolist(),
        "co": m.CAT_OCUP.fillna(0).astype(int).tolist(), "fo": m.PP07H.fillna(0).astype(int).tolist(),
        "y": m.P21.fillna(0).round(0).astype(int).tolist(), "h": hrs.round(0).astype(int).tolist(),
        "w": m.PONDERA.fillna(0).astype(int).tolist(), "wi": m.PONDIIO.fillna(0).astype(int).tolist(),
        "pa": m.CH03.fillna(0).astype(int).tolist(), "k5": m.K5.astype(int).tolist(), "k14": m.K14.astype(int).tolist(),
        "du": m.PP10A.fillna(0).astype(int).tolist(), "jb": m.JUB.astype(int).tolist(),
        "hh": [hh_codes[h] for h in m.HH]
    }
    with open(f"{OUT}/microdatos/eph_{key}.js", "w") as fh:
        fh.write('(window.EPH_Q=window.EPH_Q||{})["%s"]=%s;\n' % (key, json.dumps(rec, separators=(",", ":"))))
    print("micro", key, len(m), flush=True)

if os.environ.get("SOLO_MICRO"): sys.exit(0)
# Transiciones y panel de desocupados
trans, un = [], {k: [] for k in ["q", "du", "out", "sx", "ed", "ne", "rg", "w"]}
for k in order:
    k2 = nxt(k)
    if k2 not in Q: continue
    a = Q[k][Q[k].CH06 >= 14][["PID", "CH04", "CH06", "ST", "PONDERA", "PP10A", "NIVEL_ED", "REGION"]]
    b = Q[k2][["PID", "CH04", "CH06", "ST"]]
    m = a.merge(b, on="PID", suffixes=("", "_2"))
    m = m[(m.CH04 == m.CH04_2) & ((m.CH06_2 - m.CH06).between(-1, 2))].dropna(subset=["ST", "ST_2"])
    def mat(z):
        M = np.zeros((5, 5))
        for (i, j), w in z.groupby(["ST", "ST_2"]).PONDERA.sum().items(): M[int(i), int(j)] = w
        return [[round(float(v)) for v in r] for r in M]
    trans.append({"q": k, "n": int(len(m)), "tot": mat(m), "muj": mat(m[m.CH04 == 2]), "var": mat(m[m.CH04 == 1])})
    u = m[(m.ST == 3) & m.PP10A.between(1, 5)]
    for _, r in u.iterrows():
        un["q"].append(order.index(k)); un["du"].append(int(r.PP10A)); un["out"].append(int(0 if r.ST_2 <= 2 else (1 if r.ST_2 == 3 else 2)))
        un["sx"].append(int(r.CH04)); un["ed"].append(int(r.CH06)); un["ne"].append(int(r.NIVEL_ED) if r.NIVEL_ED == r.NIVEL_ED else 9); un["rg"].append(int(r.REGION)); un["w"].append(int(r.PONDERA))
    print("par", k, k2, "pareados", len(m), "desocupados", len(u), flush=True)

open(OUT + "/eph_trans.js", "w").write("window.EPH_TRANS=" + json.dumps(trans, separators=(",", ":")) + ";\n")
un["qs"] = order
open(OUT + "/eph_desoc.js", "w").write("window.EPH_DESOC=" + json.dumps(un, separators=(",", ":")) + ";\n")
print("listo", len(trans), len(un["q"]))
