import datetime as dt, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from actualizar_cotizaciones import ajustar_divisiones, EVENTOS_ACCIONES
from motor.calendario_ny import poscierre
a,b=dt.date(2026,7,31),dt.date(2026,8,3)
h={a:81225,b:8105}
x,e=ajustar_divisiones(h,confirmados=EVENTOS_ACCIONES['YPFD']);assert x[a]==8122.5 and e[0][1]==10
x,e=ajustar_divisiones(h);assert x==h and e[0][1] is None
x,e=ajustar_divisiones({a:8122.5,b:8105},confirmados=EVENTOS_ACCIONES['YPFD']);assert x[a]==8122.5 and not e
assert poscierre(dt.datetime(2026,7,8,17,40))==dt.date(2026,7,8)
assert poscierre(dt.datetime(2026,12,17,17,40)) is None
print('5 controles de eventos y horario NY aprobados')
