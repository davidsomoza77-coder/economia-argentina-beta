# Backlog vivo — ECONOMÍA Argentina beta

**Iniciado:** 17/12/2026, Tanda 001. La prioridad es por gravedad e interdependencia, **no por facilidad de implementación**. `P0` bloquea certificación afectada; `P1` requiere evidencia para cerrar. Un estado “validado” no significa “publicado”.

| ID | Prioridad / pilar | Tarea | Estado 17/12 | Evidencia y aceptación mínimas |
| --- | --- | --- | --- | --- |
| F00-01 | P0 · Operación | Congelar commits web/motor, manifiesto, workflows, inventarios y suites | **En curso** | [Línea base](00_LINEA_BASE.md); falta conciliar artefacto nuevo de fuentes y ensayo rollback |
| O00-01 | P0 · UX/operación | Cinco excepciones JS en verificación pública posterior | **Pendiente de corrección** | [#2](https://github.com/davidsomoza77-coder/economia-argentina-beta/issues/2); cero excepciones, hashes coherentes y paridad EMBI en un nuevo run público |
| F00-02 | P1 · Datos | Leer/reconciliar artefacto completo de 510 fuentes y la matriz de vistas | Pendiente | Resultado de cada conector, fecha, período, error, comparación primaria y diferencia contra inventario histórico |
| F00-03 | P1 · Gobernanza | Matriz por pilar, ADR y bitácora de tandas numeradas | En curso | Versionados en GitHub, PR con cambios trazables y Word N.º 001 |
| D01-01 | P0 · Datos | IPC general/núcleo/regulados/estacionales/divisiones/regiones | Pendiente de revalidación | Valor y período 11/2026, fuente primaria, derivadas y vistas sin mezcla temporal |
| D01-02 | P0 · Datos | PIB oficial 3T2026 y vintage de nowcast | Pendiente de revalidación | Prioridad al valor oficial, nowcast archivado, dependencias recalculadas |
| D01-03 | P0 · Datos/matemática | EMAE, IPI e ISAC; original, desestacionalizada, tendencia-ciclo | Pendiente de revalidación | Definiciones y variaciones idénticas a las publicaciones originales |
| D01-04 | P0 · Datos | Salarios, SIPA, industria, construcción, consumo, fiscal, externo | Pendiente de revalidación | Contraste individual con publicaciones y derivados consistentes |
| D01-05 | P0 · Datos | REM/UTDT, tasa de política discontinuada, horizonte/vintage | Pendiente de revalidación | Fecha, universo, estadístico, horizonte comparable y sucesor válido |
| D01-06 | P0 · Datos/UX | EMBI diario/mensual, FX, reservas, bonos, acciones y futuros | Pendiente de revalidación | Fecha/rueda y valores iguales en Panorama, Monetario, ficha e informe |
| D01-07 | P0 · Datos/matemática | EPH, pobreza, ponderadores, transiciones, códigos | Pendiente de revalidación | Calendarios distintos de agregados/microdatos, reconciliación INDEC |
| D01-08 | P1 · Datos | 510 series + manuales + nativas + desagregaciones | Pendiente | Inventario deduplicado; licencia, fuente, utilidad y estado por serie |
| M01-01 | P0 · Matemática | Recalcular dependencias, contrastes independientes, sin fechas fijas | Pendiente | Identidad/casos límite/reproducción y tolerancias documentadas |
| U01-01 | P0 · UX | Tarjetas, gráficos, informes y asistente consistentes | Pendiente | Igual dato/fecha/release y estados de error comprensibles en UI |
| O01-01 | P0 · Operación | Regresión, candidato, publicación y recuperación | Pendiente | Pruebas tres pilares; URL efectiva, rollback real, registro de run |

## Secuencia y dependencias

1. Cerrar control F00-01 y evidencia F00-02 sin confundir *salida generada* con *salida examinada*.
2. Diagnosticar O00-01 y fijar la verificación pública antes de dar por bueno un despliegue.
3. Ejecutar D01-01/02/03 por lotes con M01-01 y U01-01; luego D01-04/05/06/07.
4. Contrastar inventario D01-08 y preparar Etapa 02 de actualización; O01-01 precede a cada publicación.

**Plantilla de incidente:** ID; pilar; vista/serie; fecha y evidencia; P0/P1/P2; definición/unidad; comparación primaria; prueba esperada; responsable; dependencia; estado (pendiente, en curso, bloqueado, validado, publicado); run/commit/release; próxima acción. No cerrar incidentes con evidencia omisa.
