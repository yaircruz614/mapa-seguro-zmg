# Historial de actualizaciones — Mapa Seguro ZMG

Este historial reúne hitos documentados y cambios visibles en el historial Git local. No es un registro de despliegues ni implica que cada función haya sido validada en producción. La revisión del repositorio encontró commits de código hasta el **9 de noviembre de 2026**.

## 2026-11-25 — Actualización de documentación

### Cambios

- Se contrastaron documentos con las rutas, componentes, datos y migraciones presentes.
- Se corrigieron los totales del dataset a 314 POI, 56 zonas y 12 planteles UNE.
- Se aclaró que los enlaces de fuentes catalogadas no prueban descarga o integración de datasets.
- Se actualizó el estado de las manchas: son polígonos deterministas derivados de geometrías e índices estáticos, no interpolación estadística.
- Se documentaron los roles y flujos recientes de perfil y compartición de ubicación, además de las limitaciones de OSRM.
- Se alinearon el análisis, la metodología, el README y esta cronología con el código disponible.

### Archivos documentales afectados

- `ANALISIS_PROYECTO.md`
- `DATASET_METADATA.md`
- `DOCUMENTACION_TECNICA.md`
- `FUENTES_Y_METODOLOGIA.md`
- `HISTORIAL_ACTUALIZACIONES.md`
- `README.md`

### Validación

- Contraste manual con los archivos del repositorio y commits locales.
- No se ejecutaron pruebas de software para una actualización exclusivamente documental.

## 2026-11-09 — Datos provisionales y manchas de riesgo

El historial Git local registra en esta fecha una serie de cambios para incorporar el catálogo de fuentes, aclarar el estado provisional de los datos, reemplazar visualmente los rectángulos por una superficie de riesgo y fijar las manchas a la geometría del territorio.

### Estado observado en código

- `src/data/security-sources.ts` contiene nueve enlaces de referencia y estados `available`/`pending`.
- `src/components/filters/SecurityDataStatus.tsx` informa que los datos son provisionales y expone esas referencias.
- `src/components/map/RiskHeatmapLayer.tsx` dibuja manchas y halos desde las geometrías y niveles de las zonas.
- `src/data/zone-risk-scores.ts` asigna valores `R` estáticos; no hay una interpolación espacial de eventos observados.

## 2026-11-08 — Perfiles de seguridad y compartición de ubicación

Los commits locales registran la ampliación de perfiles para estudiantes, el soporte de perfil asistido y la habilitación/endurecimiento de compartición de ubicación en tiempo real.

### Elementos presentes en el repositorio

- Perfiles de estudiante y asistido, con campos de seguridad/apoyo y flujos de responsable.
- Relaciones de responsables, contactos de emergencia y destinos autorizados.
- Tabla/políticas y funciones de Supabase para consentimiento, publicación y revocación de ubicación.
- Suscripción Realtime a cambios de compartición y controles para activar o pausar el envío desde el navegador.

La presencia de migraciones y pantallas no sustituye pruebas de autorización, consentimiento, retención y revocación en Supabase.

## 2026-10-17 a 2026-10-19 — Roles, responsables y flujos de cuenta

Los commits locales registran integración del historial previo del repositorio y una secuencia de trabajo para registro/confirmación de correo, selección de rol, perfiles de responsable y administración de dependientes.

### Cambios observables en código y migraciones

- Roles `TUTOR`, `STUDENT` y `PARENT`, con creación de perfiles y políticas RLS.
- Incorporación del rol administrativo y del rol `ASSISTED`.
- Rutas diferenciadas para administración, tutoría, estudiante, responsable y perfil asistido.
- Relaciones entre responsable y dependiente, contactos de emergencia, destinos autorizados y mapa de supervisión.

## 2026-09-23 — Panel administrativo y documentación del prototipo

El historial previo documenta protección server-side de acciones administrativas, estados de aprobación/rechazo de tutores, suspensión/reactivación y eliminación de usuarios, además de mensajes de estado y protecciones de la cuenta administradora.

También se documentaron las limitaciones de datos y el uso de fuentes candidatas. Las validaciones anotadas en ese registro son históricas y no fueron repetidas como parte de esta actualización.

## 2026-09-21 — Esquema inicial de perfiles y RBAC

Las migraciones presentes comienzan con la definición de roles y perfiles de tutor, estudiante y padre/responsable, junto con triggers y políticas RLS. El esquema evolucionó posteriormente mediante las migraciones administrativas, de perfil responsable, de ubicación compartida y de seguridad asistida.

## Próximos cambios que deben registrarse

Para cada actualización futura, incluir fecha, alcance, archivos/migraciones afectados, fuente de datos si aplica, decisiones y limitaciones, validación realmente ejecutada y estado de despliegue (si se conoce). No registrar como completado un trabajo planificado.
