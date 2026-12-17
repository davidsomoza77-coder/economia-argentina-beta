"""Vintages de los datos (revisión 13, punto 139): qué valor se conocía de cada período en cada fecha.

Modelo bitemporal mínimo, sin fabricar historia: cada observación guarda el período (period_end), el valor, la fecha en que la
plataforma lo capturó (retrieved_at = fecha del release que lo trajo), el release (vintage_id) y la fecha de publicación de la
fuente (published_at) solo si hay evidencia; hoy las fuentes no la informan por observación, así que queda vacía y la consulta
usa la captura como límite conservador: «se sabía a más tardar en esta fecha», no «se publicó en esta fecha». Cada revisión de
un valor (incluidas las chicas) se agrega como una observación nueva; nada se sobrescribe. No hay vintages anteriores al primer
release de la plataforma (13/12/2026): una consulta con fecha anterior responde que no hay evidencia, en lugar de devolver el
dato revisado como si fuera el de esa fecha.

Uso:
  python vintages.py                       arma vintages/vintages.json desde releases/*/data.js (incremental, sin borrar)
  python vintages.py --as-of SERIE PERIODO FECHA     consulta (FECHA ISO, por ejemplo 2026-12-13T12:00)
  python vintages.py --verificar           comprueba que el archivo sea acumulativo y coherente con los releases
"""
import datetime as dt, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ARCH = os.path.join(HERE, "vintages", "vintages.json")
VERSION = "ecoarg-vintages-v1"
TOL = 1e-9


def leer_data_js(ruta):
    code = "global.window={};eval(require('fs').readFileSync(process.argv[1],'utf8'));const D=window.ECO_DATA,o={};for(const k in D){const s=D[k];if(s&&Array.isArray(s.v))o[k]={start:s.start,f:s.f||'M',v:s.v};}process.stdout.write(JSON.stringify(o))"
    return json.loads(subprocess.run(["node", "-e", code, ruta], capture_output=True, text=True, check=True).stdout)


def periodos(start, f, n):
    if f == "A" or "-" not in str(start):  # anual: el período es el año
        return [str(int(str(start)[:4]) + i) for i in range(n)]
    a, m = map(int, start.split("-")); t = a * 12 + m - 1; paso = 3 if f == "T" else 1
    return [f"{(t + i * paso) // 12}-{(t + i * paso) % 12 + 1:02d}" for i in range(n)]


def fecha_release(rid):
    return dt.datetime.strptime(rid, "%Y%m%dT%H%M%S").isoformat()


def vacio():
    return {"version": VERSION, "nota": "retrieved_at es la fecha de captura de la plataforma (límite conservador); published_at queda vacío sin evidencia de la fuente. No hay vintages anteriores al primer release.",
            "releases": [], "series": {}}


def cargar(ruta=ARCH):
    return json.load(open(ruta, encoding="utf-8")) if os.path.exists(ruta) else vacio()


def agregar_release(V, rid, datos):
    """Agrega las observaciones nuevas o revisadas de un release. Devuelve (nuevas, revisiones)."""
    if rid in V["releases"]:
        return 0, 0
    if V["releases"] and rid < V["releases"][-1]:
        raise ValueError(f"el release {rid} es anterior al último registrado ({V['releases'][-1]}): los vintages solo se agregan hacia adelante")
    nuevas = revisiones = 0; cuando = fecha_release(rid)
    for k, s in datos.items():
        S = V["series"].setdefault(k, {})
        for per, v in zip(periodos(s["start"], s["f"], len(s["v"])), s["v"]):
            if v is None:
                continue
            obs = S.setdefault(per, [])
            if obs and abs(obs[-1][0] - v) <= TOL * max(1.0, abs(v)):
                continue
            revisiones += bool(obs); nuevas += not obs
            obs.append([v, rid, cuando, None])  # valor, vintage_id, retrieved_at, published_at
    V["releases"].append(rid)
    return nuevas, revisiones


FALTA = ("no están los vintages: vintages/vintages.json es un registro operativo que no viaja en el paquete sellado; "
         "se obtiene del repositorio o del ZIP de registros operativos (ECONOMIA_Argentina_registros_operativos.zip)")


def disponible(ruta=ARCH):
    return os.path.exists(ruta)


def as_of(V, serie, periodo, fecha):
    """Valor de SERIE en PERIODO conocido a FECHA (ISO). Devuelve un dict con valor, vintage y rótulo, o el motivo."""
    if not V.get("releases"):
        return {"valor": None, "motivo": FALTA}
    obs = (V["series"].get(serie) or {}).get(periodo)
    if not obs:
        return {"valor": None, "motivo": f"no hay observaciones de {serie} para {periodo}"}
    previas = [o for o in obs if (o[3] or o[2]) <= fecha]
    if not previas:
        return {"valor": None, "motivo": f"sin evidencia de lo que se conocía al {fecha[:16].replace('T', ' ')}: la primera captura de este dato es del {obs[0][2][:16].replace('T', ' ')}; "
                                          "no se usa el dato revisado como si fuera el de esa fecha", "primera_captura": obs[0][2]}
    o = previas[-1]
    return {"valor": o[0], "vintage_id": o[1], "retrieved_at": o[2], "published_at": o[3], "revisiones_posteriores": len(obs) - len(previas),
            "rotulo": "fecha de publicación de la fuente" if o[3] else "fecha de captura de la plataforma (límite conservador: se conocía a más tardar en esta fecha)"}


def construir(raiz=HERE):
    """Agrega los releases que falten (en orden). Lo llama también el actualizador después de publicar un release."""
    arch = os.path.join(raiz, "vintages", "vintages.json"); V = cargar(arch)
    rel = sorted(r for r in os.listdir(os.path.join(raiz, "releases")) if os.path.exists(os.path.join(raiz, "releases", r, "data.js")))
    tot = [0, 0]
    for r in rel:
        if r in V["releases"] or (V["releases"] and r < V["releases"][-1]):
            continue
        n, rv = agregar_release(V, r, leer_data_js(os.path.join(raiz, "releases", r, "data.js"))); tot[0] += n; tot[1] += rv
    os.makedirs(os.path.dirname(arch), exist_ok=True)
    tmp = arch + ".tmp"; json.dump(V, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":")); os.replace(tmp, arch)
    return V, tot


def verificar(V=None):
    V = V or cargar(); err = []
    if V.get("version") != VERSION:
        err.append("versión desconocida")
    if V["releases"] != sorted(V["releases"]):
        err.append("los releases no están en orden")
    for k, S in V["series"].items():
        for per, obs in S.items():
            if [o[2] for o in obs] != sorted(o[2] for o in obs):
                err.append(f"{k} {per}: observaciones fuera de orden"); break
            if any(o[1] not in V["releases"] for o in obs):
                err.append(f"{k} {per}: vintage de un release no registrado"); break
            if any(o[3] is not None for o in obs):
                err.append(f"{k} {per}: published_at sin evidencia de la fuente"); break
    return err


def main(a):
    if "--as-of" in a:
        i = a.index("--as-of"); print(json.dumps(as_of(cargar(), a[i + 1], a[i + 2], a[i + 3]), ensure_ascii=False, indent=1)); return 0
    if "--verificar" in a:
        e = verificar(); print("Vintages: " + ("coherentes." if not e else "\n- " + "\n- ".join(e))); return 1 if e else 0
    V, (n, r) = construir()
    nobs = sum(len(o) for S in V["series"].values() for o in S.values())
    print(f"Vintages: {len(V['releases'])} releases, {len(V['series'])} series, {nobs} observaciones ({n} nuevas y {r} revisiones agregadas en esta corrida).")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
