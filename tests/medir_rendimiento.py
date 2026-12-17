"""Rendimiento de la página con el catálogo actual y con el doble de registros (revisión 11, punto 111).

Mide en Chromium la carga en frío, la memoria del motor de JavaScript, el armado de las series y la búsqueda del explorador
con el data.js publicado y con una copia de data.js que duplica cada serie con sus valores reales (unos 1.000 registros).
Escribe ramas/expansion-lote2/rendimiento.json. Uso: python tests/medir_rendimiento.py
"""
import http.server, json, os, re, shutil, socketserver, subprocess, sys, tempfile, threading, time
from functools import partial

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def servir(d, port):
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    socketserver.TCPServer.allow_reuse_address = True
    s = socketserver.TCPServer(("127.0.0.1", port), partial(Q, directory=d)); threading.Thread(target=s.serve_forever, daemon=True).start()
    return s


def medir(d, port):
    from playwright.sync_api import sync_playwright
    s = servir(d, port)
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(args=["--enable-precise-memory-info", "--js-flags=--expose-gc"])
            pg = b.new_page(); err = []
            pg.on("pageerror", lambda e: err.append(str(e)))
            t0 = time.time(); pg.goto(f"http://127.0.0.1:{port}/index.html"); pg.wait_for_selector("#coyTiles .tile", timeout=60000); carga = time.time() - t0
            r = pg.evaluate("""() => { if (window.gc) gc(); const t0 = performance.now(); const SR = ECO.buildSeries(ECO_DATA, ECO_CAT); const t1 = performance.now();
                return { heap_mb: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null, series_data: Object.keys(ECO_DATA).length, series_plataforma: Object.keys(SR.S).length, armado_ms: t1 - t0 }; }""")
            pg.evaluate("location.hash='#observatorio'"); pg.wait_for_timeout(300); pg.click("#obsSub button[data-v=cat]"); pg.wait_for_timeout(500)
            t1 = time.time(); pg.fill("#xpQ", "préstamos"); pg.wait_for_function("document.querySelectorAll('#xpTab tbody tr').length > 0", timeout=20000); busqueda = time.time() - t1
            b.close()
        return {"carga_s": round(carga, 2), "heap_mb": round(r["heap_mb"], 1) if r["heap_mb"] else None, "series_data_js": r["series_data"], "series_plataforma": r["series_plataforma"],
                "armado_series_ms": round(r["armado_ms"], 1), "busqueda_s": round(busqueda, 2), "errores": err[:3], "bytes_data_js": os.path.getsize(os.path.join(d, "data.js"))}
    finally:
        s.shutdown(); s.server_close()


def doble(d):
    """data.js con cada serie duplicada (mismos valores reales, otra clave) y el catálogo del navegador a juego."""
    code = ("global.window={};const fs=require('fs');eval(fs.readFileSync('data.js','utf8'));eval(fs.readFileSync('catalogo.js','utf8'));const D=window.ECO_DATA,C=window.ECO_CAT;"
            "for(const k of Object.keys(D)){D[k+'_copia']=Object.assign({},D[k],{nombre:(D[k].nombre||k)+' (copia para medir)'});if(C.series[k])C.series[k+'_copia']=Object.assign({},C.series[k]);}"
            "fs.writeFileSync('data.js','window.ECO_DATA = '+JSON.stringify(D)+';\\n');fs.writeFileSync('catalogo.js','window.ECO_CAT = '+JSON.stringify(C)+';\\n');")
    subprocess.run(["node", "-e", code], cwd=d, check=True)


def main():
    out = {"fecha": time.strftime("%Y-%m-%d %H:%M")}
    out["catalogo_actual"] = medir(ROOT, 8781)
    tmp = tempfile.mkdtemp(prefix="ecoarg_rend_"); c = os.path.join(tmp, "ecoarg")
    shutil.copytree(ROOT, c, ignore=shutil.ignore_patterns("crudos", "releases", "ramas", "__pycache__", "*.zip", "microdatos", "nativas"))
    for x in ("microdatos", "nativas"):
        if os.path.exists(os.path.join(ROOT, x)):
            os.symlink(os.path.join(ROOT, x), os.path.join(c, x))
    doble(c)
    out["registros_duplicados"] = medir(c, 8782)
    shutil.rmtree(tmp, ignore_errors=True)
    json.dump(out, open(os.path.join(ROOT, "ramas", "expansion-lote2", "rendimiento.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
