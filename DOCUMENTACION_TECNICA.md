# Documentación técnica — Mapa Seguro ZMG

> Estado documental: 25 de noviembre de 2026. Código disponible en el repositorio hasta el 9 de noviembre de 2026. Algunas referencias internas conservan el nombre `Edunex` por compatibilidad.

## 1. Propósito y alcance

Aplicación web para explorar puntos de interés y zonas de referencia de seguridad de la Zona Metropolitana de Guadalajara (ZMG). Incluye mapa interactivo, filtros, búsqueda, geolocalización, rutas, autenticación Supabase, perfiles por rol, administración y funciones de supervisión/compartición de ubicación.

Los datos de seguridad mostrados son provisionales y estáticos. La capa de manchas se deriva de las geometrías de zonas y de valores `R` de prototipo; no representa incidencia oficial, mediciones en tiempo real ni predicciones.

## 2. Stack y configuración

| Componente | Tecnología |
|---|---|
| Aplicación | Next.js 14, App Router, React 18, TypeScript 5 |
| Mapas | Leaflet 1.9, React-Leaflet 4 |
| Estilos e iconografía | Tailwind CSS 3, PostCSS, Lucide React |
| Autenticación / datos | Supabase JS, `@supabase/ssr` y Auth Helpers |
| Ruteo | OSRM público; Haversine para estimaciones de viaje de respaldo |

Scripts de `package.json`:

| Comando | Función |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compilación de Next.js |
| `npm run start` | Servir una compilación |
| `npm run lint` | Lint de Next.js |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Pruebas automatizadas con `node --test` |

### Variables de entorno

Para autenticación en cliente y middleware:

```env
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=tu-clave-anon-publica
```

Para las acciones administrativas que usan el cliente privilegiado, el servidor también necesita `SUPABASE_SERVICE_ROLE_KEY`. Esta clave no debe tener prefijo `NEXT_PUBLIC_`, no debe exponerse al navegador ni guardarse en el repositorio. Sin configuración de Supabase puede usarse el modo invitado; las funciones autenticadas requieren el backend configurado.

## 3. Arquitectura y flujo de ejecución

1. `src/app/layout.tsx` monta `AuthProvider` y `MapProvider`.
2. `src/app/page.tsx` muestra autenticación si no hay sesión con rol ni modo invitado; Leaflet se carga dinámicamente en cliente porque necesita APIs del navegador.
3. `src/components/map/MapRender.tsx` compone el mapa, capas, marcadores y controles.
4. `MapContext` administra filtros, búsqueda, zonas visibles, geolocalización y estado de ruta. `AuthContext` administra sesión, roles y modo invitado.
5. Los hooks y utilidades derivan POI visibles, estadísticas y cálculos; los datasets principales están en `src/data/`.
6. Supabase maneja autenticación y datos de perfiles/compartición con migraciones y Row Level Security (RLS).

## 4. Rutas y roles

| Ruta | Función |
|---|---|
| `/` | Bienvenida, acceso y mapa |
| `/admin/dashboard` | Panel de administración |
| `/tutor/dashboard` | Panel de tutor |
| `/student/explore` | Perfil y experiencia de estudiante |
| `/parent/manage` | Panel de responsable |
| `/assisted/profile` | Perfil asistido |
| `/auth/callback` | Retorno de autenticación por correo |

Roles definidos: `ADMIN`, `TUTOR`, `STUDENT`, `PARENT`, `ASSISTED`. `middleware.ts` valida el usuario con Supabase, consulta el perfil/estado de suspensión y utiliza `roleCanAccessPath()` para restringir rutas. El destino predeterminado del rol `TUTOR` está configurado como `/parent/manage`; `/tutor/dashboard` existe como ruta protegida aparte.

El panel administrativo valida permisos en servidor. Las Server Actions usan `requireAdmin()`; el cliente privilegiado está encapsulado en `src/lib/supabase/admin.ts`. Las acciones disponibles incluyen suspensión/reactivación, aprobación/rechazo de tutor y eliminación de cuenta.

## 5. Mapa, datos y rutas

### Datos cartográficos

| Dataset | Cantidad actual | Archivo |
|---|---:|---|
| POI en 11 categorías | 578 (314 base + 264 OpenStreetMap) | `src/data/poi.ts` (`npm run enrich:pois`) |
| Zonas | 56 (14 `safe`, 34 `caution`, 8 `critical`) | `src/data/zones.geojson.ts` |
| Puntuaciones `R` | Valores estáticos de prototipo | `src/data/zone-risk-scores.ts` |

Los totales y limitaciones están ampliados en `DATASET_METADATA.md`. La lista de nueve fuentes referenciales vive en `src/data/security-sources.ts`; `SecurityDataStatus` la muestra con el aviso de datos provisionales. El estado `available` indica que existe una referencia catalogada, no que sus datos estén integrados.

`RiskHeatmapLayer` crea polígonos y halos deterministas desde la forma y extensión de cada zona. El valor `R` afecta su apariencia; no se calcula desde incidentes descargados ni equivale a una interpolación estadística. No interpretar los colores como evaluación oficial o atributo inherente de una colonia.

### Búsqueda y filtros

`POIFilters`, `ZoneLegend`, `SearchBar`, `useFilteredPOIs` y `lib/filtering.ts` implementan búsqueda y selección de POI y niveles de zona. Las métricas se derivan en `useDashboardStats.ts`. Estado principal y acciones residen en `MapContext`.

### Geolocalización y ruteo

- La ubicación se solicita mediante la API de geolocalización del navegador y depende de permisos y disponibilidad del dispositivo.
- `getTravelEstimates()` consulta la matriz pública OSRM; si la petición falla o devuelve datos incompletos, calcula distancias Haversine y tiempos aproximados con velocidad fija de 35 km/h.
- La selección del destino más cercano ordena esas estimaciones por tiempo.
- `getRoutePath()` solicita a OSRM la geometría de ruta. Si la petición falla o no hay ruta, el flujo muestra error; no existe trazado local alternativo.
- OSRM es un servicio público externo. Su latencia, continuidad y condiciones no están controladas por este proyecto; una estimación Haversine tampoco representa una ruta vial.

## 6. Autenticación, perfiles y ubicación compartida

`AuthContext` integra registro, inicio/cierre de sesión, recuperación de sesión y onboarding. El invitado accede al mapa sin autenticarse, pero no obtiene las capacidades de una cuenta autenticada.

Los perfiles y relaciones se crean/protegen con migraciones de Supabase y RLS. Las cuentas con rol `PARENT` o `TUTOR` pueden registrar y actualizar perfiles dependientes (`STUDENT` y `ASSISTED`) desde `/parent/manage` mediante Server Actions y las funciones transaccionales `create_dependent_profile` / `update_dependent_profile`, sin crear credenciales en `auth.users` ni activar permisos de ubicación. El flujo de ubicación compartida usa registros de `location_shares`, funciones RPC de consentimiento/publicación/revocación y suscripciones Realtime. El navegador solicita permiso de geolocalización; el componente evita publicar cada posición cuando no hay movimiento suficiente y limita la frecuencia de actualizaciones. El acceso depende de la configuración y las políticas de la base de datos. La información de ubicación debe tratarse como sensible.

## 7. Migraciones de Supabase

Migraciones incluidas en `supabase/migrations/`:

1. `202609210001_profiles_rbac.sql` — perfiles, roles iniciales, triggers y políticas RLS.
2. `202609210002a_add_admin_role.sql` — agrega el rol `ADMIN`.
3. `202609210002_admin_rbac.sql` — reglas y capacidades administrativas.
4. `202610180001_add_assisted_role.sql` — añade el rol asistido.
5. `202610180002_responsible_profile.sql` — perfil de responsable, contactos y relaciones.
6. `202610190001_guardian_locations_destinations.sql` — compartición/localización y destinos de responsables.
7. `202611080001_student_safety_profile.sql` — campos y acceso al perfil de seguridad del estudiante.
8. `202611080002_realtime_location_sharing.sql` — consentimiento, publicación y suscripción de ubicación.
9. `202611080003_assisted_safety_profile.sql` — perfil asistido y políticas relacionadas.
10. `202611080004_harden_location_sharing.sql` — endurecimiento de operaciones de compartición.
11. `202611260001_dependent_onboarding.sql` — alta y actualización atómica de perfiles dependientes (`STUDENT` y `ASSISTED`) para responsables (`PARENT` y `TUTOR`) y endurecimiento de políticas RLS asociadas.
12. `202611300001_dependent_linking_confirmation.sql` — vinculación por código temporal de uso único para cuentas `STUDENT` y `ASSISTED`, marcado automático en `PENDING` ante autocaptura y confirmación/edición por el responsable (`PARENT` / `TUTOR`).
13. `202612010001_fix_link_code_rpc_postgrest.sql` — firma nombrada `generate_dependent_link_code(p_ttl_minutes)` compatible con PostgREST JSON `POST`, permisos de ejecución autenticados y recarga explícita de caché (`NOTIFY pgrst, 'reload schema'`).
14. `202612070001_safety_alerts_and_realtime.sql` — tabla `public.safety_alerts` con políticas RLS de mínimo privilegio, funciones RPC `trigger_safety_alert` y `update_safety_alert_status`, y publicación idempotente en `supabase_realtime` para alertas SOS, destinos, vínculos y confirmación de perfiles dependientes.

Aplicarlas en un entorno Supabase de prueba siguiendo sus dependencias y comentarios SQL; en particular, la migración `202609210002a_add_admin_role.sql` debe preceder a `202609210002_admin_rbac.sql`. No ejecutar cambios de esquema directamente en producción sin revisar políticas, respaldos y compatibilidad.

## 8. Estructura mantenible

- `src/app/`: rutas App Router, acciones y layouts.
- `src/components/`: UI por dominio (admin, auth, filtros, ubicación, mapa, responsable, estudiante y perfil asistido).
- `src/contexts/`: estado global de autenticación y mapa.
- `src/data/`: POI, zonas, fuentes y puntuaciones.
- `src/hooks/`: filtrado y métricas derivadas.
- `src/lib/`: lógica de filtrado/rutas, autorización y clientes Supabase.
- `src/types/`: tipos de dominio y base de datos.
- `src/constants/`: valores y configuración del mapa/filtros.
- `supabase/migrations/`: evolución versionada del esquema.
- `public/`: iconos, fuentes y branding.

## 9. Validación y límites conocidos

Los scripts de lint, typecheck y build están configurados, pero este documento no afirma resultados recientes de ejecución. No se encontró un script o runner de pruebas automatizadas en `package.json`. La actualización documental del 25 de noviembre no ejecutó comandos de software; los cambios y su alcance se registran en `HISTORIAL_ACTUALIZACIONES.md`.

Antes de una puesta en marcha, validar en entorno de prueba: migraciones y RLS, confirmación/inicio/cierre de sesión, redirecciones por rol, operaciones admin, concesión/pausa/revocación de ubicación, permisos del navegador, errores de OSRM, comportamiento móvil y mensajes para datos provisionales.

Más detalles sobre la calidad y procedencia de datos: `DATASET_METADATA.md` y `FUENTES_Y_METODOLOGIA.md`.
