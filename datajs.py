"""Actualiza series dentro de data.js sin duplicarlas: si la clave ya existe se reemplaza, si no se agrega al final.
Así los scripts se pueden correr varias veces con el mismo resultado."""
import os, re

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get("ECOARG_DATA", os.path.join(HERE, "data.js"))

ENTRY = re.compile(r"(\w+): (\{[^{}]*\})", re.S)


def upsert(out, path=DATA):
    """out: texto con una o más entradas `clave: { ... }` (sin llaves anidadas)."""
    s = open(path, encoding="utf-8").read().rstrip()
    assert s.endswith("});") or s.endswith("};"), "data.js no termina como se esperaba"
    for key, body in ENTRY.findall(out):
        pat = re.compile(r"(\n\s*)" + re.escape(key) + r": \{[^{}]*\}", re.S)
        if pat.search(s):
            s = pat.sub(lambda m: m.group(1) + key + ": " + body, s, count=1)
        else:
            end = len(s) - (3 if s.endswith("});") else 2)
            s = s[:end].rstrip() + ",\n  " + key + ": " + body + "\n" + s[end:]
    open(path, "w", encoding="utf-8").write(s + "\n")
    return path
