# AD · Administración, impresión y despacho

## Acceso, listado y detalle

- **AD-01** · `/admin` usa Supabase Auth con Google OAuth y PKCE. El único correo del equipo es `vasoguiracordoba@gmail.com`. El hook Before User Created admite únicamente el alta de esa cuenta por Google, sin datos iniciales. El filtro del panel exige proveedor y sesión OAuth. Las políticas de Supabase y las APIs también aplican la restricción.
- **AD-02** · El listado muestra hasta 10 pedidos por página, ordenados por `updated_at DESC, id DESC`. La consulta pide la página actual y hasta una página adicional. Busca por código, ID, nombre, teléfono o estado y filtra por estado y fecha de creación. **Actualizar lista** restablece filtros y consulta la primera página de nuevo.
- El filtro **Novedades** combina **Todos**, **Nuevos recientes** y **Editados recientes** con los filtros existentes. Los dos últimos muestran novedades pendientes de lectura desde su registro, sin un vencimiento por fecha. El alta muestra **Nuevo** y una edición del cliente muestra **Editado por el cliente**. Abrir el detalle reconoce esa novedad para el equipo sin cambiar el estado ni la fecha de edición. El reconocimiento de una revisión anterior no borra una edición posterior. Los pedidos anteriores a la migración se incorporan sin aviso hasta que el cliente los edite.
- **AD-03** · La cabecera de filtros y la paginación quedan visibles durante el scroll del listado. La casilla de cabecera actúa sobre la página visible y las filas con borrado permitido. La tabla usa todo el ancho del panel. Al abrir un diseño se muestra un modal adaptable con margen alrededor, foco contenido y cierre con Escape. Al cerrar se conserva el listado y se devuelve el foco a la fila cuando sigue disponible. El modal separa **Diseño** y **Datos del pedido**, muestra el selector de estado arriba de las pestañas y mantiene las acciones de guardado y borrado en una fila compacta abajo a la derecha del modal cuando corresponden. El contenido se desplaza de forma independiente del pie.
- **AD-04** · El detalle muestra la estampa plana, fechas, referencia corta y acciones del pedido. En **Diseño**, el orden de las acciones disponibles es **Pasar a producción** o **Abrir carpeta en Drive**, **Editar diseño**, **Copiar enlace del diseño** y **Compartir por WhatsApp**. **Editar diseño** abre el editor en una pestaña nueva cuando el estado permite edición. En **Datos del pedido**, Contacto y Vasos y personalización están lado a lado en modales amplios. En móvil, las secciones y los campos de WhatsApp se apilan. El formulario reutiliza los controles de cantidad, nombres y WhatsApp. El selector de país se superpone al contenido. Usá loaders mientras se consulta o escribe y alertas con icono y color para informar el resultado.

Código principal · `src/app/admin/page.tsx`, `dashboard.css`, `login.css`, `src/lib/admin-access.ts`, `order-status.ts` y las migraciones de RLS.

## Estados y transiciones

| Estado visible | Valor guardado | Regla de acceso y acciones |
| --- | --- | --- |
| Solicitado | `solicitado` | Permite edición y borrado. Es el estado inicial de los pedidos nuevos. |
| En revisión | `en_revision` | Permite edición y borrado. Se asigna al guardar una edición del cliente. |
| En producción | `en_produccion` | Arte y datos bloqueados. La única transición posterior es a Completado. El borrado está bloqueado. |
| Completado | `completado` | Arte y datos bloqueados. Permite agregar vasos y volver a producción mediante un PDF adicional. Permite borrado individual y en lote si no hay un ajuste pendiente. |

- **AD-05** · **Pasar a producción** es la entrada inicial al estado `en_produccion`. El selector de estados no ofrece esa transición directa. La transición se confirma en el servidor después de guardar un PDF para la misma revisión. Conservá las guardas de API, UI y base de datos.
- **AD-06** · `borrador` es un estado interno privado. Conservá su tratamiento en las consultas y compatibilidad, sin mostrarlo como una opción pública ni como un estado operativo adicional.

## Exportación a Google Drive

- **AD-07** · **Pasar a producción** requiere un pedido elegible y guardado. El diálogo muestra total de páginas, con nombre y sin nombre. Usa `productionNames` para producir una entrada por vaso, en el orden de la lista, completando las páginas restantes con el espacio de nombre vacío.
- **AD-08** · El PDF tiene una página de 27 × 21 cm a 200 ppp por vaso. El cliente usa el mismo renderizado del editor. La API comprueba que el PDF sea válido, de hasta 60 MB y con las dimensiones y cantidad esperadas. Se verifica la revisión antes y después de subir los archivos.
- Los PDF de más de 3 MiB se cargan por partes al bucket privado temporal. El permiso requiere una sesión de administración y una revisión vigente. El servidor verifica las partes y el PDF completo antes de enviarlo a Drive y actualizar el estado.
- **AD-09** · Drive usa OAuth separado del login de Supabase y el alcance `drive.file`. La carpeta raíz configurada se autoriza con Google Picker. Cada pedido tiene una subcarpeta nombrada `DD-MM-YYYY NOMBRE DEL CONTACTO` con fecha de Córdoba al reservar la exportación. La subcarpeta hereda permisos de la raíz. Los reintentos reutilizan identificadores reservados por pedido y raíz y respetan la reserva temporal que evita dos exportaciones simultáneas.

Código principal · `src/components/production-action.tsx`, `src/components/designer/production-pdf.tsx`, `src/lib/production-layout.ts`, `production-drive.ts`, `src/app/api/admin/production/[id]/route.ts`, `src/app/api/admin/drive/`.

El botón **Google Drive** del panel permite conectar OAuth, autorizar la carpeta y comprobar el destino con la lista de pedidos vacía. La exportación se inicia desde el detalle de un pedido habilitado.

## Historial editable

- **AD-16** · El admin consulta hasta tres versiones anteriores por pedido y puede revisar su muestra y restaurar una versión mientras el pedido sea editable. Guardar cambios en el editor del equipo o del cliente archiva el arte anterior. Los cambios de contacto o de estado sin reemplazo de arte no crean versiones. Restaurar mantiene el contacto, la cantidad y los nombres vigentes y conserva la versión que estaba activa en el historial. La consulta pública sigue mostrando la versión activa y una restauración del admin no envía correo.
- **AD-17** · Al pasar a **En producción** o **Completado**, el historial deja de estar disponible y se retiran sus PNG y paquetes de capas. Se conserva el arte vigente para el PDF y la vista compartida. El borrado de un pedido elimina también sus revisiones pendientes o anteriores antes de quitar la fila. Si el almacenamiento falla, quedan referencias privadas para reintentar la limpieza.

## Ajustes en producción

- **AD-18** · En **Datos del pedido**, el equipo puede agregar vasos con o sin nombre. La cantidad total sigue entre 1 y 400 y ningún ajuste puede tener más nombres que vasos. Los nombres adicionales se imprimen cuando la estampa tiene una ubicación editable para el nombre. El PDF adicional contiene solo las páginas nuevas y se guarda junto al principal, en la carpeta original.
- **AD-19** · Quitar nombres es posible aunque la cantidad total quede igual. Si hay menos vasos que nombres, el panel indica cuáles deben quitarse antes de confirmar. La reducción reemplaza el PDF principal con el mismo ID y conserva el orden de los nombres restantes. Si existían PDFs adicionales, el principal reúne los vasos vigentes y se retiran los PDFs adicionales anteriores a la papelera para evitar duplicados.
- **AD-20** · El ajuste se confirma después de guardar los archivos en Drive. Si una carga falla, se puede reintentar con el mismo archivo reservado. Mientras hay un ajuste pendiente se bloquean otro ajuste, el cierre como Completado y la preparación del mensaje. Los pedidos Completados muestran el resumen vigente y pueden compartirlo. El mensaje incluye el enlace a la carpeta original, los totales, los nombres vigentes numerados y una lista numerada por cada PDF adicional activo. Al eliminar el pedido, se borran los registros de ajuste junto con la fila y se elimina la carpeta asociada.

- **AD-21** · En **Completado** solo se pueden agregar vasos. El ajuste guarda un PDF adicional en la carpeta original y conserva el archivo principal. El pedido vuelve a **En producción** cuando Drive confirma la carga y la base registra el ajuste. Si falla, el pedido conserva **Completado** y el equipo puede continuar el ajuste. Al reabrirse el pedido se muestra la pestaña **Diseño** con el mensaje actualizado de WhatsApp y la selección de combo disponible. El selector de estados sigue sin permitir reabrir directamente.

- **AD-22** · Una reducción exige que el PDF principal exista en la carpeta registrada antes de reservar el ajuste. Si el servidor pierde la respuesta, el panel verifica el mismo ID y recupera la confirmación sin volver a generar el PDF ni aplicar el ajuste. Una reserva pendiente se puede cancelar si no hay una carga activa y todavía no se intentó escribir en Drive. Los reintentos de una reserva cancelada no cambian el pedido.

Código principal · `src/components/production-adjustments.tsx`, `src/lib/production-adjustments.ts`, `src/app/api/admin/production/[id]/adjustments/route.ts` y las migraciones `20261211000512_production_order_adjustments.sql`, `20261211001838_reopen_completed_order_for_additions.sql` y `20261211005534_recover_or_cancel_production_adjustment.sql`.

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
