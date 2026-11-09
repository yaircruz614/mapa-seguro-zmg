export interface SecurityDataSource {
  name: string;
  organization: string;
  url: string;
  coverage: string;
  purpose: string;
  status: "available" | "pending";
}

export const SECURITY_DATA_VERSION = "Prototipo 0.3 · 9 nov 2026";

export const SECURITY_DATA_SOURCES: SecurityDataSource[] = [
  {
    name: "Incidencia delictiva",
    organization: "SESNSP",
    url: "https://www.gob.mx/sesnsp/acciones-y-programas/datos-abiertos-de-incidencia-delictiva",
    coverage: "México; datos oficiales agregados",
    purpose: "Delitos del fuero común y diccionarios de datos",
    status: "available",
  },
  {
    name: "Incidencia regional",
    organization: "IIEG Jalisco / Fiscalía del Estado",
    url: "https://iieg.gob.mx/ns/?page_id=31143",
    coverage: "Jalisco y municipios; históricos descargables",
    purpose: "Carpetas de investigación por delito y periodo",
    status: "available",
  },
  {
    name: "Territorio e infraestructura",
    organization: "IMEPLAN · ZOOM Metropolitano",
    url: "https://geoserver2.imeplan.mx/",
    coverage: "Área Metropolitana de Guadalajara",
    purpose: "Capas geográficas, servicios, movilidad y riesgos urbanos",
    status: "available",
  },
  {
    name: "Marco Geoestadístico y AGEB",
    organization: "INEGI",
    url: "https://www.inegi.org.mx/temas/mg/",
    coverage: "México; unidades geoestadísticas oficiales",
    purpose: "Límites y unidades para agregación espacial",
    status: "pending",
  },
  {
    name: "Actividad urbana",
    organization: "INEGI · DENUE",
    url: "https://www.inegi.org.mx/app/mapa/denue/default.aspx",
    coverage: "México; establecimientos georreferenciados",
    purpose: "Contexto de actividad comercial y servicios",
    status: "available",
  },
  {
    name: "Percepción de seguridad",
    organization: "INEGI / IIEG · ENSU",
    url: "https://iieg.gob.mx/ns/wp-content/uploads/2025/10/ficha_ENSU_encuesta_nacional_seguridad_resultados_jalisco_sep2025.html",
    coverage: "Áreas urbanas encuestadas",
    purpose: "Percepción ciudadana; no sustituye incidencia delictiva",
    status: "available",
  },
  {
    name: "Movilidad metropolitana",
    organization: "SITEUR",
    url: "https://siteur.gob.mx/index.php/sistemas-de-transporte/mi-macro",
    coverage: "Corredores y estaciones del AMG",
    purpose: "Contexto de movilidad y concentración de actividad",
    status: "available",
  },
  {
    name: "Alumbrado público",
    organization: "Gobierno de Guadalajara",
    url: "https://tramitesdigitales.guadalajara.gob.mx/detalle/Reportes-Ciudadanos-de-Alumbrado-P%C3%BAblico/273/informacion",
    coverage: "Trámite y reportes de Guadalajara",
    purpose: "Validar fallas y mantenimiento; falta dataset metropolitano homogéneo",
    status: "pending",
  },
  {
    name: "Transporte público",
    organization: "SITEUR / Gobierno de Jalisco",
    url: "https://siteur.gob.mx/",
    coverage: "Área Metropolitana de Guadalajara",
    purpose: "Estaciones, corredores y conectividad",
    status: "available",
  },
];
