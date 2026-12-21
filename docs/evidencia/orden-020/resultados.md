# Orden 020 · UX-002

El PR #7 se mantiene en borrador para revisión de Dirección General. Se incorporó `main` (`7b3085565f1937930b7f3feba0d455dfa1a6f69b`, referencia inicial y final verificada) mediante el merge `6dfe3f27301a077ed1f21446c60b78aac5ac665e` en `fix/ux-002`, sin conflictos. El HEAD anterior `33622d5c2284c63192bbfd474c6105dadf5509a4` queda como ancestro y punto de recuperación. La intervención conserva la implementación de `78152e8` y el registro `c3353cc`. El cierre de las regresiones adicionales quedó en `3cfecbf0f407e489fd250534ce9bddaa3401fce6`. [Commits y HEAD del PR](https://github.com/davidsomoza77-coder/economia-argentina-beta/pull/7/commits)

## Registro de defectos y mejoras

| Identificador | Antes | Resultado verificado |
| --- | --- | --- |
| UX-DEF-004, alto | Exportación incompleta después de restaurar una investigación. La Orden 014 solo había verificado parte del recorrido MCO. | Reapertura, CSV y JSON del comparador, CSV de muestra y JSON de resultados comprobados contra el estado previo y la muestra efectiva. También se comprobó la reanudación en un perfil sin la derivada registrada. El expediente original sigue pendiente. |
| UX-DEF-006, alto | Colapso del contenido al ocultar el menú lateral. | Se conserva la corrección de la Orden 014. Pasaron alternancia por teclado, ancho de contenido, `aria-expanded`, navegación y cambio entre móvil y escritorio. |
| UX-020-01 | Al transferir a MCO, un intervalo desde el 17/02/2019 se reemplazaba en el control por el primer trimestre de la muestra, 01/04/2019. | Se conservan las fechas expresas en los controles de MCO y al volver al comparador. Los archivos contienen las observaciones efectivas dentro del intervalo. |
| UX-020-02 | Al reabrir un MCO exploratorio, la opción de inferencia condicional podía quedar marcada y deshabilitada. | Se recupera el estado visible de ambos controles. El JSON restaurado coincide con el guardado, incluida la información de inferencia condicional. |
| UX-020-03 | La pantalla Proyectos carecía de acceso a estimaciones MCO locales. | El botón «Abrir proyectos MCO locales» lleva a la lista del comparador y mueve el foco allí. [Antes](proyectos-antes.png) · [Después](proyectos-despues.png) |
| UX-020-04 | Al volver al comparador con frecuencias distintas en el modelo, una variable podía volver a mostrarse en la frecuencia de origen, aunque el editor hubiera aplicado otra. | Se pide elegir una frecuencia común en Econometría y se ocultan las exportaciones anteriores. Los rechazos de reapertura indican cuándo se conservó el análisis actual. |
| UX-020-05 | Con el menú cerrado en escritorio, al reducir la ventana a 390 px el contenido quedaba en 28 px de ancho. | El contenido ocupa 390 px y el menú conserva su estado accesible. [Antes](menu-cambio-a-movil-antes.png) · [Después](menu-cambio-a-movil-despues.png) |
| UX-020-06 | Al volver al comparador luego de cambiar el intervalo de un MCO en base 100, el gráfico recalculaba la base sin mencionar el cambio en el mensaje de transferencia. | El comparador informa la nueva base y permite volver a preparar y estimar MCO con esa referencia. El intervalo abierto se conserva hasta la estimación. [Antes](base-100-antes.png) · [Después](base-100-despues.png) |
| UX-020-07 | Un proyecto podía superar el recálculo de coeficientes desde sus copias convertidas y fallar luego en el comparador si faltaban las observaciones de la serie de origen. | Se comprueba la reconstrucción del comparador y su concordancia con la muestra antes de cambiar el modelo actual. El rechazo conserva la estimación y sus exportaciones. |

**Pendientes de UX-001.** UX-DEF-001, UX-DEF-002, UX-DEF-003, UX-DEF-005, UX-DEF-007, UX-DEF-008 y UX-DEF-009 tienen descripción original no recuperada. Se consultaron los registros UX en el repositorio, las pruebas pertinentes y el cuerpo, los commits, los comentarios y las revisiones accesibles del PR #7. Se recuperaron las dos descripciones documentadas, sin los pasos originales completos. Los identificadores UX-020 son hallazgos de esta orden.

## Pruebas

| Resolución Chromium | Recorrido con datos reales | Resultado |
| --- | --- | --- |
| 1440 × 900 | Ingreso EPH e IPC trimestrales. Variación interanual y logaritmo, fechas expresas del 17/02/2019 al 15/11/2023. | 2 series, 19 períodos comunes. |
| 1280 × 800 | Dos series en base 100 más dummy trimestral en niveles. Perfil nuevo con solo el proyecto guardado. | 3 series, 19 períodos comunes. La copia del proyecto conserva la dummy. |
| 390 × 844 | Ingreso EPH convertido a mensual e IPC mensual. Variación interanual y logaritmo, del 17/02/2020 al 24/11/2024, con HAC e inferencia condicional. | 2 series, 57 períodos comunes. Se mantiene la advertencia metodológica. |

En las tres resoluciones se recorrieron Observatorio y Comparador → Econometría → Proyectos → Econometría → Comparador. Se comprobaron fechas, frecuencia, identificadores, unidades, transformaciones, reglas, valores de las filas, coeficientes y coincidencia entre las exportaciones previas y posteriores. Se probó el menú y la navegación por teclado en las tres resoluciones, sin excepciones JavaScript ni respuestas fallidas de recursos locales en la regresión.

`ux_002.cjs` pasó también con un proyecto producido por la interfaz del HEAD inicial `33622d5` sobre la misma base de datos. Los casos de huella alterada, registro sin resultado, serie ausente, origen sin observaciones y muestra insuficiente son pruebas de rechazo controladas en perfiles aislados. Se comprobó la conservación del análisis previo. El caso de frecuencia mixta oculta la comparación hasta que se elija una frecuencia común. Al cambiar la base 100 de 2017-01-01 a 2019-01-01, el JSON del comparador coincidió con el detalle del nuevo MCO. Se verificó el ancho al cambiar de escritorio a móvil con el menú cerrado.

`navegacion.cjs chromium`, `comparador.cjs`, `comparador_ui.cjs chromium`, `frecuencias.cjs`, `contrato.cjs` y las comprobaciones de sintaxis pasaron. La prueba de interfaz del comparador usó 417 fechas de historia de exportaciones e importaciones, comprobó su procedencia y contrastó la constante y la pendiente de MCO. `variables_ui.cjs chromium` pasó con 37 períodos de EPH, ITCRM y la dummy, usando la referencia externa de la publicación.

**Origen de los datos.** Candidato local armado con la rama de datos en `a35166b51becbaaaebd181af363be02011acb2d1`, release `20261220T150828`, datos `9ea958cb182bfbb9582d`. Se verificaron los manifiestos macro y masivo con el constructor del repositorio. El manifiesto de armonización y `referencia.json` se recuperaron del [artefacto de evidencia de GitHub Actions](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/50641705225/artifacts/17372164699). Se verificaron la huella de armonización y las de los 33 archivos de historia EPH contra `paquete.json`. Las descargas de Pages usaron HTTPS con validación de certificados.

## Alcance y revisión

Código del PR frente a `main`: `app15.js`, `comparador_ui.js`, `index.html`, `masivo_ui.js`, `variables_ui.js` y `tests-beta/ux_002.cjs`. Los cambios de esta orden reutilizan los catálogos, los orígenes y snapshots del proyecto, y el cálculo del comparador y MCO existentes. Arquitectura de Datos mantiene los identificadores, metadatos, calendarios, manifiestos y el formato local `ecoarg-beta.proyectos.temporales.v1`. Matemática y Econometría mantiene las reglas de conversión, muestra, estimación y advertencias. El Documento Maestro y la rama `rev26-desarrollo` quedan fuera del PR.

**No probado.** Los pasos no recuperados del expediente original, el comportamiento de fuentes externas en vivo y la persistencia en otros dispositivos, fuera del almacenamiento de este navegador. El caso de perfil nuevo copió únicamente un registro de proyecto para verificar que contiene los datos necesarios. No incorpora una función de importación de MCO local.

**Recomendación.** Mantener el borrador para revisión de Dirección General. La rama del PR contiene la integración de la base. La integración a `main` y la publicación de la BETA quedan sujetas a una autorización aparte.
