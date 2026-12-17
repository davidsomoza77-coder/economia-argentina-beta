"""Un trabajo del servicio local (revisión 12, punto 110): corre en un proceso aparte, con límite de tiempo y de memoria.
Uso interno: python motor/trabajo.py pedido.json resultado.json limite_segundos [--sin-cache]
Llama a las mismas funciones que la línea de comandos (estimar.estimar y estimar_vecm.estimar) y escribe el resultado de forma
atómica. Códigos: los mismos que la línea de comandos."""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def main():
    entrada, salida, limite = sys.argv[1], sys.argv[2], int(sys.argv[3])
    cache = "--sin-cache" not in sys.argv
    p = json.load(open(entrada, encoding="utf-8"))
    if p["tipo"] == "arima":
        import estimar
        c, r = estimar.estimar(p["especificacion"], limite, None, cache)
    else:
        import estimar_vecm
        c, r = estimar_vecm.estimar(p["especificacion"], limite, None, cache)
    if c:
        print(r); return c
    import series_temporales as M
    M.escribir_atomico(salida, json.dumps(r, ensure_ascii=False, allow_nan=False))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
