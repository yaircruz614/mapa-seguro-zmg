# Historial de actualizaciones - Mapa Seguro ZMG

Este documento registra cambios funcionales, técnicos y documentales del proyecto. Las fechas corresponden al registro de trabajo local y no sustituyen un sistema formal de releases.

## 2026-09-23 - Documentación y planificación de datos

### Cambios

- Se actualizó el nombre visible documentado a **Mapa Seguro ZMG**.
- Se aclaró que algunas referencias internas a `EDUNEX` se conservan por compatibilidad.
- Se documentó el estado actual de autenticación, RBAC y panel administrativo.
- Se definió una política para incorporar únicamente fuentes institucionales verificables.
- Se documentó la futura sustitución de polígonos rectangulares por manchas dinámicas agregadas.
- Se separaron los datos de prototipo de los datos oficiales pendientes de validación.

### Estado

- Documentación: actualizado.
- Fuentes oficiales: pendientes de recopilación y validación.
- Manchas dinámicas: planificadas, todavía no integradas.
- Datos en tiempo real: no disponibles.

## 2026-09-23 - Panel administrativo

### Cambios

- Se añadió protección server-side para las acciones administrativas.
- Se mejoraron las acciones de suspender, reactivar y eliminar usuarios.
- Se añadió reversión cuando falla la sincronización con Supabase Auth.
- Se añadieron estados de aprobación y rechazo de tutores.
- Se añadieron estados de carga y mensajes de éxito o error por fila.
- Se protegió la cuenta administrativa actual contra suspensión o eliminación.
- Se añadió regreso al mapa sin cerrar sesión.
- Se añadió un botón visible para cerrar sesión en escritorio y móvil.

### Validación

- `npm.cmd run typecheck`: correcto.
- `npm.cmd run lint`: correcto, con advertencias preexistentes de fuentes e imágenes.
- `npm.cmd run build`: compilación de código correcta; revisar siempre cualquier error de generación de páginas del repositorio antes de desplegar.

## 2026-09-23 - Diagnóstico de Supabase

### Hallazgos

- Se confirmó el uso de Supabase Auth y tablas públicas con RLS.
- Se confirmó el rol `ADMIN` para la cuenta administrativa de trabajo.
- Se identificaron advertencias del Security Advisor sobre políticas permisivas, funciones `SECURITY DEFINER` y rutas de búsqueda mutables.
- No se eliminaron políticas automáticamente para evitar romper autenticación, onboarding o el panel.

### Decisión

Las advertencias de Supabase se tratarán mediante migraciones revisadas y verificables. No se deben ejecutar cambios destructivos sin revisar las políticas afectadas.

## 2026-09-23 - Teselas del mapa

### Estado

El proyecto utilizaba teselas de CARTO y el proveedor mostró una marca de agua indicando que se requiere una API key. Se recomendó migrar a un proveedor autorizado o a OpenStreetMap para una demo con tráfico moderado, manteniendo la atribución correspondiente.

El cambio de proveedor debe registrarse aquí únicamente después de aplicarse y validarse en el código.

## Formato para futuras entradas

```text
## AAAA-MM-DD - Título

### Cambios
- Qué se modificó.

### Archivos afectados
- Ruta del archivo.

### Motivo
- Por qué se realizó el cambio.

### Validación
- Comandos y pruebas ejecutadas.

### Estado
- Terminado, pendiente o bloqueado.
```
