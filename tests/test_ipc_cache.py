"""Una sola descarga exitosa por URL, con archivo crudo individual y mismo hash."""
import sys, tempfile, datetime as dt
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import actualizar_datos as a
body=(ROOT/"crudos/indec/ipc/20261217T044129_indec_ipc_p0.csv").read_bytes()
src={"fuente":"indec","id":"ipc","codigo":"0","region":"Nacional"}
now=dt.datetime(2026,12,17,12)
with tempfile.TemporaryDirectory() as tmp, patch.object(a,"CRUDOS",tmp), patch.object(a,"descargar",return_value=(200,body,1)) as d:
    a._CACHE_IPC_CORRIDA.clear()
    p,_,c=a.bajar("ipc",src,"2016-12",None,now)
    q,_,e=a.bajar("ipc_ng_gba",{**src,"region":"GBA"},"2016-12",None,now)
    assert d.call_count==1
    assert c[0]["sha256"]==e[0]["sha256"]
    assert p!=q
    assert len(list(Path(tmp).rglob("*.meta.json")))==2
    a._CACHE_IPC_CORRIDA.clear()
    a.bajar("ipc",src,"2016-12",None,now)
    assert d.call_count==2
print("Caché de corrida: descarga única, series distintas y trazabilidad individual")
