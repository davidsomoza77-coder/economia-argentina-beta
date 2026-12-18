# Economía Argentina BETA · Guía de certificación

El código vive en `main`. El constructor usa la versión de datos que obtiene de `rev26-desarrollo`. La rama de certificación ejecuta el sitio candidato en un directorio aislado. Sólo una ejecución de publicación en `main` puede desplegarlo en Pages.

## Cómo interpretar el catálogo

El buscador cuenta cada serie masiva una vez. Si el identificador participa en un empalme habilitado, la versión armonizada reemplaza su representación en ese buscador. La ficha de la fuente conserva el acceso a la versión sin empalmar. Se agregan las series originales que reúnen las condiciones de uso, los agregados EPH y las series guardadas en el navegador. Dos definiciones aún en revisión pueden seguir apareciendo por separado.

La línea `BUSCADOR_REAL` muestra el universo y sus componentes con el almacenamiento local vacío. El test mide carga fría y filtros en Node sobre el directorio local. El tiempo de red, la disponibilidad del servidor y el procesamiento de gráficos se evalúan aparte. El buscador comparte las lecturas concurrentes y vuelve a intentar después de una falla de integridad o transporte.

Las observaciones adicionales se pueden rastrear en `armonizacion.json`. La serie original conserva sus ceros y sus faltantes. Para extenderla después del último período se requiere permiso en la política del indicador, canal habilitado, coincidencia en el último dato y período cerrado. La antigüedad relativa del perfil de calidad es orientativa. La consulta exitosa de una fuente tampoco implica que se hayan incorporado períodos.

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

## Cómo revisar posibles empalmes

En Observatorio → Explorador de series → Catálogo ampliado, abrir «Auditoría de compatibilidad de catálogos». El listado «Empalmes en revisión» permite buscar por nombre, fuente o identificador. Se puede ordenar por diferencia máxima o por cantidad de observaciones anteriores, abrir una ficha y regresar al mismo par. La descarga JSON conserva la selección completa, los filtros, las versiones y la huella del informe verificado.

Las diferencias se calculan como |a − b| / máximo(1, |a|, |b|) en cada fecha común tras aplicar la escala declarada. La coincidencia numérica requiere que el máximo no supere 0,000001. Las franjas de revisión usan límites superiores inclusivos de 0,1 %, 1 % y 10 %. Ninguna magnitud autoriza por sí sola un empalme. El orden de revisión no modifica los datos ni la política de extensión.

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
