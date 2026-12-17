# ECONOMÍA Argentina — línea base reproducible (Tanda 001)

**Corte:** 17/12/2026. **Alcance:** exclusivamente `davidsomoza77-coder/economia-argentina-beta`. **Estado:** línea de partida documentada, **beta NO certificada**.

## Identificación de código, datos y auditoría

| Elemento | Identificación verificada |
| --- | --- |
| Código web — rama `main` | `889fc92f85d3514842b9c1306ddc506eb5b2feca` |
| Motor/datos — rama `rev26-desarrollo` | `e6c03c88a484ecbaa0744dc843070c877c15d0ca` al comienzo de esta tanda |
| Auditoría — rama `auditoria-integral-20261217` | `f223a5bd28a529af1aaff0e9b1adbfb3cd72c774` consultado; la corrida usó `8bc216311aa01180e9f2c0be6981c21a48abf2fc` |
| Integración previa `rev26-consolidacion` | `0540db30417f800452e3f0ade1464972352a1b0e` |
| Identidad del **candidato servido en verificación** | `e3f853063e25677d9b30` según log 49980251331 |
| Manifiesto del **árbol main sin construir** | `d7c7c44aec55a7a80986`; no confundir con el candidato servido |
| Sitio beta | https://davidsomoza77-coder.github.io/economia-argentina-beta/ |
| Repositorio v30 original | `davidsomoza77-coder/economia-argentina`, **solo lectura** |

**Nota arquitectónica:** el workflow compone un candidato con código `main` y datos de `rev26-desarrollo`; compara el manifiesto del candidato con lo servido por Pages. Por eso el `manifiesto_datos.js` presente en el checkout de `main` puede diferir del publicado. Para reproducir una publicación deben congelarse **ambos commits**, los manifiestos, el artefacto del workflow y el run de Pages. Este corte no demuestra rollback: ensayarlo en una tanda posterior.

## Ejecuciones verificadas en GitHub Actions

- [49980494721](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/49980494721): auditoría en rama aislada, **success** (jobs fuentes, vistas 1440 y vistas 390). Generó tres artefactos: `fuentes-510` (#17082983591), `vistas-1440` (#17082542044), `vistas-390` (#17081823935). La conclusión del workflow no reemplaza la revisión de sus archivos de evidencia.
- [49979645563](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/49979645563): GitHub Pages, **success** para commit web de partida.
- [49979755368](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/49979755368): verificación pública, **success**.
- [49980251331](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/49980251331): verificación pública **posterior**, **failure**. Paso HTTP e identidad de datos: success. Paso Chromium real: **failure** con cinco `pageerror` JS (véase [incidencia #2](https://github.com/davidsomoza77-coder/economia-argentina-beta/issues/2)). **No certificar la URL pública.**
- [49979620377](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/49979620377): actualización beta, **success**; la verificación integral requiere además inspección de valores observados y resultados UI.

## Inventario anterior a la reconsulta (no es la salida final del artefacto)

Archivo [inventario_510_series.csv](https://github.com/davidsomoza77-coder/economia-argentina-beta/blob/auditoria-integral-20261217/auditoria/inventario_510_series.csv): **510 registros** (479 mensuales, 31 trimestrales), **7** con período coincidente pero valor por verificar; **162** con alerta de rezago por familia a revisar por componente; **341** pendientes de contraste primario. Se cuentan **341 filas sin URL de fuente primaria en ese CSV**, lo cual no prueba inexistencia de fuente; sí señala trabajo de trazabilidad. La auditoría de 510 conectores dejó un artefacto nuevo, pero aún no se verificó su contenido individual ni se reconcilió contra este inventario.

Archivo [matriz_80_vistas.csv](https://github.com/davidsomoza77-coder/economia-argentina-beta/blob/auditoria-integral-20261217/auditoria/matriz_80_vistas.csv): 80 vistas registradas; el recorrido de navegación por sí solo no certifica cálculos, controles ni accesibilidad.

## Regla de aceptación

No atribuir resolución por commit, HTTP 200, ejecución verde ni datos sintéticos. Cada incidencia exige fuente/período/valor, prueba matemática pertinente, prueba de interacción/UX, evidencia pública si se desplegó, reversibilidad y limitaciones. Cero P0 abiertos para certificar el alcance afectado.

## Restricciones y pendientes de la línea base

1. Reconciliar contenidos de `fuentes-510` y `vistas-*` con los inventarios y agregar una tabla de resultados finales.
2. Diagnosticar la intermitencia de excepciones de la URL pública.
3. Registrar por publicación par web SHA / motor SHA / hash manifest / workflow run / URL / resultado posterior.
4. Verificar explícitamente la recuperación a último release válido sin tocar v30 ni exponer crudos, tests o credenciales.

Fuentes rectoras: *Documento Maestro de Desarrollo v1.0* y *Contexto y Continuidad v1.0* del 17/12/2026.
