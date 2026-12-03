# OP · Pedidos, consulta y notificaciones

## Preparar y confirmar

- **OP-01** · **Preparar diseño** abre el formulario. Pide nombre de contacto, país y número con código de área, cantidad de vasos y aceptación de privacidad. El país usa selector con bandera y buscador y el predeterminado es Argentina. La validación comprueba el formato telefónico posible, sin determinar si la línea tiene WhatsApp.
- **OP-02** · `/disenar?nombre=lucas%20perez&telefono=%2B5493515550123` precarga los datos. Formatea el nombre por palabra y resuelve el prefijo internacional. Si el enlace trae un teléfono con formato válido, el país y el número quedan bloqueados, incluso al recargar el borrador. Si se precarga un número inválido, como `933515550123`, el formulario muestra un aviso junto a WhatsApp y permite corregir ambos campos. Los campos siguen editables después de corregirlos. Si no se autocompleta ningún teléfono, se puede ingresar a mano. El nombre sigue editable. Después de leerlos, quita solo esos parámetros de la URL mediante reemplazo del historial y conserva los demás.
- **OP-03** · Se aceptan de 1 a 400 vasos y hasta 400 nombres, con un límite de 8000 caracteres para la lista. Se agregan de a uno o en lote, separados por líneas o comas. Se pueden eliminar individualmente. Cada nombre ocupa un vaso, la cantidad nunca es menor a la cantidad de nombres y los vasos restantes pueden quedar en blanco.
- **OP-04** · El texto de referencia **Nombre del alumno** define la posición de impresión personalizada. Es opcional. El editor ofrece colocarlo al iniciar y avisa si se elimina o se prepara un diseño sin él. Sin esa ubicación, el formulario bloquea la carga de nombres y permite confirmar sin personalización. El panel informa al equipo cuando falta la ubicación.
- **OP-05** · La confirmación muestra un loader, valida la versión vigente de privacidad en el servidor y guarda la versión y fecha del consentimiento. `POST /api/designs` recibe el documento, el PNG plano, el identificador de intento y el paquete de capas necesario. Los reintentos con el mismo identificador deben recuperar el pedido existente.
- **OP-06** · El recibo aparece después de guardar. Muestra el código con acción de copiar y permite compartir el enlace 3D con el panel nativo, con copia como alternativa. **Finalizar** vuelve a la portada. Tras el éxito se limpia el borrador local y sus imágenes aunque se cierre, recargue o abandone el editor antes de finalizar. Un error o una confirmación pendiente conserva el borrador.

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
