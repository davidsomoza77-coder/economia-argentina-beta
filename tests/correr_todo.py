"""Corre todas las suites y guarda sus resultados en pruebas_resultado.json (revisión 09, punto 100): la guía y el inventario toman
los conteos de este archivo, no de un texto escrito a mano. Uso: python tests/correr_todo.py [--e2e]"""
import json, os, platform, re, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUITES = [("cálculo (JavaScript)", ["node", "tests/run_tests.js"]), ("actualizador", [sys.executable, "tests/test_actualizar.py"]),
          ("paquete y manifiesto", [sys.executable, "tests/test_paquete.py"]), ("contrastes con SciPy", [sys.executable, "tests/contraste_scipy.py"]),
          ("motor de series temporales", [sys.executable, "-W", "ignore", "tests/test_motor.py"]), ("cointegración y VECM", [sys.executable, "-W", "ignore", "tests/test_cointegracion.py"]),
          ("contratos de resultados", [sys.executable, "-W", "ignore", "tests/test_contrato.py"]), ("informes PDF y Excel", [sys.executable, "-W", "ignore", "tests/test_informes.py"]), ("servicio local y VECM configurable", [sys.executable, "-W", "ignore", "tests/test_servicio.py"]),
          ("asistente y evaluación de 60 casos", ["node", "tests/test_asistente.js"]), ("proveedor del asistente", [sys.executable, "-W", "ignore", "tests/test_asistente_proveedor.py"]),
          ("empresas, escenarios y contratos de dominio", ["node", "tests/test_empresas.js"]), ("vintages", [sys.executable, "tests/test_vintages.py"]), ("datos de mercado al cierre", [sys.executable, "tests/test_mercado.py"]),
          ("aprobación técnica y publicación", [sys.executable, "tests/test_operacion.py"]),
          ("cotizaciones: dólar, soberanos y acciones (JavaScript)", ["node", "tests/test_cotizaciones.js"]), ("cotizaciones: dólar, soberanos y acciones (actualizador)", [sys.executable, "tests/test_cotizaciones.py"])]


def main():
    suites = list(SUITES) + ([("navegación (Chromium y WebKit)", [sys.executable, "-W", "ignore", "tests/e2e.py"])] if "--e2e" in sys.argv else [])
    out = {"fecha": time.strftime("%Y-%m-%d %H:%M"), "python": platform.python_version(), "suites": []}
    try:
        import statsmodels
        out["statsmodels"] = statsmodels.__version__
    except ImportError:
        pass
    for nombre, cmd in suites:
        t0 = time.time(); p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True); txt = p.stdout + p.stderr
        partes = re.findall(r"(\d+) pasaron, (\d+) fallaron(?: \(([^)]+)\))?", txt)
        for ok, mal, etiqueta in partes or [("0", "1", "")]:
            out["suites"].append({"suite": nombre + (f" · {etiqueta}" if etiqueta else ""), "pasaron": int(ok), "fallaron": int(mal), "codigo": p.returncode, "segundos": round(time.time() - t0, 1)})
        print(f"{nombre}: " + "; ".join(f"{a} pasaron, {b} fallaron" + (f" ({c})" if c else "") for a, b, c in partes) + f" [{time.time() - t0:.0f} s]", flush=True)
    out["total_pasaron"] = sum(s["pasaron"] for s in out["suites"]); out["total_fallaron"] = sum(s["fallaron"] for s in out["suites"])
    out["completo"] = "--e2e" in sys.argv
    sys.path.insert(0, ROOT)
    import observar_corrida
    out["huellas"] = observar_corrida.huellas_software()  # revisión 10: la aprobación exige pruebas hechas con el código actual
    json.dump(out, open(os.path.join(ROOT, "pruebas_resultado.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"Total: {out['total_pasaron']} pasaron, {out['total_fallaron']} fallaron.")
    return 1 if out["total_fallaron"] else 0


if __name__ == "__main__":
    sys.exit(main())
