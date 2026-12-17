# Matriz inicial de aceptación

| Área | Evidencia histórica | Prueba obligatoria siguiente | Estado |
|---|---|---|---|
| Fuentes 510 | corrida 49980494721, 134 cambios en copia | comparar períodos y valores por fuente primaria | descarga aprobada; vigencia no certificada |
| Integridad | verificar release y hashes | reconstruir candidato con SHA fijos; detectar manipulación | aprobado 49988969428 |
| Matemática | 301 pruebas anteriores | ejecutar batería fijada y contrastar métodos independientes | parcial |
| Actualizador | 69 anteriores | repetir pruebas; nueva publicación y caída | parcial |
| Mercado | 29 anteriores | verificar precios, ruedas, eventos y flujos | parcial |
| EMBI | 877 pb 16/12 y paridad en 49979620377 | verificar código publicado y valor fechado | histórica |
| UX | 80 vistas 390 y 1440; sin excepciones | regresiones reales, teclado, subpestañas, tres navegadores | navegación parcial |
| Privacidad | aislamiento beta anterior | reconstruir sin datos privados; exportar/restaurar | parcial |
| Rollback | sin ensayo integral registrado | reconstruir par fijado y rechazar manifiesto alterado | recuperación local aprobada; despliegue real pendiente |
| URL pública | despliegue histórico exitoso | comparar hashes de todos los archivos del manifiesto y scripts críticos | 6/6 archivos críticos coinciden; cobertura completa pendiente |

No cuentan como aprobadas las pruebas no ejecutadas o bloqueadas. El conteo de casos es distinto de cobertura científica.
