# Arquitectura y decisiones

## Aplicación y herramientas

El proyecto usa Next.js 16.4.6 con App Router y Cache Components, React 19.3, TypeScript, Tailwind 4.3.3 y CSS del proyecto. `package.json` y `pnpm-lock.yaml` fijan comandos y dependencias. Se verificó Node 22 y pnpm 10.15.1 como entorno de trabajo. Para APIs del framework, revisá los documentos de la versión instalada en `node_modules/next/dist/docs/`.

Konva renderiza y edita el diseño plano. Three.js muestra ese arte sobre el vaso. Driver.js guía el editor. ONNX Runtime Web procesa imágenes localmente. Zod valida cargas y respuestas estructuradas. Supabase contiene pedidos y autenticación. R2 guarda el arte. Google Drive contiene los PDF de producción y SMTP de Gmail notifica al equipo.

## Mapa de rutas

| Ruta | Responsabilidad | Límite de acceso |
| --- | --- | --- |
| `/` | Portada, inicio del diseño y búsqueda por código | Pública |
| `/disenar` | Editor, borrador local y confirmación | Pública |
| `/ver-diseno?codigo=...` | Visor y entrada a edición autorizada del cliente | Vista mediante código. Edición con permiso. |
| `/privacidad` | Política vinculada a la confirmación | Pública |
| `/admin` | Pedidos, detalle y editor del equipo mediante query | Supabase Auth con Google y autorización del equipo |
| `POST /api/reference-design` | Recorte validado, revisión y reconstrucción o capas | Origen del diseñador, validación y límites por instancia |
| `POST /api/designs` | Alta idempotente, archivos del pedido, consentimiento y recibo | Validación de carga y reglas de negocio |
| `PATCH /api/designs` | Editar una revisión | Administrador o permiso del cliente. Estado y revisión vigentes. |
| `GET/HEAD /api/designs/view/[code]` | Consultar un código exacto y recuperar su arte | Arte y señal de edición si corresponde. Sin contacto, nombres del pedido ni metadatos privados. |
| `GET/POST /api/designs/edit/[code]` | Recuperar arte/documento y emitir o canjear permiso | Cookie por pedido o credencial válida según operación |
| `GET /api/admin/designs/[id]/image` | Leer PNG privado o paquete de capas con `?layers=1` | Bearer de administrador |
| `GET/POST /api/admin/designs/[id]/versions` | Listar, ver y restaurar versiones anteriores, o reintentar una limpieza pendiente | Bearer de administrador, pedido y revisión vigentes al restaurar |
| `DELETE /api/admin/designs/[id]` | Eliminación definitiva y reintentable | Bearer de administrador, estado y revisión |
| `POST /api/admin/production/[id]` | Validar y publicar PDF en Drive | Bearer de administrador, pedido elegible y revisión |
| `GET/PATCH /api/admin/production/[id]/share` | Preparar el texto de WhatsApp y registrar el combo confirmado | Bearer de administrador y exportación. El registro del combo requiere En producción. |
| `/api/admin/drive` y `/api/admin/drive/callback` | Conectar OAuth y seleccionar raíz | Flujo del equipo con validación de estado y PKCE |
| `/flags/[code]`, `/emojis/[code]`, `/image-runtime/[file]` | Servir arte de catálogos y runtime permitido | Rutas de recursos locales |

El panel también lee listas/detalles y guarda datos del formulario directamente mediante el cliente Supabase con RLS. Mantené esa distinción cuando rastrees una solicitud desde la UI. La ruta antigua `/equipo` ya no existe.

## Fuentes de verdad

| Dato | Fuente | Regla de evolución |
| --- | --- | --- |
| Diseño editable | `DesignDraft` en `src/lib/design.ts` | Validar el esquema y conservar borradores, modos y piezas históricas. |
| Apariencia y medidas | `orderedPieces`, `print-layout.ts` y `design-canvas.tsx` | Reutilizar geometría y orden en el lienzo, la plantilla plana, el 3D y el PDF. |
| Borrador público | `localStorage` para documento, IndexedDB para archivos | Guardar recursos asociados y limpiar ambos después de un envío confirmado. Separar la edición de pedidos del borrador público. |
| Pedido confirmado | `public.design_orders` | UUID interno para API administrativa, `order_number` para `VG-<número>`, `tracking_code` para compatibilidad de consultas. Preservar revisión, estado y relación con archivos. |
| Nombres y cantidades | Documento del pedido, columnas derivadas y detalles privados por fila | Validar en UI y servidor. El arreglo opcional de detalles se guarda en el mismo orden de los nombres. Los ajustes guardan sus detalles en JSON junto con los nombres del PDF. Revisar restricciones de base al cambiar límites o datos históricos. |
| Arte persistido | Bucket privado, referenciado por `image_path` | `ORDER_STORAGE_PROVIDER=supabase` usa Supabase Storage. La configuración predeterminada usa R2. `.template.png` es la plantilla plana. `-layers.template.png` tiene un `.layers.json` asociado mediante `orderLayerPath`. Conservá y migrá ambos. |
| Producción | `production_exports` y referencias en `design_orders` | Conservar IDs y nombre registrados. Una reserva se identifica por pedido y raíz. |
| Autorización de Drive | `production_drive_connection` | Refresh token cifrado con clave del entorno. Permisos de servidor. Reautorizar al cambiar cliente o clave. |

## Decisiones que hay que preservar

- **ARC-01 · Compartir arte y autorizar edición son permisos distintos.** Un código público es corto y secuencial. Cualquiera que lo conozca o adivine puede intentar ver el arte. Las rutas públicas deben devolver solo lo necesario para la visualización exacta. El cliente edita con cookie HTTP-only por pedido o clave privada canjeada. El servidor revalida estado y revisión al escribir. No uses el código público como credencial de edición.
- **ARC-02 · La autorización del equipo se aplica también en servidor y base.** `canAccessAdmin` y las políticas requieren correo del equipo, proveedor Google y sesión OAuth. La clave pública habilita el cliente con RLS. Service Role, R2, Gmail, OpenAI y credenciales privadas de Drive quedan del lado del servidor. La configuración pública de Picker no debe incluir el secreto OAuth.
- **ARC-03 · La confirmación y edición tienen efectos en servicios distintos.** El arte va al bucket configurado y la fila a Supabase. El alta usa un token idempotente y el guardado compara versión previa. Para errores parciales, conservá las comprobaciones, limpieza de objetos y estados reintentables. Gmail se dispara después de guardar. La base conserva la reserva y la marca de aviso de alta.
- Para guardar diseños o generar PDFs de más de 3 MiB, la ruta reserva una transferencia en Supabase y emite URLs firmadas para partes de hasta 4 MiB en `order-transfers`. La confirmación lleva solo el identificador. El servidor reensambla el contenido, lo valida y ejecuta el guardado. Retira las partes recibidas. Una reserva posterior limpia las partes abandonadas una vez vencidos los enlaces. Los resultados de reconstrucción por IA salen por streaming con el mismo JSON.
- **ARC-04 · El PDF corresponde a una revisión específica.** La API compara `updated_at`, valida la cantidad, reserva recursos en Drive y verifica otra vez al promover. El borrado reclama el pedido y retira sus recursos antes de eliminar la fila. Estas operaciones coordinan varios servicios y deben soportar reintentos parciales.
- **ARC-07 · El historial y la revisión activa se actualizan juntos.** El trigger de `design_orders` conserva hasta tres versiones anteriores en `order_design_versions` y mueve las versiones descartadas a limpieza dentro de la misma actualización. Una fila sin documento conserva solo la referencia necesaria para reintentar el borrado de objetos. R2 y Supabase Storage no forman parte de la transacción de Postgres.
- **ARC-05 · La IA de referencia y el procesamiento local tienen responsabilidades distintas.** La primera recibe un recorte y propone una estampa o capas. El procesamiento local trabaja dentro del navegador sobre imágenes ya en el editor. Conservá la revisión de contenido, el aviso de privacidad y la apariencia cuando la separación falla. La aplicación no guarda la foto original de referencia en el pedido. Las condiciones de tratamiento del proveedor corresponden a su configuración y a la política publicada.
- **ARC-06 · Los servicios locales sustituyen destinos remotos.** Supabase CLI y Mailpit corren en el entorno local. Compose levanta Wrangler con un volumen persistente. Los flujos que involucran OAuth de Google, OpenAI, Gmail real o Drive requieren credenciales legítimas. Para pruebas automáticas preferí fixtures y respuestas simuladas.

Configuración y migración · [README](../README.md#pedidos-en-producción). Criterios de negocio · [índice SDD](specs/README.md).
