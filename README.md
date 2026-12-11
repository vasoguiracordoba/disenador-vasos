# Diseñador de Vaso Güira

Para continuar el proyecto desde otro chat o con otro agente, empezá por [AGENTS.md](AGENTS.md) y el [índice SDD](docs/specs/README.md). Ahí están el mapa de arquitectura, las especificaciones por flujo, la guía de interfaz y las pruebas que conviene ejecutar según el cambio.

## Desarrollo local en Windows

Para el primer arranque, creá `.env.local` y cargá las dos variables de Google indicadas en [Acceso del equipo con Google](#acceso-del-equipo-con-google). Con Docker Desktop en ejecución, corré estos comandos en PowerShell desde la raíz del proyecto.

```powershell
pnpm install
node --env-file=.env.local node_modules/supabase/dist/supabase.js start
docker compose up -d --build r2
.\scripts\setup-local.ps1
pnpm dev --port 3001
```

Supabase CLI inicia sus propios contenedores. Docker Compose inicia el emulador de R2 de Cloudflare Wrangler en el puerto 8787 y conserva los objetos en el volumen `vaso-guira_r2-data`. El script aplica las migraciones locales y completa las variables faltantes de `.env.local` sin pisar las existentes.

- [Diseñador público](http://localhost:3001/disenar). El borrador vive en el navegador. Al confirmar, completá el contacto para recibir el código. La lista de nombres es opcional.
- [Panel del equipo](http://localhost:3001/admin). Permite buscar por referencia, ID, nombre o teléfono, filtrar por estado y fecha de creación, consultar la muestra privada y editar los datos del pedido.
- [Bandeja de prueba](http://127.0.0.1:54324). Mailpit captura el aviso con el código y el enlace al pedido.
- [Supabase Studio local](http://127.0.0.1:54323). Las migraciones están en `supabase/migrations`.

### Acceso del equipo con Google

El panel admite únicamente una sesión OAuth de Google de `vasoguiracordoba@gmail.com`. La restricción se aplica en el panel, la API de pedidos y las políticas RLS de Supabase.

1. En Google Auth Platform, creá un cliente OAuth de tipo **Aplicación web**. Agregá el origen que usás para abrir el panel, por ejemplo `http://localhost:3000`, y registrá como URI de redirección autorizada `http://127.0.0.1:54321/auth/v1/callback`. Si la app de Google está en modo de prueba, agregá el correo del equipo a los usuarios de prueba. [Configuración de Google y Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
2. Agregá `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` y `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` a `.env.local` en la raíz del proyecto. Ese archivo está excluido de Git. Google está habilitado en `supabase/config.toml`. Si Supabase ya estaba iniciado, detenelo con `pnpm exec supabase stop` y arrancalo con el comando de desarrollo local que carga `.env.local`. [Configuración de Supabase CLI](https://supabase.com/docs/guides/local-development/cli/config).
3. Entrá a `/admin` desde el mismo origen autorizado y elegí **Continuar con Google**.

Para ejecutar las pruebas de pedidos que requieren el panel autenticado, iniciá sesión en el navegador de Playwright, guardá su estado de almacenamiento en un archivo privado y pasá su ruta en `PLAYWRIGHT_GOOGLE_ADMIN_STATE`. El archivo contiene la sesión y debe quedar fuera de Git.

## Pedidos en producción

### Supabase Auth y almacenamiento de diseños

Para usar Supabase Storage, configurá `ORDER_STORAGE_PROVIDER=supabase` en el servidor. Las migraciones crean el bucket privado `finished-designs` y habilitan tanto las plantillas PNG como los paquetes de capas JSON. El servidor usa las variables de Supabase de la tabla de abajo y administra ambos archivos con la clave privada. Las variables `R2_*` se usan en despliegues con R2. Verificá que el bucket elegido esté vacío al preparar un lanzamiento sin datos.

Las cargas de más de 3 MiB pasan por el bucket privado temporal `order-transfers` de Supabase, incluso si el almacenamiento definitivo usa R2. Aplicá la migración de transferencias antes de publicar el código. Un PDF puede ocupar hasta 60 MiB porque cada parte temporal se limita a 4 MiB. La confirmación del pedido sigue verificando la estampa o el PDF. Las partes se eliminan al recibir una carga completa y las reservas posteriores limpian las partes abandonadas cuando caducan los permisos.

Si Vercel despliega automáticamente desde GitHub, aplicá las migraciones requeridas en el Supabase de producción antes de publicar en la rama de producción. Contrastá los archivos de `supabase/migrations` con el historial del proyecto. Una columna faltante puede impedir tanto el listado como el detalle de los pedidos.

1. Creá o elegí el proyecto de Supabase y aplicá las migraciones de `supabase/migrations`. Revisá primero el destino con `pnpm exec supabase link --project-ref <project-ref>` y `pnpm exec supabase db push --dry-run`. Aplicá con `pnpm exec supabase db push` cuando el destino y el SQL estén verificados. [Migraciones de Supabase](https://supabase.com/docs/guides/deployment/database-migrations).
2. Activá Google en **Authentication → Sign In / Providers** del proyecto y cargá el Client ID y el Client Secret de producción. En Google registrá la URI de callback indicada por Supabase. En **URL Configuration** agregá la URL exacta de producción de `/admin`. Antes de habilitar altas, configurá **Authentication → Hooks → Before User Created** con la función Postgres `public.restrict_vasoguira_signup`. Dejá Google como único proveedor. La primera sesión de `vasoguiracordoba@gmail.com` crea el único usuario admitido. [Configuración del proveedor](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Hook de alta](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook).
3. Si elegís Cloudflare R2, habilitá R2 y creá un bucket **privado**, por ejemplo `finished-designs`. Generá credenciales S3 con permiso de lectura y escritura restringido al bucket. R2 Standard tiene un cupo gratuito mensual y cobra los excedentes según almacenamiento y operaciones. [Primeros pasos con R2](https://developers.cloudflare.com/r2/get-started/s3/) · [Precios de R2](https://developers.cloudflare.com/r2/pricing/).
4. Configurá las variables del despliegue antes de compilar Next.js. Las dos con prefijo `NEXT_PUBLIC_` se incorporan al frontend. `SUPABASE_SERVICE_ROLE_KEY` y todas las credenciales de R2 quedan del lado del servidor.

   | Variable | Valor en producción |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | URL HTTPS del proyecto Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave pública publishable o anon |
   | `SUPABASE_SERVICE_ROLE_KEY` | Clave privada secret o service role |
   | `ORDER_STORAGE_PROVIDER` | `supabase` para guardar en Supabase Storage. El valor predeterminado usa R2. |
   | `R2_ENDPOINT` | Endpoint HTTPS S3 de la cuenta, sin el nombre del bucket |
   | `R2_BUCKET` | Nombre del bucket privado |
   | `R2_ACCESS_KEY_ID` | Access Key ID del token R2 |
   | `R2_SECRET_ACCESS_KEY` | Secret Access Key del token R2 |

5. Para un lanzamiento vacío, aplicá solo las migraciones. Verificá que `design_orders`, `production_exports` y el bucket de diseños estén vacíos, y que Supabase Auth tenga solamente la cuenta asignada después de su primer inicio de sesión. Usá un entorno de prueba separado para confirmar un pedido y verificar el envío real de correo. En local, Mailpit recibe el aviso mientras Gmail esté sin configurar.

Para avisar al equipo por Gmail al recibir un diseño, habilitá la verificación en dos pasos del remitente y generá una [contraseña de aplicación de Google](https://myaccount.google.com/apppasswords). Configurá estas variables privadas del servidor. `ORDER_NOTIFICATION_ORIGIN` debe ser el origen donde el equipo puede abrir el panel. En local se puede usar `http://localhost:3000`.

```dotenv
GMAIL_FROM=vasoguiracordoba@gmail.com
GMAIL_APP_PASSWORD=
ORDER_NOTIFICATION_TO=vasoguiracordoba@gmail.com
ORDER_NOTIFICATION_ORIGIN=
```

El servidor usa SMTP de Gmail por TLS en el puerto 465 y envía al equipo el código del diseño, los enlaces al panel y a la vista 3D, el nombre y teléfono del contacto y la plantilla plana en PNG. Si el correo falla, el pedido sigue guardado. Podés usar el dominio HTTPS del alojamiento como `ORDER_NOTIFICATION_ORIGIN` y enviar desde la cuenta Gmail. La contraseña de aplicación es independiente de los tokens OAuth que vencen a los siete días en modo Prueba. Google la revoca al cambiar la contraseña de la cuenta. Si eso ocurre, generá una nueva y actualizá la variable del servidor. [Contraseñas de aplicación de Google](https://support.google.com/accounts/answer/185833).

### Qué se guarda y cómo migrar pedidos existentes

Supabase conserva `design_orders` con UUID interno, número de pedido `order_number`, referencia anterior `tracking_code`, contacto, teléfono, `created_at`, `updated_at`, estado, lista de nombres y documento del editor. El panel muestra el número como `VG-1001` y permite abrir el detalle con `/admin?id=VG-1001` o el editor con `/admin?id=VG-1001&editar=1`. Los enlaces anteriores por UUID o referencia siguen vigentes. `image_path` identifica el PNG en R2 y `image_reference` lo entrega después de validar el acceso del equipo. Los pedidos nuevos y las revisiones guardan la plantilla plana bajo la extensión `.template.png`. Los diseños con capas de imagen guardan además un archivo privado `.layers.json` junto a la plantilla `-layers.template.png`. Al migrar R2, copiá ambos archivos para conservar la edición. Los pedidos históricos con una plantilla plana se pueden editar como una sola imagen cuando las capas originales ya no están en el navegador.

### Producción en Google Drive

El acceso de Drive usa un cliente OAuth propio. Habilitá Google Drive API y Google Picker API en el mismo proyecto. Configurá la clave de Picker para **Google Picker API**, el origen del panel y `https://docs.google.com/*`. Usá exactamente la misma URI de redirección en Google Cloud y en el servidor.

| Variable del servidor | Valor |
| --- | --- |
| `GOOGLE_DRIVE_CLIENT_ID` y `GOOGLE_DRIVE_CLIENT_SECRET` | Cliente OAuth web de Drive |
| `GOOGLE_DRIVE_REDIRECT_URI` | `http://localhost:3000/api/admin/drive/callback` en local |
| `GOOGLE_DRIVE_PROJECT_NUMBER` | Número del proyecto de Google Cloud |
| `GOOGLE_DRIVE_PICKER_KEY` | Clave de Picker restringida por sitio y API |
| `GOOGLE_DRIVE_FOLDER_ID` | ID de la carpeta raíz de producción |
| `GOOGLE_DRIVE_TOKEN_KEY` | 32 bytes aleatorios en hexadecimal para cifrar la autorización guardada en Supabase |

Después de aplicar las migraciones, en el encabezado de **Administración** abrí **Google Drive**. Conectá la cuenta del equipo y seleccioná la carpeta configurada para autorizarla. También podés completar la conexión desde **Pasar a producción** en un pedido **Solicitado** o **En revisión**. Si cambia la carpeta raíz, actualizá su ID y seleccioná la nueva carpeta. Para cambiar de cliente OAuth o de clave de cifrado, volvé a conectar la cuenta.

El panel genera una página por vaso de 27 × 21 cm a 200 ppp. Usa la fecha del pase a producción en hora de Córdoba para el nombre de la carpeta. El servidor acepta PDF de hasta 60 MB. En un despliegue, el límite de carga del alojamiento también debe admitir el archivo. El pedido pasa a producción cuando se confirma la subida del PDF y el pedido sigue en la versión exportada.

La carpeta de cada pedido hereda el acceso de su carpeta raíz. Compartí la carpeta raíz definitiva con el equipo de impresión y repetí la autorización desde el panel cuando cambie el destino. Para desplegar, agregá el origen público a la clave de Picker y la URI de callback de ese entorno al cliente OAuth de Drive.

El historial editable del admin requiere la migración `20261210234255_keep_order_design_versions.sql` antes de publicar el código que la usa. Conserva hasta tres versiones anteriores en el almacenamiento privado ya configurado. Al pasar a producción, completar o eliminar un pedido, la aplicación limpia sus archivos históricos. Si el proveedor falla, el panel permite reintentar la limpieza. El historial comienza con las ediciones que informan el origen de la revisión, una vez publicado el código compatible.

Los ajustes de vasos y nombres de pedidos en producción requieren la migración `20261211000512_production_order_adjustments.sql`. Usan la conexión de Google Drive y la carpeta registrada para cada pedido. Los cambios de nombres o cantidad no requieren nuevas variables ni un bucket de almacenamiento. Para admitir adicionales también en pedidos completados, aplicá a continuación `20261211001838_reopen_completed_order_for_additions.sql`. La recuperación y cancelación de ajustes requiere `20261211005534_recover_or_cancel_production_adjustment.sql`. La personalización por nombre en producción requiere después `20261211141452_personalize_names_for_production.sql`.

### Migrar pedidos y archivos guardados

Para pasar los archivos de pedidos existentes de Supabase Storage a R2 sin cambiar de base de datos, usá `scripts/copy-order-artwork-to-r2.mjs`. Cargá `SUPABASE_SOURCE_URL`, `SUPABASE_SOURCE_SERVICE_ROLE_KEY` y las cuatro variables `R2_*` en un archivo privado fuera del repositorio. Ejecutá `node --env-file=<archivo-privado> scripts/copy-order-artwork-to-r2.mjs` para contar los archivos y repetí con `--apply` para copiar PNG y capas JSON. El script conserva las rutas, evita sobreescribir objetos y verifica el tipo y el SHA-256 de cada copia. Conservá los objetos de origen durante el cambio, repetí la copia para incluir pedidos que hayan llegado durante el despliegue y comprobá la vista 3D y la edición con capas antes de retirar el origen.

1. Si hay pedidos reales que conservar, exportá únicamente los registros necesarios de `public.design_orders` como datos de PostgreSQL, preservando UUID, `order_number`, códigos, fechas y `image_path`. Después de importar números explícitos en un destino vacío, sincronizá la secuencia de `order_number` con el mayor número importado antes de recibir pedidos nuevos. Las cuentas locales de prueba y el correo de Mailpit se recrean o quedan fuera de la migración.
2. Copiá los objetos al bucket R2 definitivo antes de importar las filas. Podés usar un cliente S3 configurado con la región `auto`, el endpoint y las credenciales de cada destino. Si los PNG vienen del antiguo bucket de Supabase Storage, descargalos de ahí y subilos a R2 bajo la misma clave. Conservá `image/png` para plantillas y `application/json` para los paquetes de capas. [Endpoint S3 del emulador local](https://developers.cloudflare.com/r2/local-development/#serve-buckets-over-the-s3-api).
3. Importá los datos después de aplicar las migraciones. PostgreSQL calcula `name_list`, `name_count`, `cup_quantity` e `image_reference`. Los pedidos anteriores sin cantidad usan 1 vaso. Revisá los pedidos históricos con más nombres que vasos antes de importarlos, porque las altas actuales validan esa relación. Para pedidos con exportación de producción que deban conservarse, preservá las filas correspondientes de `production_exports` después de importar los pedidos y verificá la relación con las carpetas reales de Drive. Volvé a autorizar Drive desde el panel en el entorno de destino. Verificá que cada clave copiada exista en R2 y que varios pedidos se abran desde el panel antes de retirar el almacenamiento anterior.

Para copiar objetos con AWS CLI, creá los perfiles `guira-local` y `guira-r2` con `aws configure --profile <perfil>` y usá `auto` como región. Los siguientes comandos usan el nombre de bucket de ejemplo en ambos destinos. Ejecutalos desde una carpeta de trabajo fuera del repositorio donde puedas guardar temporalmente los PNG.

```powershell
aws s3 sync s3://finished-designs ./guira-r2-export --profile guira-local --endpoint-url http://127.0.0.1:8787/cdn-cgi/local/r2/s3
aws s3 sync ./guira-r2-export s3://finished-designs --profile guira-r2 --endpoint-url "https://<account-id>.r2.cloudflarestorage.com" --exclude "*" --include "*.png" --content-type image/png
aws s3 sync ./guira-r2-export s3://finished-designs --profile guira-r2 --endpoint-url "https://<account-id>.r2.cloudflarestorage.com" --exclude "*" --include "*.layers.json" --content-type application/json
```

Para apagar los servicios locales y conservar sus datos, usá `docker compose stop r2` y `pnpm exec supabase stop`.

### Diseñar desde una foto

Configurá `OPENAI_API_KEY` como secreto del servidor. La clave restringida necesita **Images → Request** para reconstruir la imagen y **Responses → Write** para revisar el contenido y analizar el diseño. En la portada, abrí **Diseñar mi vaso → Empezar con una foto de referencia**. **Reconstruir estampa** redibuja la ilustración e intenta separar sus piezas. **Extraer capas** usa la Responses API para referencias geométricas sencillas.

Para mejorar la nitidez de la reconstrucción, podés configurar `OPENAI_REFERENCE_IMAGE_QUALITY=high` en el entorno del servidor y reiniciar o desplegar la aplicación. El valor predeterminado es `medium`. La calidad alta puede aumentar el costo y el tiempo. La separación se realiza aparte, con los contornos y textos del plan de Responses. [Opciones de la API de imágenes](https://developers.openai.com/api/docs/guides/image-generation).

La ruta de reconstrucción declara un máximo de 180 segundos. Comprobá que el alojamiento y cualquier proxy admitan ese tiempo. Si la estampa se genera pero el análisis de capas falla, buscá `Reference layer analysis` en el log del servidor. Registra el tipo de fallo o el estado del proveedor y, cuando está disponible, el identificador de solicitud.

La reconstrucción combina una edición de imagen con un análisis de visión para ubicar textos y objetos. El navegador separa las piezas en un Web Worker. Importa como texto lo que puede transcribir y aislar, conserva ilustraciones como imágenes transparentes y convierte formas sólidas simples en vectores. Si la separación no se puede aplicar, la vista previa avisa que se conservará la estampa completa.

La ruta revisa primero el contenido. Luego invoca el modo elegido y, en reconstrucción, puede hacer llamadas adicionales para comprobar la salida y detectar capas. Por instancia admite tres solicitudes simultáneas y 50 intentos por día UTC, con un máximo de diez reconstrucciones dentro de ese total. [La especificación del editor](docs/specs/editor.md) describe el alcance de estos límites.

## Verificación

Con el entorno local preparado, ejecutá `pnpm run lint`, `pnpm run typecheck`, `pnpm test`, `pnpm run test:e2e` y `pnpm run build`. Playwright usa el puerto 3001 y los envíos de prueba quedan registrados en la base y la bandeja locales.

Consultá [la matriz de verificación](docs/verification.md) para identificar qué pruebas requieren servicios locales, sesión de Google o verificación manual.

### Créditos de los emoticones

El arte de [Twemoji](https://github.com/jdecked/twemoji), de Twitter, Inc. y sus colaboradores, se distribuye bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). El catálogo sirve esos SVG tal como vienen en el paquete local.

### Procesamiento local de imágenes

En el diseñador, seleccioná una imagen insertada y abrí **Editar → Mejorar imagen**. El análisis estima la densidad al tamaño actual de la pieza, con un objetivo de 300 ppp. Los cambios confirmados se aplican al diseño como PNG con canal alfa. Los archivos del borrador público se guardan en IndexedDB, con el original y la versión aplicada. Los resultados de prueba se descartan al cerrar el panel.

La inferencia usa ONNX Runtime Web 1.31.1 (MIT) y WebAssembly en un Web Worker. Los modelos se sirven junto con el sitio y las imágenes se quedan en el navegador. Los pesos incluidos son [U²-Net-P](https://github.com/xuebinqin/U-2-Net/issues/208) (Apache 2.0, ONNX de rembg) y [Real-ESRGAN AnimeVideo v3](https://github.com/xinntao/Real-ESRGAN) (BSD de 3 cláusulas, [conversión ONNX](https://huggingface.co/kortique/photoview-ai-models/tree/db2b050bcecf5c9b9398b92dd4fba38f573c9ae6)). Real-ESRGAN genera a 4× y el editor remuestrea ese resultado para la opción 2×. La salida mezcla el detalle inferido con el original y conserva el alfa del escalado convencional.

Archivos y hashes SHA-256 en public/modelos

- u2netp.onnx — 309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8
- realesr-animevideov3.onnx — 743f7afee385a9faa47b047febb53dc9305218079098b361c86c816229c22b00
