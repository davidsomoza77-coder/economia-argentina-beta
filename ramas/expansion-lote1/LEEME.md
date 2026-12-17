# Rama de expansión, lote 1 (Revisión 08, punto 80)

Esta carpeta **no forma parte del release estable**. Ni el actualizador ni la plataforma la leen.

- `armar_lote1.py` arma el lote. Descubre series en la API de búsqueda de datos.gob.ar y en la lista de variables del BCRA, quita duplicados e infiere el tipo de cada serie.
- `catalogo_lote1.json` tiene las 150 series nuevas.
- `catalogo_rama_lote1.json` es el catálogo completo de la rama, con las estables más las nuevas (210).
- `informe_lote1.json` reúne las métricas de la sincronización en staging y de la prueba en el navegador.

Para promoverlo hacen falta dos cosas. Primero, que esté resuelto el punto 83. Segundo, que estén aprobados los puntos 84 a 88. Recién entonces se reemplaza `catalogo_series.json` por `catalogo_rama_lote1.json` y se corre la sincronización completa.
