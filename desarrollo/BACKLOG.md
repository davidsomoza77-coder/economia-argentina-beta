# Backlog vivo — plan maestro v1.0

Corte 17/12/2026. Prioridades y estados según plan maestro. Ningún hallazgo histórico se considera confirmado sin revalidación. Dependencia: F00-01 antes del saneamiento; M01-01 y U01-01 por lote; O01-01 antes de publicar. P0 abierto asociado bloquea integración del cambio.

| ID | Prioridad | Pilar | Incidencia | Estado | Aceptación |
|---|---|---|---|---|---|
| F00-01 | P0 | Operación | Línea base, auditoría 510 y referencia reproducible | Validado en alcance operativo; inventario científico pendiente | Identificar commits, datos y pruebas; reconstruir y verificar URL; conservar evidencia |
| D01-01 | P0 | Datos | IPC categorías/divisiones/regiones; mezcla de meses | Rezago revalidado: 59 de 60 en octubre | Contrastar cada componente con INDEC y comprobar tarjetas/exportación |
| D01-02 | P0 | Datos | PIB oficial y archivo del nowcast | Pendiente revalidar | Publicación oficial, dependencias fiscales/deuda y vintage preservado |
| D01-03 | P0 | Datos | EMAE/IPI/ISAC: original, SA, tendencia | Pendiente revalidar | Titulares oficiales y variaciones correctas por definición |
| D01-04 | P0 | Datos | Salarios, SIPA, UCI, construcción, consumo, ISSP, fiscal y comercio | Pendiente revalidar | Fecha, valor, unidad, fuente primaria y derivados |
| D01-05 | P0 | Datos | REM, UTDT, tasa discontinuada | Pendiente revalidar | Estadístico, horizonte, fecha y sucesores |
| D01-06 | P0 | Datos | EMBI, FX, reservas, renta fija, acciones y futuros | Paridad EMBI validada; resto pendiente | Observaciones, rueda, moneda y paridad entre módulos |
| D01-07 | P0 | Datos/matemática | EPH, ponderadores, universos, pobreza y transiciones | Pendiente revalidar | Conciliar con INDEC; distinguir publicación de indicadores y bases |
| D01-08 | P1 | Datos | Inventario universal, 510 + manuales + desagregaciones | Inventario preliminar | Contraste individual, deduplicación, licencia y uso compatible |
| M01-01 | P0 | Matemática | Dependencias, referencias independientes, fechas fijas | Pendiente | Pruebas por lote y resultados reproducibles |
| U01-01 | P0 | UX | Paridad entre tarjetas, gráficos, asistente, informes | Pendiente | Dato, fecha, definición y advertencias idénticos |
| O01-01 | P0 | Operación | Regresiones, candidato, publicación y recuperación | Pendiente | Evidencia previa/posterior y rollback ensayado |
| U05-01 | P1 | UX | 218 controles sin etiqueta detectada | Pendiente validar accesibilidad | Nombre accesible y recorrido teclado por control |
| U05-02 | P1 | UX | Canvas Explorador sin inicializar | Pendiente revalidar | Gráfico inicial o estado vacío explícito |
| M04-01 | P1 | Matemática | Certificar 16 vistas econométricas y métodos EPH | Pendiente | Referencias independientes y casos adversarios |
| M04-02 | P1 | Matemática | Certificar 37 modelos y cálculos financieros/empresas | Pendiente | Residuos, propiedades, restricciones y contraste |
| F00-02 | P0 | Operación | main y motor tienen manifiestos diferentes por diseño | Validado: par fijado y URL contrastada | Distinguir fuente de código, de datos y candidato público; fijar ambos commits |
| F00-03 | P1 | Datos | 135 series diarias declaradas; inventariar archivos efectivos | Existencia validada 135/135; contenido pendiente | Verificar existencia, contenido, cobertura y registro |
| F00-04 | P1 | Operación | FRED_API_KEY ausente en corrida de auditoría | Pendiente | Validar comportamiento con/sin credencial sin exponerla |
| F00-05 | P1 | Operación | Artefactos temporales de auditoría | En curso | Conservar evidencia resumida sin secretos y referencia a artefactos |
| F00-06 | P1 | Operación | Dependencias Actions con aviso Node 20 | Pendiente | Revisar compatibilidad y migración controlada |
