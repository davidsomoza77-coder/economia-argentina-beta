"""Selección del lote 2 de expansión (revisión 11, punto 111): identificadores oficiales elegidos a mano, con nombre, unidad,
tipo y familia escritos después de leer la descripción, la unidad y el período de cada serie en la API de búsqueda de
datos.gob.ar, en el listado de variables de la API del BCRA y en FRED. La verificación automática (armar_lote2.py) vuelve a
leer los metadatos de la fuente y los datos, y excluye con su motivo lo que no coincida, sea ambiguo, esté vacío o duplique
otra serie. Las cuotas por familia son orientativas."""

REG = {"GBA": "GBA", "ANA": "región Pampeana", "NEA": "región Noreste", "NOA": "región Noroeste", "UYO": "Cuyo", "NIA": "Patagonia"}
LIC_DG = "Licencia abierta del Portal de Datos Abiertos (CC BY 4.0)"
LIC_BCRA = "BCRA, API de estadísticas (datos públicos)"
LIC_FRED_US = "FRED, Federal Reserve Bank of St. Louis; fuente original del gobierno de EE. UU. (dominio público)"
LIC_FRED_FMI = "FRED, Federal Reserve Bank of St. Louis; precios de materias primas del FMI (reutilización con atribución)"

S = []  # (familia, clave, fuente, id, nombre, unidad, tipo, categoria, etiquetas, extra)


def add(fam, clave, fuente, id_, nombre, unidad, tipo, categoria, etiquetas, **extra):
    S.append((fam, clave, fuente, id_, nombre, unidad, tipo, categoria, etiquetas, extra))


# ---------------------------------------------------------------- Precios (INDEC, IPC base diciembre 2016)
CAT_IPC = {"NIVEL": ("ng", "nivel general"), "ESTACI": ("est", "estacionales"), "NUCLEO": ("nuc", "núcleo"), "REGULA": ("reg", "regulados")}
for cod, (k, nom) in CAT_IPC.items():
    for r, rn in REG.items():
        add("Precios", f"ipc_{k}_{r.lower()}", "datosgob", f"re:^148\\.3_I{cod}{r}_DICI_M_\\d+$", f"IPC {nom}, {rn} (dic. 2016=100)", "índice dic-2016=100", "indice", "Precios", ["IPC", "IPC regional", nom])
DIV = {"ALIMEN": ("alim", "alimentos y bebidas no alcohólicas"), "BEBIDA": ("bebi", "bebidas alcohólicas y tabaco"), "PRENDA": ("pren", "prendas de vestir y calzado"),
       "VIVIEN": ("viv", "vivienda, agua, electricidad, gas y otros combustibles"), "EQUIPA": ("equi", "equipamiento y mantenimiento del hogar"), "SALUD": ("salud", "salud"),
       "TRANSP": ("transp", "transporte"), "COMUNI": ("comun", "comunicación"), "RECREA": ("recre", "recreación y cultura"), "EDUCAC": ("educ", "educación"),
       "RESTAU": ("rest", "restaurantes y hoteles"), "BIENES": ("varios", "bienes y servicios varios")}
for cod, (k, nom) in DIV.items():
    add("Precios", f"ipc_div_{k}", "datosgob", f"re:^146\\.3_I{cod}NAL_DICI_M_\\d+$", f"IPC nacional: {nom} (dic. 2016=100)", "índice dic-2016=100", "indice", "Precios", ["IPC", "IPC por división", nom])
for r, rn in REG.items():
    add("Precios", f"ipc_alim_{r.lower()}", "datosgob", f"re:^146\\.3_IALIMEN{r}_DICI_M_\\d+$", f"IPC alimentos y bebidas no alcohólicas, {rn} (dic. 2016=100)", "índice dic-2016=100", "indice", "Precios", ["IPC", "IPC regional", "alimentos"])
for cod, nom in (("BIENES", "bienes"), ("SERVIC", "servicios")):
    for r, rn in list(REG.items()) + [("NAL", "nacional")]:
        add("Precios", f"ipc_{nom[:4]}_{r.lower()}", "datosgob", f"re:^147\\.3_I{cod}{r}_DICI_T_\\d+$", f"IPC {nom}, {rn} (dic. 2016=100)", "índice dic-2016=100", "indice", "Precios", ["IPC", "bienes y servicios"])
for cod, nom in (("ACEITE", "aceite de girasol (1 litro)"), ("ARROZ_", "arroz blanco (kg)"), ("CARNE_", "carne picada común (kg)"), ("LECHE_", "leche fresca entera en sachet (litro)"),
                 ("PAN_FR", "pan francés (kg)"), ("HUEVOS", "huevos de gallina (docena)")):
    add("Precios", f"precio_gba_{cod.strip('_').lower()}", "datosgob", f"re:^348\\.1_GBA_{cod}", f"Precio promedio al consumidor en GBA: {nom}", "$ por unidad", "precio", "Precios", ["precios promedio", "GBA"])
add("Precios", "ipim", "datosgob", "448.1_NIVEL_GENERAL_0_0_13_46", "Índice de precios internos al por mayor (IPIM), nivel general (dic. 2015=100)", "índice dic-2015=100", "indice", "Precios", ["precios mayoristas", "IPIM"])
add("Precios", "ipib", "datosgob", "449.1_NIVEL_GENERAL_0_0_13_97", "Índice de precios internos básicos al por mayor (IPIB), nivel general (dic. 2015=100)", "índice dic-2015=100", "indice", "Precios", ["precios mayoristas", "IPIB"])
add("Precios", "ipp", "datosgob", "450.1_NIVEL_GENERAL_0_0_13_92", "Índice de precios internos básicos del productor (IPP), nivel general (dic. 2015=100)", "índice dic-2015=100", "indice", "Precios", ["precios mayoristas", "IPP"])

# ---------------------------------------------------------------- Actividad
for i_, k, nom, u, t in (("455.1_VENTAS_PREADA_0_M_44_44", "super_desest", "Ventas en supermercados a precios constantes, desestacionalizadas (2017=100)", "índice 2017=100", "indice"),
                         ("455.1_VENTAS_PRETES_0_M_25_98", "super_const", "Ventas en supermercados a precios constantes", "$ millones", "flujo"),
                         ("455.1_VENTAS_PRETES_0_M_25_30", "super_corr", "Ventas en supermercados a precios corrientes", "$ millones", "flujo"),
                         ("455.1_EFECTIVOIVO_0_M_8_15", "super_efectivo", "Ventas en supermercados pagadas en efectivo", "$ miles", "flujo"),
                         ("455.1_TARJETAS_DITO_0_M_15_92", "super_debito", "Ventas en supermercados pagadas con tarjeta de débito", "$ miles", "flujo"),
                         ("456.1_VENTAS_PREADA_0_M_44_40", "autoserv_desest", "Ventas en autoservicios mayoristas a precios constantes, desestacionalizadas (2017=100)", "índice 2017=100", "indice"),
                         ("456.1_VENTAS_PRETES_0_M_25_67", "autoserv_const", "Ventas en autoservicios mayoristas a precios constantes", "$ millones", "flujo"),
                         ("456.1_VENTAS_PRETES_0_M_25_91", "autoserv_corr", "Ventas en autoservicios mayoristas a precios corrientes", "$ millones", "flujo"),
                         ("458.1_VENTAS_TOTADA_0_M_52_56", "shopping_desest", "Ventas en centros de compras a precios constantes, desestacionalizadas (2017=100)", "índice 2017=100", "indice"),
                         ("458.1_VENTAS_TOTTES_ABRI_M_33_40", "shopping_const", "Ventas en centros de compras a precios constantes", "$ miles", "flujo"),
                         ("458.1_VENTAS_TOTTES_ABRI_M_33_26", "shopping_corr", "Ventas en centros de compras a precios corrientes", "$ miles", "flujo"),
                         ("302.3_S_DESEST_NRAL_0_S_19", "issp_desest", "Indicador sintético de servicios públicos (ISSP), desestacionalizado (2004=100)", "índice 2004=100", "indice"),
                         ("302.3_S_ORIGINALRAL_0_S_21", "issp", "Indicador sintético de servicios públicos (ISSP), serie original (2004=100)", "índice 2004=100", "indice"),
                         ("302.3_ELEC_GAS_AGWH_0_S_35", "issp_electricidad", "ISSP: energía eléctrica (2004=100)", "índice 2004=100", "indice"),
                         ("302.3_ELEC_GAS_A_M3_0_S_33", "issp_gas", "ISSP: gas natural (2004=100)", "índice 2004=100", "indice"),
                         ("302.3_ELEC_GAS_A_M3_0_S_30", "issp_agua", "ISSP: agua de red (2004=100)", "índice 2004=100", "indice"),
                         ("367.3_DEMANDA_TOTAL__13", "elec_demanda", "Demanda de energía eléctrica, total (CAMMESA)", "GWh", "flujo"),
                         ("367.3_DEMANDA_REIAL__19", "elec_residencial", "Demanda de energía eléctrica residencial (CAMMESA)", "GWh", "flujo"),
                         ("367.3_COMERCIO_ERIA__20", "elec_comercio_ind", "Demanda de energía eléctrica de comercio e industria (CAMMESA)", "GWh", "flujo"),
                         ("367.3_GRANDES_USIOS__16", "elec_grandes", "Demanda de energía eléctrica de grandes usuarios (CAMMESA)", "GWh", "flujo"),
                         ("330.3_PRODUCCIONLES__22", "auto_prod_autos", "Producción de automóviles (ADEFA)", "unidades", "flujo"),
                         ("330.3_PRODUCCIONIOS__22", "auto_prod_util", "Producción de utilitarios (ADEFA)", "unidades", "flujo"),
                         ("330.3_EXPORTACIOLES__25", "auto_expo_autos", "Exportaciones de automóviles (ADEFA)", "unidades", "flujo"),
                         ("330.3_EXPORTACIOIOS__25", "auto_expo_util", "Exportaciones de utilitarios (ADEFA)", "unidades", "flujo"),
                         ("330.3_VENTAS_MERTAL__49", "auto_venta_nac", "Ventas al mercado interno de vehículos nacionales (ADEFA)", "unidades", "flujo"),
                         ("330.3_VENTAS_MERTAL_III__49", "auto_venta_imp", "Ventas al mercado interno de vehículos importados (ADEFA)", "unidades", "flujo"),
                         ("364.3_PRODUCCIoNRAL__25", "gas_produccion", "Producción de gas natural", "millones de m³", "flujo"),
                         ("364.3_TOTALTAL__5", "gas_consumo", "Consumo de gas natural entregado, total", "millones de m³", "flujo"),
                         ("364.3_RESIDENCIAIAL__11", "gas_residencial", "Consumo residencial de gas natural", "millones de m³", "flujo"),
                         ("364.3_INDUSTRIARIA__9", "gas_industria", "Consumo industrial de gas natural", "millones de m³", "flujo"),
                         ("364.3_CENTRALES_CAS__20", "gas_centrales", "Consumo de gas natural en centrales eléctricas", "millones de m³", "flujo"),
                         ("364.3_GNCGNC__3", "gas_gnc", "Consumo de gas natural comprimido (GNC)", "millones de m³", "flujo"),
                         ("40.3_VT_0_M_17", "faena_vac_t", "Faena de vacunos (toneladas)", "toneladas", "flujo"),
                         ("40.3_VC_0_M_15", "faena_vac_cab", "Faena de vacunos (cabezas)", "cabezas", "flujo"),
                         ("40.3_AT_0_M_14", "faena_aves_t", "Faena de aves (toneladas)", "toneladas", "flujo"),
                         ("40.3_PT_0_M_18", "faena_porc_t", "Faena de porcinos (toneladas)", "toneladas", "flujo"),
                         ("40.3_OC_0_M_14", "faena_ovi_cab", "Faena de ovinos (cabezas)", "cabezas", "flujo"),
                         ("41.3_AC_0_A_11", "prod_acero", "Producción de acero crudo", "miles de toneladas", "flujo"),
                         ("41.3_AP_0_A_17", "prod_aluminio", "Producción de aluminio primario", "miles de toneladas", "flujo"),
                         ("41.3_CP_0_A_16", "prod_cemento_portland", "Producción de cemento portland", "miles de toneladas", "flujo"),
                         ("41.3_H_0_A_10", "prod_harina", "Producción de harina de trigo", "miles de toneladas", "flujo"),
                         ("41.3_AV_0_A_17", "prod_aceites", "Producción de aceites vegetales", "miles de toneladas", "flujo"),
                         ("41.3_PP_0_A_18", "petroleo_procesado", "Petróleo procesado en refinerías", "miles de m³", "flujo"),
                         ("41.3_GO_0_A_7", "prod_gasoil", "Producción de gasoil", "miles de m³", "flujo"),
                         ("41.3_PC_0_A_14", "petroleo_crudo", "Producción de petróleo crudo", "miles de m³", "flujo"),
                         ("41.3_HF_0_A_18", "prod_heladeras", "Producción de heladeras y freezers", "miles de unidades", "flujo"),
                         ("41.3_LS_0_A_21", "prod_lavarropas", "Producción de lavarropas y secarropas", "miles de unidades", "flujo"),
                         ("380.3_ICC_NACIONNAL_0_T_12", "icc_utdt", "Índice de confianza del consumidor (UTDT), nacional", "índice", "indice"),
                         ("380.3_DESAGREGACGBA_0_T_26", "icc_utdt_gba", "Índice de confianza del consumidor (UTDT), GBA", "índice", "indice"),
                         ("380.3_DESAGREGACIOR_0_T_31", "icc_utdt_interior", "Índice de confianza del consumidor (UTDT), interior", "índice", "indice"),
                         ("380.3_DESAGREGACNAL_0_T_43", "icc_utdt_personal", "Índice de confianza del consumidor (UTDT): situación personal", "índice", "indice"),
                         ("380.3_DESAGREGACCRO_0_T_40", "icc_utdt_macro", "Índice de confianza del consumidor (UTDT): situación macroeconómica", "índice", "indice"),
                         ("380.3_DESAGREGACLES_0_T_50", "icc_utdt_durables", "Índice de confianza del consumidor (UTDT): bienes durables e inmuebles", "índice", "indice")):
    add("Actividad", k, "datosgob", i_, nom, u, t, "Actividad" if not k.startswith(("super", "autoserv", "shopping", "icc")) else "Consumo", ["actividad"])

for i, s_ in enumerate(S):  # comprobaciones semánticas adicionales: la descripción de la fuente tiene que nombrar lo que se propone
    if s_[1] == "faena_ovi_cab":
        S[i] = s_[:9] + ({**s_[9], "palabra": "ovino"},)

# Familias aisladas por ambigüedad semántica: no se publican hasta resolverla con la fuente (no bloquean las demás altas).
FAMILIAS_AISLADAS = {r"^41\.3_": "Indicadores de producción de la industria manufacturera (Ministerio de Economía, 41.3): la serie de lavarropas devuelve los mismos valores que la producción de automóviles de ADEFA y el aluminio primario da unas 377 mil toneladas por mes, diez veces la producción conocida; la familia queda aislada hasta resolver la correspondencia entre identificadores y descripciones"}

# ---------------------------------------------------------------- Fiscal
for i_, k, nom in (("142.3_IVA_2001_M_3", "recaud_iva", "IVA"), ("142.3_GANAN_2001_M_9", "recaud_ganancias", "Ganancias"), ("142.3_CREDI_2001_M_24", "recaud_cheque", "créditos y débitos en cuenta corriente"),
                   ("142.3_DEREC_2001_M_20", "recaud_dex", "derechos de exportación"), ("142.3_DEREC_2001_M_26", "recaud_dim", "derechos de importación"), ("142.3_BIENE_2001_M_17", "recaud_bbpp", "bienes personales"),
                   ("142.3_TOTAL_COMBLES_0_M_18_80", "recaud_combustibles", "impuestos a los combustibles"), ("142.3_INTER_2001_M_23", "recaud_internos", "impuestos internos coparticipados"),
                   ("142.3_APORT_2001_M_18", "recaud_aportes", "aportes personales a la seguridad social"), ("142.3_CONTR_2001_M_25", "recaud_contrib", "contribuciones patronales"),
                   ("142.3_IMPUESTO_PAIS_0_M_13_92", "recaud_pais", "impuesto PAIS"), ("142.3_TOTAL_2001_M_26", "recaud_total_trib", "total de recursos tributarios")):
    add("Fiscal", k, "datosgob", i_, f"Recaudación tributaria: {nom}", "$ millones", "flujo", "Fiscal", ["recaudación", "impuestos"])
for i_, k, nom in (("452.2_JUBILACIONVAS_0_T_36_18", "gasto_jubilaciones", "jubilaciones y pensiones contributivas"), ("452.2_ASIGNACIONIJO_0_T_26_67", "gasto_asignaciones", "asignaciones familiares y AUH"),
                   ("452.2_PENSIONES_VAS_0_T_26_164", "gasto_pensiones_nc", "pensiones no contributivas"), ("452.2_PRESTACIONSJP_0_T_19_86", "gasto_pami", "prestaciones del INSSJP (PAMI)"),
                   ("452.2_ENERGIAGIA_0_T_7_56", "gasto_subsidio_energia", "subsidios económicos a la energía"), ("452.2_TRANSPORTERTE_0_T_10_32", "gasto_subsidio_transporte", "subsidios económicos al transporte"),
                   ("452.2_SALARIOSIOS_0_T_8_22", "gasto_salarios", "salarios"), ("452.2_CAPITAL_ENION_0_T_22_35", "gasto_capital_energia", "gasto de capital en energía (Nación)"),
                   ("452.2_FGS_COBRADERO_0_T_53_90", "ingreso_fgs", "rentas de la propiedad del FGS cobradas al sector privado y público"), ("452.2_INGRESOS_CTAL_0_T_16_75", "ingreso_capital", "ingresos de capital")):
    add("Fiscal", k, "datosgob", i_, f"Sector público nacional (IMIG): {nom}", "$ millones", "flujo", "Fiscal", ["sector público", "IMIG"])

# ---------------------------------------------------------------- Sector externo
for i_, k, nom in (("74.3_IEPP_0_M_35", "expo_pp", "Exportaciones de productos primarios"), ("74.3_IEMOA_0_M_48", "expo_moa", "Exportaciones de manufacturas de origen agropecuario"),
                   ("74.3_IEMOI_0_M_46", "expo_moi", "Exportaciones de manufacturas de origen industrial"), ("74.3_IECE_0_M_35", "expo_cye", "Exportaciones de combustibles y energía"),
                   ("74.3_IIBCA_0_M_32", "impo_bk", "Importaciones de bienes de capital"), ("74.3_IIBI_0_M_36", "impo_bi", "Importaciones de bienes intermedios"),
                   ("74.3_IICL_0_M_42", "impo_cyl", "Importaciones de combustibles y lubricantes"), ("74.3_IIPABC_0_M_50", "impo_piezas", "Importaciones de piezas y accesorios para bienes de capital"),
                   ("74.3_IIBCO_0_M_32", "impo_bc", "Importaciones de bienes de consumo"), ("74.3_IIVAP_0_M_49", "impo_autos", "Importaciones de vehículos automotores de pasajeros"),
                   ("74.3_ISC_0_M_19", "saldo_comercial", "Saldo comercial de bienes"),
                   ("75.3_IC_0_M_10", "expo_carnes", "Exportaciones de carnes"), ("75.3_IEC_0_M_26", "expo_cereales", "Exportaciones de cereales"), ("75.3_IESFO_0_M_45", "expo_oleaginosas", "Exportaciones de semillas y frutos oleaginosos"),
                   ("75.3_IGA_0_M_18", "expo_aceites", "Exportaciones de grasas y aceites"), ("75.3_IRDIA_0_M_47", "expo_pellets", "Exportaciones de residuos de la industria alimenticia (harinas y pellets)"),
                   ("75.3_IPC_0_M_18", "expo_petroleo", "Exportaciones de petróleo crudo"), ("75.3_IMTT_0_M_33", "expo_transporte", "Exportaciones de material de transporte terrestre"),
                   ("75.3_IEMCC_0_M_44", "expo_cobre", "Exportaciones de mineral de cobre y concentrados"), ("75.3_IPMP_0_M_29", "expo_oro", "Exportaciones de piedras y metales preciosos"),
                   ("75.3_IPQC_0_M_30", "expo_quimicos", "Exportaciones de productos químicos y conexos")):
    add("Externo", k, "datosgob", i_, nom + " (millones de dólares)", "US$ millones", "flujo", "Externo", ["comercio exterior"])
for i_, k, nom in (("182.1_C_CORRIENTNES_0_M_30", "mlc_cobros_expo", "cobros de exportaciones de bienes"), ("182.1_CUENTA_CORNES_0_M_53", "mlc_pagos_impo", "pagos de importaciones de bienes"),
                   ("182.1_CUENTA_CORNES_0_M_39", "mlc_bienes", "bienes, neto"), ("182.1_CUENTA_CORIOS_0_M_42", "mlc_servicios", "servicios, neto"),
                   ("182.1_CUENTA_CORRIO_0_M_49", "mlc_ingreso_primario", "ingreso primario, neto"), ("182.1_C_CORR_INGTAS_0_M_57", "mlc_utilidades", "utilidades, dividendos y otras rentas, neto"),
                   ("182.1_C_K_FINC_CINC_0_M_56", "mlc_fae", "formación de activos externos del sector privado no financiero, neto"),
                   ("182.1_C_K_FINANCTES_0_M_51", "mlc_ied", "inversión directa de no residentes, neto"), ("182.1_C_K_FINC_CRED_0_M_52", "mlc_prestamos", "préstamos financieros, títulos de deuda y líneas de crédito, neto"),
                   ("182.1_C_CAP_FINAFMI_0_M_47", "mlc_fmi", "operaciones con el FMI, neto")):
    add("Externo", k, "datosgob", i_, f"Balance cambiario: {nom} (millones de dólares)", "US$ millones", "flujo", "Externo", ["balance cambiario", "BCRA"])
for i_, k, nom in (("160.2_TL_CUENNTE_0_T_22", "bp_cuenta_corriente", "cuenta corriente"), ("160.2_CTA_CORNES_0_T_46", "bp_bienes", "bienes"), ("160.2_CTA_CORIOS_0_T_49", "bp_servicios", "servicios"),
                   ("160.2_CTA_CORIOS_0_T_41", "bp_ingreso_primario", "ingreso primario"), ("160.2_CTA_CORIOS_0_T_37", "bp_ingreso_secundario", "ingreso secundario"),
                   ("160.2_TL_CUENERA_0_T_23", "bp_cuenta_financiera", "cuenta financiera"), ("160.2_CTA_FINCTA_0_T_41", "bp_inversion_directa", "inversión directa"),
                   ("160.2_CTA_FINERA_0_T_41", "bp_cartera", "inversión de cartera"), ("160.2_AVOS_RERVA_0_T_15", "bp_reservas", "activos de reserva"), ("160.2_ERES_OMTOS_0_T_23", "bp_errores", "errores y omisiones")):
    add("Externo", k, "datosgob", i_, f"Balance de pagos: {nom} (millones de dólares, trimestral)", "US$ millones", "flujo", "Externo", ["balance de pagos"], f="T")
for i_, k, nom in (("80.2_IIPENG_0_T_45", "px_expo", "precios de exportación, nivel general"), ("80.2_IICENG_0_T_47", "qx_expo", "cantidades de exportación, nivel general"),
                   ("80.2_IIPENPP_0_T_57", "px_expo_pp", "precios de exportación de productos primarios"), ("80.2_IIPENA_0_T_42", "px_expo_moa", "precios de exportación de manufacturas agropecuarias"),
                   ("80.2_IIPENI_0_T_47", "px_expo_moi", "precios de exportación de manufacturas industriales"), ("81.2_IIPING_0_T_45", "px_impo", "precios de importación, nivel general"),
                   ("81.2_IICING_0_T_47", "qx_impo", "cantidades de importación, nivel general"), ("81.2_IICIBCA_0_T_48", "qx_impo_bk", "cantidades de importación de bienes de capital")):
    add("Externo", k, "datosgob", i_, f"Índice de {nom} (2004=100, trimestral)", "índice 2004=100", "indice", "Externo", ["comercio exterior", "precios y cantidades"], f="T")

# ---------------------------------------------------------------- Trabajo, ingresos y bienestar
for i_, k, nom in (("151.1_AARIADOTAC_2012_M_26", "sipa_asal_priv", "asalariados del sector privado"), ("151.1_AARIADOTAC_2012_M_25", "sipa_asal_pub", "asalariados del sector público"),
                   ("151.1_AARIADOTAC_2012_M_40", "sipa_casas", "asalariados de casas particulares"), ("151.1_IPENDIETAC_2012_M_34", "sipa_autonomos", "independientes autónomos"),
                   ("151.1_IPENDIETAC_2012_M_36", "sipa_monotributo", "independientes con monotributo"), ("151.1_IPENDIETAC_2012_M_43", "sipa_mono_social", "independientes con monotributo social"),
                   ("151.1_TL_ESTADAD_2012_M_20", "sipa_total", "total de trabajadores registrados (con estacionalidad)")):
    add("Trabajo", k, "datosgob", i_, f"Trabajadores registrados (SIPA): {nom}" + ("" if "con estacionalidad" in nom else ", sin estacionalidad") + " (miles de personas)", "miles de personas", "stock", "Empleo", ["empleo registrado", "SIPA"])
PROV = {"BOS_AIRRES_S_0_0_12": ("pba", "provincia de Buenos Aires"), "CABA_S_0_0_4": ("caba", "Ciudad de Buenos Aires"), "CMARCARCA_S_0_0_9": ("cat", "Catamarca"), "COACO_S_0_0_5": ("cha", "Chaco"),
        "CUTBUT_S_0_0_6": ("chu", "Chubut"), "COBAOBA_S_0_0_7": ("cba", "Córdoba"), "CIENTESTES_S_0_0_10": ("ctes", "Corrientes"), "EE_RIOSIOS_S_0_0_10": ("er", "Entre Ríos"),
        "FOSAOSA_S_0_0_7": ("for", "Formosa"), "JYJUY_S_0_0_5": ("juj", "Jujuy"), "LAMPAMPA_S_0_0_8": ("lp", "La Pampa"), "LIOJAOJA_S_0_0_8": ("lr", "La Rioja"), "MOZAOZA_S_0_0_7": ("mza", "Mendoza"),
        "MONESNES_S_0_0_8": ("mis", "Misiones"), "NUENUEN_S_0_0_7": ("nqn", "Neuquén"), "RNEGROGRO_S_0_0_9": ("rn", "Río Negro"), "SALTA_S_0_0_5": ("sal", "Salta"), "SJUANUAN_S_0_0_8": ("sj", "San Juan"),
        "SLUISUIS_S_0_0_8": ("sl", "San Luis"), "SA_CRUZRUZ_S_0_0_10": ("sc", "Santa Cruz"), "SA_FE_FE_S_0_0_8": ("sf", "Santa Fe"), "SIAGO_EERO_S_0_0_15": ("sde", "Santiago del Estero"),
        "TRA_FUEEGO_S_0_0_12": ("tdf", "Tierra del Fuego"), "TMANMAN_S_0_0_7": ("tuc", "Tucumán")}
for suf, (k, nom) in PROV.items():
    add("Trabajo", f"asal_{k}", "datosgob", f"154.2_{suf}", f"Asalariados registrados del sector privado, {nom}, sin estacionalidad (miles de personas)", "miles de personas", "stock", "Empleo", ["empleo registrado", "provincias"])
for i_, k, nom in (("155.2_TLTAL_S_0_0_5", "empleo_priv_total", "total"), ("155.2_ISTRIARIA_S_0_0_9", "empleo_priv_industria", "industria"), ("155.2_CRCIOCIO_S_0_0_8", "empleo_priv_comercio", "comercio"),
                   ("155.2_SICIOSIOS_S_0_0_9", "empleo_priv_servicios", "servicios"), ("155.2_CTRUCCIION_S_0_0_12", "empleo_priv_construccion", "construcción"),
                   ("155.2_ACULTURSCA_S_0_0_27", "empleo_priv_agro", "agricultura, ganadería y pesca"), ("155.2_MRIA_PELEO_S_0_0_16", "empleo_priv_mineria", "minería y petróleo"),
                   ("155.2_ETRICIDGUA_S_0_0_21", "empleo_priv_egya", "electricidad, gas y agua")):
    add("Trabajo", k, "datosgob", i_, f"Puestos de trabajo registrados del sector privado: {nom}, sin estacionalidad (trimestral)", "puestos de trabajo", "stock", "Empleo", ["empleo registrado"], f="T")
for i_, k, nom in (("45.2_ECTDTG_0_T_37", "desoc_gba", "Gran Buenos Aires"), ("45.2_ECTDTRP_0_T_49", "desoc_pampeana", "región Pampeana"), ("45.2_ECTDTNE_0_T_42", "desoc_nea", "región Noreste"),
                   ("45.2_ECTDTNO_0_T_42", "desoc_noa", "región Noroeste"), ("45.2_ECTDTCU_0_T_38", "desoc_cuyo", "Cuyo"), ("45.2_ECTDTP_0_T_43", "desoc_patagonia", "Patagonia"),
                   ("45.2_ECTDTGC_0_T_46", "desoc_cordoba", "Gran Córdoba"), ("45.2_ECTDTGR_0_T_46", "desoc_rosario", "Gran Rosario"), ("45.2_ECTDTGM_0_T_46", "desoc_mendoza", "Gran Mendoza")):
    add("Trabajo", k, "datosgob", i_, f"Tasa de desocupación (EPH), {nom} (% de la población activa, trimestral)", "% de la PEA", "tasa", "Empleo", ["EPH", "desocupación"], f="T")
add("Trabajo", "ripte", "datosgob", "158.1_REPTE_0_0_5", "Remuneración imponible promedio de los trabajadores estables (RIPTE)", "$ corrientes", "precio", "Ingresos", ["salarios", "RIPTE"])
add("Trabajo", "salarios_total", "datosgob", "149.1_TL_INDIIOS_OCTU_0_21", "Índice de salarios, total (oct. 2016=100)", "índice oct-2016=100", "indice", "Ingresos", ["salarios"])
add("Trabajo", "rem_mediana", "datosgob", "153.1_RNERACIANA_2009_M_20", "Remuneración mediana de los asalariados registrados del sector privado", "$ corrientes", "precio", "Ingresos", ["salarios", "SIPA"])
add("Trabajo", "rem_promedio", "datosgob", "153.1_RNERACIDIO_2009_M_21", "Remuneración promedio de los asalariados registrados del sector privado", "$ corrientes", "precio", "Ingresos", ["salarios", "SIPA"])

# ---------------------------------------------------------------- Monetario y financiero (BCRA, API de estadísticas v4.0)
B = []
for i_ in list(range(1341, 1354)) + list(range(1355, 1368)) + [1313, 1327]:
    B.append(i_)
B += list(range(1634, 1646))                                                      # tasas activas al sector privado por línea, en pesos (mensuales)
B += [1606, 1607, 1611, 1613, 1614, 1615, 1617, 1619, 1620, 1621, 1623, 1625, 1626, 1630]  # agregados monetarios mensuales
B += [46, 47, 48, 49, 50, 51, 52, 54, 55, 58, 59]                                     # factores de explicación de la base monetaria
B += [78, 79, 80, 81, 82]                                                             # variación de reservas por origen
B += [94, 95, 96, 97, 98, 104, 108]                                                   # depósitos del sector privado por tipo
B += [1204, 1205, 1207, 1208, 1210, 1213]                                             # tasas de depósitos a plazo
B += [138, 141, 1185, 1186]
B += [1121, 1122, 1123, 1124, 1125, 1126, 1127, 1128, 1147, 1148, 1150]                 # préstamos en pesos por destino (hipotecarios y prendarios)
for i_ in B:
    add("Monetario", f"bcra_{i_}", "bcra", str(i_), None, None, None, None, None)

# ---------------------------------------------------------------- Contexto internacional (BCRA, cotizaciones por moneda)
# FRED quedó fuera de este lote: el 14 de diciembre su CSV público rechazó las consultas con un agente de usuario identificado
# (aceptaba solo agentes genéricos de herramientas). No se cambia el agente para eludir ese filtro: las series de FRED quedan para
# el lote 3 con la API oficial y la clave del titular (FRED_API_KEY como secreto).
LIC_BCRA_CAMB = "BCRA, API de estadísticas cambiarias v1.0 (datos públicos)"
MON = [("BRL", "real brasileño"), ("CLP", "peso chileno"), ("UYU", "peso uruguayo"), ("PYG", "guaraní paraguayo"), ("BOB", "boliviano"), ("PEN", "sol peruano"), ("COP", "peso colombiano"),
       ("MXP", "peso mexicano"), ("CNY", "yuan"), ("EUR", "euro"), ("GBP", "libra esterlina"), ("JPY", "yen"), ("CHF", "franco suizo"), ("CAD", "dólar canadiense"), ("AUD", "dólar australiano")]
for cod, nom in MON:
    add("Internacional", f"usd_por_{cod.lower()}", "bcracamb", f"{cod}#pase", f"Dólares por {nom} (tipo de pase del BCRA, promedio mensual)", f"US$ por {cod}", "precio", "Internacional", ["tipos de cambio", "monedas"],
        frecuencia_nativa="D", licencia=LIC_BCRA_CAMB)
for cod, nom in MON[:2] + [MON[2], MON[8], MON[9]]:
    add("Internacional", f"ars_por_{cod.lower()}", "bcracamb", f"{cod}#cotizacion", f"Pesos por {nom} (cotización del BCRA, promedio mensual)", f"$ por {cod}", "precio", "Cambiario", ["tipos de cambio", "monedas"],
        frecuencia_nativa="D", licencia=LIC_BCRA_CAMB)
FRED_PENDIENTES = ["DGS10", "DGS2", "DGS3MO", "T10YIE", "CPILFESL", "PCEPILFE", "UNRATE", "PAYEMS", "INDPRO", "M2SL", "PPIACO", "DTWEXBGS", "DCOILWTICO", "DCOILBRENTEU", "PSOYBUSDM", "PWHEAMTUSDM", "PMAIZMTUSDM"]
