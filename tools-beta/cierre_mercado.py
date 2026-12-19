"""Validar el panel y la historia de la misma rueda antes de guardar una actualización."""
import datetime as dt
import json
import math
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
import time
from zoneinfo import ZoneInfo

ZONA = ZoneInfo("America/Argentina/Buenos_Aires")
SIGNOS = {"acciones": (10, 1), "soberanos": (6, 3)}


def rueda_esperada(ahora, calendario, hora_cierre):
    dia = ahora.date()
    if ahora.time() < hora_cierre:
        dia -= dt.timedelta(days=1)
    for _ in range(15):
        if calendario.estado(dia) == "ausente":
            raise ValueError("Falta calendario de la rueda")
        if calendario.habil(dia):
            return dia
        dia -= dt.timedelta(days=1)
    raise ValueError("No se identificó la última rueda")


def exigir(ok, msg):
    if not ok:
        raise ValueError(msg)


def validar(foto, historias, anterior, dia, universo):
    base = dt.date.fromisoformat(historias["base"])
    resultado = {}
    for segmento, (minimo, col) in SIGNOS.items():
        pane = foto[segmento]
        rueda = pane["rueda"]
        parte = foto["estadoMercado"]["partes"][segmento]
        exigir(parte["codigo"] == 0 and parte["rueda"] == rueda == dia.isoformat(),
               f"{segmento} sin cierre comprobado para {dia}")
        exigir(rueda >= anterior.get(segmento, {}).get("rueda", ""), f"{segmento} retrocede")
        activos = set()
        for fila in pane["filas"]:
            ticker = fila[0]
            exigir(ticker in universo[segmento] and ticker not in activos, "Especie inesperada o repetida")
            activos.add(ticker)
            serie = historias[segmento][ticker]
            ds, vs = serie["d"], serie["v"]
            exigir(ds and len(ds) == len(vs) and all(type(x) is int for x in ds)
                   and all(x < y for x, y in zip(ds, ds[1:])) and ds[-1] == (dia-base).days,
                   f"{ticker} sin historia de la rueda")
            exigir(all(type(v) in (int, float) and math.isfinite(v) for v in (vs[-1], fila[col]))
                   and vs[-1] == fila[col] and (segmento != "acciones" or vs[-1] > 0),
                   f"{ticker} no coincide con el cierre histórico")
        exigir(len(activos) >= minimo, f"{segmento} por debajo del mínimo")
        resultado[segmento] = dict(rueda=rueda, cantidad=len(activos), incluidos=sorted(activos),
                                   excluidos=sorted(universo[segmento]-activos))
    return resultado


def actualizar(c, dest, esperas=(45, 120), dormir=time.sleep, reloj=lambda: dt.datetime.now(ZONA)):
    origen = Path(c.AM.ARCH)
    series = Path(c.COT)
    anterior = c.AM.leer_actual(str(origen))
    universo = {"acciones": set(c.PANEL), "soberanos": set(c.cargar_flujos()["bonos"])}
    log = {"fuente": "data912.com/historical", "intentos": []}
    cal = c.AM.Calendario()
    for pausa in (0, *esperas):
        if pausa:
            dormir(pausa)
        ahora = reloj()
        objetivo = rueda_esperada(ahora, cal, c.AM.HORA_POSCIERRE)
        registro = {"consulta": ahora.isoformat(), "objetivo": objetivo.isoformat()}
        log["intentos"].append(registro)
        with TemporaryDirectory(dir=origen.parent) as tmp:
            # Cada intento comienza con el último par aprobado, nunca con una descarga parcial.
            m, s = Path(tmp)/origen.name, Path(tmp)/series.name
            shutil.copyfile(origen,m)
            shutil.copyfile(series,s)
            codigo = c.main(["--archivo", str(m), "--cotizaciones", str(s),
                             "--ahora", ahora.replace(tzinfo=None).isoformat()])
            foto = c.AM.leer_actual(str(m))
            registro.update(codigo=codigo, avisos=foto.get("avisosCotizaciones", []))
            try:
                exigir(codigo == 0, "El motor rechazó una o más secciones")
                informe = validar(foto, c.leer_cot(str(s)), anterior, objetivo, universo)
            except (KeyError, TypeError, IndexError, ValueError) as exc:
                registro["rechazo"] = str(exc)
                print("CIERRE_PENDIENTE", registro, flush=True)
            else:
                registro["validado"] = informe
                print("CIERRE_VERIFICADO", json.dumps(informe), flush=True)
            dest.write_text(json.dumps(log, indent=2, ensure_ascii=False))
            if "validado" in registro:
                m.replace(origen)
                s.replace(series)
                return informe
    raise RuntimeError("Sin un cierre homogéneo. No se guarda ni publica el intento.")


if __name__ == "__main__":
    sys.path.insert(0, str(Path.cwd()))
    import actualizar_cotizaciones as cotizaciones
    import reconstruir
    actualizar(cotizaciones, Path(sys.argv[1]))
    reconstruir.escribir_manifiesto_datos()
