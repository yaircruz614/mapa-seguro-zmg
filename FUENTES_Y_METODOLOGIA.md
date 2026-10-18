# Fuentes y metodología - Mapa Seguro ZMG

## Propósito

Este documento define cómo se incorporará información de seguridad al mapa. Su objetivo es evitar datos inventados, fuentes no verificadas y visualizaciones que puedan interpretarse como evidencia exacta de un delito.

## Fuentes permitidas

Se priorizan fuentes públicas, institucionales y documentadas:

- Gobierno del Estado de Jalisco.
- Fiscalía del Estado de Jalisco.
- Secretaría de Seguridad de Jalisco.
- Sistema Nacional de Seguridad Pública (SESNSP).
- INEGI.
- IIEG Jalisco.
- Gobiernos municipales de Guadalajara, Zapopan, Tlaquepaque, Tonalá y Tlajomulco.
- C5, solo cuando publique datos abiertos verificables.
- SITEUR y organismos oficiales de transporte para infraestructura relacionada.
- Directorios institucionales de salud y atención a emergencias.
- OpenStreetMap como fuente cartográfica colaborativa y de validación, respetando su licencia ODbL.

## Fuentes no permitidas como fuente principal

- Redes sociales.
- Blogs sin metodología.
- Sitios anónimos.
- Capturas sin URL o fecha.
- Datos privados o filtrados.
- Coordenadas exactas de víctimas o incidentes sensibles.
- Información sin cobertura geográfica o temporal comprobable.

Una fuente puede servir como pista de investigación, pero no debe alimentar el mapa hasta ser validada.

## Registro obligatorio por fuente

Cada dataset incorporado debe registrar:

| Campo | Descripción |
|---|---|
| `source_name` | Nombre de la institución o conjunto de datos |
| `source_url` | URL exacta del recurso consultado |
| `accessed_at` | Fecha de consulta |
| `published_at` | Fecha de publicación, si existe |
| `coverage_period` | Periodo que cubren los datos |
| `format` | CSV, JSON, GeoJSON, XLSX u otro |
| `license` | Licencia o condiciones de uso |
| `geographic_coverage` | Municipios o zonas cubiertas |
| `transformation` | Limpieza, agregación y conversiones aplicadas |
| `confidence` | Alta, media o baja, con justificación |
| `limitations` | Sesgos, faltantes y restricciones conocidas |

## Flujo de incorporación

1. Localizar el recurso en el sitio oficial.
2. Registrar URL, institución, fecha y periodo cubierto.
3. Descargar una copia de trabajo sin subir secretos al repositorio.
4. Validar el formato y el sistema de coordenadas.
5. Eliminar duplicados y registros incompletos.
6. Normalizar categorías y nombres de municipios.
7. Agregar espacialmente los datos para proteger la privacidad.
8. Comparar contra una segunda fuente cuando sea posible.
9. Registrar la transformación aplicada.
10. Generar una versión reproducible del dataset.
11. Validar visualmente el resultado en el mapa.
12. Actualizar `DATASET_METADATA.md` y `HISTORIAL_ACTUALIZACIONES.md`.

## Privacidad y seguridad

El mapa no debe mostrar la ubicación exacta de personas, víctimas o incidentes sensibles. Los datos deben agregarse a una zona, celda o radio de privacidad antes de mostrarse.

La visualización representa concentración agregada de reportes o disponibilidad de servicios. No debe afirmar que una persona o colonia es peligrosa por sí misma.

## Manchas dinámicas

La sustitución de los polígonos rectangulares actuales se realizará después de validar los datos. La primera opción recomendada es generar polígonos GeoJSON agregados o celdas hexagonales recortadas a la Zona Metropolitana de Guadalajara.

Cada área visual debe incluir, cuando sea posible:

- Nivel de riesgo.
- Fecha de actualización.
- Fuente utilizada.
- Periodo de los datos.
- Nivel de confianza.

Los colores deben conservar una interpretación estable:

- Verde: menor concentración relativa o mayor disponibilidad de apoyo.
- Amarillo: concentración intermedia o información insuficiente.
- Rojo: mayor concentración relativa según el indicador documentado.

Los colores no deben presentarse como una clasificación absoluta de seguridad sin metodología.

## Estado actual

- Los datos actuales del proyecto son un snapshot de prototipo.
- Las zonas actuales son polígonos simplificados.
- No existe todavía un proceso automático de actualización desde fuentes oficiales.
- Las fuentes institucionales de este documento son candidatos permitidos, no evidencia de que ya se hayan descargado o integrado.
- Las manchas dinámicas están planificadas, pero todavía no forman parte del dataset activo.

## Criterios para aceptar una actualización

Una actualización no debe publicarse si:

- No tiene fuente y fecha de consulta.
- Mezcla periodos incompatibles sin documentarlo.
- Usa coordenadas privadas o demasiado precisas.
- No se puede reproducir el proceso de limpieza.
- Cambia significativamente la cobertura sin advertirlo.
- Sustituye datos válidos cuando la fuente está incompleta.

## Variables sensibles

Las claves API, tokens, credenciales y archivos `.env.local` deben permanecer fuera del repositorio. Solo se documentan sus nombres y propósito, nunca sus valores.
