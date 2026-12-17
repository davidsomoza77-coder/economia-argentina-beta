# D01-02 — PIB oficial
Inicio de diagnóstico en paralelo con la certificación D01-01, sin alterar main.
Fuente: https://www.indec.gob.ar/Nivel4/Tema/3/9/47
Publicación oficial: 16/12/2026, tercer trimestre de 2026.
Archivo: https://www.indec.gob.ar/ftp/cuadros/economia/sh_oferta_demanda_12_26.xls
El motor actual usa pibn y pibr de datos.gob.ar; core.js estima trimestres posteriores al último dato observado.
Criterios: contrastar niveles nominales y reales, unidad anualizada y base 2004, cobertura y revisiones; separar observado de estimado, sustituir nowcast cuando llegue dato oficial, recalcular PIB móvil y ratios fiscales. No presumir la disposición de la planilla ni modificar el catálogo antes de validar la extracción.
