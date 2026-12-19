"""Ejecutar pruebas de UI aisladas sobre los mismos bytes del candidato."""
import argparse
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess

tests = Path(__file__).resolve().parents[1] / "tests-beta"


def run(case):
    label = "-".join(case)
    log = args.logs / (label + ".log")
    with log.open("w", encoding="utf8") as stream:
        result = subprocess.run(["node", str(tests / (case[0]+".cjs")), *case[1:]],
                                stdout=stream, stderr=subprocess.STDOUT)
    return label, log, result.returncode


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--logs", type=Path, required=True)
    args = parser.parse_args()
    args.logs.mkdir(parents=True, exist_ok=True)
    cases = [("navegacion", engine) for engine in ("chromium", "firefox", "webkit")]
    cases += [("iv_hac_ui",), ("var_irf_ui",), ("ardl_largo_ui",), ("observatorio",), ("biblioteca",), ("registro_eph_browser",)]
    if Path("series-masivas/manifiesto.json").is_file():
        cases.append(("masivo",))
        cases += [("vigencia_ui", engine) for engine in ("chromium", "firefox", "webkit")]
        cases += [("revision_ui", engine) for engine in ("chromium", "firefox", "webkit")]
        cases += [("comparador_ui", engine) for engine in ("chromium", "firefox", "webkit")]
        os.environ["EVIDENCIA_VARIABLES"] = str(args.logs.resolve())
        cases += [("equivalencias_ui", engine) for engine in ("chromium", "firefox", "webkit")]
        cases += [("variables_ui", engine) for engine in ("chromium", "firefox", "webkit")]
    failed = []
    with ThreadPoolExecutor(max_workers=2) as pool:
        for label, log, code in pool.map(run, cases):
            print("::group::" + label, flush=True)
            print(log.read_text(encoding="utf8", errors="replace"), flush=True)
            print("::endgroup::", flush=True)
            if code:
                failed.append(label)
    if failed:
        raise SystemExit("Fallaron pruebas de navegador: " + ", ".join(failed))
    print(f"{len(cases)} recorridos y suites de navegador aprobados.")
