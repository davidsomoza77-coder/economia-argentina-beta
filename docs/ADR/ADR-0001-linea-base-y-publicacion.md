# ADR-0001 — Línea base compuesta y puertas de publicación

**Fecha:** 17/12/2026. **Estado:** Adoptado provisionalmente en Tanda 001, sujeto a revisión con evidencia. **Ámbito:** `economia-argentina-beta` solamente.

## Contexto

La beta une código/UI de `main` y motor/datos de `rev26-desarrollo`. El actualizador genera un sitio candidato y GitHub Pages sirve ese artefacto. El Git tree de `main` contiene `manifiesto_datos.js` histórico que puede no coincidir con el manifiesto del candidato efectivamente servido. Un run público posterior mostró excepciones JS pese a hashes correctos de datos. Es incorrecto identificar un release solo con `main` o considerarlo validado por HTTP 200.

## Alternativas

A. Modificar directamente `main` y tratar cualquier workflow verde como release aceptado. **Rechazada:** no asegura trazabilidad ni reversión ni separa publicado/validado.

B. Congelar solo versión de datos. **Rechazada:** deja sin identidad código y dependencias UI.

C. Congelar web SHA + motor SHA + manifiesto candidato + artifact/run + comprobación pública, y trabajar en ramas con PR. **Elegida.**

D. Reescribir arquitectura y alojar la beta fuera de GitHub. **Pospuesta:** no hay todavía mediciones ni autorización del servidor final.

## Decisión

1. Registrar **web_sha, motor_sha, manifest_id, release, run de construcción/despliegue y run de verificación posterior**, URL y hora de corte.
2. Cada tanda tendrá registro numerado, backlog con IDs, matriz de aceptación y documento Word del estado de esa tanda.
3. Trabajar en rama aislada y presentar PR; no fusionar mientras existan P0 asociados o fallas críticas.
4. Los datos se consideran admitidos solo si pueden localizarse, consultarse, exportarse y utilizarse en métodos compatibles.
5. No desplegar material interno, información privada, crudos, credenciales ni carpetas de tests. No tocar `economia-argentina` v30.
6. Conservar la arquitectura actual hasta medir latencia/transferencia/memoria/CI/seguridad; evaluar alternativas sin imponer framework.

## Consecuencias

Se agrega trabajo de trazabilidad pero se reducen las afirmaciones de certificación no sustentadas. El modelo de dos ramas exige un protocolo de reproducción de releases y un ensayo de rollback que todavía falta. Esta ADR no implica que la web haya pasado la última prueba.

## Revisión obligatoria

Fin de cada tanda; cualquier cambio en ingestión/contratos, tamaño de datos, caché, persistencia, publicación o infraestructura; primer rollback ensayado. Documentar resultados y eventual reemplazo de esta ADR en una nueva versión, sin reescribir la evidencia histórica.
