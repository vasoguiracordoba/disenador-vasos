# OP · Pedidos, consulta y notificaciones

## Preparar y confirmar

- **OP-01** · **Preparar diseño** abre el formulario. Pide nombre de contacto, país y número con código de área, cantidad de vasos y aceptación de privacidad. El país usa selector con bandera y buscador y el predeterminado es Argentina. La validación comprueba el formato telefónico posible, sin determinar si la línea tiene WhatsApp.
- **OP-02** · Un enlace a `/disenar` con nombre y teléfono abre primero el selector de la portada. El editor carga luego de elegir diseño manual, continuar un borrador o confirmar la reconstrucción desde foto. **Preparar diseño** muestra los datos precargados. Un enlace con un solo dato conserva el acceso directo al editor. El nombre se formatea por palabra y el país se identifica por prefijo internacional. Si el teléfono tiene formato válido, el país y el número quedan bloqueados, incluso al recargar el borrador. Si el número es inválido, como `933515550123`, aparece un aviso junto a WhatsApp y ambos campos se pueden corregir. El nombre sigue editable. Al iniciar el editor, se quitan `nombre` y `telefono` de la URL y se conservan los demás parámetros.
- **OP-03** · Se aceptan de 1 a 400 vasos y hasta 400 nombres, con un límite de 8000 caracteres para la lista. En el editor y en el detalle del admin se pueden agregar de a uno o usar **Pegar lista**. La lista acepta líneas, comas, punto y coma y tabulaciones, con numeración o viñetas opcionales. Admite numeración con guion, como `1- Gaston` y `2-martin`. Mantiene el orden de ingreso, los nombres compuestos y las repeticiones. Se pueden eliminar nombres individualmente. Cada nombre ocupa un vaso, la cantidad nunca es menor a la cantidad de nombres y los vasos restantes pueden quedar en blanco.
- **OP-04** · El texto de referencia **Nombre del alumno** define la posición de impresión personalizada. Es opcional. El editor ofrece colocarlo al iniciar y avisa si se elimina o se prepara un diseño sin él. Sin esa ubicación, el formulario bloquea la carga de nombres y permite confirmar sin personalización. El panel informa al equipo cuando falta la ubicación.
- **OP-05** · La confirmación muestra un loader, valida la versión vigente de privacidad en el servidor y guarda la versión y fecha del consentimiento. `POST /api/designs` recibe el documento, el PNG plano, el identificador de intento y el paquete de capas necesario. Los reintentos con el mismo identificador deben recuperar el pedido existente.
- **OP-06** · El recibo aparece después de guardar. Muestra el código con acción de copiar. **Compartir diseño** entrega al panel nativo la plantilla plana PNG y el mensaje con código, enlace público 3D, listado de nombres y cantidades total, con nombre y sin nombre. Si compartir archivos no está disponible o el texto supera el tamaño previsto para un pie de imagen, ofrece copiar el mensaje íntegro, descargar el PNG y abrir WhatsApp. Los datos provienen de la confirmación, no del borrador ni del visor público. **Finalizar** vuelve a la portada. Tras el éxito se limpia el borrador local y sus imágenes aunque se cierre, recargue o abandone el editor antes de finalizar. Un error o una confirmación pendiente conserva el borrador.

Código principal · `designer-workspace.tsx`, `order-fields.tsx`, `phone-country-picker.tsx`, `order-receipt.tsx`, `src/lib/contact-phone.ts`, `privacy-policy.ts`, `submitted-draft.ts`, `src/app/api/designs/route.ts`.

Los guardados con más de 3 MiB suben el contenido en partes binarias a un bucket privado mediante URLs firmadas. El servidor reconstruye la solicitud, aplica las mismas validaciones y conserva la idempotencia del pedido. Una carga incompleta falla sin confirmar el pedido.

## Buscar, ver y editar

- **OP-07** · El código visible `VG-<número>` coincide con la referencia que muestra administración. La búsqueda de inicio verifica una referencia exacta. Si existe, abre `/ver-diseno?codigo=...`. Si no existe, informa en inicio con alerta e icono. La vista pública muestra el vaso 3D con ampliación y no devuelve datos privados del pedido. Conservá los formatos históricos admitidos por `order-reference.ts`.
- **OP-08** · La vista muestra **Editar diseño** solo con permiso privado y en **Solicitado** o **En revisión**. El navegador que confirma recibe ese permiso. La API admite emitir una clave con autorización del equipo y canjearla por una cookie privada. La acción visible **Copiar enlace del diseño** comparte la vista pública. API de edición y API de guardado verifican permiso, estado y versión del pedido.
- **OP-09** · Guardar desde el editor del cliente actualiza el arte, conserva los datos privados del pedido y cambia el estado a **En revisión**. El equipo recibe un aviso por esa edición. Guardar como administrador no envía correo. Si el estado avanzó o el pedido cambió durante la edición, el guardado falla y se debe recargar la versión actual.

Código principal · `src/components/design-lookup.tsx`, `src/app/ver-diseno/`, `src/app/api/designs/view/[code]/route.ts`, `src/app/api/designs/edit/[code]/route.ts`, `src/lib/order-edit-session.ts`, `order-reference.ts`.

## Notificaciones del equipo

- **OP-10** · Los correos de pedido nuevo y edición del cliente se distinguen por título y paleta. Incluyen código, estado, enlace al panel, enlace 3D, contacto, WhatsApp, total de vasos, cantidad de nombres y la plantilla plana PNG. Omiten la lista de nombres, modelo, título del arte, especialidad y frase. La fecha se muestra como `DD-MM-YYYY HH:mm` en zona de Córdoba y formato de 24 horas.
- **OP-11** · Gmail usa SMTP con contraseña de aplicación cuando está configurado. En Supabase local y sin Gmail, se usa Mailpit. En producción, un fallo del correo no revierte el pedido. El aviso de alta tiene reserva y marca de envío en la base. En modo Mailpit, un fallo del primer aviso puede responder con un error reintentable después de haber guardado el pedido.

Código principal · `src/lib/gmail-notification.ts`, `order-notification-content.ts`, `src/app/api/designs/route.ts`.

Verificación · [matriz de pedidos](../verification.md#matriz-de-regresión).
