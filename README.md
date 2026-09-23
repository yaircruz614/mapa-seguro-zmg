# Mapa Seguro ZMG

Aplicación web de mapas interactivos orientada a la seguridad de estudiantes, familias y tutores en la Zona Metropolitana de Guadalajara.

## Convención de nombres

- El nombre visible del producto es **Mapa Seguro ZMG**.
- Se pueden conservar referencias internas a **EDUNEX** cuando formen parte de nombres de archivos, componentes, variables, imports, rutas internas o lógica existente.
- Evita renombrados globales masivos que puedan romper imports, rutas, autenticación o lógica del mapa.

## Stack tecnológico objetivo

- Next.js 14 (App Router)
- React 18
- TypeScript
- Tailwind CSS
- Leaflet + React-Leaflet
- Supabase (auth, base de datos y roles)
- Lucide React
- GeoJSON
- OSRM

## Estructura esperada del proyecto

- `src/app`: páginas y rutas
- `src/components`: componentes reutilizables
- `src/contexts`: estado global
- `src/hooks`: hooks personalizados
- `src/lib`: lógica de filtrado, rutas, autenticación y Supabase
- `src/data`: mocks, POI, planteles y zonas GeoJSON
- `src/types`: tipos TypeScript
- `supabase/migrations`: migraciones
- `public`: recursos estáticos

## Seguridad

- No exponer `SUPABASE_SERVICE_ROLE_KEY` en el cliente.
- No subir secretos ni archivos como `.env.local`.
- Mantener políticas RLS y protección de rutas por rol.
- Validar permisos en middleware y en acciones del servidor.

## Variables de entorno

Este repositorio incluye un archivo `.env.example` con variables de referencia.

1. Copia el archivo:
   - `cp .env.example .env.local`
2. Completa los valores reales en tu entorno local o de despliegue.
3. No comitees `.env.local`.

## Flujo local esperado

Cuando el proyecto de aplicación esté presente en el repositorio:

```bash
npm install
npm run dev
```

Validaciones recomendadas:

```bash
npm run typecheck
npm run lint
npm run build
```
