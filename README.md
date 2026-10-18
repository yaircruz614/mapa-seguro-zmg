# Mapa Seguro ZMG

Mapa interactivo de seguridad para la Zona Metropolitana de Guadalajara.

El proyecto conserva algunas referencias internas a `EDUNEX` para evitar refactors innecesarios. El nombre visible actual es **Mapa Seguro ZMG**.

## 🏗️ Stack Tecnológico

| Capa          | Tecnología                     |
|---------------|--------------------------------|
| Framework     | Next.js 14 (App Router)        |
| Lenguaje      | TypeScript                     |
| Estilos       | Tailwind CSS                   |
| Mapas         | Leaflet.js + React-Leaflet     |
| Auth/DB       | Supabase                       |
| Iconos        | Lucide React                   |
| Datos geo     | GeoJSON y datos agregados      |

## 📁 Estructura del Proyecto

```
edunex/
├── src/
│   ├── app/                    # Pages (App Router)
│   │   ├── layout.tsx          # Layout raíz + providers
│   │   ├── page.tsx            # Página principal (mapa)
│   │   ├── globals.css         # Tailwind + overrides Leaflet
│   │   ├── login/page.tsx      # Página de login
│   │   └── profile/page.tsx    # Página de perfil
│   │
│   ├── components/             # Componentes React
│   │   ├── map/                # Todo lo del mapa
│   │   │   ├── MapRender.tsx   # Componente principal
│   │   │   ├── TileUpdater.tsx # Cambia tiles dark/light
│   │   │   ├── ZoneLayers.tsx  # Polígonos GeoJSON
│   │   │   ├── POIMarkers.tsx  # Marcadores de POI
│   │   │   ├── UNEMarkers.tsx  # Marcadores de planteles UNE
│   │   │   ├── MapControls.tsx # Botones (centrar, tema)
│   │   │   ├── MapInvalidator.tsx # Fix de renderizado
│   │   │   ├── SearchBar.tsx   # Barra de búsqueda
│   │   │   ├── ShareSafeLocationButton.tsx # Compartir ubicación
│   │   │   └── InfoBadge.tsx   # Badge inferior
│   │   ├── sidebar/
│   │   │   └── Sidebar.tsx     # Sidebar completo
│   │   ├── auth/
│   │   │   └── AuthCard.tsx    # Login/logout card
│   │   ├── filters/
│   │   │   ├── ZoneLegend.tsx  # Leyenda zonas
│   │   │   ├── POIFilters.tsx  # Checkboxes filtros
│   │   │   └── RoutePlanner.tsx# Navegación segura
│   │   ├── stats/
│   │   │   ├── StatsGrid.tsx   # Grid de estadísticas
│   │   │   └── JudgesKPIBar.tsx# KPI superior del mapa
│   │   └── ui/
│   │       ├── LiveDot.tsx     # Indicador animado
│   │       └── SectionTitle.tsx# Título de sección
│   │
│   ├── contexts/               # Estado global (React Context)
│   │   ├── AuthContext.tsx      # Usuario / sesión
│   │   └── MapContext.tsx       # Filtros / zonas / búsqueda
│   │
│   ├── hooks/                  # Custom hooks
│   │   ├── useFilteredPOIs.ts  # POI filtrados (reactivo)
│   │   └── useDashboardStats.ts# Stats del dashboard
│   │
│   ├── lib/                    # Utilidades / servicios
│   │   ├── filtering.ts        # ⭐ LÓGICA DE FILTRADO
│   │   └── supabase/
│   │       ├── client.ts       # Cliente browser
│   │       └── server.ts       # Cliente server
│   │
│   ├── data/                   # Datos mock
│   │   ├── zones.geojson.ts    # Polígonos de zonas
│   │   ├── poi.ts              # Puntos de interés
│   │   └── une.ts              # Planteles UNE
│   │
│   ├── types/                  # TypeScript types
│   │   └── index.ts            # Todos los tipos
│   │
│   └── constants/              # Valores inmutables
│       ├── map.ts              # Centro, zoom, estilos
│       └── filters.ts          # Config de filtros
│
├── public/                     # Assets estáticos
├── tailwind.config.ts
├── tsconfig.json
├── next.config.js
├── postcss.config.js
├── package.json
├── .env.local                  # ⚠️ Solo local; nunca subirlo a Git
└── .gitignore
```

## 🚀 Instalación

```bash
# 1. Instalar dependencias
npm install

# 2. Configurar Supabase para habilitar registro e inicio de sesión
#    Copia .env.example a .env.local y completa sus valores

# 3. Arrancar en desarrollo
npm run dev

# 4. Abrir en el navegador
#    http://localhost:3000
```

## 🧭 Estado actual

- Mapa interactivo con Leaflet y React-Leaflet.
- Modo invitado y autenticación con Supabase.
- Roles `ADMIN`, `TUTOR`, `STUDENT` y `PARENT`.
- Panel administrativo protegido en `/admin/dashboard`.
- Filtros de POI, zonas, búsqueda, geolocalización y rutas.
- Datos de seguridad actualmente estáticos y de prototipo.
- Las fuentes oficiales y las manchas dinámicas están documentadas como siguiente fase; todavía no deben presentarse como datos en tiempo real.

## ⭐ Dónde programar TU lógica

El archivo clave es **`src/lib/filtering.ts`**. Ahí está la función
`filterPOIs()` que decide qué marcadores se muestran según:

1. Los checkboxes activos
2. El perfil del usuario (edad, género)
3. El texto de búsqueda

Busca el bloque marcado con `AGREGA TU LÓGICA PERSONALIZADA AQUÍ`.

## 🔐 Autenticación y modo invitado

La pantalla inicial ofrece registro/inicio de sesión y continuar como invitado. El invitado entra directamente al mapa actual, filtros, rutas y estadísticas. El botón **Salir** del sidebar termina la sesión y devuelve a la bienvenida.

Para habilitar cuentas:

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. En **Authentication → Providers**, habilita **Email**.
3. Copia `.env.example` a `.env.local` y completa la URL y la clave pública anon.
4. Reinicia el servidor después de cambiar variables de entorno.

```env
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=tu-clave-anon-publica
```

Nunca uses la `service_role` en el navegador ni la subas al repositorio. Sin estas variables, el modo invitado sigue funcionando y las acciones de cuenta se deshabilitan con un mensaje claro.

### Perfiles y roles

Después del registro básico, el onboarding solicita un perfil: **Tutor**, **Estudiante** o **Padre / Tutor Legal**. La migración `supabase/migrations/202609210001_profiles_rbac.sql` crea `public.users`, los perfiles satélite, el trigger de alta desde `auth.users` y las políticas RLS. Ejecútala en el SQL Editor de Supabase antes de probar cuentas reales.

Los destinos son `/tutor/dashboard`, `/student/explore` y `/parent/manage`. El middleware valida la sesión y el rol antes de permitir cada grupo de rutas; un usuario sin rol vuelve al flujo de onboarding.

Para activar el panel administrativo, agrega `SUPABASE_SERVICE_ROLE_KEY` únicamente en `.env.local` del servidor. Nunca la uses con prefijo `NEXT_PUBLIC_` ni la expongas al navegador. Ejecuta las migraciones de `supabase/migrations/` en el orden indicado por sus comentarios y asigna el rol `ADMIN` a una cuenta existente de Supabase Auth. No dependas de credenciales de ejemplo dentro del repositorio.

## ✅ Auditoría local

```bash
npm run typecheck
npm run lint
npm run build
```

El proyecto no incluye todavía un runner de pruebas automatizadas; la validación manual debe cubrir registro, confirmación de correo, inicio de sesión, persistencia, cierre de sesión, sesión expirada y entrada como invitado.

## 📍 POI incluidos

- 🏥 Hospitales (Civil, General de Occidente, Ángeles, Cruz Roja)
- 🚔 Comisarías (Zapopan, GDL Centro)
- ⚖️ Centro de Justicia para Mujeres
- 🟣 Puntos Púrpura (Tren Ligero, Ávila Camacho)
- 🎓 Módulos Universitarios (CUCEI, CUAAD)
- 🆘 Tótems C5 (Chapultepec, Vallarta)
- 🛤️ Senderos Seguros (Chapultepec, Paseo Alcalde)

## 🏫 Planteles UNE incluidos

- Dataset activo en `src/data/une.ts`
- Total actual: **12 planteles**
- Incluye **UNE Zapopan Centro**

## 🎨 Identidad visual

- Nombre visible del producto: **Mapa Seguro ZMG**
- Referencias internas heredadas: **EDUNEX**, conservadas por compatibilidad
- Paleta base aplicada: **#0F172A** + escalas semánticas (`surface1`, `surface2`, `surface3`)
- Tipografía display selectiva para títulos: **EngraversGothicBT**

## 📚 Documentación

- [DOCUMENTACION_TECNICA.md](DOCUMENTACION_TECNICA.md): arquitectura, tecnologías y funcionamiento.
- [DATASET_METADATA.md](DATASET_METADATA.md): inventario, modelo de riesgo y limitaciones del dataset actual.
- [FUENTES_Y_METODOLOGIA.md](FUENTES_Y_METODOLOGIA.md): reglas para incorporar datos oficiales y agregados.
- [HISTORIAL_ACTUALIZACIONES.md](HISTORIAL_ACTUALIZACIONES.md): cambios realizados, validaciones y pendientes.

