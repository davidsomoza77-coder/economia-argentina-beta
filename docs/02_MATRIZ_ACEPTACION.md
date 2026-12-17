# Matriz de aceptación transversal — versión inicial

Cada cambio debe evaluarse en **datos, matemática, UX y operación**. “No aplica” requiere una razón explícita. Omitida o bloqueada **no equivale a aprobada**. Las métricas deben incluir numeradores y denominadores.

| Pilar / prueba | Aceptación | Evidencia a adjuntar | Estado inicial |
| --- | --- | --- | --- |
| Datos · procedencia y definición | Fuente, licencia, unidad, cobertura, frecuencia, ajuste y metodología por serie admitida | URL primaria, ficha, versión del catálogo | No certificado |
| Datos · vigencia | Última publicación reconocida y valor correcto; sin mezclar periodos; faltantes explícitos | Comparación por ID/fecha/valor y log del conector | No certificado |
| Datos · disponibilidad universal | Serie/microdato localizable, consultable, exportable y utilizable en métodos compatibles | Recorrido catálogo→consulta→operación→exportación | No certificado |
| Matemática · transformaciones | Unidades, denominadores, frecuencias, ponderadores y derivadas con casos independientes | Casos manuales, tests de propiedades, tolerancias | No certificado |
| Matemática · estimación/modelos | Referencia independiente, supuestos/diagnósticos, casos adversarios y reproducibilidad | Resultado de R/Python/manual, datos/vintage/semilla/huella | No certificado |
| UX · navegación e integración | Ficha, gráfico, selector, exportación, proyecto e informe trabajan sobre el mismo release | Capturas o reporte automatizado por vista/subpestaña | Parcial (80 vistas recorridas) |
| UX · accesibilidad y fallos | Nombres accesibles, teclado, móvil, carga/vacío/error y cero excepciones críticas | Chromium/Firefox/WebKit, 390/1440 px, errores | **Falla: 5 excepciones en último chequeo público** |
| Operación · release | Candidato con hashes de datos/código, verificación UI real posterior, rollback probado | SHA web y motor, manifiesto, workflow run y URL pública | No certificado |
| Seguridad y privacidad | Sin secretos/crudos internos publicados; proyectos privados locales por defecto | Lista de archivos permitidos, comprobación URL y restauración | No certificado |

## Pruebas inmediatas de Tanda 001

- [x] Confirmar repositorio beta, ramas y cabezal de `main`.
- [x] Identificar runs de Pages, verificación pública y auditoría.
- [x] Examinar log del último verificador público y abrir incidente.
- [x] Contar 510 filas de inventario preliminar y clasificar estados (7/162/341).
- [ ] Examinar las **6 piezas internas** del artefacto de fuentes para resultados individuales de última reconsulta.
- [ ] Leer los dos artefactos de recorrido y reconciliar resultados finos con la matriz de 80 vistas.
- [ ] Aislar origen y corregir cinco excepciones JS; repetir la verificación pública después de desplegar.
- [ ] Ensayar rollback real en beta sin tocar original.

## Flujo mínimo para futuro cierre funcional

Consulta de IPC + ficha → explorador/transformación → EPH + macro con ponderadores y muestra real → método compatible y diagnóstico → proyecto guardado/restaurado → comparación de resultados → exportación reproducible. No calificar como certificado hasta ejecutar los pasos y documentar límites.
