# Series equivalentes y fuentes

En el Explorador abrí **Series equivalentes y fuentes**. La primera ficha permite consultar el IPC-GBA por trimestre, elegir la historia con su ampliación, los archivos originales o el tramo de la API y descargar la serie seleccionada. Al comparar se envía la historia recomendada. Los identificadores siguen disponibles en el catálogo. El menú permite buscar las cuentas fiscales y los grupos de coincidencias por separado.

## Criterios del 19 de diciembre de 2026

- Se verifica cada vector del archivo masivo, incluidas las fechas, los valores nulos, la unidad y la frecuencia. Solo se comparte la ficha cuando se revisaron definición, cobertura y fuentes. No se borran identificadores ni se reescriben proyectos. La fecha de los controles indica la edición consultada.
- En el nivel general del IPC-GBA se cotejan las aperturas por capítulos y principales aperturas, con base diciembre de 2016 = 100. Se promedian tres meses completos. Desde 2017 se usan las tablas mensuales de divisiones y aperturas del INDEC. Se toleran 0,00051 puntos por diferencias de precisión. Los tres primeros trimestres se reconstruyen con el CSV mensual 101.7 de Economía. Se exige coincidencia de la serie recomendada con la API y el CSV 101.8, además de los promedios de 101.7, con tolerancia absoluta de 10⁻⁹ o relativa de 10⁻¹², la mayor de ambas.
- El identificador 104.2 conserva su historia y permite utilizar el trimestre adicional de la API bajo el control de continuidad ya existente. La ficha se recalcula al construir cada paquete. Si cambia un tramo fuera del cotejo, la ampliación deja de recomendarse. Si cambia la historia de origen, se suspende la recomendación de esa historia. El comparador conserva el canal de cada período.
- La cuenta Ahorro–Inversión–Financiamiento en base devengado tiene aperturas con universos fiscales distintos. Cuando hay conflicto entre el título y las fechas, se informan ambos. Se conserva la unidad del catálogo y se advierte que la descripción de la distribución indica importes monetarios. La coincidencia con el CSV acredita la transcripción. Para convertir monedas o enlazar tramos falta resolver la unidad con Hacienda.

## Reproducir

Los scripts descargan únicamente de los servidores públicos de Economía, Datos Argentina e INDEC. Desde la carpeta de código, en una carpeta de trabajo que no tenga capturas anteriores, ejecutar

```sh
python3 tools-beta/descargar_contrastes.py
python3 tools-beta/cotejar_metadatos.py
python3 tools-beta/crear_referencias.py evidencia metadatos
```

El tercer paso genera archivos de referencia en tools-beta. Compararlos con el corte anterior antes de aceptar otra edición. Si faltan distribuciones o cambió la estructura, revisar la causa y conservar el corte verificado hasta resolverla. El ZIP de evidencia contiene las entradas del contraste del 19/12. Una consulta posterior puede devolver otros datos.

La construcción normal de la BETA ejecuta el contraste dentro de armonizar.cjs. La evidencia se guarda en la sección equivalencias de armonizacion.json. Para repetir el control sobre el paquete construido, ejecutar `node tests-beta/equivalencias.cjs sitio`. Las pruebas de interfaz recorren el panel con teclado, controlan los valores graficados y descargados, la búsqueda, la paginación y el acceso a los originales.
