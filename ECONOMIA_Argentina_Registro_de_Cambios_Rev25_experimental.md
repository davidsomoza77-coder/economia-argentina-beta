# ECONOMÍA Argentina · Rev. 25 experimental

Base exacta: ZIP Rev. 24. Intervención de regresión sobre la revisión externa del usuario. No es una autorización de publicación; GitHub no se modificó. Se conservaron todos los archivos declarados de Rev24. Se contrastaron 8.834 archivos de datos (crudos, releases, microdatos y series principales) sin diferencias antes del sello.

## Correcciones

1. **Navegación:** arranque diferido hasta registro de módulos, resolución de subrutas y alias; no borrar el hash de modelo al abrir una ruta. Seis arranques simulados sin excepciones. Falta aceptación de recarga, historial y arranque frío en origen HTTP real.
2. **Proyectos:** la restauración no exige casillas de fórmulas no seleccionadas de un perfil anterior; las fórmulas dependientes se incluyen, se desmarcan selecciones ajenas. Prueba de dos fórmulas dependientes en perfil limpio: mismo resultado y muestra, ninguna ausencia. Almacenamiento simulado; no certifica IndexedDB real ni toda la restauración histórica.
3. **Dólar:** consulta automática habilitada si no hay preferencia previa; se conserva la opción de no consultar; se distingue consulta no iniciada de fallo. Prueba con red bloqueada; no se comprobó proveedor en vivo.
4. **Eventos societarios:** factores YPFD 10 y MIRG 10 desde rueda 03/08/2026, BYMA 2 desde 26/05/2025. MIRG es un cambio de unidad de negociación. Fuentes y fechas en `pruebas_rev25/eventos_societarios.md`. Se protege frente a doble ajuste y saltos incompatibles. No se ingirieron datos nuevos, no se verificó una actualización real ni se cubrieron todos los eventos históricos.
5. **Textos públicos:** se elimina texto interno del pie; aviso de actualización estadística se expresa en lenguaje público, sin ocultar el atraso de fuentes. Se quita barra genérica de mercados. Se distinguen configuraciones guardadas y resultados en Proyectos; rediseño integral pendiente.
6. **Pruebas:** detección portable de Chromium y configuración por entorno; corredor incluye pruebas históricas de interfaz antes ausentes y no marca completa una corrida fallida. Se ajustaron las expectativas del test de barra en mercados y del split confirmado conforme al cambio funcional, no para ocultar fallos. Se conserva registro explícito de omitidas, bloqueadas e interrumpidas. No se reutiliza aprobación anterior.
7. **Asistente y búsqueda:** se corrigen casos blue, brecha blue/oficial, inflación acumulada del año y dólar bolsa hoy (dato diario o ausencia explícita, no promedio mensual). Corpus 60/60 y 21 comprobaciones; precios diarios de prueba sintéticos. Se incorporan alias LECAP, reservas brutas, balanza comercial y Taylor; falta recorrido específico completo. No se extendió integración EPH ni se reorganizaron todos los modelos.

## Evidencias y limitaciones

`pruebas_resultado.json` contiene la matriz de ejecución parcial; `pruebas_rev25/` conserva logs incluyendo intentos interrumpidos y errores. No se asignan huellas de aprobación al conjunto parcial. 17 controles de interfaz dirigidos aprobados en última corrida (inline); 301 del motor, 4 contrastes SciPy, 13 adversarios, 26 de cotizaciones, 21 del asistente, 20 de UI Rev23, 28 de UI Rev24 en etapas previas de esta intervención. 430 comprobaciones aprobadas (pueden solaparse); el corpus de 60 consultas se informa aparte. Los logs de intentos preliminares pueden contener fallos luego corregidos. Dos suites HTTP bloqueadas por política del navegador; otras no ejecutadas o interrumpidas. No afirmar que el candidato superó todas las pruebas. No hubo contraste independiente contra el código de v30 en GitHub ni acceso a un despliegue real; no se certifican Firefox/WebKit, persistencia real, servicios externos, licencias ni seguridad integral. Mantener Rev24 y v30 como respaldos. Pendientes originales A20 no cerrados siguen vigentes.

## Reproducción

`python tests/test_rev25_ui.py` (Playwright y Chromium disponibles); `node tests/test_asistente.js`; `python tests/test_cotizaciones.py`; `python tests/correr_todo.py --e2e` para aceptación integral en entorno habilitado. `python empaquetar.py --verificar RUTA.zip` verifica integridad, no certificación científica.
