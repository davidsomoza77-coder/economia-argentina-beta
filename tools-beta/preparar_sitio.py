"""Construcción de la beta con datos validados de su rama de desarrollo, sin publicar archivos internos."""
import argparse, datetime as dt, hashlib, json, pathlib, re, shutil

DATA = {"data.js","datos_meta.js","catalogo.js","mercado.js","cotizaciones.js","prov.js",
        "eph_series.js","eph_aglo.js","eph_trans.js","eph_desoc.js","eph_pobreza.js",
        "manifiesto_datos.js","laboratorio_series.js","cointegracion_resultados.js"}
def leer_js(path, variable):
    s=path.read_text(encoding="utf-8")
    m=re.search(r"window\."+re.escape(variable)+r"\s*=\s*(\{[\s\S]*\});?\s*$",s)
    if not m: raise ValueError(f"No se reconoce {path}")
    return json.loads(m.group(1))
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def copiar(src,dst):
    if not src.is_file(): raise ValueError(f"Falta {src}")
    dst.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(src,dst)
def verificar(motor):
    m=leer_js(motor/"manifiesto_datos.js","ECO_MANIF")
    for nombre,hash_ in m["archivos"].items():
        p=(motor/nombre).resolve()
        if not p.is_relative_to(motor.resolve()) or not p.is_file() or digest(p)!=hash_:
            raise ValueError("Divergencia en datos: "+nombre)
    if hashlib.sha256(json.dumps(m["archivos"],sort_keys=True).encode()).hexdigest()[:20]!=m["id"]:
        raise ValueError("Identidad del manifiesto incoherente")
    return m["id"]
def overlay(web,motor):
    for src in web.glob("*.js"):
        if src.name not in DATA and src.name!="estado_publico.js":
            copiar(src,motor/src.name)
    copiar(web/"index.html",motor/"index.html")
    for src in (web/"tests-beta").glob("*.cjs"):
        copiar(src,motor/"tests-beta"/src.name)
def construir(web,motor,dest,alcance):
    identidad=verificar(motor)
    if dest.exists(): shutil.rmtree(dest)
    dest.mkdir(parents=True)
    copiar(web/"index.html",dest/"index.html")
    for src in web.glob("*.js"):
        if src.name!="estado_publico.js":
            copiar((motor/src.name) if src.name in DATA else src,dest/src.name)
    for d in ["microdatos","nativas","vendor"]:
        shutil.copytree((web if d=="vendor" else motor)/d,dest/d)
    masivo=motor/"series-masivas"
    masa=None
    if (masivo/"manifiesto.json").is_file():
        masa=json.loads((masivo/"manifiesto.json").read_text())
        if masa.get("version")!=2 or not masa.get("series"):raise ValueError("Manifiesto masivo inválido")
        for nombre,info in masa["archivos"].items():
            p=(masivo/nombre).resolve()
            if not p.is_relative_to(masivo.resolve()) or not p.is_file() or p.stat().st_size!=info["bytes"] or digest(p)!=info["sha256"]:
                raise ValueError("Divergencia en catálogo masivo: "+nombre)
            copiar(p,dest/"series-masivas"/nombre)
        copiar(masivo/"manifiesto.json",dest/"series-masivas/manifiesto.json")
    (dest/".nojekyll").write_text("")
    estado=leer_js(web/"estado_publico.js","ECO_ESTADO")
    release=(motor/"releases/ACTUAL").read_text().strip()
    marca=motor/"beta_estado_datos.json"
    estado.update({"datos":identidad,"release":release,"generado":dt.datetime.now(dt.timezone.utc).isoformat(),
        "actualizacion_beta":json.loads(marca.read_text()) if marca.exists() else {"estado":"sin corrida integral validada","release":release},
        "publicacion":{"candidato":identidad,"paquete_desplegado":None,"verificacion_posterior":None},
        "pruebas":{"alcance":"parcial; controles del flujo de actualización","certificacion":False}})
    if masa:
        estado["catalogo_ampliado"]={"id":masa["id"],"series":masa["series"],"estado":masa["estado"]}
        q=dest/"series-masivas/calidad.json"
        if q.is_file():
            perfil=json.loads(q.read_text())
            if perfil["auditadas"]!=masa["series"]:raise ValueError("Perfil de calidad incompleto")
            estado["catalogo_ampliado"]["calidad"]={"fecha":perfil["fecha"],"auditadas":perfil["auditadas"],"vigencia":perfil["vigencia"]}
    (dest/"estado_publico.js").write_text("window.ECO_ESTADO = "+json.dumps(estado,ensure_ascii=False)+";\n",encoding="utf-8")
    # Cada archivo JS lleva una versión derivada de sus bytes. Evita mezclar código y datos de diferentes releases en la caché.
    html=(dest/"index.html").read_text(encoding="utf-8")
    def versionar(m):
        src=m.group(2); p=dest/src
        return m.group(1)+src+"?v="+digest(p)[:16]+m.group(3) if p.is_file() else m.group(0)
    html=re.sub(r'(<script[^>]+src=")([^"?#]+)("[^>]*>)',versionar,html)
    (dest/"index.html").write_text(html,encoding="utf-8")
    for name in re.findall(r'<script[^>]+src="([^"#?]+)',(dest/"index.html").read_text()):
        if not name.startswith("http") and not (dest/name).is_file(): raise ValueError("Script faltante: "+name)
    assert verificar(dest)==identidad
    print(f"Sitio candidato: {sum(p.is_file() for p in dest.rglob('*'))} archivos; release {release}; datos {identidad}; {alcance}")
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("accion",choices=["overlay","construir","verificar"]);p.add_argument("--web",type=pathlib.Path,required=True);p.add_argument("--motor",type=pathlib.Path,required=True);p.add_argument("--dest",type=pathlib.Path);p.add_argument("--alcance",default="sin actualización")
    a=p.parse_args()
    if a.accion=="overlay": overlay(a.web,a.motor)
    elif a.accion=="verificar": print(verificar(a.motor))
    else: construir(a.web,a.motor,a.dest,a.alcance)
