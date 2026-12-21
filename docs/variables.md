# Variables y proyectos de MCO

En el Explorador de series abrí **Comparar series de distintas frecuencias** y luego **Mis variables y proyectos**. Elegí **Armar ejemplo de empleo, ITCRM y dummy** para guardar tres variables. Debajo del gráfico, **Preparar MCO** envía las columnas a Econometría. Allí elegí **Estimar MCO nativo**. El resultado incluye la muestra, el CSV de casos completos y el JSON reproducible. Para repetir la estimación después de cerrar la pestaña, usá **Guardar proyecto MCO**. Podés reabrirlo en **Mis variables y proyectos** en el mismo navegador.

El ejemplo sirve para verificar el flujo de trabajo. No identifica efectos causales.

## Decisiones de cálculo

- **Asalariados.** Se suma PONDERA positivo para personas de 14 años o más, ocupadas y asalariadas, aunque no declaren ingresos. En la tasa se divide por los ocupados ponderados del mismo universo y se multiplica por 100. El resultado representa los aglomerados relevados por la EPH.
- **Cobertura.** La opción inicial utiliza los códigos disponibles en cada trimestre. La alternativa común usa la intersección de los códigos observados en todos los cortes. Un código constante no garantiza límites geográficos constantes. Tampoco elimina el cambio en la modalidad del relevamiento de 2020. Los avisos incluyen el período de referencia de cada variación.
- **ITCRM.** La historia armonizada del BCRA conserva el canal de cada mes. La regla de promedio exige los tres niveles mensuales del trimestre. Se calculan las variaciones interanuales de ambas variables en el calendario completo antes de aplicar los filtros. Si falta el período de comparación o la base es cero, el resultado queda vacío.
- **Dummy.** El evento puntual vale uno en el trimestre seleccionado y cero en el resto del calendario declarado. Fuera del calendario no hay dato. La serie se usa en niveles. Se rechazan regresores constantes o repetidos en la muestra efectiva.
- **Otros orígenes.** Se puede guardar una serie del buscador con una regla simple. Para conservar un ajuste con auxiliares, guardá el proyecto de MCO. Se admiten fórmulas existentes del Explorador y CSV temporales de dos columnas en orden cronológico, con encabezado y fecha ISO al inicio del período. Para una nueva edición de un CSV hay que volver a importarlo.

## Reproducción y límites

El registro conserva niveles sin redondear, fuentes, parámetros y la transformación inicial. Una copia idéntica se reconoce por su huella SHA-256. Si cambia la fuente, **Actualizar** genera otra edición cuando la definición sigue siendo compatible. Las copias anteriores y los proyectos ya guardados mantienen sus valores. Se verifican las fechas y los coeficientes al reabrir. El almacenamiento es local y puede agotarse o borrarse. Descargá el JSON antes de limpiar los datos del navegador. El CSV usa una fila por variable y período. La copia de variables de Econometría incluye todas las guardadas y puede contener series privadas.

El inventario descriptivo distingue prioridad, vigencia, advertencias de origen y motivos de revisión. La clasificación por texto es provisional. Las coincidencias numéricas del archivo masivo se señalan como candidatas a revisión conceptual. Por sí solas no producen fusiones. El perfil no elige por el usuario cómo agregar una serie.

Para reproducir los controles desde el repositorio, indicá el directorio del paquete de Pages ya construido en lugar de sitio. Los resultados se guardan fuera del directorio publicado.

```sh
mkdir -p evidencia
python tests-beta/variables_reference.py sitio evidencia/referencia.json
node tests-beta/variables.cjs sitio evidencia/referencia.json
node tools-beta/inventario_variables.cjs sitio evidencia --matriz
(cd sitio && EVIDENCIA_VARIABLES=../evidencia node ../tests-beta/variables_ui.cjs chromium)
```

La matriz opcional prueba seis transformaciones de cada historia nativa y su uso como único regresor de un MCO con constante, respuesta sintética determinista y errores HC1. Se exigen al menos siete filas y variación. Las excepciones de frecuencia se prueban como exploratorias. Este control prueba la ejecución, sin validar la interpretación económica o la inferencia. Los métodos restantes se indican como pendientes en esta matriz. La referencia de la EPH usa NumPy y contrasta cada fila del ejercicio y los coeficientes con tolerancia absoluta de 10⁻⁹.

## PIB real histórico

Buscá **PIB real histórico** en el buscador general para abrir el gráfico y la ficha de la variante trimestral o anual. La ficha enlaza el cuadro y la metodología del INDEC. En el gráfico podés cambiar la transformación o descargar el CSV. Desde **Comparar esta serie** podés guardar una copia, incorporar otras variables de la misma frecuencia y enviar la selección a MCO. La base 1993 usa el empalme oficial de 1980 a 2005.

Para reproducir el recorrido sobre el sitio candidato ya construido:

```sh
mkdir -p evidencia
(cd sitio && EVIDENCIA_VARIABLES=../evidencia node ../web/tests-beta/cuentas_nacionales_ui.cjs)
python web/tests-beta/cuentas_nacionales_reference.py evidencia
```
