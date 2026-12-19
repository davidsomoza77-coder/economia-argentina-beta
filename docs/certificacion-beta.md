# Economía Argentina BETA · Guía de certificación

El código vive en `main`. El constructor usa la versión de datos que obtiene de `rev26-desarrollo`. La rama de certificación ejecuta el sitio candidato en un directorio aislado. Sólo una ejecución de publicación en `main` puede desplegarlo en Pages.

## Cómo interpretar el catálogo

El buscador cuenta cada serie masiva una vez. Si el identificador participa en un empalme habilitado, la versión armonizada reemplaza su representación en ese buscador. La ficha de la fuente conserva el acceso a la versión sin empalmar. Se agregan las series originales que reúnen las condiciones de uso, los agregados EPH y las series guardadas en el navegador. Dos definiciones aún en revisión pueden seguir apareciendo por separado.

La línea `BUSCADOR_REAL` muestra el universo y sus componentes con el almacenamiento local vacío. El test mide carga fría y filtros en Node sobre el directorio local. El tiempo de red, la disponibilidad del servidor y el procesamiento de gráficos se evalúan aparte. El buscador comparte las lecturas concurrentes y vuelve a intentar después de una falla de integridad o transporte.

Las observaciones adicionales se pueden rastrear en `armonizacion.json`. La serie original conserva sus ceros y sus faltantes. Para extenderla después del último período se requiere permiso en la política del indicador, canal habilitado, coincidencia en el último dato y período cerrado. La antigüedad relativa del perfil de calidad es orientativa. La consulta exitosa de una fuente tampoco implica que se hayan incorporado períodos.

## Vigencia de las series

En [Coyuntura → Explorador de series](https://davidsomoza77-coder.github.io/economia-argentina-beta/#observatorio/cat) abrí **Vigencia de las series**. También se llega desde la guía **Comprobar la vigencia de una serie**. La lista cuenta indicadores del sitio y excluye los guardados en el navegador. Cada descarga respeta todos los filtros y abarca todas las páginas.

- **Fuente y controles** distingue el último período utilizable, la consulta del canal y el contraste adicional. Los datos parciales se identifican aparte cuando la ficha los declara. El perfil de antigüedad se calcula a la fecha del sitio y por frecuencia. Sólo una baja explícita cuenta como discontinuación.
- **Control directo de INDEC** compara el período publicado por el organismo con el de la serie incorporada. Requiere una comprobación de hasta 48 horas que corresponda al mismo corte. La consulta adicional de la API compara dos canales del portal de datos abiertos. Una coincidencia con la API no garantiza que el productor carezca de un dato más nuevo.
- **Otra versión llega más lejos** identifica un indicador relacionado con otra fecha de cierre. Revisá el concepto y la unidad antes de elegir. **Con ampliación por API** ofrece una vista opcional del mismo identificador en el comparador y en Econometría. Continúan disponibles los valores de origen.

El ciclo masivo consulta series de la SSPM mensuales, trimestrales y anuales con calendario válido y último año en el año del perfil o los dos anteriores, además de los alias compatibles con esos criterios de frecuencia y calendario. Se excluyen dos identificadores con frecuencia corregida. El proceso coteja identificador, fuente, unidad, descripción, conjunto, distribución y frecuencia. Compara el intervalo común desde 1950, incluidos faltantes, con tolerancia 10⁻⁶ × máx(1, |archivo|, |API|) y al menos 36 meses, 12 trimestres o 5 años. Sólo ofrece períodos cerrados y consecutivos hasta dos años después del último valor. Las series con alias, las constantes y los tramos en revisión quedan fuera de la ampliación.

Cada corte conserva fecha, URL y huella SHA-256 de las respuestas utilizadas en `beta_cobertura.json`. La evidencia inicial comprimida sólo se admite para su versión del archivo. Si la consulta falla, el proceso puede conservar la ampliación anterior con su fecha y una advertencia, siempre que la base siga idéntica. Una revisión de valores adicionales suspende la vista hasta su conciliación. El registro de datos se guarda en la rama de datos por el flujo de actualización. Las publicaciones de código no cambian esa rama.

El alcance **vigencia** repite el control primario de IPC, EMAE e IPI y vuelve a consultar las series con consulta pendiente en grupos de hasta 32 de una misma distribución y frecuencia. Cuando quedan hasta 100 series pendientes se limita cada solicitud a ocho identificadores. Si el calendario o la paginación del grupo resultan incompatibles, se reintentan por separado sus integrantes dentro del plazo restante. Mantiene las fechas de los controles anteriores. En la rama de certificación se ejecuta aislado. En la rama principal registra únicamente los dos informes de control después de las pruebas. El alcance **masivo** vuelve a consultar el conjunto elegible tras reconstruir el catálogo y prioriza las consultas pendientes y las series nuevas. Se inician lotes durante un máximo de 35 minutos en el ciclo masivo y 15 minutos en el reintento focalizado. Los lotes en curso pueden finalizar después. Los grupos diferidos se cuentan aparte de los que no respondieron.

Los controles se reproducen con `python web/tests-beta/continuidad.py`, `node web/tests-beta/vigencia.cjs sitio` y las pruebas de navegación de `tests-beta/vigencia_ui.cjs` en Chromium, Firefox y WebKit.

## Comparar series de distintas frecuencias

En [Coyuntura → Explorador de series](https://davidsomoza77-coder.github.io/economia-argentina-beta/#observatorio/cat), desplegá **Comparar series de distintas frecuencias**. Elegí entre dos y siete indicadores con el buscador integrado, o usá **Probar ingresos EPH e IPC**. El ejemplo combina el ingreso medio nominal de los ocupados en los aglomerados EPH con el nivel general del IPC nacional. La frecuencia común es trimestral y el IPC exige tres niveles mensuales completos.

1. Elegí una frecuencia común mensual, trimestral, semestral o anual. La comparación siempre parte de la historia de origen. Al cambiar el destino se descartan las reglas y los ajustes anteriores. Una serie que ya tiene esa frecuencia conserva sus valores.
2. Elegí la regla por serie según la definición de la variable. La aplicación filtra por dirección del cambio. La compatibilidad de unidades, cobertura y definición debe evaluarse por separado.
3. Elegí la escala del gráfico y el intervalo. Las fechas son las del comienzo del período. En calendarios semestrales o anuales con otra fase se conserva el mes de referencia y sólo se comparan fases coincidentes. La conversión automática de calendarios no civiles o con frecuencia en revisión está bloqueada.
4. Consultá la tabla y la ficha de cada línea. La comparación muestra el intervalo compartido y mantiene los faltantes. La curva se corta donde falta un valor. La descarga CSV contiene una fila por serie y fecha. El JSON conserva los valores, reglas, versiones, fechas de origen, referencias, cobertura diaria y metadatos disponibles.
5. Elegí **Hacer Y** para cambiar la dependiente y **Preparar MCO** para llevar la especificación a Econometría. Si ya hay una especificación el botón indica que la va a reemplazar. El envío conserva escala, base y rango. La regresión usa fechas con valores completos y exige sus propias condiciones de rango y tamaño. Volvé con **Comparar las series del modelo**. Si las transformaciones difieren, el gráfico se abre en niveles.

### Reglas y restricciones

| Operación | Criterio | Ejemplo de interpretación |
| --- | --- | --- |
| Suma | Sumatoria de los valores del grupo completo | Flujos en unidades compatibles. |
| Media | Promedio aritmético de los niveles | Promedio trimestral del IPC. La variación entre promedios difiere de la inflación acumulada entre cierres. |
| Cierre | Último valor del grupo completo | Saldo al final del período. |
| Capitalización | 100 × [producto de (1 + r / 100) − 1] | Variaciones porcentuales efectivas de períodos sucesivos sin solapamiento. |
| Reparto uniforme | Dividir el total por la cantidad de subperíodos | Se supone un flujo constante. |
| Nivel constante | Repetir el nivel | Se supone estabilidad dentro del período. |
| Tasa efectiva equivalente | 100 × [(1 + r / 100)^(1/n) − 1] | Se supone la misma tasa en los n subperíodos. Se rechazan valores de origen inferiores a −100 %. |

Los datos diarios se pueden agregar a los cuatro destinos. La regla civil exige todos los días del grupo. Media observada y último dato observado admiten un calendario incompleto bajo las restricciones del motor. En ese caso se marca la cobertura incierta y se conserva el detalle diario. Ninguna regla completa automáticamente fines de semana, feriados o huecos.

**Con indicadores auxiliares.** Denton y Denton-Cholette admiten modos aditivo y proporcional con un indicador. Chow-Lin admite de uno a cinco, con coeficiente AR(1) fijo o estimado por perfil de verosimilitud. Las relaciones de frecuencia permitidas son 2, 3, 4, 6 y 12. La restricción recupera la suma, media, apertura o cierre de cada período. Se exigen calendario civil regular, historia de origen completa, cobertura auxiliar completa y hasta 600 períodos de destino. El control numérico de cada restricción usa error absoluto dividido por máximo(1, |valor de origen|) con tolerancia 10⁻⁸. La pertinencia del auxiliar requiere criterio económico.

**Transformaciones.** Se convierte, se transforma y se recorta la ventana. Una diferencia o variación exige el período previo exacto, incluso si cae antes de la ventana. La comparación interanual usa el mismo período del año anterior. Los porcentajes con denominador cero y los logaritmos de niveles no positivos quedan sin valor. Para base 100 se toma la primera fecha con datos simultáneos dentro del intervalo. Todos los niveles de esa fecha deben ser positivos. La base común facilita la comparación de trayectorias y no deflacta los ingresos.

**Resguardo econométrico.** El trazo discontinuo identifica una desagregación estimada. El recuento de períodos de origen indica cuántos períodos representan las fechas compartidas. No estima grados de libertad ni independencia estadística. La desagregación, la cobertura diaria no verificada y la frecuencia en revisión exigen aceptación expresa antes de estimar. La inferencia convencional se omite por defecto. Si un auxiliar también figura en el modelo se señala una posible relación mecánica. HC1 y HAC no corrigen por sí solos la dependencia inducida por la construcción de la serie.

### Reproducción del control

- `tests-beta/frecuencias.cjs` comprueba 12 direcciones con 42 reglas simples y 18 aplicaciones de los tres métodos con auxiliares. `denton_reference.py` y `chow_lin_reference.py` contrastan 80 y 160 resultados respectivamente con referencias independientes en Python.
- `tests-beta/comparador.cjs` verifica la igualdad del gráfico y la muestra para cuatro frecuencias por seis transformaciones, además de fechas, signos, faltantes, límites, procedencia y escape de campos CSV. Con el directorio del candidato calcula en paralelo la referencia de ingresos EPH e IPC a partir de los archivos de datos.
- `tests-beta/comparador_ui.cjs` recorre el navegador con datos del sitio candidato. Comprueba el cambio de frecuencia, las descargas, el retorno desde el modelo, el consentimiento y su restablecimiento. El ejercicio con cuatro series del período 2019–2023 es una prueba de calendario y trazabilidad. No expresa una hipótesis económica.

## Decisiones de empalme

En [Coyuntura → Explorador de series](https://davidsomoza77-coder.github.io/economia-argentina-beta/#observatorio/cat), abrí **Catálogo ampliado → Auditoría de compatibilidad de catálogos**. La lista comienza con los pares separados. En **Estado y diferencia máxima** podés incluir las series armonizadas. Filtrá por familia o por diagnóstico para ver la mayor brecha, los períodos que difieren, el criterio aplicado y las referencias. La descarga JSON conserva los filtros, ambas versiones, la huella del informe y todas las filas de la selección.

Para cada par se calcula `|a − b| / máximo(1, |a|, |b|)` por fecha común después de aplicar la escala declarada. El límite es 0,000001. Una sola fecha por encima del límite impide la unión. Las franjas de 0,1 %, 1 % y 10 % solo sirven para ordenar el diagnóstico. Las fechas de observaciones trimestrales se representan por el primer día del trimestre. Se preserva la ventana original, incluidos sus faltantes. Los períodos parciales quedan fuera.

El primer diagnóstico aplicable determina el grupo. Un posible desfase exige al menos tres períodos consecutivos con diferencias y una coincidencia desplazada de hasta 24 períodos en la serie original. Le siguen una diferencia puntual, toda la ventana, los últimos doce meses comunes y los otros casos según coincida o difiera el cierre. Estos controles describen patrones. No determinan la causa, corrigen fechas ni sustituyen valores.

### Dos empalmes con referencias externas

- **IPP, nivel general.** El nombre de la distribución, la base diciembre de 2015 y los cuadros 1 y 5 del [SIPM de diciembre de 2025](https://www.indec.gob.ar/uploads/informesdeprensa/ipm_01_26E8B4A5F8B3.pdf) permiten contrastar la mención contradictoria de IPIM en el campo. Se comprueban 2,43 % mensual y 28,0 % interanual en ambos catálogos. Solo se admite la observación de base anterior.
- **Derechos de importación y otros.** Se explicita que el agregado contiene la tasa de estadística. El [informe fiscal de 2015](https://www.mecon.gov.ar/sip/rec_trib/4trim2015.pdf) desagrega los componentes de 2014 y 2015 a una décima de millón. La suma de dos cantidades redondeadas puede diferir hasta 0,1 millones. El [cuadro de diciembre de 2024](https://www.argentina.gob.ar/sites/default/files/recaudacion_-_completa_-_2024-12_250102_192625.pdf) permite comprobar el total del mes al millón más próximo. La regla entre catálogos sigue en 0,000001.

Ambos empalmes exigen una huella exacta de la historia previa, calendario mensual continuo, metadatos compatibles, procedencia verificada y la ventana común completa de referencia. Sin extensión posterior desde el catálogo ampliado. El título del agregado se corrige en su vista armonizada y se conserva el original en la auditoría.

Los otros cuatro casos numéricamente coincidentes al 18 de diciembre de 2026 se mantienen separados. El haber mínimo difiere de la [resolución de ANSES](https://www.argentina.gob.ar/normativa/nacional/resoluci%C3%B3n-298-2016-265104/texto). El impuesto PAIS tiene ceros antes de su [entrada en vigencia](https://www.argentina.gob.ar/sites/default/files/no-2023-145731495-apn-dnimec.pdf). En agua de red falta conciliar [unidad y frecuencia](https://datos.gob.ar/ar/dataset/sspm-estadisticas-servicios-publicos/archivo/sspm_302.3) con el [cuadro de INDEC](https://www.indec.gob.ar/uploads/informesdeprensa/esp_01_14.pdf#page=7). El BCRA documenta el [cambio de instrumento de política monetaria](https://www.bcra.gob.ar/archivos/Pdfs/PoliticaMonetaria/ipom_abril_2017.pdf#page=44) de enero de 2017.

### Ampliar la historia sin unir catálogos incompatibles

En el comparador, activá **Solo series originales con historia verificada en la API**. En Econometría, elegí **Originales con historia verificada** en el filtro de origen. En la auditoría podés descargar la serie desde **Historia verificada en la API**. Por ejemplo, las vistas largas de exportaciones e importaciones totales parten en enero de 1992. Para sumar flujos por año elegí la regla de suma y comprobá que haya doce meses completos.

La clave `historia:expo` ofrece la ventana más larga de `original:expo`. Esta vista opcional no cambia los modelos guardados ni incrementa el conteo de identidades. Usa exclusivamente el canal de la serie original. Los datos anteriores provienen de una descarga íntegra de esa API por el mismo identificador. Se conserva el calendario original de ahí en adelante. Una coincidencia con una segunda consulta al mismo canal aporta evidencia de consistencia de versión, no una validación independiente del fenómeno económico.

- El artefacto de la [ejecución 122](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/50298851397) contiene el contraste de 166 pares. Las 114 historias seleccionadas cubren todo el original de esa fecha con una única fuente compatible y sin discrepancias por encima de la tolerancia. Se exige igualdad de los faltantes, escala unitaria, fecha trimestral o mensual correcta y validación de rangos. El mínimo es 96 observaciones comunes mensuales o 40 trimestrales y nunca se permite reducir las observaciones del corte aprobado.
- Si cambia la versión de alguno de los catálogos, las estadísticas de la consulta previa se muestran solo donde permanecen idénticas las dos ventanas. La extensión de la API se revalida por separado. Un nuevo dato original posterior sigue su canal habitual. Una revisión incompatible del tramo común suspende la opción hasta reconstruir y verificar un corte. Los faltantes históricos se conservan como nulos.
- No se obtiene ninguna extensión del archivo masivo cuando el par difiere. Los casos sin respaldo suficiente incluyen la distinta moneda declarada en depósitos, las frecuencias de servicios públicos, la cobertura incompleta de la API en indicadores con datos adicionales de INDEC y las diferencias entre las publicaciones del PIB.

### Reproducir el control

En la rama de certificación, `[contrastar-historia]` descarga las series del canal directo sin cambiar los almacenes. El artefacto de evidencia contiene `historia-api.json` y `armonizacion.json`. Usá el directorio de esa evidencia y el motor de datos de la misma ejecución. Para reproducir el corte inicial, el motor corresponde a `b2958708da248ff08e1b508d1a1c30820b2a004f`. El generador comprueba cada fecha antes de representar una sucesión regular como un vector de valores, incluidos los nulos.

```sh
node web/tools-beta/preparar_historia_api.cjs evidencia motor corte
node web/tests-beta/armonizacion_segura.cjs sitio
node web/tests-beta/empalmes_historicos.cjs sitio motor
node web/tests-beta/historia_api.cjs sitio motor
```

La lista explícita y los archivos compactos están en `tools-beta/historia`. Las huellas del cuerpo descargado, la secuencia en su escala y los datos anteriores se distinguen en la evidencia. La publicación usa los archivos aprobados y la serie vigente, sin descargas externas desde el navegador. Los scripts de comprobación también fuerzan cambios de valores, recortes de ventana, errores de escala y de procedencia para confirmar que se detenga la extensión.

## Datos y publicación

1. Revisar el código y los datos con sus dos SHA. En la rama de certificación, el mensaje de commit con `[verificar-fuentes]` ejecuta la reconstrucción masiva en la copia del corredor. Comparar `masivo-reporte.json`, revisiones, ausencias, cobertura, vigencia y alertas. Los cambios ensayados allí se descartan al finalizar.
2. Para cambios exclusivamente de código, el mensaje `[solo-publicar]` conserva los datos de la rama de desarrollo al integrar en `main`. Un cambio en la versión de datos requiere repetir las comprobaciones. Las ejecuciones programadas de actualización se mantienen independientes.
3. Antes de desplegar, `verificar_paquete.py` contrasta los archivos con las fuentes de construcción, los inventarios, la versión de cada script, el calendario EPH y las claves de todos los bloques del catálogo. La evidencia `paquete.json` queda en el artefacto de Actions fuera del directorio público.
4. La preparación debe terminar correctamente. Las pruebas de navegador se ejecutan por pares con perfiles aislados. El código de salida de cada suite cuenta de manera independiente. Los archivos de registro se guardan incluso ante fallas.
5. Después del despliegue, `verificar_despliegue.py` solicita la portada, los scripts de investigación y los manifiestos usando las URLs de la aplicación. Contrasta 18 recursos contra las huellas SHA-256 del mismo run. Si falla, el despliegue puede haber ocurrido. Revisar la versión servida antes de repetir o revertir. Para recuperar una versión, preparar un nuevo commit con los cambios de código revertidos, repetir la certificación y preservar la rama de datos.

## EPH y canastas

El flujo de vigencia vuelve a consultar el índice oficial, compara el último trimestre y conserva los candidatos en cuarentena. Verifica las doce series mensuales por identificador, fecha, unicidad y nivel. Exige tres meses completos y CBT igual o superior a CBA cada mes. La referencia histórica tiene 41 trimestres, desde 2016T2 hasta 2026T2 inclusive. Sus 492 promedios se contrastan con tolerancia de medio centavo para CBA y medio peso para CBT por el redondeo del archivo original. Un cambio fuera de tolerancia impide aprobar la instantánea. Se conserva la versión anterior.

Al llegar un período posterior, el cálculo de pobreza exige la instantánea contrastada y su SHA-256. Se comprueban el ZIP de origen, la secuencia de trimestres, los ponderadores, las columnas y los datos de personas y hogares. La integración reconstruye las tablas en otro directorio, revisa los prefijos históricos y ensaya la construcción del sitio. Se validan 32 códigos territoriales para altas, con el desdoblamiento de GBA. Los cortes repetidos no son un panel individual.

Un nuevo trimestre real deja una señal de revisión en la ejecución y genera evidencia. El flujo de vigencia tiene permisos de lectura y no promueve microdatos automáticamente. La aprobación de un agregado requiere comprobar también cambios de diccionario, comparabilidad, denominadores, fuentes regionales y controles externos del período. La prueba retrospectiva usa datos ya certificados. Las pruebas con ZIP artificiales sólo ejercitan la mecánica de incorporación.

### Reproducibilidad de los deciles

La regla heredada asigna el peso completo de cada registro de ingreso per cápita familiar (IPCF) al decil que le corresponde según el peso acumulado anterior. Dos personas con el mismo ingreso pueden tener ponderadores diferentes. Si el orden cambia donde se corta el decil, cambia la participación de ingreso asignada. En la ejecución [EPH 20](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/50229254615) se aislaron esas diferencias usando el mismo ZIP y distintas rutas de ordenación de NumPy 2.3.5.

Para el ZIP certificado de 2026T2 se preserva la permutación histórica sólo dentro de los 63 grupos empatados que contienen un corte. El registro de orden contiene posiciones relativas y dos huellas, sin pesos, ingresos, identificadores ni resultados. Se obtuvo a partir del orden de los ingresos del archivo de entrada. Se comprueba la huella del registro, la correspondencia con el ZIP y que cada permutación sea completa y no salga de su grupo. Se vuelve a generar desde cero en equipos con la misma firma de ordenación.

El cálculo verifica primero los deciles del motor con el orden nativo. Luego reconstruye la asignación de pesos con el desempate reproducible. El ensayo con el ZIP real exige igualdad exacta con la referencia nacional y regional, también cuando se desactiva la vectorización. Para otros archivos, el orden estable conserva la posición relativa de registros empatados en el TXT. Esta convención se registra en la evidencia del candidato y debe revisarse antes de promover un trimestre nuevo. La prueba sintética de orden contrasta 200 distribuciones con un cálculo independiente de acumulados enteros y fracciones.

## Métodos y resultados

- 2SLS utiliza residuos estructurales y regresores proyectados. HC1 aplica la corrección por grados de libertad. HAC usa Bartlett y distancias reales de calendario. El Wald de exclusión se calcula por ecuación. La exogeneidad de los instrumentos y la identificación débil requieren análisis adicionales.
- En VAR, el orden recursivo de Cholesky se conserva en el resultado exportado. Las respuestas se muestran a partir del impacto y la descomposición desde el horizonte uno. Se omiten si la estabilidad o la covarianza no permiten calcularlas. Son estimaciones puntuales.
- En ARDL, la suma de coeficientes de cada regresor se divide por uno menos la suma de coeficientes autorregresivos. Se verifica estabilidad y se evita un denominador cercano a cero. El resultado permanece en la escala transformada. La prueba de límites y la inferencia de largo plazo quedan separadas.
- Las series estimadas por desagregación mantienen su advertencia y el consentimiento explícito. El número de filas generadas no representa nueva información independiente. Las solicitudes de ARIMA y VECM continúan usando Python externo.

## Reproducción

Desde el directorio que contiene los dos árboles, con las dependencias de Actions instaladas, se pueden ejecutar los controles aislados.

```bash
node web/tests-beta/frecuencias.cjs
python web/tests-beta/denton_reference.py
python web/tests-beta/chow_lin_reference.py
python web/tests-beta/iv_hac_reference.py
python web/tests-beta/var_irf_reference.py
python web/tests-beta/ardl_largo_reference.py
python web/tests-beta/orden_deciles.py
python web/tests-beta/manifiesto_eph.py --motor motor
python web/tests-beta/integrar_eph.py --motor motor
python web/tests-beta/eph_sintetica.py --motor motor
python web/tests-beta/paquete.py
python web/tests-beta/despliegue.py
node web/tests-beta/registro_eph.cjs
node web/tests-beta/biblioteca.cjs --unit
```

Después de construir, preparar la historia EPH y armonizar el directorio de publicación mediante el flujo de Actions, se contrasta el paquete completo.

```bash
node web/tests-beta/armonizacion_segura.cjs sitio
node web/tests-beta/buscador.cjs sitio
node web/tests-beta/comparador.cjs sitio
python web/tools-beta/verificar_paquete.py --sitio sitio --motor motor --out evidencia/paquete.json
python web/tools-beta/verificar_despliegue.py --local sitio --paquete evidencia/paquete.json
(cd sitio && python ../web/tools-beta/probar_navegacion.py --logs ../evidencia)
```

Los comandos parciales sirven para diagnosticar. La definición completa está en los flujos [actualizar y publicar](../.github/workflows/actualizar-beta.yml) y [vigencia EPH](../.github/workflows/vigencia-eph.yml).

## Cierres bursátiles de la BETA

La consulta programada de mercados comienza a las 21:05 de Buenos Aires de lunes a viernes. La expresión UTC corresponde a las 00:05 de martes a sábado. La comprobación diaria de riesgo país sigue siendo independiente. El alcance `mercado` también admite una ejecución en la rama de certificación sin guardar datos ni publicar.

El control usa el calendario local y exige el último cierre esperado para los dos paneles. Conserva los mínimos de 10 acciones y 6 bonos. Contrasta cada cotización de acción y cada TIR soberana con su última observación histórica. Excluye instrumentos ausentes en esa rueda y documenta los símbolos en `cierre.json`. Cada reintento vuelve a leer la última versión válida. Si fracasan las tres lecturas se detiene la publicación. Los controles de eventos societarios, actualización de modelos y validación de los demás segmentos permanecen activos.

El control posterior a la publicación coteja también las huellas de los dos archivos de mercados en el sitio.

## Conciliación de versiones y distribución CSV

En el Explorador de series, abrí **Vigencia de las series** y después **Conciliación de fuentes**. Podés filtrar las revisiones de exportaciones FOB, las diferencias con INDEC, las ampliaciones suspendidas y las historias verificadas por CSV. En **Fuente y controles** figuran los valores, los períodos y los enlaces. La descarga JSON conserva la evidencia por serie y las huellas de cada publicación del ICA. En la descarga CSV, la comparación por período corresponde al primer caso observado y el desglose reúne todos los casos de la serie.

### Qué se contrasta

Cada actualización masiva regenera las diferencias en la historia común de la API y el archivo masivo. Se comprueban la identificación del lote y su huella, la correspondencia de columnas, el calendario y la cantidad de diferencias. Se solicita cada distribución SSPM una vez, con un máximo de ocho minutos para iniciar solicitudes. Las incidencias se informan por separado. La tolerancia general es una millonésima del máximo entre uno y los dos valores absolutos. Una fecha ausente, una celda vacía y un cero tienen tratamientos distintos. Los archivos de evidencia incluyen el detalle por fecha y los CSV consultados.

La coincidencia del CSV con uno de los canales describe el corte del portal. La validación contra un organismo productor requiere consultar su publicación. La API y la descarga masiva conservan sus propias versiones. En caso de respuestas vacías en los conjuntos controlados, el CSV se contrasta con todas las fechas de la historia disponible. La falta de una respuesta permanece visible y se vuelve a consultar. Los registros anteriores se descartan si cambia la edición masiva o la respuesta que fundamentó el contraste.

### Exportaciones FOB del corte del 18 de diciembre de 2026

Las referencias históricas se reconstruyen con el mapa de filas y las planillas del Intercambio comercial argentino de bienes. En el cuadro 12 se contrastaron los valores de septiembre de 2025 de las ediciones de octubre de 2025 y octubre de 2026. Los importes se expresan en millones de dólares con tolerancia absoluta de un dólar. El rubro conjunto de carburantes y lubricantes suma las filas 54 y 55. Algunos rótulos abreviados del portal difieren de los del INDEC. La ficha muestra el nombre de la planilla para facilitar la evaluación del alcance.

En 34 series trimestrales se comprobó la suma de julio a septiembre y la diferencia entre los acumulados a septiembre y junio de 2025 de dos ediciones distintas. Es una reconstrucción. En 33 series anuales se sumaron los doce meses de cada canal. La revisión de septiembre explica la diferencia entre API y archivo. El CSV incorporó además una revisión de octubre en 31 de ellas. Se cotejaron el cuadro 12 de noviembre de 2025 y el cuadro 10 de noviembre de 2026. El resultado anual sigue sujeto a revisiones de otros meses. La ventana histórica no certifica todos los valores de una serie.

El cuadro 3 del [anexo del 18 de diciembre](https://www.indec.gob.ar/ftp/cuadros/economia/ica_anexo_cuadros_18_12_26.xls) sirve como referencia fechada para el total y los cuatro grandes rubros de 2026. Se usan once meses y tres trimestres completos. El cuadro excluye los acumulados al formar los trimestres. Si hay diferencias en el intervalo cotejado, la versión opcional se conserva en la evidencia y queda fuera del comparador y de Econometría. Las series de origen conservan sus datos y la advertencia. Este control debe actualizarse al recibir una nueva edición del INDEC.

### Reproducción

El control inicial conserva sus resultados en `tools-beta/contraste_inicial.json.gz`. Para reconstruirlo desde los archivos de las ejecuciones de diagnóstico, usá `contraste_csv.py` con las respuestas completas de la ejecución 139 y las dos carpetas de CSV mediante `--capturas`. `verificar_vacias.py` comprueba las dos consultas por identificador. `revisiones_ica.py` coteja las planillas del INDEC con las tres frecuencias y genera `ica_20261218.json`. Las pruebas de caja negra de la publicación comparan cada ampliación habilitada o suspendida con la respuesta original del motor.
