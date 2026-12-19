// Auditoría reproducible de correspondencias; no modifica los almacenes fuente.
"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),crypto=require("node:crypto");
const policies={
  "tc": {
    "id": "92.1_TCV_0_0_21",
    "titulo": "tipo_cambio_valuacion",
    "unidad": "Pesos argentinos por dólar",
    "original": "$ por US$",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "min": 24,
    "rel": 0.000001,
    "allowTail": true
  },
  "badlar": {
    "id": "89.1_TIB_0_0_20",
    "titulo": "tasas_interes_badlar",
    "unidad": "Porcentaje (0-100)",
    "original": "% TNA",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "min": 24,
    "rel": 0.000001,
    "allowTail": true
  },
  "base": {
    "id": "331.1_SALDO_BASERIA__15",
    "titulo": "saldo_base_monetaria",
    "unidad": "En millones de pesos",
    "original": "$ millones",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "min": 24,
    "rel": 0.000001,
    "allowTail": false
  }
};
Object.assign(policies,{
  "recaud": {
    "id": "172.3_TL_RECAION_M_0_0_17",
    "titulo": "total_recaudacion",
    "descripcion": "Total recaudación. Anuales",
    "distribucion": "Principales subgrupos de recaudación tributaria. Millones de pesos. Datos mensuales",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Descripción dice anuales; identificador, distribución y calendario mensuales coinciden con el original. Mantener alerta de metadatos."
  },
  "recaud_iva": {
    "id": "142.3_IVA_2001_M_3",
    "titulo": "iva",
    "descripcion": "Iva de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  },
  "recaud_ganancias": {
    "id": "142.3_GANAN_2001_M_9",
    "titulo": "ganancias",
    "descripcion": "Ganancias de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  },
  "recaud_cheque": {
    "id": "142.3_CREDI_2001_M_24",
    "titulo": "creditos_debitos_cta_cte",
    "descripcion": "Creditos debitos cta cte de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  },
  "recaud_dex": {
    "id": "142.3_DEREC_2001_M_20",
    "titulo": "derechos_exportacion",
    "descripcion": "Derechos exportacion de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  },
  "recaud_bbpp": {
    "id": "142.3_BIENE_2001_M_17",
    "titulo": "bienes_personales",
    "descripcion": "Bienes personales de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  },
  "recaud_aportes": {
    "id": "142.3_APORT_2001_M_18",
    "titulo": "aportes_personales",
    "descripcion": "Aportes personales de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  },
  "recaud_contrib": {
    "id": "142.3_CONTR_2001_M_25",
    "titulo": "contribuciones_patronales",
    "descripcion": "Contribuciones patronales de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, distribución mensual y unidad; contraste histórico de solapamiento."
  }
});
Object.assign(policies,{
  "auto_prod_util": {
    "id": "330.3_PRODUCCIONIOS__22",
    "titulo": "produccion_utilitarios",
    "descripcion": "Históricos de la produccion utilitarios",
    "distribucion": "Datos históricos de la industria automotriz. Datos menuales",
    "unidad": "Unidades",
    "original": "unidades",
    "fuente": "Asociación de Fábricas de Automotores (ADEFA)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "faena_aves_t": {
    "id": "40.3_AT_0_M_14",
    "titulo": "aves_toneladas",
    "descripcion": "Faena pecuaria, aves, Mensual en toneladas",
    "distribucion": "Faena pecuaria por especie. Valores mensuales",
    "unidad": "Toneladas",
    "original": "toneladas",
    "fuente": "Secretaría de Agricultura, Ganadería y Pesca, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "expo_oro": {
    "id": "75.3_IPMP_0_M_29",
    "titulo": "ica_piedras_metales_preciosos",
    "descripcion": "Exportaciones de piedras y metales preciosos. En millones de dólares FOB",
    "distribucion": "Exportaciones. Valores mensuales",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "impo_bc": {
    "id": "74.3_IIBCO_0_M_32",
    "titulo": "ica_importaciones_bienes_consumo",
    "descripcion": "Importaciones de bienes de consumo. En millones de dólares.",
    "distribucion": "Intercambio Comercial Argentino. Valores mensuales",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "expo_cobre": {
    "id": "75.3_IEMCC_0_M_44",
    "titulo": "ica_exportaciones_mineral_cobre_concentrados",
    "descripcion": "Exportaciones de mineral de cobre y sus concentrados. En millones de dólares FOB",
    "distribucion": "Exportaciones. Valores mensuales",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "impo_autos": {
    "id": "74.3_IIVAP_0_M_49",
    "titulo": "ica_importaciones_vehiculos_automotores_pasajeros",
    "descripcion": "Importaciones de vehículos automotores de pasajeros. En millones de dólares.",
    "distribucion": "Intercambio Comercial Argentino. Valores mensuales",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "impo_piezas": {
    "id": "74.3_IIPABC_0_M_50",
    "titulo": "ica_importaciones_piezas_accesorios_bienes_capital",
    "descripcion": "Importaciones de piezas y accesorios para bienes de capital. En millones de dólares.",
    "distribucion": "Intercambio Comercial Argentino. Valores mensuales",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "impo_bk": {
    "id": "74.3_IIBCA_0_M_32",
    "titulo": "ica_importaciones_bienes_capital",
    "descripcion": "Importaciones de bienes de capital. En millones de dólares.",
    "distribucion": "Intercambio Comercial Argentino. Valores mensuales",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "ripte": {
    "id": "158.1_REPTE_0_0_5",
    "titulo": "ripte",
    "descripcion": "Remuneración imponible promedio de los trabajadores estables (RIPTE)",
    "distribucion": "Remuneración imponible promedio de los trabajadores estables RIPTE. Total país en pesos. Serie mensual",
    "unidad": "Pesos corrientes",
    "original": "$ corrientes",
    "fuente": "Secretaría de Trabajo, Empleo y Seguridad Social, Ministerio de Capital Humano",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "auto_expo_autos": {
    "id": "330.3_EXPORTACIOLES__25",
    "titulo": "exportaciones_automoviles",
    "descripcion": "Históricos de la exportaciones automoviles",
    "distribucion": "Datos históricos de la industria automotriz. Datos menuales",
    "unidad": "Unidades",
    "original": "unidades",
    "fuente": "Asociación de Fábricas de Automotores (ADEFA)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "auto_expo_util": {
    "id": "330.3_EXPORTACIOIOS__25",
    "titulo": "exportaciones_utilitarios",
    "descripcion": "Históricos de la exportaciones utilitarios",
    "distribucion": "Datos históricos de la industria automotriz. Datos menuales",
    "unidad": "Unidades",
    "original": "unidades",
    "fuente": "Asociación de Fábricas de Automotores (ADEFA)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "auto_venta_nac": {
    "id": "330.3_VENTAS_MERTAL__49",
    "titulo": "ventas_mercado_interno_vehiculos_nacionales_total",
    "descripcion": "Históricos de la ventas mercado interno de vehiculos nacionales total",
    "distribucion": "Datos históricos de la industria automotriz. Datos menuales",
    "unidad": "Unidades",
    "original": "unidades",
    "fuente": "Asociación de Fábricas de Automotores (ADEFA)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "auto_venta_imp": {
    "id": "330.3_VENTAS_MERTAL_III__49",
    "titulo": "ventas_mercado_interno_vehiculos_importados_total",
    "descripcion": "Históricos de la ventas mercado interno de vehiculos importados total",
    "distribucion": "Datos históricos de la industria automotriz. Datos menuales",
    "unidad": "Unidades",
    "original": "unidades",
    "fuente": "Asociación de Fábricas de Automotores (ADEFA)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "itcrm": {
    "id": "116.3_TCRMA_0_M_36",
    "titulo": "tipo_cambio_real_multilateral_actual",
    "descripcion": "Índice de Tipo de Cambio Real Multilateral",
    "distribucion": "Índice de Tipo de Cambio Real Multilateral. Valores mensuales. Base 2015",
    "unidad": "Índice 17-Dic-2015=100",
    "original": "índice 17-12-15=100",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "recaud_internos": {
    "id": "142.3_INTER_2001_M_23",
    "titulo": "internos_coparticipados",
    "descripcion": "Internos coparticipados de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "recaud_combustibles": {
    "id": "142.3_TOTAL_COMBLES_0_M_18_80",
    "titulo": "total_combustibles",
    "descripcion": "Total Combustibles de los Recursos tributarios totales y por tributo. Mensual (Base 2001)",
    "distribucion": "Recursos tributarios totales y por tributo. Valores mensuales.",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "elec_demanda": {
    "id": "367.3_DEMANDA_TOTAL__13",
    "titulo": "demanda_total",
    "descripcion": "Demanda Total",
    "distribucion": "Demanda de electricidad. Datos mensuales",
    "unidad": "GWh",
    "original": "GWh",
    "fuente": "Compañía Administradora del Mercado Mayorista Eléctrico S.A. (CAMMESA)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "icc_utdt": {
    "id": "380.3_ICC_NACIONNAL_0_T_12",
    "titulo": "icc_nacional",
    "descripcion": "ICC Nacional",
    "distribucion": "Índice de Confianza del Consumidor. Serie Mensual.",
    "unidad": "Indice",
    "original": "índice",
    "fuente": "Universidad Torcuato Di Tella (UTDT)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "icc_utdt_interior": {
    "id": "380.3_DESAGREGACIOR_0_T_31",
    "titulo": "desagregacion_regiones_interior",
    "descripcion": "ICC: Desagregacion por regiones Interior",
    "distribucion": "Índice de Confianza del Consumidor. Serie Mensual.",
    "unidad": "Indice",
    "original": "índice",
    "fuente": "Universidad Torcuato Di Tella (UTDT)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "icc_utdt_gba": {
    "id": "380.3_DESAGREGACGBA_0_T_26",
    "titulo": "desagregacion_regiones_gba",
    "descripcion": "ICC: Desagregacion por regiones GBA",
    "distribucion": "Índice de Confianza del Consumidor. Serie Mensual.",
    "unidad": "Indice",
    "original": "índice",
    "fuente": "Universidad Torcuato Di Tella (UTDT)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "icc_utdt_macro": {
    "id": "380.3_DESAGREGACCRO_0_T_40",
    "titulo": "desagregacion_subindices_situacion_macro",
    "descripcion": "ICC: Desagregacion por subindices situacion macro",
    "distribucion": "Índice de Confianza del Consumidor. Serie Mensual.",
    "unidad": "Indice",
    "original": "índice",
    "fuente": "Universidad Torcuato Di Tella (UTDT)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "icc_utdt_personal": {
    "id": "380.3_DESAGREGACNAL_0_T_43",
    "titulo": "desagregacion_subindices_situacion_personal",
    "descripcion": "ICC: Desagregacion por subindices situacion personal",
    "distribucion": "Índice de Confianza del Consumidor. Serie Mensual.",
    "unidad": "Indice",
    "original": "índice",
    "fuente": "Universidad Torcuato Di Tella (UTDT)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  },
  "depucc": {
    "id": "90.1_DET_DESAGRIV_0_0_35",
    "titulo": "det_desagreg_cta_corr_usd_sec_priv_",
    "descripcion": "Detalle desagregado depósitos del sector privado y del sector público en dólares (en mill. USD) . Cuenta corriente en dolares del sector privado",
    "distribucion": "Agregados monetarios",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Mismo identificador oficial, concepto, frecuencia y unidad compatibles; solapamiento numérico certificado. Extensión histórica sin sustituir datos originales; no certifica ausencia de cambios metodológicos históricos."
  }
});
Object.assign(policies,{
  "qx_expo": {
    "id": "80.2_IICENG_0_T_47",
    "titulo": "ica_indice_cantidad_exportaciones_nivel_general",
    "descripcion": "Índice de cantidad de exportaciones. Nivel general",
    "distribucion": "Índices de valor, precios y cantidad de las exportaciones de bienes. Valores trimestrales",
    "unidad": "Índice 2004=100",
    "original": "índice 2004=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "px_expo": {
    "id": "80.2_IIPENG_0_T_45",
    "titulo": "ica_indice_precio_exportaciones_nivel_general",
    "descripcion": "Índice de precio de exportaciones. Nivel general",
    "distribucion": "Índices de valor, precios y cantidad de las exportaciones de bienes. Valores trimestrales",
    "unidad": "Índice 2004=100",
    "original": "índice 2004=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "px_expo_moa": {
    "id": "80.2_IIPENA_0_T_42",
    "titulo": "ica_indice_precio_exportaciones_nivel_agro",
    "descripcion": "Índice de precio de exportaciones. Agro",
    "distribucion": "Índices de valor, precios y cantidad de las exportaciones de bienes. Valores trimestrales",
    "unidad": "Índice 2004=100",
    "original": "índice 2004=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "px_expo_pp": {
    "id": "80.2_IIPENPP_0_T_57",
    "titulo": "ica_indice_precio_exportaciones_nivel_productos_primarios",
    "descripcion": "Índice de precio de exportaciones. Productos primarios",
    "distribucion": "Índices de valor, precios y cantidad de las exportaciones de bienes. Valores trimestrales",
    "unidad": "Índice 2004=100",
    "original": "índice 2004=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "sipa_mono_social": {
    "id": "151.1_IPENDIETAC_2012_M_43",
    "titulo": "independientes_monotributo_social_sin_estac",
    "descripcion": "Independientes con monotributo social. Sin estacionalidad.",
    "distribucion": "Trabajadores registrados según modalidad ocupacional principal. Total del país en miles. Base 2012. Valores mensuales.",
    "unidad": "Miles de Personas",
    "original": "miles de personas",
    "fuente": "Secretaría de Trabajo, Empleo y Seguridad Social, Ministerio de Capital Humano",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "bp_bienes": {
    "id": "160.2_CTA_CORNES_0_T_46",
    "titulo": "cuenta_corriente_bienes_servicios_total_bienes",
    "descripcion": "Cuenta corriente. Bienes y servicios. Total bienes. Trimestral",
    "distribucion": "Estimación del Balance de Pagos (MBP6). Valores trimestrales.",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "bp_inversion_directa": {
    "id": "160.2_CTA_FINCTA_0_T_41",
    "titulo": "cuenta_financiera_total_inversion_directa",
    "descripcion": "Cuenta financiera. Total inversión directa. Trimestral",
    "distribucion": "Estimación del Balance de Pagos (MBP6). Valores trimestrales.",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "bp_cuenta_financiera": {
    "id": "160.2_TL_CUENERA_0_T_23",
    "titulo": "total_cuenta_financiera",
    "descripcion": "Total cuenta financiera. Trimestral",
    "distribucion": "Estimación del Balance de Pagos (MBP6). Valores trimestrales.",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "bp_cuenta_corriente": {
    "id": "160.2_TL_CUENNTE_0_T_22",
    "titulo": "total_cuenta_corriente",
    "descripcion": "Total cuenta corriente. Trimestral",
    "distribucion": "Estimación del Balance de Pagos (MBP6). Valores trimestrales.",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "bp_reservas": {
    "id": "160.2_AVOS_RERVA_0_T_15",
    "titulo": "activos_reserva",
    "descripcion": "Activos de reserva. Trimestral",
    "distribucion": "Estimación del Balance de Pagos (MBP6). Valores trimestrales.",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "bp_cartera": {
    "id": "160.2_CTA_FINERA_0_T_41",
    "titulo": "cuenta_financiera_total_inversion_cartera",
    "descripcion": "Cuenta financiera. Total inversión de cartera. Trimestral",
    "distribucion": "Estimación del Balance de Pagos (MBP6). Valores trimestrales.",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "bp_servicios": {
    "id": "160.2_CTA_CORIOS_0_T_49",
    "titulo": "cuenta_corriente_bienes_servicios_total_servicios",
    "descripcion": "Cuenta corriente. Bienes y servicios. Total servicios. Trimestral",
    "distribucion": "Estimación del Balance de Pagos (MBP6). Valores trimestrales.",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "bp_errores": {
    "id": "160.2_ERES_OMTOS_0_T_23",
    "titulo": "errores_omisiones_netos",
    "descripcion": "Errores y omisiones netos Trimestral",
    "distribucion": "Estimación del Balance de Pagos (MBP6). Valores trimestrales.",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "iva": {
    "id": "452.2_IVA_NETO_RROS_0_T_19_67",
    "titulo": "iva_neto_reintegros",
    "descripcion": "IMIG. Ingresos totales. Ingresos tributarios. IVA neto de reintegros",
    "distribucion": "Informe Mensual de Ingresos y Gastos. Sector Público Nacional No Financiero.  Valores mensuales 2015-2018",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "gan": {
    "id": "452.2_GANANCIASIAS_0_T_9_51",
    "titulo": "ganancias",
    "descripcion": "IMIG. Ingresos totales. Ingresos tributarios. Ganancias",
    "distribucion": "Informe Mensual de Ingresos y Gastos. Sector Público Nacional No Financiero.  Valores mensuales 2015-2018",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  },
  "dex": {
    "id": "452.2_DERECHOS_EION_0_T_20_42",
    "titulo": "derechos_exportacion",
    "descripcion": "IMIG. Ingresos totales. Ingresos tributarios. Derechos de exportación",
    "distribucion": "Informe Mensual de Ingresos y Gastos. Sector Público Nacional No Financiero.  Valores mensuales 2015-2018",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identificador oficial y concepto compatibles; extensión histórica con contraste numérico, sin sustituir originales. No certifica ausencia de cambios metodológicos históricos."
  }
});
Object.assign(policies,{
  "desoc_patagonia": {
    "id": "45.2_ECTDTP_0_T_43",
    "titulo": "eph_continua_tasa_desempleo_total_patagonia",
    "descripcion": "Tasa de desempleo total patagonia. En porcentaje.",
    "distribucion": "Tasa de desempleo. Valores trimestrales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "escala": 100,
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Factor 100 documentado en catálogo original y confirmado en 41 observaciones de solapamiento; valores canónicos en puntos porcentuales. EPH continua: no certifica comparabilidad entre cambios de cobertura o metodología; conservar discontinuidades y faltantes."
  },
  "desoc_nea": {
    "id": "45.2_ECTDTNE_0_T_42",
    "titulo": "eph_continua_tasa_desempleo_total_nordeste",
    "descripcion": "Tasa de desempleo total región nordeste. En porcentaje.",
    "distribucion": "Tasa de desempleo. Valores trimestrales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "escala": 100,
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Factor 100 documentado en catálogo original y confirmado en 41 observaciones de solapamiento; valores canónicos en puntos porcentuales. EPH continua: no certifica comparabilidad entre cambios de cobertura o metodología; conservar discontinuidades y faltantes."
  },
  "desoc_cuyo": {
    "id": "45.2_ECTDTCU_0_T_38",
    "titulo": "eph_continua_tasa_desempleo_total_cuyo",
    "descripcion": "Tasa de desempleo total Cuyo. En porcentaje.",
    "distribucion": "Tasa de desempleo. Valores trimestrales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "escala": 100,
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Factor 100 documentado en catálogo original y confirmado en 41 observaciones de solapamiento; valores canónicos en puntos porcentuales. EPH continua: no certifica comparabilidad entre cambios de cobertura o metodología; conservar discontinuidades y faltantes."
  },
  "desoc_mendoza": {
    "id": "45.2_ECTDTGM_0_T_46",
    "titulo": "eph_continua_tasa_desempleo_total_gran_mendoza",
    "descripcion": "Tasa de desempleo total Gran Mendoza. En porcentaje.",
    "distribucion": "Tasa de desempleo. Valores trimestrales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "escala": 100,
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Factor 100 documentado en catálogo original y confirmado en 41 observaciones de solapamiento; valores canónicos en puntos porcentuales. EPH continua: no certifica comparabilidad entre cambios de cobertura o metodología; conservar discontinuidades y faltantes."
  },
  "desoc": {
    "id": "42.3_EPH_PUNTUATAL_0_M_30",
    "titulo": "eph_continua_desocupacion_total",
    "descripcion": "Tasa de desocupación total. En porcentaje.",
    "distribucion": "Principales variables ocupacionales. EPH continua. Valores trimestrales.",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "T",
    "escala": 100,
    "min": 32,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Factor 100 documentado en catálogo original y confirmado en 41 observaciones de solapamiento; valores canónicos en puntos porcentuales. EPH continua: no certifica comparabilidad entre cambios de cobertura o metodología; conservar discontinuidades y faltantes."
  }
});
Object.assign(policies,{
  "rprim": {
    "id": "452.3_RESULTADO_RIO_0_M_18_54",
    "titulo": "resultado_primario",
    "descripcion": "IMIG. Resultado primario",
    "distribucion": "Informe Mensual de Ingresos y Gastos. Sector Público Nacional No Financiero.  Valores mensuales 2015-2018",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Identidad oficial, unidad y concepto compatibles; conservar original en solapamiento, permitir cola oficial nueva tras revalidar. No certifica ausencia de cambios metodológicos históricos."
  },
  "rfin": {
    "id": "452.3_RESULTADO_ERO_0_M_20_25",
    "titulo": "resultado_financiero",
    "descripcion": "IMIG. Resultado financiero",
    "distribucion": "Informe Mensual de Ingresos y Gastos. Sector Público Nacional No Financiero.  Valores mensuales 2015-2018",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Identidad oficial, unidad y concepto compatibles; conservar original en solapamiento, permitir cola oficial nueva tras revalidar. No certifica ausencia de cambios metodológicos históricos."
  },
  "ipib": {
    "id": "449.1_NIVEL_GENERAL_0_0_13_97",
    "titulo": "nivel_general",
    "descripcion": "IPIB Nivel general",
    "distribucion": "Índice de Precios Internos Básicos al por Mayor. Dic-2015 = 100",
    "unidad": "Índice Dic-2015=100",
    "original": "índice dic-2015=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Identidad oficial, unidad y concepto compatibles; conservar original en solapamiento, permitir cola oficial nueva tras revalidar. No certifica ausencia de cambios metodológicos históricos."
  }
});
Object.assign(policies,{
  "utdt": {
    "id": "431.1_EXPECTATIVANA_M_0_0_29_85",
    "titulo": "expectativa_inflacion_mediana",
    "descripcion": "Expectativa inflacion 12 meses. Mediana",
    "distribucion": "Expectativas de Inflación. Datos mensuales",
    "unidad": "Variación Porcentual",
    "original": "% (mediana)",
    "fuente": "Universidad Torcuato Di Tella (UTDT)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar el original en el solapamiento. La extensión requiere un canal activo y revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en": {
    "id": "31.3_UIMB_2004_M_33",
    "titulo": "ucii_industrias_metalicas_basicas",
    "descripcion": "Utilización de la capacidad instalada en la industria de metales básicos como porcentaje del total de la capacidad del sector",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en_2": {
    "id": "31.3_UPT_2004_M_23",
    "titulo": "ucii_productos_textiles",
    "descripcion": "Utilización de la capacidad instalada en la industria de Productos textiles como porcentaje del total de la capacidad del sector",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en_3": {
    "id": "31.3_USPQ_2004_M_34",
    "titulo": "ucii_sustancias_productos_quimicos",
    "descripcion": "Utilización de la capacidad instalada en la industria de Productos químicos como porcentaje del total de la capacidad del sector",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en_4": {
    "id": "31.3_UV_2004_M_25",
    "titulo": "ucii_vehiculosautomotores",
    "descripcion": "Utilización de la capacidad instalada en la industria de Vehículos automotores como porcentaje del total de la capacidad del sector",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en_5": {
    "id": "31.3_UNG_2004_M_18",
    "titulo": "ucii_nivel_general",
    "descripcion": "Utilización de la capacidad instalada en la industria como porcentaje del total",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en_6": {
    "id": "31.3_UEI_2004_M_22",
    "titulo": "ucii_edicion_impresion",
    "descripcion": "Utilización de la capacidad instalada en la industria de Edición e impresión como porcentaje del total de la capacidad del sector",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en_7": {
    "id": "31.3_UMNIA_2004_M_42",
    "titulo": "ucii_metalmecanica_no_industria_automotriz",
    "descripcion": "Utilización de la capacidad instalada en la industria Metalmecánica exluidos los automotores como porcentaje del total de la capacidad del sector",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en_8": {
    "id": "31.3_UPC_2004_M_17",
    "titulo": "ucii_papel_carton",
    "descripcion": "Utilización de la capacidad instalada en la industria de Productos de papel y cartón como porcentaje del total de la capacidad del sector",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en_9": {
    "id": "31.3_UCP_2004_M_20",
    "titulo": "ucii_caucho_plastico",
    "descripcion": "Utilización de la capacidad instalada en la industria de Productos de caucho y plástico como porcentaje del total de la capacidad del sector",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en_10": {
    "id": "31.3_UMNM_2004_M_27",
    "titulo": "ucii_minerales_no_metalicos",
    "descripcion": "Utilización de la capacidad instalada en la industria de Productos minerales no metálicos como porcentaje del total de la capacidad del sector",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en_11": {
    "id": "31.3_UPAB_2004_M_35",
    "titulo": "ucii_productos_alimenticios_bebidas",
    "descripcion": "Utilización de la capacidad instalada en la industria de Productos alimenticios y bebidas como porcentaje del total de la capacidad del sector",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en_12": {
    "id": "31.3_URP_2004_M_24",
    "titulo": "ucii_refinacion_petroleo",
    "descripcion": "Utilización de la capacidad instalada en la industria de Refinación de petróleo como porcentaje del total de la capacidad del sector",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "uci_utilizacion_de_la_capacidad_instalada_en_13": {
    "id": "31.3_UPT_2004_M_21",
    "titulo": "ucii_productos_tabaco",
    "descripcion": "Utilización de la capacidad instalada en la industria de Productos del tabaco como porcentaje del total de la capacidad del sector",
    "distribucion": "Utilización de la capacidad instalada en la industria. Base 2004. Valores mensuales",
    "unidad": "Porcentaje",
    "original": "%",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_div_alim": {
    "id": "146.3_IALIMENNAL_DICI_M_45",
    "titulo": "ipc_alimentos_bebidas_no_alcoholicas_nacional",
    "descripcion": "IPC. Alimentos y bebidas no alcohólicas. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_div_bebi": {
    "id": "146.3_IBEBIDANAL_DICI_M_39",
    "titulo": "ipc_bebidas_alcoholicas_tabaco_nacional",
    "descripcion": "IPC. Bebidas alcohólicas y tabaco. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_est_uyo": {
    "id": "148.3_IESTACIUYO_DICI_M_21",
    "titulo": "ipc_estacionales_cuyo",
    "descripcion": "IPC. Estacionales. Cuyo. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por categorías y regiones. Base diciembre de 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_est_ana": {
    "id": "148.3_IESTACIANA_DICI_M_25",
    "titulo": "ipc_estacionales_pampeana",
    "descripcion": "IPC. Estacionales. Región pampeana. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por categorías y regiones. Base diciembre de 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_alim_noa": {
    "id": "146.3_IALIMENNOA_DICI_M_40",
    "titulo": "ipc_alimentos_bebidas_no_alcoholicas_noa",
    "descripcion": "IPC. Alimentos y bebidas no alcohólicas. Región noroeste. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_div_transp": {
    "id": "146.3_ITRANSPNAL_DICI_M_23",
    "titulo": "ipc_transporte_nacional",
    "descripcion": "IPC. Transporte. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_div_salud": {
    "id": "146.3_ISALUDNAL_DICI_M_18",
    "titulo": "ipc_salud_nacional",
    "descripcion": "IPC. Salud. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_serv_uyo": {
    "id": "147.3_ISERVICUYO_DICI_T_18",
    "titulo": "ipc_servicios_cuyo",
    "descripcion": "IPC. Servicios. Cuyo. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_nuc_nia": {
    "id": "148.3_INUCLEONIA_DICI_M_20",
    "titulo": "ipc_nucleo_patagonia",
    "descripcion": "IPC. Núcleo. Patagonia. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por categorías y regiones. Base diciembre de 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_serv_ana": {
    "id": "147.3_ISERVICANA_DICI_T_22",
    "titulo": "ipc_servicios_pampeana",
    "descripcion": "IPC. Servicios. Región pampeana. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_div_comun": {
    "id": "146.3_ICOMUNINAL_DICI_M_27",
    "titulo": "ipc_comunicaciones_nacional",
    "descripcion": "IPC. Comunicaciones. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_div_educ": {
    "id": "146.3_IEDUCACNAL_DICI_M_22",
    "titulo": "ipc_educacion_nacional",
    "descripcion": "IPC. Educación. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_bien_uyo": {
    "id": "147.3_IBIENESUYO_DICI_T_15",
    "titulo": "ipc_bienes_cuyo",
    "descripcion": "IPC. Bienes. Cuyo. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_serv_nea": {
    "id": "147.3_ISERVICNEA_DICI_T_17",
    "titulo": "ipc_servicios_nea",
    "descripcion": "IPC. Servicios. Región noreste. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_bien_nal": {
    "id": "147.3_IBIENESNAL_DICI_T_19",
    "titulo": "ipc_bienes_nacional",
    "descripcion": "IPC. Bienes. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_div_varios": {
    "id": "146.3_IBIENESNAL_DICI_M_36",
    "titulo": "ipc_bienes_servicios_varios_nacional",
    "descripcion": "IPC. Bienes y servicios varios. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_nuc_uyo": {
    "id": "148.3_INUCLEOUYO_DICI_M_15",
    "titulo": "ipc_nucleo_cuyo",
    "descripcion": "IPC. Núcleo. Cuyo. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por categorías y regiones. Base diciembre de 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_nuc_ana": {
    "id": "148.3_INUCLEOANA_DICI_M_19",
    "titulo": "ipc_nucleo_pampeana",
    "descripcion": "IPC. Núcleo. Región pampeana. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por categorías y regiones. Base diciembre de 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_alim_nia": {
    "id": "146.3_IALIMENNIA_DICI_M_46",
    "titulo": "ipc_alimentos_bebidas_no_alcoholicas_patagonia",
    "descripcion": "IPC. Alimentos y bebidas no alcohólicas. Patagonia. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_div_recre": {
    "id": "146.3_IRECREANAL_DICI_M_31",
    "titulo": "ipc_recreacion_cultura_nacional",
    "descripcion": "IPC. Recreación y cultura. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_est_nia": {
    "id": "148.3_IESTACINIA_DICI_M_26",
    "titulo": "ipc_estacionales_patagonia",
    "descripcion": "IPC. Estacionales. Patagonia. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por categorías y regiones. Base diciembre de 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_reg_noa": {
    "id": "148.3_IREGULANOA_DICI_M_17",
    "titulo": "ipc_regulados_noa",
    "descripcion": "IPC. Regulados. Región noroeste. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por categorías y regiones. Base diciembre de 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_alim_ana": {
    "id": "146.3_IALIMENANA_DICI_M_45",
    "titulo": "ipc_alimentos_bebidas_no_alcoholicas_pampeana",
    "descripcion": "IPC. Alimentos y bebidas no alcohólicas. Región pampeana. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "cba_linea_de_indigencia_desde_2016_pesos_cor": {
    "id": "150.1_LA_INDICIA_0_D_16",
    "titulo": "linea_indigencia",
    "descripcion": "Línea de indigencia desde 2016. Pesos corrientes.",
    "distribucion": "Canasta Básica Alimentaria y Total por adulto equivalente desde 2016. Pesos corrientes. Valores mensuales",
    "unidad": "Pesos corrientes",
    "original": "Pesos corrientes",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_bien_nea": {
    "id": "147.3_IBIENESNEA_DICI_T_14",
    "titulo": "ipc_bienes_nea",
    "descripcion": "IPC. Bienes. Región noreste. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_serv_gba": {
    "id": "147.3_ISERVICGBA_DICI_T_17",
    "titulo": "ipc_servicios_gba",
    "descripcion": "IPC. Servicios. GBA. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_bien_noa": {
    "id": "147.3_IBIENESNOA_DICI_T_14",
    "titulo": "ipc_bienes_noa",
    "descripcion": "IPC. Bienes. Región noroeste. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_bien_nia": {
    "id": "147.3_IBIENESNIA_DICI_T_20",
    "titulo": "ipc_bienes_patagonia",
    "descripcion": "IPC. Bienes. Patagonia. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_nuc_noa": {
    "id": "148.3_INUCLEONOA_DICI_M_14",
    "titulo": "ipc_nucleo_noa",
    "descripcion": "IPC. Núcleo. Región noroeste. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por categorías y regiones. Base diciembre de 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_div_equi": {
    "id": "146.3_IEQUIPANAL_DICI_M_46",
    "titulo": "ipc_equipamiento_mantenimientos_hogar_nacional",
    "descripcion": "IPC. Equipamiento y mantenimiento del hogar. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_div_viv": {
    "id": "146.3_IVIVIENNAL_DICI_M_52",
    "titulo": "ipc_vivienda_agua_electricidad_combustibles_nacional",
    "descripcion": "IPC. Vivienda, agua, electricidad, y otros combustibles. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_div_rest": {
    "id": "146.3_IRESTAUNAL_DICI_M_33",
    "titulo": "ipc_restaurantes_hoteles_nacional",
    "descripcion": "IPC. Hoteles y restaurantes. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_alim_nea": {
    "id": "146.3_IALIMENNEA_DICI_M_40",
    "titulo": "ipc_alimentos_bebidas_no_alcoholicas_nea",
    "descripcion": "IPC. Alimentos y bebidas no alcohólicas. Región noreste. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_serv_nia": {
    "id": "147.3_ISERVICNIA_DICI_T_23",
    "titulo": "ipc_servicios_patagonia",
    "descripcion": "IPC. Servicios. Patagonia. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_alim_gba": {
    "id": "146.3_IALIMENGBA_DICI_M_40",
    "titulo": "ipc_alimentos_bebidas_no_alcoholicas_gba",
    "descripcion": "IPC. Alimentos y bebidas no alcohólicas. GBA. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_bien_ana": {
    "id": "147.3_IBIENESANA_DICI_T_19",
    "titulo": "ipc_bienes_pampeana",
    "descripcion": "IPC. Bienes. Región pampeana. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_reg_nia": {
    "id": "148.3_IREGULANIA_DICI_M_23",
    "titulo": "ipc_regulados_patagonia",
    "descripcion": "IPC. Regulados. Patagonia. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por categorías y regiones. Base diciembre de 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_serv_nal": {
    "id": "147.3_ISERVICNAL_DICI_T_22",
    "titulo": "ipc_servicios_nacional",
    "descripcion": "IPC. Servicios. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_div_pren": {
    "id": "146.3_IPRENDANAL_DICI_M_35",
    "titulo": "ipc_prendas_vestir_calzado_nacional",
    "descripcion": "IPC. Prendas de vestir y calzado. Nacional. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_bien_gba": {
    "id": "147.3_IBIENESGBA_DICI_T_14",
    "titulo": "ipc_bienes_gba",
    "descripcion": "IPC. Bienes. GBA. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_alim_uyo": {
    "id": "146.3_IALIMENUYO_DICI_M_41",
    "titulo": "ipc_alimentos_bebidas_no_alcoholicas_cuyo",
    "descripcion": "IPC. Alimentos y bebidas no alcohólicas. Cuyo. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por capítulos. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_est_noa": {
    "id": "148.3_IESTACINOA_DICI_M_20",
    "titulo": "ipc_estacionales_noa",
    "descripcion": "IPC. Estacionales. Región noroeste. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor, por categorías y regiones. Base diciembre de 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipc_serv_noa": {
    "id": "147.3_ISERVICNOA_DICI_T_17",
    "titulo": "ipc_servicios_noa",
    "descripcion": "IPC. Servicios. Región noroeste. Base dic 2016. Mensual.",
    "distribucion": "Índice de Precios al Consumidor. Bienes y Servicios. Base diciembre 2016. Valores mensuales",
    "unidad": "Índice",
    "original": "índice dic-2016=100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "gasto_pami": {
    "id": "452.2_PRESTACIONSJP_0_T_19_86",
    "titulo": "prestaciones_inssjp",
    "descripcion": "IMIG. Gastos primarios. Gastos corrientes primarios. Prestaciones sociales. Prestaciones del INSSJP",
    "distribucion": "Informe Mensual de Ingresos y Gastos. Sector Público Nacional No Financiero.  Valores mensuales 2015-2018",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "gasto_pensiones_nc": {
    "id": "452.2_PENSIONES_VAS_0_T_26_164",
    "titulo": "pensiones_no_contributivas",
    "descripcion": "IMIG. Gastos primarios. Gastos corrientes primarios. Prestaciones sociales. Pensiones no contributivas",
    "distribucion": "Informe Mensual de Ingresos y Gastos. Sector Público Nacional No Financiero.  Valores mensuales 2015-2018",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "gasto_asignaciones": {
    "id": "452.2_ASIGNACIONIJO_0_T_26_67",
    "titulo": "asignacion_familiares_hijo",
    "descripcion": "IMIG. Gastos primarios. Gastos corrientes primarios. Prestaciones sociales. Asignaciones (Familiares y Universales para Protección Social)",
    "distribucion": "Informe Mensual de Ingresos y Gastos. Sector Público Nacional No Financiero.  Valores mensuales 2015-2018",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "gasto_salarios": {
    "id": "452.2_SALARIOSIOS_0_T_8_22",
    "titulo": "salarios",
    "descripcion": "IMIG. Gastos primarios. Gastos corrientes primarios. Gastos de funcionamiento. Salarios",
    "distribucion": "Informe Mensual de Ingresos y Gastos. Sector Público Nacional No Financiero.  Valores mensuales 2015-2018",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "gasto_subsidio_transporte": {
    "id": "452.2_TRANSPORTERTE_0_T_10_32",
    "titulo": "transporte",
    "descripcion": "IMIG. Gastos primarios. Gastos corrientes primarios. Subsidios económicos. Transporte",
    "distribucion": "Informe Mensual de Ingresos y Gastos. Sector Público Nacional No Financiero.  Valores mensuales 2015-2018",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "gasto_jubilaciones": {
    "id": "452.2_JUBILACIONVAS_0_T_36_18",
    "titulo": "jubilaciones_pensiones_contributivas",
    "descripcion": "IMIG. Gastos primarios. Gastos corrientes primarios. Prestaciones sociales. Jubilaciones y pensiones contributivas",
    "distribucion": "Informe Mensual de Ingresos y Gastos. Sector Público Nacional No Financiero.  Valores mensuales 2015-2018",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Secretaría de Hacienda, Ministerio de Economía",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "cba_canasta_basica_total_desde_2016_pesos_co": {
    "id": "150.1_CSTA_BATAL_0_D_20",
    "titulo": "canasta_basica_total",
    "descripcion": "Canasta básica total desde 2016. Pesos corrientes.",
    "distribucion": "Canasta Básica Alimentaria y Total por adulto equivalente desde 2016. Pesos corrientes. Valores mensuales",
    "unidad": "Pesos corrientes",
    "original": "Pesos corrientes",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "autoserv_const": {
    "id": "456.1_VENTAS_PRETES_0_M_25_67",
    "titulo": "ventas_precios_constantes",
    "descripcion": "Autoservicios mayoristas. Ventas a precios constantes",
    "distribucion": "Ventas totales en autoservicios mayoristas a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_const": {
    "id": "455.1_VENTAS_PRETES_0_M_25_98",
    "titulo": "ventas_precios_constantes",
    "descripcion": "Ventas supermercados. Ventas a precios constantes",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "cba_linea_de_pobreza_desde_2016_pesos_corrie": {
    "id": "150.1_LA_POBREZA_0_D_13",
    "titulo": "linea_pobreza",
    "descripcion": "Línea de pobreza desde 2016. Pesos corrientes.",
    "distribucion": "Canasta Básica Alimentaria y Total por adulto equivalente desde 2016. Pesos corrientes. Valores mensuales",
    "unidad": "Pesos corrientes",
    "original": "Pesos corrientes",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipi_cemento": {
    "id": "453.2_CEMENTONTO_0_0_7_59",
    "titulo": "cemento",
    "descripcion": "IPI Divisiones y Subclases Cemento",
    "distribucion": "Índice de Producción Industrial Manufacturero (IPI). Divisiones y subclases",
    "unidad": "Índice 2004 = 100",
    "original": "Índice 2004 = 100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_ventas_supermercados_canales_on_line": {
    "id": "455.1_CANALES_ONINE_0_M_15_84",
    "titulo": "canales_on_line",
    "descripcion": "Ventas supermercados. Canales On-line",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Miles de pesos",
    "original": "Miles de pesos",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_ventas_supermercados_carnes": {
    "id": "455.1_CARNESNES_0_M_6_38",
    "titulo": "carnes",
    "descripcion": "Ventas supermercados. Carnes",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Miles de pesos",
    "original": "Miles de pesos",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipi_cal_y_yeso": {
    "id": "453.2_CAL_YESOESO_0_0_8_92",
    "titulo": "cal_yeso",
    "descripcion": "IPI Divisiones y Subclases Cal y yeso",
    "distribucion": "Índice de Producción Industrial Manufacturero (IPI). Divisiones y subclases",
    "unidad": "Índice 2004 = 100",
    "original": "Índice 2004 = 100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_corr": {
    "id": "455.1_VENTAS_PRETES_0_M_25_30",
    "titulo": "ventas_precios_corrientes",
    "descripcion": "Ventas supermercados. Ventas a precios corrientes",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_ventas_supermercados_ventas_totales_por_": {
    "id": "455.1_VENTAS_TOTLOS_0_M_30_43",
    "titulo": "ventas_totales_grupo_articulos",
    "descripcion": "Ventas supermercados. Ventas totales por grupo de artículos",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Miles de pesos",
    "original": "Miles de pesos",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_ventas_supermercados_bebidas": {
    "id": "455.1_BEBIDASDAS_0_M_7_9",
    "titulo": "bebidas",
    "descripcion": "Ventas supermercados. Bebidas",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Miles de pesos",
    "original": "Miles de pesos",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_ventas_supermercados_lacteos": {
    "id": "455.1_LACTEOSEOS_0_M_7_27",
    "titulo": "lacteos",
    "descripcion": "Ventas supermercados. Lácteos",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Miles de pesos",
    "original": "Miles de pesos",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_ventas_supermercados_salon_de_ventas": {
    "id": "455.1_SALON_VENTTAS_0_M_12_82",
    "titulo": "salon_ventas",
    "descripcion": "Ventas supermercados. Salón de ventas",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Miles de pesos",
    "original": "Miles de pesos",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_ventas_supermercados_almacen": {
    "id": "455.1_ALMACENCEN_0_M_7_95",
    "titulo": "almacen",
    "descripcion": "Ventas supermercados. Almacén",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Miles de pesos",
    "original": "Miles de pesos",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "autoserv_corr": {
    "id": "456.1_VENTAS_PRETES_0_M_25_91",
    "titulo": "ventas_precios_corrientes",
    "descripcion": "Autoservicios mayoristas. Ventas a precios corrientes",
    "distribucion": "Ventas totales en autoservicios mayoristas a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_efectivo": {
    "id": "455.1_EFECTIVOIVO_0_M_8_15",
    "titulo": "efectivo",
    "descripcion": "Ventas supermercados. Efectivo",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Miles de pesos",
    "original": "$ miles",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipi_naftas": {
    "id": "453.2_NAFTASTAS_0_0_6_13",
    "titulo": "naftas",
    "descripcion": "IPI Divisiones y Subclases Naftas",
    "distribucion": "Índice de Producción Industrial Manufacturero (IPI). Divisiones y subclases",
    "unidad": "Índice 2004 = 100",
    "original": "Índice 2004 = 100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_ventas_supermercados_tarjetas_de_credito": {
    "id": "455.1_TARJETAS_CITO_0_M_16_85",
    "titulo": "tarjetas_credito",
    "descripcion": "Ventas supermercados. Tarjetas de crédito",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Miles de pesos",
    "original": "Miles de pesos",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipi_agroquimicos": {
    "id": "453.2_AGROQUIMICCOS_0_0_12_6",
    "titulo": "agroquimicos",
    "descripcion": "IPI Divisiones y Subclases Agroquímicos",
    "distribucion": "Índice de Producción Industrial Manufacturero (IPI). Divisiones y subclases",
    "unidad": "Índice 2004 = 100",
    "original": "Índice 2004 = 100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipi_asfaltos": {
    "id": "453.2_ASFALTOSTOS_0_0_8_16",
    "titulo": "asfaltos",
    "descripcion": "IPI Divisiones y Subclases Asfaltos",
    "distribucion": "Índice de Producción Industrial Manufacturero (IPI). Divisiones y subclases",
    "unidad": "Índice 2004 = 100",
    "original": "Índice 2004 = 100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_ventas_supermercados_otros": {
    "id": "455.1_OTROSROS_0_M_5_60",
    "titulo": "otros",
    "descripcion": "Ventas supermercados. Otros",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Miles de pesos",
    "original": "Miles de pesos",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipi_fueloil": {
    "id": "453.2_FUELOILOIL_0_0_7_2",
    "titulo": "fueloil",
    "descripcion": "IPI Divisiones y Subclases Fueloil",
    "distribucion": "Índice de Producción Industrial Manufacturero (IPI). Divisiones y subclases",
    "unidad": "Índice 2004 = 100",
    "original": "Índice 2004 = 100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "super_debito": {
    "id": "455.1_TARJETAS_DITO_0_M_15_92",
    "titulo": "tarjetas_debito",
    "descripcion": "Ventas supermercados. Tarjetas de débito",
    "distribucion": "Ventas totales en supermercados a valores corrientes y constantes y evolución por canal de venta, medio de pago y grupos de artículos",
    "unidad": "Miles de pesos",
    "original": "$ miles",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipi_otros_productos_quimicos": {
    "id": "453.2_OTROS_PRODCOS_0_0_24_57",
    "titulo": "otros_productos_quimicos",
    "descripcion": "IPI Divisiones y Subclases Otros productos químicos",
    "distribucion": "Índice de Producción Industrial Manufacturero (IPI). Divisiones y subclases",
    "unidad": "Índice 2004 = 100",
    "original": "Índice 2004 = 100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipi_cigarrillos": {
    "id": "453.2_CIGARRILLOLOS_0_0_11_16",
    "titulo": "cigarrillos",
    "descripcion": "IPI Divisiones y Subclases Cigarrillos",
    "distribucion": "Índice de Producción Industrial Manufacturero (IPI). Divisiones y subclases",
    "unidad": "Índice 2004 = 100",
    "original": "Índice 2004 = 100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipi_gasoil": {
    "id": "453.2_GASOILOIL_0_0_6_78",
    "titulo": "gasoil",
    "descripcion": "IPI Divisiones y Subclases Gasoil",
    "distribucion": "Índice de Producción Industrial Manufacturero (IPI). Divisiones y subclases",
    "unidad": "Índice 2004 = 100",
    "original": "Índice 2004 = 100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  },
  "ipi_industria_siderurgica": {
    "id": "453.2_INDUSTRIA_ICA_0_0_21_100",
    "titulo": "industria_siderurgica",
    "descripcion": "IPI Divisiones y Subclases Industria siderúrgica",
    "distribucion": "Índice de Producción Industrial Manufacturero (IPI). Divisiones y subclases",
    "unidad": "Índice 2004 = 100",
    "original": "Índice 2004 = 100",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Consolidación de identidad: misma serie oficial, concepto y unidad compatibles; sin extensión histórica en el vintage auditado. Conservar original en solapamiento y habilitar cola oficial tras revalidación."
  }
});
function legacyRows(s){
 if(!s||!["M","T"].includes(s.f)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(s.start)||!Array.isArray(s.v))throw Error("formato legacy");
 const [y,m]=s.start.split("-").map(Number), step=s.f==="T"?3:1, start=y*12+(s.f==="T"?Math.floor((m-1)/3)*3:m-1);
 return s.v.map((v,i)=>{const t=start+i*step,d=String(Math.floor(t/12)).padStart(4,"0")+"-"+String(t%12+1).padStart(2,"0")+"-01";if(v!==null&&!Number.isFinite(v))throw Error("valor legacy no finito");return [d,v]});
}

function nativeRows(rows,frequency,scale){
 if(!Array.isArray(rows)||!["M","T"].includes(frequency)||!Number.isFinite(scale)||scale<=0)throw Error("escala, frecuencia o datos inválidos");
 let last="";
 return rows.map(row=>{
  if(!Array.isArray(row)||row.length!==2)throw Error("fila masiva incompatible");
  const [d,v]=row;
  if(typeof d!=="string"||!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(d)||d<=last||(frequency==="T"&&(Number(d.slice(5,7))-1)%3!==0))throw Error("calendario masivo incompatible");
  last=d;
  // Evitar que una cadena vacía, un booleano o una lista se conviertan en un cero.
  if(v!==null&&(!Number.isFinite(v)||!Number.isFinite(v*scale)))throw Error("valor masivo no finito");
  return [d,v===null?null:v*scale];
 });
}

function contrast(old,bulk){
 const a=new Map(old),b=new Map(bulk),oa=old.filter(x=>x[1]!==null),ob=bulk.filter(x=>x[1]!==null);
 let comunes=0,exactos=0,coinciden=0,max_abs=0,max_rel=0;const ejemplos=[];
 let inicio_comun=null,fin_comun=null,primera_diferencia=null,ultima_diferencia=null,fecha_max_rel=null;
 for(const [d,v] of a){
  const w=b.get(d);if(v==null||w==null)continue;
  const abs=Math.abs(v-w),rel=abs/Math.max(1,Math.abs(v),Math.abs(w));
  if(!Number.isFinite(rel))throw Error("Contraste no finito en "+d);
  comunes++;inicio_comun??=d;fin_comun=d;
  if(abs===0)exactos++;
  if(rel<=1e-6)coinciden++;
  else{
   primera_diferencia??=d;ultima_diferencia=d;
   if(ejemplos.length<5)ejemplos.push({fecha:d,original:v,masivo:w,abs,rel});
  }
  if(rel>max_rel)fecha_max_rel=d;
  max_abs=Math.max(max_abs,abs);max_rel=Math.max(max_rel,rel);
 }
 return {n_original:oa.length,n_masivo:ob.length,inicio_original:oa[0]?.[0]??null,fin_original:oa.at(-1)?.[0]??null,inicio_masivo:ob[0]?.[0]??null,fin_masivo:ob.at(-1)?.[0]??null,comunes,exactos,coinciden,max_abs:comunes?max_abs:null,max_rel:comunes?max_rel:null,ejemplos,
  inicio_comun,fin_comun,diferencias:comunes-coinciden,primera_diferencia,ultima_diferencia,fecha_max_rel};
}

function periodoParcialNativo(p,f){
 if(p==null)return null;
 const m=typeof p==="string"&&/^(\d{4})-(0[1-9]|1[0-2])(?:-\d{2})?$/.exec(p);
 if(!m||!["M","T"].includes(f)||(p.length===10&&(!Number.isFinite(Date.parse(p))||new Date(p).toISOString().slice(0,10)!==p)))throw Error("Periodo parcial inválido: "+p);
 const month=f==="T"?1+3*Math.floor((Number(m[2])-1)/3):Number(m[2]);
 return m[1]+"-"+String(month).padStart(2,"0");
}

// Sólo se aplican estos controles después de revalidar identidad, escala y
// todos los solapamientos. La fecha es la del perfil verificado, no la del reloj
// del proceso. Un canal discontinuado puede conservar historia, nunca extenderla.
function tailPolicy(p,c,stats,cutoff){
 if(typeof cutoff!=="string"||cutoff.length!==10)throw Error("Falta fecha de corte masiva");
 const abierto=periodoParcialNativo(cutoff,c.f)+"-01";
 const canales=c.vigencia?.canales?.filter(x=>x.fuente==="datosgob:"+p.id)??[];
 const motivos=[];
 if(p.allowTail!==true)motivos.push("sin_permiso_explicito");
 if(c.vigencia&&c.vigencia.indicador!=="vigente")motivos.push("indicador_no_vigente");
 if(c.vigencia?.canales&&(!canales.length||canales.some(x=>x.estado!=="activo")))motivos.push("canal_no_activo");
 if(!stats.fin_original||stats.fin_comun!==stats.fin_original)motivos.push("extremo_sin_contraste");
 return {permitida:motivos.length===0,motivos,abierto,fecha_perfil:cutoff};
}

function mergePilot(old,bulk,partial,allowTail,openPeriod=null){
 if(!old.some(x=>x[1]!==null))throw Error("original vacío");
 // La ventana declarada incluye los nulos iniciales y finales, incluso si
 // la primera o la última observación válida están más adentro.
 const first=old[0][0],last=old.at(-1)[0],p=partial?partial.slice(0,7)+"-01":null,out=new Map();
 const audit={anteriores:0,posteriores:0,retenidas_politica:0,retenidas_calendario:0,parciales_excluidas:0};
 for(const [d,v] of bulk){
  if(d===p){if(v!==null)audit.parciales_excluidas++;continue}
  if(d>=first&&d<=last)continue;
  if(d>last&&allowTail!==true){if(v!==null)audit.retenidas_politica++;continue}
  if(openPeriod&&d>=openPeriod){if(v!==null)audit.retenidas_calendario++;continue}
  out.set(d,[v,"masivo"]);
  if(v!==null)audit[d<first?"anteriores":"posteriores"]++;
 }
 for(const [d,v] of old){if(d!==p)out.set(d,[v,"original"])}
 const dates=[...out.keys()].sort(), observations=dates.map(d=>[d,out.get(d)[0]]);
 return {observations,provenance:dates.map(d=>[d,out.get(d)[1]]),audit};
}

Object.assign(policies,{
  "remm1": {
    "id": "430.1_MEDIANA_IPT_1_M_0_0_31_29",
    "titulo": "rem_ipc_nac_var_mensual_t_1",
    "descripcion": "REM: Mediana IPC Nacional var mensual t 1",
    "distribucion": "Relevamiento de Expectativas de Mercado (REM). Datos mensuales",
    "unidad": "Variación Porcentual",
    "original": "% mensual",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "frecuencia": "M",
    "escala": 100,
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "REM: escala explícita de proporción a porcentaje; mismo horizonte, mediana e identidad oficial."
  },
  "pf30": {
    "id": "89.1_TIPF35D_0_0_35",
    "titulo": "tasas_interes_plazo_fijo_30_59_dias",
    "descripcion": "Tasas de interés publicadas por el BCRA. Plazo fijo entre 30 a 59 días.  En porcentaje",
    "distribucion": "Principales tasas de interés. Valores mensuales",
    "unidad": "Porcentaje (0-100)",
    "original": "% TNA",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "frecuencia": "M",
    "escala": 1,
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Misma identidad oficial BCRA, unidad y concepto; extensión histórica sujeta a contraste de solapamiento."
  },
  "rem12": {
    "id": "430.1_MEDIANA_IP_12_M_0_0_27_96",
    "titulo": "rem_ipc_nac_var_ia_t_12",
    "descripcion": "REM: Mediana IPC Nacional var ia t 12",
    "distribucion": "Relevamiento de Expectativas de Mercado (REM). Datos mensuales",
    "unidad": "Variación Porcentual",
    "original": "% interanual",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "frecuencia": "M",
    "escala": 100,
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "REM: escala explícita de proporción a porcentaje; mismo horizonte, mediana e identidad oficial."
  },
  "prestp": {
    "id": "91.1_DETALLE_PRPOT_0_0_25",
    "titulo": "prestamos_sect_priv_pesos",
    "descripcion": "Préstamos al sector privado en pesos",
    "distribucion": "Préstamos a las entidades financieras sector privado",
    "unidad": "Millones de pesos",
    "original": "$ millones",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "frecuencia": "M",
    "escala": 1,
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Misma identidad oficial BCRA, unidad y concepto; extensión histórica sujeta a contraste de solapamiento."
  },
  "remn12": {
    "id": "430.1_MEDIANA_IP_12_M_0_0_34_52",
    "titulo": "rem_ipc_nac_nucleo_var_ia_t_12",
    "descripcion": "REM: Mediana IPC Nacionalional núcleo var ia t 12",
    "distribucion": "Relevamiento de Expectativas de Mercado (REM). Datos mensuales",
    "unidad": "Variación Porcentual",
    "original": "% interanual",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "frecuencia": "M",
    "escala": 100,
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "REM: escala explícita de proporción a porcentaje; mismo horizonte, mediana e identidad oficial."
  },
  "rem24": {
    "id": "430.1_MEDIANA_IP_24_M_0_0_28_4",
    "titulo": "rem_ipc__nac_var_ia_t_24",
    "descripcion": "REM: Mediana IPC Nacional var ia t 24",
    "distribucion": "Relevamiento de Expectativas de Mercado (REM). Datos mensuales",
    "unidad": "Variación Porcentual",
    "original": "% interanual",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "frecuencia": "M",
    "escala": 100,
    "min": 96,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "REM: escala explícita de proporción a porcentaje; mismo horizonte, mediana e identidad oficial."
  }
});

Object.assign(policies,{
  "mlc_servicios": {
    "id": "182.1_CUENTA_CORIOS_0_M_42",
    "titulo": "cuenta_corriente_cambiaria_total_servicios",
    "descripcion": "Cuenta Corriente Cambiaria Total Servicios",
    "distribucion": "Balance Cambiario. Valores mensuales",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "frecuencia": "M",
    "min": 120,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Misma serie oficial del balance cambiario BCRA, identidad y descripción corroboradas en catálogo original. Extensión de la historia publicada, no reconstrucción a metodología constante; considerar cambios regulatorios y de clasificación."
  },
  "mlc_bienes": {
    "id": "182.1_CUENTA_CORNES_0_M_39",
    "titulo": "cuenta_corriente_cambiaria_total_bienes",
    "descripcion": "Cuenta Corriente Cambiaria Total Bienes",
    "distribucion": "Balance Cambiario. Valores mensuales",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "frecuencia": "M",
    "min": 120,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Misma serie oficial del balance cambiario BCRA, identidad y descripción corroboradas en catálogo original. Extensión de la historia publicada, no reconstrucción a metodología constante; considerar cambios regulatorios y de clasificación."
  },
  "mlc_ingreso_primario": {
    "id": "182.1_CUENTA_CORRIO_0_M_49",
    "titulo": "cuenta_corriente_cambiaria_total_ingreso_primario",
    "descripcion": "Cuenta Corriente Cambiaria Total Ingreso Primario",
    "distribucion": "Balance Cambiario. Valores mensuales",
    "unidad": "Millones de dólares",
    "original": "US$ millones",
    "fuente": "Banco Central de la República Argentina (BCRA)",
    "frecuencia": "M",
    "min": 120,
    "rel": 0.000001,
    "allowTail": true,
    "nota": "Misma serie oficial del balance cambiario BCRA, identidad y descripción corroboradas en catálogo original. Extensión de la historia publicada, no reconstrucción a metodología constante; considerar cambios regulatorios y de clasificación."
  }
});

Object.assign(policies,{
  "cba_indice_de_coeficiente_de_engel_desde_201": {
    "id": "150.1_IRSA_COGEL_0_D_25",
    "titulo": "inversa_coeficiente_engel",
    "descripcion": "Índice de Coeficiente de Engel desde 2016",
    "distribucion": "Canasta Básica Alimentaria y Total por adulto equivalente desde 2016. Pesos corrientes. Valores mensuales",
    "unidad": "Pesos corrientes",
    "original": "coeficiente (canasta total / canasta alimentaria)",
    "fuente": "Instituto Nacional de Estadística y Censos (INDEC)",
    "frecuencia": "M",
    "min": 120,
    "rel": 0.000001,
    "allowTail": false,
    "nota": "Identidad oficial y 125 observaciones coincidentes. La unidad del catálogo masivo 'Pesos corrientes' pertenece a la distribución, no al cociente CBT/CBA. Conservar unidad original adimensional y valores originales; no habilitar extensión automática hasta revisar metadatos."
  }
});

function eligible(p,c,m,alias,stats){
 return !!p&&c.f===(p.frecuencia||"M")&&m.frecuencia===({M:"R/P1M",T:"R/P3M"})[c.f]&&m.calidad?.calendario_valido===true&&p.id===m.id&&p.titulo===m.titulo&&p.unidad===m.unidad&&p.original===c.unidad&&p.fuente===m.fuente&&(!p.descripcion||p.descripcion===m.descripcion)&&(!p.distribucion||p.distribucion===m.distribucion_titulo)&&alias.escala===(p.escala??1)&&Number.isFinite(alias.escala)&&alias.escala>0&&c.fuentes?.some(x=>x.fuente==="datosgob"&&x.id===m.id&&(x.escala??1)===alias.escala)&&stats.comunes>=p.min&&stats.max_rel!==null&&stats.max_rel<=p.rel;
}

const historia=require("./empalmes_historicos.cjs"),canal=require("./historia_api.cjs");
Object.assign(policies,historia.reglas);

function selfTest(){
 const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("fixture: "+JSON.stringify(a)+" != "+JSON.stringify(b))};
 eq(legacyRows({f:"T",start:"2024-06",v:[1,null,3]}),[["2024-04-01",1],["2024-07-01",null],["2024-10-01",3]]);
 eq(periodoParcialNativo("2024-06","T"),"2024-04");eq(periodoParcialNativo("2024-06","M"),"2024-06");eq(mergePilot([["2024-01-01",1]],[["2024-04-01",2],["2024-07-01",3]],periodoParcialNativo("2024-06","T"),true).observations,[["2024-01-01",1],["2024-07-01",3]]);
 const old=[["2024-02-01",2],["2024-03-01",null],["2024-04-01",4]];
 const bulk=nativeRows([["2024-01-01",.01],["2024-02-01",.02],["2024-03-01",.03],["2024-04-01",.04],["2024-05-01",.05],["2024-06-01",.06]],"M",100);
 eq(contrast(old,bulk).comunes,2);eq(contrast(old,bulk).max_rel,0);
 eq(mergePilot(old,bulk,"2024-05",true).observations,[["2024-01-01",1],...old,["2024-06-01",6]]);
 eq(mergePilot(old,bulk,null,false).observations,[["2024-01-01",1],...old]);
 const p=policies.tc,c={f:"M",unidad:p.original,fuentes:[{fuente:"datosgob",id:p.id}]},m={id:p.id,titulo:p.titulo,unidad:p.unidad,fuente:p.fuente,frecuencia:"R/P1M",calidad:{calendario_valido:true}},s={comunes:24,max_rel:0};
 eq(eligible(p,c,m,{escala:1},s),true);eq(eligible(p,c,m,{escala:100},s),false);eq(eligible(p,c,{...m,unidad:"Otra"},{escala:1},s),false);eq(eligible(p,c,m,{escala:1},{...s,max_rel:.1}),false);eq(eligible(p,c,m,{escala:1},{...s,comunes:3}),false);
 // Revalidar cada vintage y conservar originales, sin completar huecos o parciales.
 const newBulk=[...bulk,["2024-07-01",7]];
 eq(mergePilot(old,newBulk,"2024-05",true).observations,[["2024-01-01",1],...old,["2024-06-01",6],["2024-07-01",7]]);
 eq(eligible(p,c,m,{escala:1},{comunes:24,max_rel:.02}),false);
 const pq=policies.qx_expo,cq={f:"T",unidad:pq.original,fuentes:[{fuente:"datosgob",id:pq.id}]},mq={id:pq.id,titulo:pq.titulo,unidad:pq.unidad,fuente:pq.fuente,descripcion:pq.descripcion,distribucion_titulo:pq.distribucion,frecuencia:"R/P3M",calidad:{calendario_valido:true}};
 eq(eligible(pq,cq,mq,{escala:1},{comunes:42,max_rel:0}),true);eq(eligible(pq,cq,{...mq,frecuencia:"R/P1M"},{escala:1},{comunes:42,max_rel:0}),false);
 const pe=policies.desoc,ce={f:"T",unidad:pe.original,fuentes:[{fuente:"datosgob",id:pe.id,escala:100}]},me={id:pe.id,titulo:pe.titulo,unidad:pe.unidad,fuente:pe.fuente,descripcion:pe.descripcion,distribucion_titulo:pe.distribucion,frecuencia:"R/P3M",calidad:{calendario_valido:true}};
 eq(eligible(pe,ce,me,{escala:100},{comunes:41,max_rel:0}),true);eq(eligible(pe,ce,me,{escala:1},{comunes:41,max_rel:0}),false);
 eq(nativeRows([["2024-01-01",.075]],"T",100),[["2024-01-01",7.5]]);
 let failed=false;try{nativeRows([["2024-02-01",1]],"T",1)}catch{failed=true}eq(failed,true);
}
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
function readJS(p,name){const context={window:{}};vm.runInNewContext(fs.readFileSync(p,"utf8"),context,{timeout:3000});const x=context.window[name];if(!x||typeof x!=="object")throw Error("Variable faltante "+name);return JSON.parse(JSON.stringify(x,(k,v)=>{
 if(typeof v==="number"&&!Number.isFinite(v))throw Error("Número no finito en "+name);
 return v;
}));}
function run(motor,site,log=console.log,auditar){
 const root=path.join(motor,"series-masivas"),manifest=read(path.join(root,"manifiesto.json"));
 const verified=f=>{const b=fs.readFileSync(path.join(root,f)),m=manifest.archivos[f];if(!m||m.bytes!==b.length||m.sha256!==sha(b))throw Error("Huella masiva inválida "+f);return JSON.parse(b)};
 const legacyManifest=readJS(path.join(motor,"manifiesto_datos.js"),"ECO_MANIF");
 const legacyHashes={};for(const name of ["data.js","datos_meta.js","catalogo_series.json"]){const hash=sha(fs.readFileSync(path.join(motor,name)));legacyHashes[name]=hash;if(name==="data.js"||legacyManifest.archivos[name]){if(legacyManifest.archivos[name]!==hash)throw Error("Huella legacy inválida "+name)}if(name!=="catalogo_series.json"&&sha(fs.readFileSync(path.join(site,name)))!==hash)throw Error("Candidato legacy distinto "+name)}
 const conf=read(path.join(motor,"catalogo_series.json")).series,legacy=readJS(path.join(motor,"data.js"),"ECO_DATA"),meta=readJS(path.join(motor,"datos_meta.js"),"ECO_META").series;
 const aliases=verified("alias.json"),catalog=verified("catalogo.json"),quality=verified("calidad.json");
 const cat=new Map(catalog.map(x=>[x.id,x])),blocks=new Map(),detail=[],canonical={};
 if(cat.size!==catalog.length||cat.size!==manifest.series||quality.auditadas!==cat.size)throw Error("Catálogo duplicado o incompleto");
 for(const k of Object.keys(aliases))if(!Object.hasOwn(conf,k))throw Error("Alias sin clave original "+k);
 const vigencia={},historias={};
 for(const m of catalog){
  const status=m.calidad?.vigencia;
  if(!["reciente","historica","no_evaluable"].includes(status))throw Error("Vigencia no reconocida "+m.id);
  vigencia[status]=(vigencia[status]||0)+1;
 }
 for(const k of new Set([...Object.keys(vigencia),...Object.keys(quality.vigencia)])){
  if((vigencia[k]||0)!==(quality.vigencia[k]??0))throw Error("Vigencia masiva incoherente "+k);
 }
 const extensiones={fecha_perfil:quality.fecha,autorizadas:0,bloqueadas:0,motivos:{},anteriores:0,posteriores:0,retenidas_politica:0,retenidas_calendario:0,parciales_excluidas:0};
 for(const [k,c] of Object.entries(conf)){
  const a=aliases[k],r={clave:k,nombre:c.nombre,unidad_original:c.unidad,frecuencia_original:c.f,estado:"sin_alias"};
  r.ultimo_periodo_original=meta[k]?.ultimo_periodo??null;
  r.vigencia_original=c.vigencia??null;
  detail.push(r);if(!a)continue;r.id=a.id;r.escala=a.escala;const m=cat.get(a.id);
  if(!m)throw Error("Alias huérfano "+k);
  r.unidad_masiva=m.unidad;r.frecuencia_masiva=m.frecuencia;r.fuente=m.fuente;r.vigencia_masiva=m.calidad.vigencia;
  if(!legacy[k]){r.estado="sin_datos_originales";continue}
  if(!c.fuentes?.some(x=>x.fuente==="datosgob"&&x.id===a.id&&(x.escala??1)===a.escala)){r.estado="alias_no_confirmado";continue}
  if(({M:"R/P1M",T:"R/P3M"})[c.f]!==m.frecuencia||legacy[k].f!==c.f){r.estado="frecuencia_incompatible";continue}
  if(!/^[a-f0-9]{2}$/.test(m.bloque))throw Error("Bloque inválido");
  if(!blocks.has(m.bloque))blocks.set(m.bloque,verified("bloques/"+m.bloque+".json"));
  const rows=blocks.get(m.bloque)[a.id];if(!Array.isArray(rows)||rows.filter(x=>x[1]!==null).length!==m.n)throw Error("Serie incompleta "+a.id);
  let old,bulk;try{old=legacyRows(legacy[k]);bulk=nativeRows(rows,c.f,a.escala)}catch(e){r.estado="estructura_incompatible";r.motivo=e.message;continue}
  const declared=periodoParcialNativo(meta[k]?.parcial?.periodo,c.f),rawPartial=periodoParcialNativo(legacy[k].pp,c.f);
  if(declared&&rawPartial&&declared!==rawPartial)throw Error("Períodos parciales contradictorios "+k);
  const partial=declared??rawPartial;
  if(partial)old=old.filter(([d])=>d.slice(0,7)!==partial.slice(0,7));
  const oldValid=old.filter(x=>x[1]!==null),first=oldValid[0]?.[0],last=oldValid.at(-1)?.[0],p=partial?partial.slice(0,7)+"-01":null;
  const extraBefore=bulk.filter(([d,v])=>v!==null&&first&&d<first&&d!==p).length,extraAfter=bulk.filter(([d,v])=>v!==null&&last&&d>last&&d!==p).length;
  r.evidencia={titulo_masivo:m.titulo,descripcion_masiva:m.descripcion,distribucion_masiva:m.distribucion_titulo,calendario_valido:m.calidad?.calendario_valido===true,fuentes_originales:c.fuentes,extra_anteriores:extraBefore,extra_posteriores:extraAfter,periodo_parcial:partial};
  r.estadisticas=contrast(old,bulk);r.estado=!r.estadisticas.comunes?"sin_solapamiento":r.estadisticas.max_rel<=1e-6?"coincidencia_numerica":"diferencias";
  if(r.estado==="diferencias"){const e=r.estadisticas;r.diagnostico=e.max_rel<=0.001?"diferencia_max_hasta_0_1_pct":e.max_rel<=0.01?"diferencia_max_hasta_1_pct":e.max_rel<=0.1?"diferencia_max_hasta_10_pct":"diferencia_max_mayor_10_pct";r.nota_diagnostico="Magnitud normalizada, no causa ni evidencia de revisión estadística.";}
  const identificada=eligible(policies[k],c,m,a,r.estadisticas);
  const controles=identificada&&Object.hasOwn(historia.reglas,k)?historia.validarTramo(k,c,meta[k],old,bulk,partial):null;
  const aceptado=identificada&&!controles?.fallos.length;
  if(!aceptado){
   if(r.estado==="coincidencia_numerica")r.revision=historia.exclusiones[k]?.id===a.id?historia.exclusiones[k].requiere:
    (policies[k]?"Revisar política, referencias, metadatos y cobertura mínima.":"Sin política aprobada para esta identidad.");
   r.dictamen=historia.diagnosticar(r,c,old,bulk,controles,false);
   const previas=canal.analizar(r,c,meta[k],old,bulk);
   if(previas)historias[k]={prefijo:previas,vintage:sha(JSON.stringify([legacyManifest.id,legacyHashes,k,r.dictamen.historia_api]))};
   continue;
  }
  if(canonical[a.id])throw Error("Dos políticas para mismo ID");
  const tail=tailPolicy(policies[k],c,r.estadisticas,quality.fecha);
  const z=mergePilot(old,bulk,partial,tail.permitida,tail.abierto);
  r.extension={...tail,...z.audit};
  extensiones[tail.permitida?"autorizadas":"bloqueadas"]++;
  for(const reason of tail.motivos)extensiones.motivos[reason]=(extensiones.motivos[reason]||0)+1;
  for(const [key,value] of Object.entries(z.audit))extensiones[key]+=value;
  const provenance=z.provenance.map(([d,origin])=>{if(origin==="masivo")return [d,"datosgob:"+a.id];const month=c.f==="T"?d.slice(0,5)+String(Number(d.slice(5,7))+2).padStart(2,"0"):d.slice(0,7),src=(meta[k]?.origen||[]).find(x=>month>=x.desde&&month<=x.hasta);return [d,src?.fuente||"original:"+k]});
  const valid=z.observations.filter(x=>x[1]!==null),vintage=sha(JSON.stringify([legacyManifest.id,legacyHashes,manifest.id,k,policies[k],r.extension,z.observations,provenance]));
  canonical[a.id]={meta:{id:a.id,clave_original:k,titulo:policies[k].canonico||c.nombre,unidad:c.unidad,frecuencia:m.frecuencia,inicio:valid[0][0],fin:valid.at(-1)[0],n:valid.length,vintage,canonico:true,armonizacion:{original:legacyManifest.id,masivo:manifest.id,politica:controles?"historia-v1":"piloto-v1",clave:k,escala_masivo_a_canonico:a.escala,unidad_masiva:m.unidad,extension:r.extension,nota:policies[k].nota||null}},observaciones:z.observations,procedencia:provenance};
  r.estado="piloto_habilitado";r.escala_aplicada=a.escala;r.n_canonica=valid.length;r.nota_politica=policies[k].nota||null;
  r.dictamen=historia.diagnosticar(r,c,old,bulk,controles,true);
  canal.analizar(r,c,meta[k],old,bulk);
 }
 const counts={},diagnosticos={};for(const r of detail){counts[r.estado]=(counts[r.estado]||0)+1;if(r.diagnostico)diagnosticos[r.diagnostico]=(diagnosticos[r.diagnostico]||0)+1;}
 if(extensiones.autorizadas+extensiones.bloqueadas!==Object.keys(canonical).length)throw Error("Inventario de extensiones incompleto");
 const report={version:1,extensiones,vigencia_orientativa:vigencia,original:legacyManifest.id,huellas_originales:legacyHashes,masivo:manifest.id,universo_original:Object.keys(conf).length,universo_masivo:manifest.series,alias_registrados:Object.keys(aliases).length,conteos:counts,diagnosticos,detalle:detail,canonicas:canonical,nota:"La coincidencia numérica por sí sola no certifica equivalencia metodológica. Se aplican políticas explícitas, se conservan los valores y nulos originales y se excluyen los períodos parciales. La extensión posterior exige permiso, canal compatible, extremo contrastado y período cerrado al corte del perfil. La antigüedad es orientativa."};
 const candidates=detail.filter(r=>r.estado==="coincidencia_numerica"||r.estado==="diferencias").map(r=>({clave:r.clave,nombre:r.nombre,id:r.id,estado:r.estado,unidad_original:r.unidad_original,unidad_masiva:r.unidad_masiva,frecuencia_original:r.frecuencia_original,frecuencia_masiva:r.frecuencia_masiva,escala:r.escala,fuente:r.fuente,comunes:r.estadisticas.comunes,max_rel:r.estadisticas.max_rel,revision:r.revision,diferencias:r.estadisticas.diferencias,primera_diferencia:r.estadisticas.primera_diferencia,ultima_diferencia:r.estadisticas.ultima_diferencia,...r.evidencia})).sort((a,b)=>(a.estado==="diferencias")-(b.estado==="diferencias")||a.max_rel-b.max_rel||b.extra_anteriores-a.extra_anteriores||b.comunes-a.comunes);
 report.candidatos_revision=candidates;
 const resumen={unidos:0,separados:0,discrepancias:0,patrones:{},familias:{},controles:[]};
 for(const r of detail){
  const d=r.dictamen;if(!d)continue;
  const estado=d.decision==="unir"?"unidos":"separados";
  resumen[estado]++;
  const familia=resumen.familias[d.familia]??={unidos:0,separados:0,incorporadas:0};
  familia[estado]++;familia.incorporadas+=r.extension?.anteriores||0;
  if(d.patron){resumen.patrones[d.patron]=(resumen.patrones[d.patron]||0)+1;resumen.discrepancias+=r.estadisticas.diferencias}
  if(d.bloque===3)resumen.controles.push([r.clave,d.decision,r.extension?.anteriores||0,d.criterio,d.fallos??[]]);
 }
 report.dictamenes=resumen;
 report.historia_api=historias;
 const balance={verificadas:0,anteriores:0,faltantes:0,comunes:0,max_rel:0,suspendidas:[],contrastes:0};
 for(const p of detail){
  const d=p.dictamen,h=d?.historia_api;
  if(d?.relectura)balance.contrastes++;
  if(d?.historia_suspendida)balance.suspendidas.push([p.clave,d.historia_suspendida]);
  if(!h)continue;
  balance.verificadas++;balance.anteriores+=h.anteriores;balance.faltantes+=h.nulos;
  balance.comunes+=h.comunes;balance.max_rel=Math.max(balance.max_rel,h.max_rel);
 }
 report.balance_api=balance;
 log("BALANCE_HISTORIA_API",JSON.stringify(balance));
 log("BALANCE_EMPALMES",JSON.stringify(resumen));
 log("REVISION_COMPLETA_ARMONIZACION",JSON.stringify(candidates.map(r=>({clave:r.clave,id:r.id,nombre:r.nombre,titulo_masivo:r.titulo_masivo,descripcion_masiva:r.descripcion_masiva,distribucion_masiva:r.distribucion_masiva,unidad_original:r.unidad_original,unidad_masiva:r.unidad_masiva,frecuencia_original:r.frecuencia_original,frecuencia_masiva:r.frecuencia_masiva,escala:r.escala,fuente:r.fuente,comunes:r.comunes,max_rel:r.max_rel,extra_anteriores:r.extra_anteriores,extra_posteriores:r.extra_posteriores,calendario_valido:r.calendario_valido,estado:r.estado}))));
 log("CANDIDATOS_ARMONIZACION",JSON.stringify(candidates.filter(r=>r.estado==="coincidencia_numerica"&&r.extra_anteriores>0).sort((a,b)=>b.extra_anteriores-a.extra_anteriores).slice(0,30)));
 if(auditar){
  report.vigencia=auditar({report,site,motor,readJS,verified,catalog,quality,meta,legacy});
  report.equivalencias=require("./equivalencias.cjs").verificar({catalog,verified,report});
  log("COTEJO_CATALOGO",JSON.stringify(report.equivalencias.resumen));
  log("VIGENCIA_INTEGRADA",JSON.stringify(report.vigencia.resumen));
 }
 const bytes=Buffer.from(JSON.stringify(report));
 const sp=path.join(site,"estado_publico.js"),state=readJS(sp,"ECO_ESTADO");state.vigencia=report.vigencia?.resumen;state.armonizacion={version:1,sha256:sha(bytes),bytes:bytes.length,original:report.original,masivo:report.masivo,alias:report.alias_registrados,conteos:counts,pilotos:Object.keys(canonical).length};
 // preparar_sitio.py versionó la página antes de incorporar el nuevo informe.
 // Volver a fijar la versión evita que el navegador reutilice un estado anterior.
 const serialized="window.ECO_ESTADO = "+JSON.stringify(state)+";\n";
 const index=path.join(site,"index.html"),html=fs.readFileSync(index,"utf8");
 const tag=/(<script\b[^>]*\bsrc="estado_publico\.js)(?:\?v=[a-f0-9]+)?(")/g;
 if([...html.matchAll(tag)].length!==1)throw Error("Referencia de estado público ausente o ambigua");
 fs.writeFileSync(path.join(site,"armonizacion.json"),bytes);
 fs.writeFileSync(sp,serialized);
 fs.writeFileSync(index,html.replace(tag,"$1?v="+sha(serialized).slice(0,16)+"$2"));
 log("EXTENSIONES_ARMONIZACION",JSON.stringify(extensiones));
 log("ARMONIZACION",JSON.stringify({alias:report.alias_registrados,conteos:counts,diagnosticos,pilotos:Object.values(canonical).map(s=>({id:s.meta.id,n:s.meta.n,inicio:s.meta.inicio,fin:s.meta.fin}))}));
}
if(require.main===module){selfTest();console.log("Fixtures armonización OK");if(process.argv[2]!=="--test"){if(process.argv.length!==4)throw Error("Uso: node armonizar.cjs motor sitio");run(process.argv[2],process.argv[3],console.log,require("./auditar_vigencia.cjs").auditar)}}
module.exports={legacyRows,nativeRows,contrast,mergePilot,eligible,periodoParcialNativo,tailPolicy,run};
