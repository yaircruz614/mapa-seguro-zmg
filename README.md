# Mapa Seguro ZMG

Aplicación web de cartografía interactiva para explorar puntos de interés y zonas de referencia de seguridad en la Zona Metropolitana de Guadalajara. Algunas referencias internas conservan el nombre `Edunex` por compatibilidad.

> **Aviso de datos:** la información geográfica y los índices de zonas son datos estáticos de prototipo. Las fuentes enlazadas aún no significan que los datasets estén descargados o integrados. Las manchas visuales no son mediciones oficiales ni predicciones.

## Funcionalidades

- Mapa con Leaflet, búsqueda y filtros de puntos de interés y zonas.
- Geolocalización del navegador y cálculo de rutas con OSRM.
- Estimaciones aproximadas de viaje como respaldo si falla la tabla de rutas; el trazado de la geometría requiere OSRM.
- Invitado y autenticación con Supabase.
- Roles `ADMIN`, `TUTOR`, `STUDENT`, `PARENT` y `ASSISTED`.
- Panel administrativo, perfiles de estudiante/asistido y herramientas de responsable.
- Compartición de ubicación con consentimiento, políticas RLS y cambios en tiempo real de Supabase.

## Tecnologías

Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Leaflet/React-Leaflet, Supabase y Lucide React.

## Inicio rápido

Requisitos: Node.js compatible con Next.js 14 y npm.

```powershell
npm install
Copy-Item .env.example .env.local
# Completa las variables públicas de Supabase en .env.local si usarás autenticación
npm run dev
```

La aplicación de desarrollo queda normalmente en `http://localhost:3000`. Sin Supabase configurado, se puede usar el modo invitado; las funciones autenticadas necesitan variables y esquema válidos.

Variables para cliente y middleware:

```env
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=tu-clave-anon-publica
```

El panel administrativo requiere además `SUPABASE_SERVICE_ROLE_KEY` en el entorno del servidor. Nunca publiques esta clave ni uses el prefijo `NEXT_PUBLIC_` para ella.

## Rutas principales

| Ruta | Área |
|---|---|
| `/` | Bienvenida y mapa |
| `/admin/dashboard` | Administración |
| `/tutor/dashboard` | Panel de tutor |
| `/student/explore` | Perfil de estudiante |
| `/parent/manage` | Herramientas de responsable |
| `/assisted/profile` | Perfil asistido |
| `/auth/callback` | Retorno de autenticación |

El middleware valida sesión y permisos para rutas privadas. El destino predeterminado del rol `TUTOR` está configurado como `/parent/manage`.

## Datos actuales

| Conjunto | Cantidad |
|---|---:|
| Puntos de interés | 314 en 11 categorías |
| Zonas | 56 (14 `safe`, 34 `caution`, 8 `critical`) |
| Planteles UNE | 12 |

Los datos están en `src/data/`. El catálogo de fuentes en `src/data/security-sources.ts` contiene referencias; no implementa descarga automática. Las manchas se generan desde las geometrías e índices estáticos del prototipo.

## Migraciones

Las migraciones están bajo `supabase/migrations/`. Aplicarlas en un entorno de prueba de acuerdo con sus comentarios y dependencias; `202609210002a_add_admin_role.sql` debe ejecutarse antes de `202609210002_admin_rbac.sql`. No asignes roles ni apliques cambios de esquema en producción sin revisar políticas RLS y credenciales.

## Comandos

```powershell
npm run lint
npm run typecheck
npm run build
```

No se encontró una suite automatizada de pruebas configurada en `package.json`. Antes de desplegar, valida los flujos de Supabase, autorización por rol, ubicación compartida y manejo de errores de OSRM.

## Documentación

- [DOCUMENTACION_TECNICA.md](DOCUMENTACION_TECNICA.md): arquitectura, rutas, autenticación, datos, migraciones y validación.
- [ANALISIS_PROYECTO.md](ANALISIS_PROYECTO.md): estado, madurez, riesgos y prioridades.
- [DATASET_METADATA.md](DATASET_METADATA.md): inventario, índices, cobertura y limitaciones.
- [FUENTES_Y_METODOLOGIA.md](FUENTES_Y_METODOLOGIA.md): referencias, proveniencia y proceso propuesto para integrar datos.
- [HISTORIAL_ACTUALIZACIONES.md](HISTORIAL_ACTUALIZACIONES.md): hitos contrastados y cambios documentales.

