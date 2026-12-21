# Registro de decisiones

## Orden 021 — directiva vigente desde la Orden 022

Dirección General establece como unidad preferente de trabajo la fuente, familia económica, conjunto de datos o capacidad funcional completa. Prioriza descargas masivas, descubrimiento automatizado, conectores reutilizables, procesamiento por lotes, incorporación simultánea de conjuntos completos y actualización automatizada. Los controles reproducibles de integridad, unidades, frecuencia, cobertura, duplicaciones y anomalías deben apoyarse en los contratos y motores existentes. Desarrollar datos, matemática y experiencia de usuario en paralelo.

Evitar metas arbitrarias de cantidad y verificaciones individuales sustituibles por controles confiables. Concentrar la revisión especializada en excepciones metodológicas, nuevos empalmes, anomalías relevantes y riesgos efectivos. Reducir preparación, autorizaciones rutinarias, auditorías repetidas y duplicación de informes. Mantener el rigor matemático, estadístico y metodológico mediante automatización, pruebas reproducibles y trazabilidad. La Orden 021 autoriza el incremento reconciliado de las órdenes 018–020. La nueva directiva rige desde la Orden 022. [Política operativa](DATA_POLICY.md) · [Hoja de ruta](ROADMAP.md)

## Orden 018

Dirección General autorizó el incremento DATA-002 y el piloto DATA-003 sobre cuentas nacionales. Se incorpora como variante el empalme que publicó el INDEC para las bases 1986 y 1993, expresado a precios de 1993. El corte empalmado termina en 2005 y la base 2004 se conserva como serie independiente. Los cuadros de ambas bases confirman que cuatro niveles trimestrales anualizados se promedian para recuperar el total anual. Para el piloto con EPH se eligió la tasa de empleo de aglomerados por el solapamiento observado de 2003T3 a 2005T4. [Estado y evidencia](STATUS.md#orden-018--primer-incremento-de-cuentas-nacionales-y-piloto-data-003)

## 20/12/2026 — Orden 017 de Dirección General

DATA-001 queda cerrada con las reservas no bloqueantes indicadas en la orden. Se integró el PR #8, se publicó y comprobó la BETA y se conservan las series originales. El PR #7 permanece en borrador. DATA-002 y DATA-003 no se iniciaron. [Referencias, pruebas y límites](STATUS.md#orden-017--integración-y-publicación-de-data-001).

## 20/12/2026 — Orden 016 de Dirección General

DATA-001 queda con cierre técnico con reservas no bloqueantes, condicionado a la integración satisfactoria de las correcciones; no declarar cierre definitivo mientras el PR #8 no pueda integrarse. Los 124 rechazos examinados son matemáticamente válidos; 101 grupos de coincidencias siguen pendientes y se conservan todas las series. La causa histórica del HTTP 403 de FRED sigue indeterminada. DATA-002 queda habilitada para definición arquitectónica definitiva en una orden posterior; DATA-003 sigue sin autorización. El PR #7 continúa en borrador y fuera de esta integración. [Estado y evidencia](STATUS.md#orden-016--consolidación-de-las-órdenes-014-y-015)

Las directrices operativas y de producto figuran en [MASTER](MASTER.md#directrices-de-la-orden-016). La Orden 016 autoriza integrar los PR #8 y #6 exclusivamente en `main` y el #9 exclusivamente en `rev26-desarrollo`, solo si no se desencadena publicación u otro efecto externo no autorizado y las verificaciones son satisfactorias.

## 20/12/2026 — Orden 013 de Dirección General

| Tarea | Decisión vigente |
| --- | --- |
| BASE-001 | Cerrada. El commit declarado, la release evaluada y la versión de datos quedan registrados como referencia. |
| OPS-001 | Cerrada operativamente con salvedades sobre certificados dentro del aislamiento, FRED y DolarAPI. |
| UX-001 | Cerrada como evaluación funcional. Los nueve defectos siguen abiertos. Se preservará la estructura visual y funcional existente al corregirlos. |
| DATA-001 | Abierta con reservas. RES-01 y RES-02 se aceptan como resueltas según la evidencia informada. RES-03 y RES-04 quedan parcialmente resueltas. Se preservan todas las series originales y queda pendiente la clasificación metodológica de 124 rechazos por resultados no finitos. |
| DATA-002 | Orientación estratégica aprobada. Implementación sin autorización. |
| DATA-003 | Piloto sin autorización. |
| DOC-001 | Consolidación autorizada en la rama `docs/base-datos-2-0`. El PR #6 debe seguir abierto y en borrador hasta revisión de Dirección General. |

La Orden 013 acepta los resultados informados por Codex en las órdenes 010, 011 y 012. El estado documenta esos resultados y el cotejo de manifiestos efectuado durante DOC-001. [Estado y evidencias](STATUS.md) · [PR #6](https://github.com/davidsomoza77-coder/economia-argentina-beta/pull/6)

## Antecedentes

19/12/2026 — criterio del responsable: no meta de cantidad, preservar originales y BETA, priorizar pertinencia, historia, empalmes válidos, automatización y uso. GitHub Pages no limita producción.
19/12/2026 — decisión operativa del agente: documentación aditiva en rama separada, conservar guías existentes; no modificar main ni rama de datos. Pendiente aprobación de arquitectura futura y cierre de BASE-001/DATA-001.
