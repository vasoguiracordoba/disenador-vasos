# Especificaciones de Vaso Güira

Esta es la base de Spec-Driven Development (SDD) del repositorio. Describe el estado verificable del producto y las reglas que deben seguir vigentes al cambiarlo.

## Objetivo del producto

Una persona crea la estampa de un vaso, a mano o a partir de una foto, revisa el vaso en 3D y confirma un pedido. El equipo administra los pedidos, prepara un PDF de impresión por pedido y comparte el material de producción. El código del diseño permite consultar su vista 3D. Editar el diseño requiere un permiso independiente.

| ID | Especificación | Alcance |
| --- | --- | --- |
| [ED](editor.md) | Editor y reconstrucción | Borradores, plantillas, capas, importación, renderizado y tour |
| [OP](orders.md) | Pedidos y consulta pública | Confirmación, privacidad, contactos, personalización, recibo, consulta, edición y correo |
| [AD](admin-production.md) | Administración y producción | Acceso, filtros, estados, PDF, Drive, WhatsApp y borrado |

## Documentos para implementar

- [Arquitectura y decisiones](../architecture.md) ubica rutas, capas, datos y límites de confianza.
- [Guía de interfaz](../ui.md) define consistencia visual y de interacción.
- [Verificación](../verification.md) relaciona contratos con pruebas y dependencias.
- [README del proyecto](../../README.md) explica instalación, variables, proveedores y migración.
- [Plantilla SDD](template.md) sirve para definir cambios futuros.

## Flujo de trabajo

1. Leé la especificación, ubicá los identificadores de requisito afectados y verificá las reglas en el código actual. Registrá qué comportamiento tiene que cambiar y qué flujos comparten sus componentes.
2. Redactá criterios de aceptación observables. Para cambios acotados, actualizá la especificación existente. Abrí una especificación nueva cuando se agregue un flujo o contrato que necesite seguimiento propio.
3. Implementá, ejercitá la entrada normal del flujo y revisá permisos, fallos y compatibilidad de datos cuando corresponda. Usá los casos existentes como regresión y agregá casos para comportamientos nuevos sin cobertura.
4. En la misma entrega, sincronizá especificación, pruebas y documentación de operación. Marcá explícitamente lo que dependa de un servicio externo o no se haya verificado.

El prefijo de cada requisito identifica su área. Mantené las referencias estables al actualizar la documentación. Las preferencias del chat solo pasan a ser un contrato del proyecto cuando están aprobadas, implementadas o identificadas explícitamente como una propuesta.
