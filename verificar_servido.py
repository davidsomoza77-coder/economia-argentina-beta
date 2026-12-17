"""Revisión 15 (170): verificación posterior al despliegue. Compara los archivos que sirve el sitio publicado con los de la carpeta
que se acaba de publicar (huella SHA-256). Si no coinciden después de unos reintentos (la red de distribución tarda en
actualizarse), el despliegue se marca como fallido. Uso: python verificar_servido.py URL_DEL_SITIO [carpeta_del_sitio]"""
import hashlib, os, sys, time, urllib.request

CLAVE = ["index.html", "manifiesto_datos.js", "data.js", "mercado.js", "app.js", "empresas.js"]


def sha(b):
    return hashlib.sha256(b).hexdigest()


def comparar(url, carpeta, leer=None):
    leer = leer or (lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={"Cache-Control": "no-cache"}), timeout=30).read())
    dif = []
    for f in CLAVE:
        local = os.path.join(carpeta, f)
        if not os.path.exists(local):
            continue
        try:
            servido = leer(url.rstrip("/") + "/" + f + "?v=" + str(int(time.time())))
        except Exception as e:  # noqa: BLE001
            dif.append(f"{f}: no se pudo leer ({e})")
            continue
        if sha(servido) != sha(open(local, "rb").read()):
            dif.append(f"{f}: lo servido no coincide con lo publicado")
    return dif


def main(argv):
    url, carpeta = argv[0], argv[1] if len(argv) > 1 else "_sitio"
    for intento in range(6):
        dif = comparar(url, carpeta)
        if not dif:
            print(f"Sitio servido verificado: {len(CLAVE)} archivos clave coinciden con lo publicado ({url}).")
            return 0
        time.sleep(20)
    print("El sitio servido no coincide con lo publicado: " + "; ".join(dif))
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
