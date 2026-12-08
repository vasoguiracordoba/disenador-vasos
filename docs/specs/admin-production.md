# AD · Administración, impresión y despacho

## Acceso, listado y detalle

- **AD-01** · `/admin` usa Supabase Auth con Google OAuth y PKCE. El único correo del equipo es `vasoguiracordoba@gmail.com`. El hook Before User Created admite únicamente el alta de esa cuenta por Google, sin datos iniciales. El filtro del panel exige proveedor y sesión OAuth. Las políticas de Supabase y las APIs también aplican la restricción.
- **AD-02** · El listado muestra hasta 10 pedidos por página, ordenados por `updated_at DESC, id DESC`. La consulta pide la página actual y hasta una página adicional. Busca por código, ID, nombre, teléfono o estado y filtra por estado y fecha de creación. **Actualizar lista** restablece filtros y consulta la primera página de nuevo.
- El filtro **Novedades** combina **Todos**, **Nuevos recientes** y **Editados recientes** con los filtros existentes. Los dos últimos muestran novedades pendientes de lectura desde su registro, sin un vencimiento por fecha. El alta muestra **Nuevo** y una edición del cliente muestra **Editado por el cliente**. Abrir el detalle reconoce esa novedad para el equipo sin cambiar el estado ni la fecha de edición. El reconocimiento de una revisión anterior no borra una edición posterior. Los pedidos anteriores a la migración se incorporan sin aviso hasta que el cliente los edite.
- **AD-03** · La cabecera de filtros y la paginación quedan visibles durante el scroll del listado. La casilla de cabecera actúa sobre la página visible y las filas con borrado permitido. El detalle separa **Diseño** y **Datos del pedido**, muestra el selector de estado arriba de las pestañas y mantiene las acciones de guardado y borrado al pie cuando corresponden.
- **AD-04** · El detalle muestra la estampa plana, fechas, referencia corta y acciones del pedido. En **Diseño**, el orden de las acciones disponibles es **Pasar a producción** o **Abrir carpeta en Drive**, **Editar diseño**, **Copiar enlace del diseño** y **Compartir por WhatsApp**. **Editar diseño** abre el editor en una pestaña nueva cuando el estado permite edición. El formulario reutiliza los controles de cantidad, nombres y WhatsApp. El selector de país se superpone al contenido. Usá loaders mientras se consulta o escribe y alertas con icono y color para informar el resultado.

Código principal · `src/app/admin/page.tsx`, `dashboard.css`, `login.css`, `src/lib/admin-access.ts`, `order-status.ts` y las migraciones de RLS.

## Estados y transiciones

| Estado visible | Valor guardado | Regla de acceso y acciones |
| --- | --- | --- |
| Solicitado | `solicitado` | Permite edición y borrado. Es el estado inicial de los pedidos nuevos. |
| En revisión | `en_revision` | Permite edición y borrado. Se asigna al guardar una edición del cliente. |
| En producción | `en_produccion` | Arte y datos bloqueados. La única transición posterior es a Completado. El borrado está bloqueado. |
| Completado | `completado` | Arte, datos y estado bloqueados. Permite borrado individual y en lote. |

- **AD-05** · **Pasar a producción** es la entrada al estado `en_produccion`. El selector de estados no ofrece esa transición directa. La transición se confirma en el servidor después de guardar un PDF para la misma revisión. Conservá las guardas de API, UI y base de datos.
- **AD-06** · `borrador` es un estado interno privado. Conservá su tratamiento en las consultas y compatibilidad, sin mostrarlo como una opción pública ni como un estado operativo adicional.

## Exportación a Google Drive

- **AD-07** · **Pasar a producción** requiere un pedido elegible y guardado. El diálogo muestra total de páginas, con nombre y sin nombre. Usa `productionNames` para producir una entrada por vaso, en el orden de la lista, completando las páginas restantes con el espacio de nombre vacío.
- **AD-08** · El PDF tiene una página de 27 × 21 cm a 200 ppp por vaso. El cliente usa el mismo renderizado del editor. La API comprueba que el PDF sea válido, de hasta 60 MB y con las dimensiones y cantidad esperadas. Se verifica la revisión antes y después de subir los archivos.
- Los PDF de más de 3 MiB se cargan por partes al bucket privado temporal. El permiso requiere una sesión de administración y una revisión vigente. El servidor verifica las partes y el PDF completo antes de enviarlo a Drive y actualizar el estado.
- **AD-09** · Drive usa OAuth separado del login de Supabase y el alcance `drive.file`. La carpeta raíz configurada se autoriza con Google Picker. Cada pedido tiene una subcarpeta nombrada `DD-MM-YYYY NOMBRE DEL CONTACTO` con fecha de Córdoba al reservar la exportación. La subcarpeta hereda permisos de la raíz. Los reintentos reutilizan identificadores reservados por pedido y raíz y respetan la reserva temporal que evita dos exportaciones simultáneas.

Código principal · `src/components/production-action.tsx`, `src/components/designer/production-pdf.tsx`, `src/lib/production-layout.ts`, `production-drive.ts`, `src/app/api/admin/production/[id]/route.ts`, `src/app/api/admin/drive/`.

El botón **Google Drive** del panel permite conectar OAuth, autorizar la carpeta y comprobar el destino con la lista de pedidos vacía. La exportación se inicia desde el detalle de un pedido habilitado.

## Compartir por WhatsApp

- **AD-10** · **Compartir por WhatsApp** aparece debajo de **Copiar enlace del diseño** cuando el pedido está En producción o Completado y tiene carpeta y archivo registrados. Prepara el PNG plano del pedido y el texto antes del clic para preservar la activación requerida por Web Share.
- **AD-11** · El mensaje incluye código público, nombre registrado de la carpeta de Drive, enlace de la carpeta, cantidad total, con nombre, sin nombre y lista completa en orden de impresión. Omite la línea de contacto. El nombre del contacto puede figurar dentro del nombre de carpeta si forma parte de él. La ruta privada vincula el registro de exportación por pedido, carpeta y archivo.
- **AD-12** · Si el dispositivo admite compartir texto y archivo, abre su panel nativo para que el equipo elija WhatsApp y seleccione el chat. Para navegadores sin esta capacidad o mensajes de más de 900 caracteres, ofrece copiar el mensaje completo, descargar la plantilla y abrir WhatsApp. El enlace de apertura lleva solo texto genérico. Si falta la plantilla plana, avisa y muestra la opción de compartir el texto. El equipo confirma el envío en WhatsApp.
- **AD-15** · Antes de compartir un pedido En producción se puede elegir Sin combo, Lente, Tiro o Lente y Tiro. El mensaje agrega una línea solo si se eligió un combo. El equipo registra la selección mediante **Confirmar envío** después de compartir o de abrir WhatsApp. Cerrar el diálogo antes de confirmar conserva el valor previo. El detalle muestra el último combo registrado. Los pedidos completados pueden volver a compartir con ese valor.

Código principal · `src/components/production-share.tsx`, `src/app/api/admin/production/[id]/share/route.ts`. La comprobación automática del panel nativo es simulada. La entrega real depende del navegador y de WhatsApp.

## Eliminación

- **AD-13** · Tanto el borrado individual como el múltiple requieren confirmación explícita con aviso de permanencia, loader y resultado. Un pedido En producción queda excluido. Un pedido Completado puede borrarse por ambos caminos.
- **AD-14** · La API valida administrador y revisión, marca `deletion_pending`, elimina las carpetas del pedido en Drive y los objetos en R2 y Supabase Storage histórico, y finalmente borra la fila. Las referencias públicas dejan de estar disponibles mientras el borrado está pendiente. Si un proveedor falla, la eliminación queda reintentable. Se protege la carpeta raíz y se respeta una exportación activa.

Código principal · `src/app/api/admin/designs/[id]/route.ts` y las migraciones de exportación y protección de estados.

Verificación · [matriz de administración](../verification.md#matriz-de-regresión).
