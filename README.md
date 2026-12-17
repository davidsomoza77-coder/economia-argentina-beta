# ECONOMÍA Argentina — beta de desarrollo

Plataforma experimental de investigación económica aplicada (datos macro y EPH, econometría, modelos, mercados, finanzas, proyectos e informes). **Beta no certificada; consultar limitaciones y estado de la última verificación.**

- [Sitio beta en GitHub Pages](https://davidsomoza77-coder.github.io/economia-argentina-beta/)
- [Línea base y evidencias de Tanda 001](docs/00_LINEA_BASE.md)
- [Backlog vivo](docs/01_BACKLOG.md)
- [Matriz de aceptación por pilar](docs/02_MATRIZ_ACEPTACION.md)
- [Registro de decisiones de arquitectura](docs/ADR/ADR-0001-linea-base-y-publicacion.md)
- [Plantilla de tandas numeradas](docs/PASADAS/PLANTILLA.md)

## Tres pilares sin compensaciones

1. **Datos:** amplitud pertinente, vigencia, fuente/licencia, uso transversal y exportación.
2. **Matemática:** resultados validados con métodos independientes, diagnósticos y reproducibilidad.
3. **Experiencia:** descubrimiento, navegación, accesibilidad, rendimiento y flujos integrados.

## Entorno de desarrollo

- `main`: código web beta y referencia para publicación (GitHub Pages).
- `rev26-desarrollo`: motor de ingestión, originales, datos, releases y tests; no es el sitio servido.
- `auditoria-integral-20261217`: instrumentos de auditoría de lectura.
- Ramas `tanda-NNN-...`: cambios en revisión; se integran solo tras sus puertas de aceptación.

El workflow compone código web + datos del motor en un **candidato versionado por contenido**. La presencia de un archivo en el repositorio, una ejecución verde o HTTP 200 no equivalen a una observación vigente o un método certificado. Conservar trazabilidad web SHA + motor SHA + ID de manifiesto + run + URL efectiva.

**Resguardo:** el repositorio original `economia-argentina` (v30) es de solo lectura y no debe alterarse. No subir secretos ni exponer archivos internos en Pages. La infraestructura de producción no está decidida.
