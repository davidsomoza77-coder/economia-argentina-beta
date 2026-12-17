"""Procesa las bases individuales de la EPH (INDEC) y genera:
 - eph_series.json: indicadores nacionales por trimestre
 - eph_aglo.json: panel aglomerado x trimestre
 - microdatos/eph_YYYYTq.json: microdatos compactos de los trimestres recientes
"""
import glob, json, os, re, sys
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.environ.get("ECOARG_EPH", os.path.join(HERE, "eph_raw"))
OUT = os.environ.get("ECOARG_OUT", HERE)
MICRO_Q = sys.argv[1].split(",") if len(sys.argv) > 1 else []

COLS = ["ANO4", "TRIMESTRE", "AGLOMERADO", "REGION", "PONDERA", "CH04", "CH06", "NIVEL_ED", "ESTADO", "CAT_OCUP",
        "PP07H", "P21", "PONDIIO", "PP3E_TOT", "PP3F_TOT", "IPCF", "PONDIH"]

def load(path):
    df = pd.read_csv(path, sep=";", dtype=str, encoding="latin1", usecols=lambda c: c.strip().upper() in COLS)
    df.columns = [c.strip().upper() for c in df.columns]
    for c in df.columns:
        df[c] = pd.to_numeric(df[c].str.strip().str.replace(",", ".", regex=False), errors="coerce")
    return df

def wmean(x, w):
    return float(np.sum(x * w) / np.sum(w)) if np.sum(w) > 0 else None

def wquant(x, w, q):
    o = np.argsort(x); x, w = np.asarray(x)[o], np.asarray(w)[o]; c = np.cumsum(w)
    return float(x[np.searchsorted(c, q * c[-1])])

def gini(x, w):
    o = np.argsort(x); x, w = np.asarray(x, float)[o], np.asarray(w, float)[o]
    cw = np.cumsum(w) / w.sum(); cy = np.cumsum(x * w) / np.sum(x * w)
    return float(1 - np.sum((cw - np.r_[0, cw[:-1]]) * (cy + np.r_[0, cy[:-1]])))

def indicators(d):
    p14 = d[d.CH06 >= 14]
    act = d[d.ESTADO.isin([1, 2])]; oc = d[d.ESTADO == 1]; des = d[d.ESTADO == 2]
    pob = d[d.ESTADO.isin([1, 2, 3, 4])]
    asal = oc[(oc.CAT_OCUP == 3) & oc.PP07H.isin([1, 2])]
    r = {
        "act": float(act.PONDERA.sum() / pob.PONDERA.sum() * 100),
        "emp": float(oc.PONDERA.sum() / pob.PONDERA.sum() * 100),
        "des": float(des.PONDERA.sum() / act.PONDERA.sum() * 100) if act.PONDERA.sum() else None,
        "inf": float(asal[asal.PP07H == 2].PONDERA.sum() / asal.PONDERA.sum() * 100) if len(asal) else None,
    }
    inc = oc[(oc.P21 > 0) & (oc.PONDIIO > 0)]
    def m(sub):
        return wmean(sub.P21.values, sub.PONDIIO.values) if len(sub) >= 20 else None
    r["y_oc"] = m(inc)
    r["y_med"] = wquant(inc.P21.values, inc.PONDIIO.values, 0.5) if len(inc) >= 20 else None
    a = inc[inc.CAT_OCUP == 3]
    r["y_f"] = m(a[a.PP07H == 1]); r["y_i"] = m(a[a.PP07H == 2]); r["y_cp"] = m(inc[inc.CAT_OCUP == 2])
    h = d[(d.PONDIH > 0) & (d.IPCF >= 0)]
    if len(h) > 100:
        r["gini"] = gini(h.IPCF.values, h.PONDIH.values)
        x, w = h.IPCF.values, h.PONDIH.values
        o = np.argsort(x); x, w = x[o], w[o]; c = np.cumsum(w) / w.sum(); dec = np.minimum(9, (np.r_[0, c[:-1]] * 10).astype(int))
        tot = np.sum(x * w); r["dec"] = [float(np.sum(x[dec == k] * w[dec == k]) / tot * 100) for k in range(10)]
        r["ipcf_med"] = wquant(x, w, 0.5)
    r["n"] = int(len(d)); r["n_inc"] = int(len(inc)); r["noresp"] = float((oc.P21 == -9).mean() * 100) if len(oc) else None
    return r

files = sorted(set(glob.glob(RAW + "/**/*", recursive=True)))
files = [f for f in files if os.path.isfile(f) and re.search(r"(individual|personas)", os.path.basename(f), re.I)]
nat, agl, done = {}, [], set()
for f in files:
    d = load(f)
    y, t = int(d.ANO4.mode()[0]), int(d.TRIMESTRE.mode()[0]); key = f"{y}T{t}"
    if key in done: continue
    done.add(key)
    nat[key] = indicators(d)
    nat[key]["reg"] = {int(rg): indicators(g) for rg, g in d.groupby("REGION")}
    for a, g in d.groupby("AGLOMERADO"):
        ii = indicators(g); ii.pop("dec", None); ii.update({"q": key, "ag": int(a), "rg": int(g.REGION.mode()[0])}); agl.append(ii)
    if key in MICRO_Q:
        m = d[d.CH06 >= 14].copy()
        hrs = (m.PP3E_TOT.where(m.PP3E_TOT < 999, np.nan).fillna(0) + m.PP3F_TOT.where(m.PP3F_TOT < 999, np.nan).fillna(0))
        rec = {
            "ag": m.AGLOMERADO.astype(int).tolist(), "rg": m.REGION.astype(int).tolist(), "sx": m.CH04.astype(int).tolist(),
            "ed": m.CH06.astype(int).tolist(), "ne": m.NIVEL_ED.fillna(9).astype(int).tolist(), "es": m.ESTADO.astype(int).tolist(),
            "co": m.CAT_OCUP.fillna(0).astype(int).tolist(), "fo": m.PP07H.fillna(0).astype(int).tolist(),
            "y": m.P21.fillna(0).round(0).astype(int).tolist(), "h": hrs.round(0).astype(int).tolist(),
            "w": m.PONDERA.fillna(0).astype(int).tolist(), "wi": m.PONDIIO.fillna(0).astype(int).tolist()
        }
        os.makedirs(OUT + "/microdatos", exist_ok=True)
        with open(f"{OUT}/microdatos/eph_{key}.json", "w") as fh: json.dump(rec, fh, separators=(",", ":"))
    print(key, "n", len(d), "des", round(nat[key]["des"], 1), "inf", round(nat[key]["inf"] or 0, 1), "gini", round(nat[key].get("gini", 0), 3), flush=True)

order = sorted(nat, key=lambda k: (int(k[:4]), int(k[-1])))
def rnd(o):
    if isinstance(o, float): return round(o, 4)
    if isinstance(o, dict): return {k: rnd(v) for k, v in o.items()}
    if isinstance(o, list): return [rnd(v) for v in o]
    return o
# Archivos que carga la plataforma (los JSON se conservan para otros usos)
ser = rnd({"q": order, "nat": [nat[k] for k in order]}); ag = rnd(agl)
json.dump(ser, open(OUT + "/eph_series.json", "w"), separators=(",", ":"))
json.dump(ag, open(OUT + "/eph_aglo.json", "w"), separators=(",", ":"))
open(OUT + "/eph_series.js", "w").write("window.EPH_SERIES=" + json.dumps(ser, separators=(",", ":")) + ";\n")
open(OUT + "/eph_aglo.js", "w").write("window.EPH_AGLO=" + json.dumps(ag, separators=(",", ":")) + ";\n")
print("trimestres", len(order), order[0], order[-1])
