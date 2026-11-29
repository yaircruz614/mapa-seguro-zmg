# Análisis del proyecto: Mapa Seguro ZMG

**Revisión documental:** 25 de noviembre de 2026 · **Base del análisis:** código y migraciones presentes en el repositorio, más el historial Git local disponible (últimos cambios de código registrados el 9 de noviembre de 2026).

## 1. Resumen ejecutivo

Mapa Seguro ZMG es un prototipo web para explorar puntos de interés y zonas de referencia de seguridad de la Zona Metropolitana de Guadalajara (ZMG). Incluye mapa interactivo, búsqueda y filtros, geolocalización del navegador, estimaciones de viaje, autenticación con Supabase, perfiles por rol y flujos de supervisión familiar y de ubicación compartida con consentimiento.

El sistema demuestra integración funcional de frontend, cartografía y servicios de backend, pero no debe tratarse como un producto de seguridad pública listo para producción. Los datos geográficos son estáticos y provisionales; las fuentes enlazadas no equivalen a datasets descargados o validados. Las zonas visualizadas se derivan de índices de prototipo, no de un cálculo estadístico de incidencia delictiva.

## 2. Alcance funcional observado

- Mapa cliente con Leaflet/React-Leaflet, búsqueda y filtros por categoría de POI y nivel de zona.
- Geolocalización del navegador y rutas mediante OSRM público.
- Estimaciones de distancia/tiempo con Haversine cuando falla la consulta de matriz de OSRM; la geometría de una ruta dibujada sí depende de OSRM y puede fallar sin dicho servicio.
- Inicio de sesión, registro, callback de confirmación y modo invitado.
- Roles `ADMIN`, `TUTOR`, `STUDENT`, `PARENT` y `ASSISTED`, con pantallas y controles específicos.
- Panel administrativo para gestionar cuentas y revisar el estado de tutores.
- Perfiles de estudiante/asistido, relaciones con responsables, destinos autorizados y compartición de ubicación con consentimiento y cambios en tiempo real de los registros.
- Superficie visual tipo mapa de calor generada desde geometrías de zona e índices estáticos.

## 3. Inventario de datos y su interpretación

Los archivos de datos del repositorio contienen actualmente:

| Conjunto | Registros | Ubicación |
|---|---:|---|
| Puntos de interés | 314 en 11 categorías | `src/data/poi.ts` |
| Zonas | 56 (14 `safe`, 34 `caution`, 8 `critical`) | `src/data/zones.geojson.ts` |
| Planteles UNE | 12 | `src/data/une.ts` |
| Fuentes catalogadas en la interfaz | 9 enlaces (7 marcados `available`, 2 `pending`) | `src/data/security-sources.ts` |

En el registro de fuentes, `available` significa que hay una referencia identificada; no acredita que el dataset se haya descargado, transformado o incorporado. Los 56 índices `R` son valores de prototipo. Las manchas se generan determinísticamente a partir del nombre y los límites de cada zona para visualización; no son interpolación espacial ni medición observada.

## 4. Madurez y preparación para producción

**Evaluación orientativa:** prototipo integrado, cercano a una demostración funcional (aproximadamente TRL 5–6, sujeto a validación). La etiqueta TRL no es una certificación ni se respalda aquí con pruebas de campo. La revisión del repositorio confirma módulos integrados, pero no acredita despliegue productivo, disponibilidad, calidad de datos ni aceptación por usuarios.

| Área | Estado observado | Pendiente principal |
|---|---|---|
| Mapa y filtros | Implementados sobre datos locales | Pruebas de usabilidad, accesibilidad y rendimiento en dispositivos reales |
| Rutas | OSRM y estimaciones locales de viaje | Proveedor/operación confiable; la geometría de ruta no tiene fallback local |
| Autenticación y roles | Integración Supabase y middleware | Validar configuración, migraciones y flujos en un entorno de prueba |
| Supervisión y ubicación compartida | Esquema, políticas y funciones SQL presentes | Pruebas de consentimiento, revocación, expiración y permisos de extremo a extremo |
| Datos de seguridad | Snapshot estático, con índices estimados | Recopilación verificable, actualización reproducible y evaluación de sesgos |
| Calidad de software | Scripts de lint, typecheck y build configurados | No se encontró un runner ni suite automatizada de pruebas en el inventario revisado |

## 5. Riesgos y limitaciones

1. **Riesgo de interpretación:** la representación por colores puede confundirse con un indicador oficial o predictivo. Debe acompañarse de su periodo, fuente, metodología y limitaciones.
2. **Proveniencia incompleta:** hay comentarios de fuente en el dataset, pero no un registro por punto con URL, fecha, precisión y licencia.
3. **Cobertura desigual:** la cantidad de registros y la cobertura municipal no implican exhaustividad, vigencia o equivalencia entre categorías.
4. **Ruteo de terceros:** OSRM es un servicio público externo; su disponibilidad, latencia y condiciones no están controladas por la aplicación.
5. **Ubicación personal:** las coordenadas compartidas son información sensible. Deben mantenerse consentimiento explícito, acceso limitado, retención mínima y revocación funcional.
6. **Dependencia de configuración externa:** autenticación, acciones administrativas y políticas de acceso dependen de Supabase y de aplicar las migraciones compatibles.
7. **Validación pendiente:** este documento no afirma que las pruebas manuales, despliegues o comandos de CI hayan sido ejecutados durante esta revisión.

## 6. Prioridades recomendadas

1. Sustituir o etiquetar claramente los valores de prototipo; documentar cada fuente, cobertura, fecha, licencia y transformación antes de publicar indicadores.
2. Definir pruebas automatizadas para roles/RLS, consentimiento y revocación de ubicación, además de pruebas de rutas y fallback.
3. Probar los flujos con usuarios y dispositivos reales, incluyendo móviles y conectividad limitada.
4. Revisar privacidad, retención y respuesta ante incidentes para datos de ubicación antes de cualquier piloto.
5. Establecer mantenimiento del proyecto: migraciones ordenadas, validación de build/typecheck/lint y registro de cambios verificables.

## 7. Fuentes para este análisis

La descripción se basa en los archivos actuales del repositorio, incluidos `src/app/`, `src/components/`, `src/contexts/`, `src/lib/`, `src/data/` y `supabase/migrations/`. La evolución descrita en el historial se contrastó con los commits locales disponibles; los commits posteriores al 9 de noviembre de 2026 no estaban presentes en el historial consultado.
