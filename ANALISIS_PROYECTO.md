    # Análisis del proyecto: Mapa Seguro ZMG

    **Fecha:** 23 de septiembre de 2026  
    **Proyecto:** Mapa Seguro ZMG

    ## 1. Diagnóstico TRL

    Actualmente, **Mapa Seguro ZMG se encuentra en un nivel TRL 6**. El proyecto cuenta con un prototipo integrado que funciona en un entorno de desarrollo y simula un escenario de uso relevante: permite consultar un mapa interactivo de la Zona Metropolitana de Guadalajara, visualizar zonas y puntos de interés, aplicar filtros, obtener la ubicación del usuario, calcular rutas y acceder mediante distintos roles. También existe un panel administrativo protegido. Sin embargo, todavía no alcanza un nivel de producción porque los datos geográficos son principalmente estáticos o de prototipo, el servicio de rutas depende de un proveedor externo con respaldo local, no hay un conjunto de pruebas automatizadas y aún falta validar el sistema con usuarios y datos oficiales en condiciones reales.

    ## 2. Requisitos funcionales críticos

    ### RF-01. Visualización del mapa de seguridad

    El sistema debe mostrar un mapa interactivo de la Zona Metropolitana de Guadalajara con las zonas de seguridad, niveles de riesgo y puntos de interés disponibles, incluyendo hospitales, comisarías, Puntos Púrpura, módulos universitarios, tótems C5 y Senderos Seguros.

    **Criterio de aceptación:** al abrir la aplicación, el usuario puede visualizar el mapa, desplazarse, hacer zoom y consultar la información de un marcador seleccionado.

    ### RF-02. Búsqueda y filtrado de puntos de interés

    El sistema debe permitir buscar lugares por texto y filtrar los puntos de interés por categoría, zona y nivel de riesgo, actualizando los marcadores visibles sin recargar la página.

    **Criterio de aceptación:** al activar o desactivar un filtro, el mapa y el contador de resultados deben mostrar únicamente los puntos que cumplen los criterios seleccionados.

    ### RF-03. Geolocalización y rutas seguras

    El sistema debe solicitar la ubicación del usuario con su autorización y permitir calcular una ruta hacia un punto de interés específico o hacia el destino más cercano de una categoría seleccionada. La ruta debe mostrar distancia y tiempo estimado.

    **Criterio de aceptación:** con el permiso de ubicación concedido, el usuario puede seleccionar un destino, visualizar la ruta trazada y consultar el resumen de distancia y tiempo. Si el servicio externo no responde, debe mostrarse una estimación local.

    ### RF-04. Autenticación y control de acceso por roles

    El sistema debe permitir registrarse, iniciar y cerrar sesión, continuar como invitado y completar un perfil con uno de los roles disponibles: estudiante, tutor o padre/tutor legal. Las rutas privadas deben protegerse según el rol del usuario.

    **Criterio de aceptación:** un usuario autenticado es dirigido a su módulo correspondiente; un usuario sin permisos no puede acceder a rutas de otro rol; el modo invitado puede consultar el mapa sin crear una cuenta.

    ### RF-05. Administración de usuarios

    El sistema debe proporcionar al rol administrador un panel para consultar usuarios, buscar y paginar registros, aprobar o rechazar tutores, suspender o reactivar cuentas y eliminar usuarios cuando corresponda.

    **Criterio de aceptación:** solo una cuenta con rol `ADMIN` puede entrar al panel y ejecutar acciones administrativas; cada acción debe reflejar inmediatamente el nuevo estado del usuario y bloquear el acceso de cuentas suspendidas.

    ## 3. Requisitos no funcionales

    ### RNF-01. Seguridad

    El sistema debe proteger los datos y las operaciones administrativas mediante autenticación, autorización por roles y políticas RLS de Supabase. La clave `service_role` debe utilizarse únicamente en el servidor y nunca exponerse al navegador.

    **Métrica:** el 100% de las rutas administrativas y acciones sensibles debe validar sesión y rol; en una revisión del repositorio no debe existir ninguna clave `service_role` con prefijo `NEXT_PUBLIC_` ni enviada al cliente.

    ### RNF-02. Usabilidad y accesibilidad

    La interfaz debe ser usable en computadora y dispositivos móviles, con controles identificables, mensajes claros, navegación responsive y alternativas para consultar el mapa sin autenticarse.

    **Métrica:** al menos el 90% de usuarios de prueba debe completar estas tareas sin asistencia: encontrar un punto de interés, activar un filtro y calcular una ruta; además, el diseño debe conservar funcionalidad en anchos de pantalla de 360 px y superiores.

    ### RNF-03. Rendimiento y disponibilidad de interacción

    El mapa y sus filtros deben responder con fluidez, evitando recargas completas y manteniendo la interacción disponible aunque falle temporalmente el servicio externo de rutas.

    **Métrica:** en una conexión de prueba estable, la primera vista interactiva debe estar disponible en un máximo de 3 segundos y la actualización de filtros debe reflejarse en un máximo de 500 ms para el dataset actual; el cálculo de ruta debe mostrar resultado o fallback en un máximo de 5 segundos.

    ## 4. Limitaciones actuales y siguiente etapa

    El proyecto ya demuestra la integración técnica principal, pero para avanzar hacia TRL 7 debe conectarse a datos oficiales actualizados, incorporar validación y trazabilidad de nuevas fuentes, agregar pruebas automatizadas y realizar una prueba piloto con usuarios reales. También debe medirse el rendimiento en dispositivos móviles y bajo condiciones de conectividad variable.
