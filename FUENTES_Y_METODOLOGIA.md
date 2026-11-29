# Fuentes y metodología — Mapa Seguro ZMG

**Revisión:** 25 de noviembre de 2026
**Principio:** distinguir con claridad los datos que la aplicación muestra de las fuentes que solo se han identificado para una posible integración.

## 1. Estado actual de las fuentes

La aplicación presenta un catálogo de nueve referencias en `src/data/security-sources.ts`. El estado `available` del código indica que se registró un enlace utilizable como referencia; no significa que el recurso se haya descargado, validado o incorporado al mapa.

| Fuente catalogada | Uso previsto | Estado en el catálogo | Alcance / advertencia |
|---|---|---|---|
| SESNSP — incidencia delictiva | Estadística de delitos del fuero común | `available` | Datos agregados; la URL es la página de datos abiertos |
| IIEG Jalisco / Fiscalía | Series municipales por delito y periodo | `available` | Revisar metodología, fecha y unidad territorial de cada archivo |
| IMEPLAN — ZOOM Metropolitano | Capas territoriales y contexto metropolitano | `available` | Verificar metadatos y licencia de cada capa |
| INEGI — Marco Geoestadístico / AGEB | Unidades y límites para agregación | `pending` | No asumir incorporación por estar listado |
| INEGI — DENUE | Contexto de establecimientos y servicios | `available` | No es una fuente de criminalidad |
| INEGI / IIEG — ENSU | Percepción de seguridad | `available` | Percepción no equivale a incidencia registrada |
| SITEUR — Mi Macro | Contexto de movilidad y estaciones | `available` | Confirmar licencia y vigencia espacial |
| Gobierno de Guadalajara — alumbrado | Referencia para reportes de alumbrado | `pending` | No hay dataset metropolitano homogéneo identificado |
| SITEUR — transporte público | Estaciones, corredores y conectividad | `available` | Evitar contar dos veces referencias relacionadas |

Las URLs exactas, organización, cobertura y propósito declarados en la aplicación se mantienen en `src/data/security-sources.ts`. Son referencias de investigación, no una bibliografía de conjuntos de datos ya integrados.

## 2. Proveniencia del dataset activo

Los POI se mantienen estáticamente en `src/data/poi.ts`, las zonas en `src/data/zones.geojson.ts`, los planteles en `src/data/une.ts` y los valores `R` en `src/data/zone-risk-scores.ts`. El código de POI menciona INEGI, OpenStreetMap y directorios municipales/sanitarios como referencias generales, pero no conserva una ficha de proveniencia individual por registro.

Inventario de código comprobado:

- 314 POI, 11 categorías.
- 56 zonas: 14 `safe`, 34 `caution` y 8 `critical`.
- 12 planteles UNE.
- 56 puntuaciones/entradas `R` de prototipo para representar las zonas.

Las fuentes oficiales no se descargan automáticamente. No se encontró un pipeline de adquisición, limpieza y publicación de datos ni un dataset de incidentes georreferenciados integrado. Por ello, no se debe atribuir a los POI o a las manchas una actualización en tiempo real.

## 3. Metodología actualmente implementada

1. Los POI, las zonas y sus niveles se cargan desde módulos estáticos de TypeScript.
2. Los filtros y la búsqueda operan sobre esos datos locales.
3. La capa de manchas obtiene la geometría y el nivel de cada zona, consulta su valor `R` en `zone-risk-scores.ts` y crea polígonos deterministas de 32 vértices.
4. El nombre de la zona sirve como semilla para la forma visual; la intensidad del relleno depende del valor `R`.
5. La forma resultante es una representación visual de prototipo anclada a la zona. No es interpolación, densidad de delitos, medición de iluminación ni inferencia estadística.
6. El documento de dataset contiene una fórmula conceptual de riesgo, pero el código revisado asigna puntuaciones estáticas y no implementa esa fórmula a partir de variables observadas.

La interfaz muestra el aviso **“Datos provisionales”** y permite consultar el catálogo de fuentes. Esta advertencia debe conservarse mientras los indicadores no se sustituyan por datos reproducibles y validados.

## 4. Metodología propuesta para incorporar datos

Antes de integrar un conjunto:

1. Obtener la URL específica del archivo o API desde la institución responsable; no citar únicamente la página principal.
2. Registrar fecha de acceso y publicación, periodo, formato, licencia, versión, cobertura geográfica y unidad de análisis.
3. Guardar una copia reproducible o identificar su checksum/versionado, sin incluir secretos ni datos personales.
4. Validar esquema, duplicados, valores faltantes, coordenadas y sistema de referencia (convertir explícitamente a WGS84/EPSG:4326 cuando aplique).
5. Normalizar categorías y nombres de municipios; conservar las reglas de transformación y los registros descartados.
6. Alinear periodos y denominadores antes de comparar tasas. No mezclar conteos, tasas y percepción sin explicarlo.
7. Agregar espacialmente en unidades adecuadas y evaluar el riesgo de reidentificación antes de publicar.
8. Contrastar con una segunda fuente cuando sea factible, documentando discrepancias y sesgos.
9. Calcular indicadores con una metodología revisable, normalización, pesos y umbrales publicados. No usar pesos o umbrales sin justificación.
10. Validar resultados, cobertura y cambios; actualizar `DATASET_METADATA.md` y `HISTORIAL_ACTUALIZACIONES.md`.

## 5. Ficha obligatoria por recurso incorporado

| Campo | Contenido |
|---|---|
| Institución y nombre del recurso | Nombre verificable |
| URL directa y fecha de consulta | Enlace al recurso y fecha |
| Fecha de publicación / versión | Si la fuente la proporciona |
| Periodo y cobertura | Temporal, territorial y población/unidad |
| Formato y sistema de coordenadas | Incluye EPSG o ausencia de georreferencia |
| Licencia y restricciones | Términos de reutilización y atribución |
| Transformación | Limpieza, filtros, agregación y cálculo reproducibles |
| Calidad / confianza | Justificación y validaciones |
| Limitaciones | Faltantes, subregistro, sesgos y cambios metodológicos |

## 6. Privacidad, seguridad y comunicación

- No mostrar ubicación exacta de víctimas, incidentes sensibles ni personas.
- Tratar coordenadas de ubicación compartida como datos personales sensibles: requerir consentimiento comprensible, limitar quién consulta, facilitar pausa/revocación y definir retención.
- Evitar que una zona o comunidad se etiquete como intrínsecamente peligrosa.
- Diferenciar claramente incidencia registrada, percepción, oferta de servicios y estimaciones.
- Incluir fecha, periodo, fuente y advertencias en cada indicador publicado; no presentar el prototipo como asesoría de emergencia.
- Mantener credenciales y archivos locales de entorno fuera del repositorio. Documentar solo nombres y propósito de variables, nunca sus valores.

## 7. Reglas de publicación

No publicar una actualización si no se puede reproducir, si carece de fuente/fecha/licencia, si mezcla periodos incompatibles sin justificación, si expone ubicaciones identificables o si cambia la cobertura sin advertencia. Una fuente listada o enlazada no constituye por sí misma evidencia de datos actualizados.
