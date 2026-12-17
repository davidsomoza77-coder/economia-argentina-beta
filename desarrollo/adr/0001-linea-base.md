# ADR-0001 — Línea base de dos repositorios lógicos dentro de beta

Fecha: 2026-12-17. Estado: adoptado provisionalmente.

Contexto: main aporta el frontend y rev26-desarrollo los datos y motor. Los manifiestos difieren porque el sitio se construye desde ambos. No usar el manifiesto de main como prueba de la versión publicada.

Alternativas: continuar con ramas móviles; fijar ambos SHA por candidato; consolidar almacenamiento ahora. Decisión: fijar ambos SHA por auditoría y release, conservar las ramas operativas mientras se mide su costo. No migrar arquitectura todavía.

Consecuencias: cada prueba debe declarar par código/datos, release y manifest. Un rollback consiste en reconstruir un par previamente validado y verificar su contenido, no resetear main o la rama de datos. El original solo se consulta y nunca se modifica. Revisar ante divergencias, costo CI, crecimiento del catálogo o problemas de concurrencia.
