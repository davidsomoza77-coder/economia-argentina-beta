import importlib.util,io,pathlib,zipfile
root=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("recuperar",root/"tools-beta/recuperar_eph.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def fixture(year=2016,extra=False):
    cols=sorted(m.REQUIRED)
    vals={k:"1" for k in cols};vals.update(ANO4=str(year),TRIMESTRE="2",CH06="35",CAT_OCUP="3",PP07H="1",P21="100,50",PONDIIO="2",PP3E_TOT="40",PP3F_TOT="999")
    row=";".join(vals[k] for k in cols)
    f=io.BytesIO()
    with zipfile.ZipFile(f,"w") as z:
        data=";".join(cols)+"\n"+(row+"\n")*1001
        z.writestr("usu_individual.txt",data)
        if extra:z.writestr("otra_individual.txt",data)
    return f.getvalue()
rows,r=m.convert(fixture(),2016,2)
assert r["n_total"]==1001 and r["n_inc"]==1001 and r["y_oc"]==100.5 and r["y_med"]==100.5
assert rows["h"][0]==40 and len(rows["y"])==1001 and "CODUSU" not in rows
for raw in (fixture(2017),fixture(extra=True)):
    try:m.convert(raw,2016,2)
    except ValueError:pass
    else:raise AssertionError("Debió rechazar período o archivo ambiguo")
print("Recuperación EPH: archivo individual, período, ponderación y rechazo de ambigüedad OK")
