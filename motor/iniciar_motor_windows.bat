@echo off
rem ECONOMIA Argentina - motor local para Windows (revision 15, punto 176).
rem Instala las dependencias fijadas en un entorno propio la primera vez y arranca el servicio solo en 127.0.0.1,
rem autorizando ademas el sitio publicado (origen exacto, sin ruta). El token se muestra en esta ventana.
cd /d "%~dp0\.."
where py >nul 2>nul || (echo Falta Python 3.11 o posterior: instalalo desde python.org y volve a correr este archivo. & pause & exit /b 1)
if not exist ".venv\Scripts\python.exe" (
  echo Creando el entorno e instalando dependencias fijadas, solo la primera vez...
  py -3 -m venv .venv || (echo No se pudo crear el entorno. & pause & exit /b 1)
  ".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.lock || (echo No se pudieron instalar las dependencias. & pause & exit /b 1)
)
echo Arrancando el motor local. Dejalo abierto mientras uses la plataforma; para cerrarlo, Ctrl+C.
".venv\Scripts\python.exe" motor\servicio.py --sitio-publico
pause
