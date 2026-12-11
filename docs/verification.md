# Verificación y diagnóstico

## Comandos

Ejecutá desde la raíz del repositorio con las dependencias instaladas.

```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

- `pnpm test` ejecuta Vitest. Busca archivos `src/**/*.test.ts` y `src/**/*.test.tsx`. El entorno por defecto es jsdom. Las pruebas de servidor pueden seleccionar Node con la anotación de Vitest.
- Playwright usa Chromium y `localhost:3001` por defecto. Si el proyecto ya tiene un servidor local en 3000, podés reutilizarlo con `$env:PLAYWRIGHT_LOCAL_PORT='3000'`. Para una prueba focalizada, usá `pnpm test:e2e tests/production-share.spec.ts --workers=1`, por ejemplo.
- Las pruebas de entrega local necesitan Supabase, R2 local y Mailpit. Para comprobar el correo local, el proceso de Next debe iniciar sin credenciales Gmail y apuntar a Supabase local. `PLAYWRIGHT_GOOGLE_ADMIN_STATE` habilita los casos que requieren sesión real de Google. Es un archivo privado. Las pruebas de WhatsApp hacen su propia simulación de sesión y APIs.
- Si en Windows falla el proceso de CSS de Turbopack, registrá el error y probá `pnpm build --webpack` como diagnóstico. En una verificación anterior, Webpack completó el build tras ese fallo. Informá qué compilador se verificó.

## Matriz de regresión

Para medir la interacción del editor, ejecutá `pnpm test:e2e tests/editor-performance.spec.ts --workers=1` con Chromium. Para comparar cambios, usá el mismo equipo y una compilación de producción servida en el puerto indicado por `PLAYWRIGHT_LOCAL_PORT`. La prueba registra los intervalos entre cuadros durante cada gesto y falla si el percentil 95 alcanza 50 ms. Incluye una plantilla manual, un borrador de referencia sintético con 80 detalles y 60 textos y una ventana móvil con CPU ralentizada. Los tiempos de navegación local describen la respuesta del documento y el evento DOMContentLoaded. La disponibilidad del editor interactivo se comprueba por separado.

| Requisito | Prueba en el repositorio | Qué revisar si cambia |
| --- | --- | --- |
| ED-01 a ED-04 | `tests/designer.spec.ts`, `tests/local-delivery.spec.ts` | Recuperar borrador, empezar de cero, misma vista al importar, reemplazo/cancelación y tour por modo. |
| ED-05 a ED-09 | `tests/designer.spec.ts`, `src/lib/design.test.ts` | Edición de piezas, texto largo, ocho tiradores, undo, 3D y fallback, rendimiento con imagen grande, banderas y emojis en móvil. |
| ED-10 a ED-15 | `src/app/api/reference-design/route.test.ts`, `tests/designer.spec.ts` | Carga y privacidad, rechazo sin arte, prenda permitida, contornos en fondos simples y complejos, recuperación de figuras aisladas con un plan desplazado, texto sobre una figura y texto girado, relleno al mover una pieza, actualización del vaso y recuperación del borrador. Verificar también la estampa plana si el análisis o la separación fallan. Usar mocks para resultados deterministas. |
| ED-16 | `src/lib/design.test.ts`, `tests/designer.spec.ts` | Cargar las 23 miniaturas, verificar las zonas de tinta adicional y guardar texto editable. Confirmar que los pedidos anteriores mantengan su edición de plantilla. |
| ED-17 | `tests/designer.spec.ts`, `tests/production-share.spec.ts` | Cargar las 18 fuentes y aplicar desde mouse y teclado. Confirmar el guardado desde administración y generar un PDF con un nombre acentuado y una página sin nombre mediante servicios simulados. |
| ED-18 | `tests/designer.spec.ts`, `tests/production-share.spec.ts` | Verificar en Chromium que las cinco familias universitarias dibujen las letras acentuadas con sus propios glifos base. Comprobar la cobertura de las 18 opciones y generar un PDF con un nombre acentuado en Collegiate Outline. |
| ED-19 | `tests/designer.spec.ts` | Comprobar los ángulos del vaso ampliado, la navegación móvil y el giro. Inspeccionar los reflejos de la chapa, la marca de la base y las fijaciones de la manija en Chrome. |
| ED-20 | `tests/designer.spec.ts` | Buscar equipos por apodo y sin tildes, verificar el estado sin coincidencias, insertar un escudo y recargar el borrador. |
| ED-21 | `tests/production-share.spec.ts` | Cargar una plantilla en el editor del admin, probar un archivo inválido y comprobar el reemplazo, Deshacer, Rehacer y el guardado con el pedido intacto. Verificar los píxeles en ambos límites imprimibles y la resolución guardada desde móvil. |
| AD-16, AD-17 | `supabase/tests/order_design_versions.test.sql`, `tests/production-share.spec.ts`, `src/app/api/admin/designs/[id]/route.test.ts` | Aplicar migraciones en Supabase local. Verificar el límite de tres, la restauración desde el panel, el descarte al cerrar la edición y el reintento de borrado del PNG y las capas. En desarrollo, abrir un pedido editable y comprobar que Historial de versiones y Pasar a producción no generen advertencias de claves duplicadas. |
| AD-18 a AD-22 | `supabase/tests/production_order_adjustments.test.sql`, `src/lib/production-adjustments.test.ts`, `tests/production-share.spec.ts` | Verificar nuevo PDF para adicionales, conservación del ID principal en reducciones, mínimo según los nombres, reintentos y mensaje con enlace y listas. En Completado, verificar solo adicionales, guardado fallido sin cambiar el estado y vuelta a En producción después del PDF. Simular la pérdida de respuesta tras guardar, falta del PDF principal y cancelación antes de escribir. Usar Drive simulado o una carpeta de pruebas. |
| OP-01 a OP-06 | `tests/local-delivery.spec.ts`, `tests/designer.spec.ts`, `src/lib/design.test.ts`, `src/components/designer/phone-country-picker.test.tsx`, `src/app/api/designs/route.test.ts` | Selector inicial para enlaces con contacto, precarga en modo manual y por foto, prefijo, consentimiento, cantidades, ausencia de nombre, reintento, recibo y limpieza local. |
| OP-12, OP-13 | `tests/designer.spec.ts`, `tests/production-share.spec.ts`, `src/lib/design.test.ts` | Pegar emojis, elegir detalles por fila y verificar cinco columnas con scroll vertical en 320 y 390 px. Probar la selección por teclado y generar páginas distintas para nombres repetidos. Verificar una página sobrante limpia y la conservación del detalle al reducir vasos. |
| OP-07 a OP-09 | `src/app/api/designs/view/[code]/route.test.ts`, `tests/local-delivery.spec.ts` | Código inexistente, respuesta pública sin PII del pedido, edición autorizada, estado final bloqueado y datos privados intactos. |
| OP-10 a OP-11 | `src/lib/gmail-notification.test.ts`, `src/app/api/designs/route.test.ts`, `tests/local-delivery.spec.ts` | Avisos de alta y edición del cliente, ausencia de aviso de admin, attachment y plantilla visual. Mailpit para entrega local. |
| AD-01 a AD-06 | `tests/local-delivery.spec.ts`, `src/app/api/admin/designs/[id]/image/route.test.ts` | OAuth con PKCE, sesión incorrecta, paginación, orden, previsualización, permisos y estados. |
| AD-07 a AD-09 | `src/lib/production-layout.test.ts` | Verificar cantidades, páginas en blanco y medidas. Validar por separado OAuth, PDF, carpeta y reintento en una raíz de Drive de pruebas autorizada. |
| AD-10 a AD-12, AD-15 | `src/app/api/admin/production/[id]/share/route.test.ts`, `tests/production-share.spec.ts` | Coincidencia del registro de Drive, orden de nombres, PNG en Web Share simulado, copia y descarga en escritorio. Verificar el combo en el mensaje, que solo se guarde después de confirmar y que reaparezca al reabrir el pedido. Probar entrega en WhatsApp real si cambia el flujo. |
| AD-13 a AD-14 | `src/app/api/admin/designs/[id]/route.test.ts`, `tests/local-delivery.spec.ts` | Selección de página, borrado confirmado, pedidos protegidos, fallo parcial, reintento y carpeta raíz intacta. |

La matriz identifica pruebas relacionadas y escenarios para ampliar. Para una entrega concreta, informá los casos realmente ejecutados. En UI revisá consola, solicitudes y contenido visible. Para operaciones que cambien datos probá con pedidos ficticios en local y evitá compartir arte, contactos, nombres o sesiones reales.

## Diagnóstico por síntoma

| Síntoma | Primeras comprobaciones |
| --- | --- |
| El diseño de la vista previa cambia al editar | Verificar `startMode`, persistencia de borrador y assets, orden de capas y cuándo se monta el editor. Comparar documento importado y representación antes de abrir. |
| El pedido existe pero no aparece la plantilla | Revisar `image_path`, sufijo plano y respuesta de la ruta privada. Comprobar R2 y fallback histórico. Confirmar que el paquete de capas viajó si se migró. |
| Aparece un editor bloqueado | Comprobar cierre del diálogo anterior, foco, overlays y navegación. Si es un pedido confirmado, revisar permiso del cliente, estado y revisión. |
| Falta el aviso de correo | Verificar el transporte activo y el origen de enlaces, logs sin credenciales, `notified_at` de altas y disponibilidad SMTP o Mailpit. |
| Drive no autoriza o no aparece WhatsApp | Verificar que Drive OAuth y Picker usen el entorno correcto. La carpeta raíz debe estar autorizada. El pedido debe tener carpeta y archivo confirmados y existir un registro que coincida con ambos. |
| El pedido quedó pendiente de eliminación | Identificar primero si falla Drive, R2 o Supabase. Reintentar desde el panel después de resolver la causa. |
