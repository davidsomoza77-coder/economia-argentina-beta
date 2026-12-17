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
function legacyRows(s){
 if(!s||!["M","T"].includes(s.f)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(s.start)||!Array.isArray(s.v))throw Error("formato legacy");
 const [y,m]=s.start.split("-").map(Number), step=s.f==="T"?3:1, start=y*12+(s.f==="T"?Math.floor((m-1)/3)*3:m-1);
 return s.v.map((v,i)=>{const t=start+i*step,d=String(Math.floor(t/12)).padStart(4,"0")+"-"+String(t%12+1).padStart(2,"0")+"-01";if(v!==null&&!Number.isFinite(v))throw Error("valor legacy no finito");return [d,v]});
}

function nativeRows(rows,frequency,scale){
 if(!Array.isArray(rows)||!Number.isFinite(scale)||scale<=0)throw Error("escala o datos inválidos");
 let last="";return rows.map(([d,v])=>{if(!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(d)||d<=last||(frequency==="T"&&(Number(d.slice(5,7))-1)%3!==0))throw Error("calendario masivo incompatible");last=d;if(v!==null&&!Number.isFinite(v*scale))throw Error("valor masivo no finito");return [d,v===null?null:v*scale]});
}

function contrast(old,bulk){
 const a=new Map(old),b=new Map(bulk),oa=old.filter(x=>x[1]!==null),ob=bulk.filter(x=>x[1]!==null);
 let comunes=0,exactos=0,coinciden=0,max_abs=0,max_rel=0;const ejemplos=[];
 for(const [d,v] of a){const w=b.get(d);if(v==null||w==null)continue;const abs=Math.abs(v-w),rel=abs/Math.max(1,Math.abs(v),Math.abs(w));comunes++;if(abs===0)exactos++;if(rel<=1e-6)coinciden++;else if(ejemplos.length<5)ejemplos.push({fecha:d,original:v,masivo:w,abs,rel});max_abs=Math.max(max_abs,abs);max_rel=Math.max(max_rel,rel)}
 return {n_original:oa.length,n_masivo:ob.length,inicio_original:oa[0]?.[0]??null,fin_original:oa.at(-1)?.[0]??null,inicio_masivo:ob[0]?.[0]??null,fin_masivo:ob.at(-1)?.[0]??null,comunes,exactos,coinciden,max_abs:comunes?max_abs:null,max_rel:comunes?max_rel:null,ejemplos};
}

function mergePilot(old,bulk,partial,allowTail){
 const valid=old.filter(x=>x[1]!==null);if(!valid.length)throw Error("original vacío");
 const first=valid[0][0],last=valid.at(-1)[0],p=partial?partial.slice(0,7)+"-01":null, out=new Map();
 for(const [d,v] of bulk){if((d<first||(allowTail&&d>last))&&(!p||d!==p))out.set(d,[v,"masivo"])}
 // No rellenar huecos internos ni sustituir observaciones originales, incluidos nulos.
 for(const [d,v] of old){if(d>=first&&d<=last)out.set(d,[v,"original"])}
 const dates=[...out.keys()].sort(), observations=dates.map(d=>[d,out.get(d)[0]]);
 return {observations,provenance:dates.map(d=>[d,out.get(d)[1]])};
}

function eligible(p,c,m,alias,stats){
 return !!p&&c.f===(p.frecuencia||"M")&&m.frecuencia===({M:"R/P1M",T:"R/P3M"})[c.f]&&m.calidad?.calendario_valido===true&&p.id===m.id&&p.titulo===m.titulo&&p.unidad===m.unidad&&p.original===c.unidad&&p.fuente===m.fuente&&(!p.descripcion||p.descripcion===m.descripcion)&&(!p.distribucion||p.distribucion===m.distribucion_titulo)&&alias.escala===(p.escala??1)&&Number.isFinite(alias.escala)&&alias.escala>0&&c.fuentes?.some(x=>x.fuente==="datosgob"&&x.id===m.id&&(x.escala??1)===alias.escala)&&stats.comunes>=p.min&&stats.max_rel!==null&&stats.max_rel<=p.rel;
}

function selfTest(){
 const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("fixture: "+JSON.stringify(a)+" != "+JSON.stringify(b))};
 eq(legacyRows({f:"T",start:"2024-06",v:[1,null,3]}),[["2024-04-01",1],["2024-07-01",null],["2024-10-01",3]]);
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
function readJS(p,name){const context={window:{}};vm.runInNewContext(fs.readFileSync(p,"utf8"),context,{timeout:3000});const x=context.window[name];if(!x||typeof x!=="object")throw Error("Variable faltante "+name);return JSON.parse(JSON.stringify(x));}
function run(motor,site){
 const root=path.join(motor,"series-masivas"),manifest=read(path.join(root,"manifiesto.json"));
 const verified=f=>{const b=fs.readFileSync(path.join(root,f)),m=manifest.archivos[f];if(!m||m.bytes!==b.length||m.sha256!==sha(b))throw Error("Huella masiva inválida "+f);return JSON.parse(b)};
 const legacyManifest=readJS(path.join(motor,"manifiesto_datos.js"),"ECO_MANIF");
 const legacyHashes={};for(const name of ["data.js","datos_meta.js","catalogo_series.json"]){const hash=sha(fs.readFileSync(path.join(motor,name)));legacyHashes[name]=hash;if(name==="data.js"||legacyManifest.archivos[name]){if(legacyManifest.archivos[name]!==hash)throw Error("Huella legacy inválida "+name)}if(name!=="catalogo_series.json"&&sha(fs.readFileSync(path.join(site,name)))!==hash)throw Error("Candidato legacy distinto "+name)}
 const conf=read(path.join(motor,"catalogo_series.json")).series,legacy=readJS(path.join(motor,"data.js"),"ECO_DATA"),meta=readJS(path.join(motor,"datos_meta.js"),"ECO_META").series;
 const aliases=verified("alias.json"),cat=new Map(verified("catalogo.json").map(x=>[x.id,x])),blocks=new Map(),detail=[],canonical={};
 for(const [k,c] of Object.entries(conf)){
  const a=aliases[k],r={clave:k,nombre:c.nombre,unidad_original:c.unidad,frecuencia_original:c.f,estado:"sin_alias"};
  detail.push(r);if(!a)continue;r.id=a.id;r.escala=a.escala;const m=cat.get(a.id);
  if(!m)throw Error("Alias huérfano "+k);
  r.unidad_masiva=m.unidad;r.frecuencia_masiva=m.frecuencia;r.fuente=m.fuente;
  if(!legacy[k]){r.estado="sin_datos_originales";continue}
  if(!c.fuentes?.some(x=>x.fuente==="datosgob"&&x.id===a.id&&(x.escala??1)===a.escala)){r.estado="alias_no_confirmado";continue}
  if(({M:"R/P1M",T:"R/P3M"})[c.f]!==m.frecuencia||legacy[k].f!==c.f){r.estado="frecuencia_incompatible";continue}
  if(!/^[a-f0-9]{2}$/.test(m.bloque))throw Error("Bloque inválido");
  if(!blocks.has(m.bloque))blocks.set(m.bloque,verified("bloques/"+m.bloque+".json"));
  const rows=blocks.get(m.bloque)[a.id];if(!Array.isArray(rows)||rows.filter(x=>x[1]!==null).length!==m.n)throw Error("Serie incompleta "+a.id);
  let old,bulk;try{old=legacyRows(legacy[k]);bulk=nativeRows(rows,c.f,a.escala)}catch(e){r.estado="estructura_incompatible";r.motivo=e.message;continue}
  const partial=meta[k]?.parcial?.periodo||legacy[k].pp||null;
  if(partial)old=old.filter(([d])=>d.slice(0,7)!==partial.slice(0,7));
  const oldValid=old.filter(x=>x[1]!==null),first=oldValid[0]?.[0],last=oldValid.at(-1)?.[0],p=partial?partial.slice(0,7)+"-01":null;
  const extraBefore=bulk.filter(([d,v])=>v!==null&&first&&d<first&&d!==p).length,extraAfter=bulk.filter(([d,v])=>v!==null&&last&&d>last&&d!==p).length;
  r.evidencia={titulo_masivo:m.titulo,descripcion_masiva:m.descripcion,distribucion_masiva:m.distribucion_titulo,calendario_valido:m.calidad?.calendario_valido===true,fuentes_originales:c.fuentes,extra_anteriores:extraBefore,extra_posteriores:extraAfter,periodo_parcial:partial};
  r.estadisticas=contrast(old,bulk);r.estado=!r.estadisticas.comunes?"sin_solapamiento":r.estadisticas.max_rel<=1e-6?"coincidencia_numerica":"diferencias";
  if(r.estado==="diferencias"){const e=r.estadisticas;r.diagnostico=e.max_rel<=0.001?"diferencia_max_hasta_0_1_pct":e.max_rel<=0.01?"diferencia_max_hasta_1_pct":e.max_rel<=0.1?"diferencia_max_hasta_10_pct":"diferencia_max_mayor_10_pct";r.nota_diagnostico="Magnitud normalizada, no causa ni evidencia de revisión estadística.";}
  if(!eligible(policies[k],c,m,a,r.estadisticas))continue;
  if(canonical[a.id])throw Error("Dos políticas para mismo ID");
  const z=mergePilot(old,bulk,partial,policies[k].allowTail);
  const provenance=z.provenance.map(([d,origin])=>{if(origin==="masivo")return [d,"datosgob:"+a.id];const month=c.f==="T"?d.slice(0,5)+String(Number(d.slice(5,7))+2).padStart(2,"0"):d.slice(0,7),src=(meta[k]?.origen||[]).find(x=>month>=x.desde&&month<=x.hasta);return [d,src?.fuente||"original:"+k]});
  const valid=z.observations.filter(x=>x[1]!==null),vintage=sha(JSON.stringify([legacyManifest.id,legacyHashes,manifest.id,k,policies[k],z.observations,provenance]));
  canonical[a.id]={meta:{id:a.id,clave_original:k,titulo:c.nombre,unidad:c.unidad,frecuencia:m.frecuencia,inicio:valid[0][0],fin:valid.at(-1)[0],n:valid.length,vintage,canonico:true,armonizacion:{original:legacyManifest.id,masivo:manifest.id,politica:"piloto-v1",clave:k,escala_masivo_a_canonico:a.escala,unidad_masiva:m.unidad,nota:policies[k].nota||null}},observaciones:z.observations,procedencia:provenance};
  r.estado="piloto_habilitado";r.escala_aplicada=a.escala;r.n_canonica=valid.length;r.nota_politica=policies[k].nota||null;
 }
 const counts={},diagnosticos={};for(const r of detail){counts[r.estado]=(counts[r.estado]||0)+1;if(r.diagnostico)diagnosticos[r.diagnostico]=(diagnosticos[r.diagnostico]||0)+1;}
 const report={version:1,original:legacyManifest.id,huellas_originales:legacyHashes,masivo:manifest.id,universo_original:Object.keys(conf).length,universo_masivo:manifest.series,alias_registrados:Object.keys(aliases).length,conteos:counts,diagnosticos,detalle:detail,canonicas:canonical,nota:"Coincidencia numérica no certifica equivalencia metodológica. Sólo políticas piloto explícitas; originales preservados, no se rellenan huecos internos ni períodos parciales."};
 const candidates=detail.filter(r=>r.estado==="coincidencia_numerica"||r.estado==="diferencias").map(r=>({clave:r.clave,nombre:r.nombre,id:r.id,estado:r.estado,unidad_original:r.unidad_original,unidad_masiva:r.unidad_masiva,frecuencia_original:r.frecuencia_original,frecuencia_masiva:r.frecuencia_masiva,escala:r.escala,fuente:r.fuente,comunes:r.estadisticas.comunes,max_rel:r.estadisticas.max_rel,...r.evidencia})).sort((a,b)=>(a.estado==="diferencias")-(b.estado==="diferencias")||a.max_rel-b.max_rel||b.extra_anteriores-a.extra_anteriores||b.comunes-a.comunes);
 report.candidatos_revision=candidates;
 console.log("REVISION_COMPLETA_ARMONIZACION",JSON.stringify(candidates.map(r=>({clave:r.clave,id:r.id,nombre:r.nombre,titulo_masivo:r.titulo_masivo,descripcion_masiva:r.descripcion_masiva,distribucion_masiva:r.distribucion_masiva,unidad_original:r.unidad_original,unidad_masiva:r.unidad_masiva,frecuencia_original:r.frecuencia_original,frecuencia_masiva:r.frecuencia_masiva,escala:r.escala,fuente:r.fuente,comunes:r.comunes,max_rel:r.max_rel,extra_anteriores:r.extra_anteriores,extra_posteriores:r.extra_posteriores,calendario_valido:r.calendario_valido,estado:r.estado}))));
 console.log("CANDIDATOS_ARMONIZACION",JSON.stringify(candidates.filter(r=>r.estado==="coincidencia_numerica"&&r.extra_anteriores>0).sort((a,b)=>b.extra_anteriores-a.extra_anteriores).slice(0,30)));
 const bytes=Buffer.from(JSON.stringify(report));fs.writeFileSync(path.join(site,"armonizacion.json"),bytes);
 const sp=path.join(site,"estado_publico.js"),state=readJS(sp,"ECO_ESTADO");state.armonizacion={version:1,sha256:sha(bytes),bytes:bytes.length,original:report.original,masivo:report.masivo,alias:report.alias_registrados,conteos:counts,pilotos:Object.keys(canonical).length};
 fs.writeFileSync(sp,"window.ECO_ESTADO = "+JSON.stringify(state)+";\n");
 console.log("ARMONIZACION",JSON.stringify({alias:report.alias_registrados,conteos:counts,diagnosticos,pilotos:Object.values(canonical).map(s=>({id:s.meta.id,n:s.meta.n,inicio:s.meta.inicio,fin:s.meta.fin}))}));
}
if(require.main===module){selfTest();console.log("Fixtures armonización OK");if(process.argv[2]!=="--test"){if(process.argv.length!==4)throw Error("Uso: node armonizar.cjs motor sitio");run(process.argv[2],process.argv[3])}}
module.exports={legacyRows,nativeRows,contrast,mergePilot,eligible,run};
