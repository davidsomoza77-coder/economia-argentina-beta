# Orden 021 — primer incremento funcional

| PR | Rama de destino | HEAD reconciliado | Merge registrado por GitHub |
| --- | --- | --- | --- |
| [#10 · MAT-001](https://github.com/davidsomoza77-coder/economia-argentina-beta/pull/10) | `main` | `4bd1dacec2a998f296cc6ffced685d4ee56d57f5` | `5b383ba3adc23827887710c18b19eefceb95507c` |
| [#11 · Motor de cuentas nacionales](https://github.com/davidsomoza77-coder/economia-argentina-beta/pull/11) | `rev26-desarrollo` | `e25a7fd0ce19e3003f602d3fcbdcec5c8bd56c49` | `48c256d092ab8cad40e027e8d971d783e4703c21` |
| [#12 · Cuentas nacionales web y DATA-003](https://github.com/davidsomoza77-coder/economia-argentina-beta/pull/12) | `main` | `a04f9b370f4eb3bcead4bd4b281a0490dd623c9c` | `700402eb0372918fa2483053b24b8d53fac42b07` |
| [#13 · Continuidad UX-002](https://github.com/davidsomoza77-coder/economia-argentina-beta/pull/13) | `main` | `04f330930eb665767b64077ff341da5e00459bbe` | `62afa43465a6954b683272178490c6e1c748bf45` |

Las referencias se actualizaron con un push atómico. El único envío a `main` activó el alcance `ipc-pib` del workflow, con el motor del PR #11 ya disponible para la web del PR #12 y el PR #7 conservado como ancestro. El CI previo de #10, #12 y #13 pasó en Chromium, Firefox y WebKit. El PR #11 apunta al motor y se verificó localmente, con los 459 archivos clasificados por script. Contiene 423 archivos de tres releases, 20 originales y fichas de crudos, código de actualización y sus cambios de soporte, pruebas y metadatos. [Workflow de publicación](../../../.github/workflows/actualizar-beta.yml)

## Cobertura

| Variante INDEC | Período | Observaciones |
| --- | --- | ---: |
| PIB real histórico trimestral, base 1993 | 1980T1–2005T4 | 104 |
| PIB real histórico anual, base 1993 | 1980–2005 | 26 |
| Consumo privado, consumo público, formación bruta de capital fijo, exportaciones e importaciones reales, base 2004 | 2004T1–2026T3 | 91 por serie |
| PIB real vigente, `pibr`, base 2004 | 2004T1–2026T3 | 91, incluidos 48 trimestres recuperados en el identificador vigente |

## Recuento comparable

| Indicador | Orden 020 pública | Candidato Orden 021 | Orden 021 pública |
| --- | ---: | ---: | ---: |
| Identificadores únicos | 21.748 | 21.755 | 21.755 |
| Representaciones del catálogo universal | 19.964 | 19.971 | 19.971 |
| Catálogo macro original | 512 | 519 | 519 |
| Catálogo masivo | 19.537 | 19.537 | 19.537 |
| Armonizadas dentro del catálogo universal | 160 | 160 | 160 |
| Variantes de cuentas nacionales explícitas | 0 | 8 | 8 |
| Históricas con cierre explícito | 0 | 2 | 2 |
| Seleccionables y con niveles reproducibles | 21.746 | 21.753 | 21.753 |
| Macro con actualización automatizada registrada | 510 | 515 | 515 |

El recuento utiliza la unión de IDs del inventario universal, el selector original y las presentaciones por canal. Incluye 1.508 variantes `api:` y 114 `historia:` por separado, y cuenta cada ID una vez. Los 19.537 registros masivos pertenecen a los catálogos cubiertos por el workflow de reconstrucción. Esa cobertura identifica un canal automatizado incluso para registros históricos. Las filas se superponen. La prueba en niveles recupera la serie y exige al menos un valor finito. La estimabilidad de cada modelo depende de la especificación y la muestra. Los conceptos económicos únicos requieren metadatos de equivalencia adicionales. Las variables generadas por usuarios quedan fuera del recuento público. [JSON con desgloses por fuente, familia y frecuencia](recuentos.json)

Para repetir el recuento, ejecutar sobre cada paquete verificado:

```sh
node tools-beta/inventario_variables.cjs SITIO SALIDA
node tools-beta/recuento_catalogo.cjs SITIO SALIDA/inventario.jsonl > SALIDA/recuento.json
```

## Verificaciones

El candidato comprobó 69 series en el alcance IPC–PIB, sin cambios de observaciones, rechazos ni fallas. Pasaron los controles de idempotencia, revisión y conservación ante error simulado del motor. El paquete local verificó 540 archivos y 41 cortes EPH. Las suites de regresión incluyeron 301 controles de cálculo, 75 del actualizador, 29 de mercado y 25 contrastes MAT-001 con NumPy, SciPy y statsmodels. La discrepancia absoluta máxima de covarianza fue 1,71 × 10⁻¹³.

Chromium verificó HC2, HC3, VIF, Breusch–Godfrey e influencia en los recorridos aplicables, y ejecutó el Python exportado. DATA-003 reprodujo con statsmodels 32 trimestres en el ejercicio principal y 10 en el cruce histórico PIB–EPH. Los casos de frecuencia incompatible, falta de muestra, huecos y columnas duplicadas se rechazaron. UX-002 comprobó navegación y adaptabilidad a 1440 × 900, 1280 × 800 y 390 × 844, restauración de intervalos y base 100, exportaciones CSV/JSON y reapertura de una investigación guardada en la versión de la Orden 020.

Pages sirve la release `20261221T060105` con datos `506776352cbf1dda80f3`, web `171fb166a5b9970d8325aecd81c5412943b21f50` y motor actualizado `2cc4dd5f31ec10e5adc22b4590bc4078b9a3fdb3`. El workflow contrastó 69 series sin cambios, rechazos ni fallas y reestimó los modelos IPC y PIB. Pasaron los controles del paquete, los 22 grupos de navegador y el ejercicio de variables sobre Pages. [Publicación 50739503954](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/50739503954) · [Artefacto con evidencias](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/50739503954/artifacts/17411906739) · [Prueba estructural automática](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/50739503969)

Se cotejaron las 540 huellas del paquete contra HTTPS. En Chromium se comprobó la cobertura de los ocho registros de cuentas nacionales, el cruce del PIB vigente y la tasa de empleo EPH con 41 trimestres y se repitieron los recorridos de MAT-001, DATA-003 y UX-002, incluida la reapertura de una investigación creada en la Orden 020. Se ajustó la espera del ensayo público de DATA-003 para confirmar la incorporación de cada serie antes de iniciar la búsqueda siguiente. Chromium usó una excepción para el certificado del proxy del entorno, y el cotejo de huellas por HTTPS validó los certificados con el cliente del sistema. [BETA pública](https://davidsomoza77-coder.github.io/economia-argentina-beta/) · [Verificación pública independiente](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/50740362000)

La corrida de publicación tomó 6 min 28 s de reloj y totalizó 6 min 18 s en sus tres jobs. Los controles locales de construcción y verificación del paquete tomaron 2 min 11 s de reloj y 1 min 32 s de CPU de usuario y sistema en conjunto. El paquete servido ocupa 210.976.000 bytes.

## Recuperación y pendientes

Se preservaron los puntos de partida con las ramas `respaldo/orden-021-web` y `respaldo/orden-021-datos`. Se recuperaron los 539 archivos de la BETA anterior contra las huellas del paquete 50701207522. El archivo local de recuperación tiene SHA-256 `2e71069f36198858c1e47d336e8ba0d922b747a5613d73410ead495b008f5454`. Una reversión usa los puntos de partida y una publicación verificada mediante el workflow habitual. [Paquete de Pages de la Orden 020](https://github.com/davidsomoza77-coder/economia-argentina-beta/actions/runs/50701207522/artifacts/17395929683)

DATA-002 queda en su primer incremento. DATA-003 queda como piloto funcional. MAT-001 y el alcance reproducido de UX-002 quedan verificados. Continúan pendientes el expediente original de UX-DEF-004 y las siete descripciones históricas de UX-001, además de la clasificación conceptual de coincidencias anotada en DATA-001.
