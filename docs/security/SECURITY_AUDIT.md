# Auditoría de seguridad de Vaso Güira

**Fecha:** 7 de diciembre de 2026 · **Base Git:** `42b2d48` más cambios locales presentes al comenzar.

## Resumen ejecutivo

Se confirmaron siete hallazgos propios del repositorio. El de mayor severidad es el límite por instancia del procesamiento de IA. También se confirmaron el acceso a estampas con una referencia secuencial, la vida útil y alcance de revocación del permiso de edición, la validación incompleta de plantillas, el alta pública sin cuota de creación, el envío de datos de contacto en la URL y la falta de una política general de cabeceras en el repositorio. Separadamente, npm informó cuatro avisos sobre dos dependencias transitivas de desarrollo.

| Severidad | Aplicación y configuración versionada | Avisos de dependencias de desarrollo | Total |
| --- | ---: | ---: | ---: |
| Crítica | 0 | 1 | 1 |
| Alta | 1 | 2 | 3 |
| Media | 5 | 0 | 5 |
| Baja | 1 | 1 | 2 |
| Informativa | 0 | 0 | 0 |
| **Total** | **7** | **4** | **11** |

**Cobertura estática:** 26 de 28 controles aplicables evaluados con evidencia, **92,9 %**. Incluye controles parcialmente protegidos y vulnerables. Clasificación completa de las 30 verificaciones, incluidas dos que no aplican. **7 seguros en el alcance estático, 7 vulnerables, 12 parcialmente protegidos, 2 no verificados y 2 que no aplican.** La verificación de infraestructura de producción no forma parte de este porcentaje.

## Alcance y método

- **Frontend:** TypeScript, Next.js App Router 16.4.6 y React 19.3.0. Editor canvas con Konva, visor Three.js, fuentes, SVG estáticos y procesamiento de imágenes con workers, ONNX Runtime Web y WASM. Panel de administración en cliente y 10 rutas bajo `src/app/api`, agrupadas en pedidos, vista y edición, IA, administración, Drive y producción. Se cotejaron también las rutas de activos, scripts, archivos de configuración, especificaciones y pruebas.
- **Backend y datos:** Route Handlers de Next.js, esquemas Zod, Supabase 2.119.2, PostgreSQL, Auth Google y políticas RLS. La referencia abre la estampa. La edición requiere un permiso aparte. El panel usa sesión Google y los endpoints privilegiados operan con credenciales de servidor.
- **Almacenamiento e integraciones:** R2 o Supabase Storage para arte, bucket Supabase de transferencias temporales, Drive con OAuth separado para producción, Gmail SMTP para avisos, OpenAI para reconstrucción y panel nativo para compartir por WhatsApp. Despliegue en Vercel documentado y emulador local de R2 con Docker. Los 18 archivos de migración presentes incluyen uno local todavía sin seguimiento. No se infiere que esté aplicado en producción.
- **Comprobaciones ejecutadas:** inventario del árbol y las referencias locales, lectura estática dirigida de todas las rutas y sus dependencias relevantes, revisión de migraciones, búsqueda de firmas de secretos con salida limitada a metadatos, SCA completo y SCA `--prod`, trazado de dependencias con `pnpm why` y `pnpm test src/app/api` con **52 pruebas aprobadas en 6 archivos**. La primera selección con `--dir` no encontró archivos, y la selección por filtro se completó sin errores. La primera consulta al registro falló por DNS en el sandbox y se completó con acceso de red autorizado.
- **Límites:** las pruebas existentes de API usan mocks. No se verificaron binarios de terceros mediante análisis interno, la imagen Docker, reglas del borde, permisos de los paneles remotos, datos reales, backups ni la configuración que esté desplegada. No se hicieron pruebas activas ni operaciones sobre producción. La cobertura no equivale a un pentest ni a un certificado de seguridad.

Las rutas y líneas corresponden a la versión analizada. **SEGURO** indica que se comprobó un control efectivo dentro del perímetro estático descrito. Las dependencias del despliegue se consignan como pendientes. Las brechas potenciales no se suman al total de hallazgos confirmados.

## Verificaciones detalladas

### SEC-01 · IDOR y BOLA

- **Estado y severidad:** VULNERABLE · MEDIA
- **Calificación:** Confirmado · APP-01
- **Archivos y líneas:** `src/app/api/designs/view/[code]/route.ts:17-40`, `supabase/migrations/20261130095026_short_order_reference.sql:1-4`, `src/app/api/designs/route.ts:281-292`
- **Evidencia y diagnóstico:** La consulta y el comprobador público aceptan la identidad secuencial del pedido sin un permiso de lectura. La escritura sí cruza el código firmado con el ID, la revisión y el estado.
- **Impacto y escenario de riesgo:** La estampa y su existencia quedan accesibles fuera de la audiencia que recibió el enlace. El riesgo aumenta si el arte contiene información personal. La API no expone la ficha privada por este camino.
- **Solución recomendada:** Separar referencia operativa y permiso público aleatorio, revocable y de alta entropía. Migrar enlaces existentes con una política de compatibilidad definida por el cliente.
- **Regresión propuesta:** [T-01](SECURITY_TEST_PLAN.md#matriz-automatizada). Con dos pedidos sintéticos, validar que la consulta pública requiera su permiso correspondiente y que un permiso de edición no cambie el pedido asociado.

### SEC-02 · Escalamiento de privilegios y asignación masiva

- **Estado y severidad:** SEGURO · INFORMATIVA
- **Calificación:** Control estático
- **Archivos y líneas:** `src/app/api/designs/route.ts:148-186,279-334`, `src/app/api/admin/production/[id]/share/route.ts:54-69`
- **Evidencia y diagnóstico:** Los campos finales del pedido se construyen explícitamente. La edición del cliente repone los datos privados desde el registro y fija el estado permitido en servidor.
- **Impacto y escenario de riesgo:** No se observó asignación arbitraria de propietario, estado o datos del pedido en el flujo de cliente. Los permisos amplios del administrador legítimo se revisan en SEC-23.
- **Solución recomendada:** Conservar listas explícitas de campos y diferenciar los esquemas de creación, cliente y equipo.
- **Regresión propuesta:** [T-02](SECURITY_TEST_PLAN.md#matriz-automatizada). Asegurar que campos fuera del esquema de cliente se descarten o rechacen y comparar nombre, teléfono, cantidad y estado persistidos con el estado anterior.

### SEC-03 · Acceso administrativo no autorizado

- **Estado y severidad:** SEGURO · INFORMATIVA
- **Calificación:** Control estático
- **Archivos y líneas:** `src/lib/production-admin.ts:4-16`, `src/lib/admin-access.ts:10-14`, `src/app/api/admin/drive/callback/route.ts:9-21`, `src/lib/production-drive.ts:36-57`
- **Evidencia y diagnóstico:** Las acciones administrativas comprueban las claims firmadas, proveedor Google, AMR OAuth y la cuenta permitida. El callback de Drive usa estado, PKCE y comprueba la identidad verificada de Google.
- **Impacto y escenario de riesgo:** La pantalla es pública y los datos y acciones tienen controles propios. Hooks y configuración realmente desplegados quedan en SEC-28.
- **Solución recomendada:** Mantener la comprobación central y cubrir todos los verbos sensibles, incluidos los de lectura de archivos y los callbacks.
- **Regresión propuesta:** [T-03](SECURITY_TEST_PLAN.md#matriz-automatizada). Con mocks y roles diferenciados, probar cada verbo administrativo con sesión ausente, caducada, otra cuenta y cuenta habilitada. Verificar cero efectos ante rechazo.

### SEC-04 · Exposición de llaves y tokens

- **Estado y severidad:** PARCIALMENTE PROTEGIDO · MEDIA
- **Calificación:** Verificación pendiente
- **Archivos y líneas:** `src/lib/order-images.ts:10-32`, `src/app/api/reference-design/route.ts:71-74`, `src/app/admin/page.tsx:120-126`, `src/app/api/admin/drive/route.ts:7-20`
- **Evidencia y diagnóstico:** Las claves privilegiadas se leen del entorno en consumidores de servidor revisados. El cliente usa variables públicas de Supabase. Google Picker entrega datos de acceso mediante una ruta autenticada.
- **Impacto y escenario de riesgo:** Un error de despliegue o de empaquetado podría exponer una clave. El alcance real y las restricciones de Picker requieren revisión separada. No se confirmó una exposición.
- **Solución recomendada:** Demarcar módulos privilegiados como server-only, comprobar bundles en CI y revisar alcance y rotación por proveedor.
- **Regresión propuesta:** [T-04](SECURITY_TEST_PLAN.md#matriz-automatizada). Construir con valores canario sintéticos e inspeccionar los bundles públicos y respuestas para comprobar que no contienen credenciales de servidor.

### SEC-05 · Secretos en archivos y en Git

- **Estado y severidad:** PARCIALMENTE PROTEGIDO · MEDIA
- **Calificación:** Control local con cobertura limitada
- **Archivos y líneas:** `.gitignore:30-38`, `README.md:26-29`
- **Evidencia y diagnóstico:** Los archivos locales de entorno detectados están ignorados. No hay archivos .env o de claves rastreados por las comprobaciones indicadas ni coincidencias en la búsqueda histórica por firmas. Se revisaron 7 commits alcanzables desde 5 referencias locales en un checkout no superficial.
- **Impacto y escenario de riesgo:** La búsqueda omite secretos sin firma conocida, blobs fuera de las referencias locales y servicios externos. Los archivos locales no se abrieron.
- **Solución recomendada:** Añadir escaneo redactado de árbol e historial en CI y revisar referencias remotas con autorización. Rotar únicamente las credenciales cuya exposición se confirme o no pueda descartarse tras un incidente.
- **Regresión propuesta:** [T-05](SECURITY_TEST_PLAN.md#matriz-automatizada). Ejecutar escaneo redactado de historial con un secreto sintético en un repositorio temporal. Asegurar que el resultado identifica el archivo y omite el valor.

### SEC-06 · Integridad de cantidades y precios

- **Estado y severidad:** PARCIALMENTE PROTEGIDO · MEDIA
- **Calificación:** Control estático con brecha de defensa
- **Archivos y líneas:** `src/app/api/designs/route.ts:153-160,299-315`, `src/app/admin/page.tsx:529-558`, `supabase/migrations/20261130165904_require_cups_for_order_names.sql:1-20`
- **Evidencia y diagnóstico:** La alta valida intervalo, lista y ubicación del nombre. Postgres controla cantidad respecto de nombres. El equipo actualiza campos permitidos a través de PostgREST y el editor conserva ciertas revisiones históricas.
- **Impacto y escenario de riesgo:** No hay precios ni descuentos en el proyecto. La cantidad sí afecta producción. La validación completa entre las escrituras directas de equipo y las del servidor requiere una prueba de paridad.
- **Solución recomendada:** Consolidar invariantes operativas en una capa que apliquen todos los caminos de escritura y cubrir pedidos históricos.
- **Regresión propuesta:** [T-06](SECURITY_TEST_PLAN.md#matriz-automatizada). Comprobar cantidades límite y que cada nombre tenga vaso asignado, tanto en API como en escrituras autorizadas a través de PostgREST.

### SEC-07 · Webhooks y pagos

- **Estado y severidad:** NO APLICA · INFORMATIVA
- **Calificación:** Fuera del alcance funcional
- **Archivos y líneas:** `package.json:5-56`, `docs/specs/orders.md:1-31`, `src/app/api/admin/drive/callback/route.ts:6-29`
- **Evidencia y diagnóstico:** No se encontró pasarela, webhook de pagos ni lógica de cobros. La devolución de OAuth de Drive pertenece a los controles de acceso y CSRF.
- **Impacto y escenario de riesgo:** La infraestructura de pagos sería una superficie nueva.
- **Solución recomendada:** Si se incorpora, exigir validación del evento con el proveedor, identificador único y reconciliación antes de activar la automatización.
- **Regresión propuesta:** [T-07](SECURITY_TEST_PLAN.md#matriz-automatizada). Si se incorpora un proveedor de pagos, exigir pruebas de evento válido, firma inválida y entrega duplicada en un adaptador simulado.

### SEC-08 · Carreras y efectos externos

- **Estado y severidad:** PARCIALMENTE PROTEGIDO · MEDIA
- **Calificación:** Riesgo potencial
- **Archivos y líneas:** `src/app/api/designs/route.ts:169-191,214-235,327-362`, `src/app/api/admin/production/[id]/route.ts:96-136`
- **Evidencia y diagnóstico:** El alta tiene unicidad por solicitud. Edición y producción usan comparación de revisión. Drive y correo aplican reservas. Los efectos de almacenamiento, Drive y SMTP ocurren fuera de la transacción de base de datos.
- **Impacto y escenario de riesgo:** Una interrupción entre efectos externos y confirmación puede dejar archivos por reconciliar o avisos duplicados. No se reprodujo el fallo ni se confirmó pérdida de datos.
- **Solución recomendada:** Incorporar un registro durable de efectos pendientes y reconciliación, presupuestos de reintento y limpieza verificable.
- **Regresión propuesta:** [T-08](SECURITY_TEST_PLAN.md#matriz-automatizada). Simular solicitudes concurrentes legítimas y fallos de almacenamiento, Drive y SMTP con mocks. Afirmar la conservación de la revisión vigente y la deduplicación de efectos.

### SEC-09 · Fuerza bruta y límites de frecuencia

- **Estado y severidad:** VULNERABLE · ALTA
- **Calificación:** Confirmado · APP-02
- **Archivos y líneas:** `src/app/api/reference-design/route.ts:17-19,71-106`, `src/lib/reference-reconstruction.ts:9-22`
- **Evidencia y diagnóstico:** La reconstrucción pública usa la llave del servidor y cuenta intentos, generación y concurrencia en memoria de una instancia. No aplica una cuota compartida ni identifica al solicitante en ese límite.
- **Impacto y escenario de riesgo:** El consumo facturable y la disponibilidad quedan sujetos a instancias independientes y a la competencia de usuarios por la misma cuota. Los límites externos efectivos no se inspeccionaron.
- **Solución recomendada:** Aplicar un limitador central con cuota por actor, presupuesto global y límite de concurrencia antes de contactar al proveedor. Configurar alertas de costo y capacidad.
- **Regresión propuesta:** [T-09](SECURITY_TEST_PLAN.md#matriz-automatizada). Simular varios procesos con contador compartido, reloj controlado y proveedor de IA falso. Afirmar cuota por actor, presupuesto global y ausencia de gasto tras rechazo.

### SEC-10 · Inyección de instrucciones y permisos de IA

- **Estado y severidad:** PARCIALMENTE PROTEGIDO · MEDIA
- **Calificación:** Riesgo potencial
- **Archivos y líneas:** `src/lib/reference-content.ts:5-25`, `src/lib/reference-vision.ts:4-22`, `src/app/api/reference-design/route.ts:104-168`
- **Evidencia y diagnóstico:** La imagen es entrada no confiable. El modelo recibe instrucciones fijas, salida estructurada y ningún conjunto de herramientas de base, Drive o correo. La moderación incierta interrumpe el flujo. Se revisa la salida de forma adicional en la rama de prendas.
- **Impacto y escenario de riesgo:** Un resultado puede incumplir la intención de reconstrucción o moderación sin obtener permisos operativos. No se evaluó la eficacia con un corpus de seguridad.
- **Solución recomendada:** Comprobar seguridad de la salida de todas las ramas y mantener el modelo sin credenciales, herramientas ni permisos de negocio.
- **Regresión propuesta:** [T-10](SECURITY_TEST_PLAN.md#matriz-automatizada). Con proveedor de IA simulado, afirmar que una salida incierta, fuera de esquema o rechazada por moderación no se renderiza y no ejecuta acciones operativas.

### SEC-11 · XSS almacenado, reflejado y DOM

- **Estado y severidad:** PARCIALMENTE PROTEGIDO · MEDIA
- **Calificación:** Control estático y prueba de navegador pendiente
- **Archivos y líneas:** `src/lib/order-notification-content.ts:39-62,84-108`, `src/lib/image-processing/validation.ts:42-66`, `src/lib/order-image-response.ts:4-15`
- **Evidencia y diagnóstico:** El correo escapa valores interpolados, la interfaz usa renderizado React y los SVG importados pasan por rasterización. Las imágenes publicadas llevan tipo PNG y nosniff. La política CSP global queda en SEC-22.
- **Impacto y escenario de riesgo:** Resta verificar el comportamiento del navegador en todas las superficies que consumen arte, imágenes y texto. No se confirmó ejecución de HTML o scripts.
- **Solución recomendada:** Mantener contenido no confiable como texto o raster. Añadir CSP y pruebas de renderizado con entradas inertes.
- **Regresión propuesta:** [T-11](SECURITY_TEST_PLAN.md#matriz-automatizada). Con marcadores inertes, comprobar la interpretación como texto en React y correo y el tratamiento de imágenes y SVG como raster en el navegador.

### SEC-12 · Carga y validación de archivos

- **Estado y severidad:** VULNERABLE · MEDIA
- **Calificación:** Confirmado · APP-03
- **Archivos y líneas:** `src/app/api/designs/route.ts:94-103,161-166,286-288`, `src/lib/image-processing/validation.ts:3-39`, `src/app/api/admin/production/[id]/route.ts:81-92`
- **Evidencia y diagnóstico:** En las dos escrituras de diseño la plantilla plana se acepta por prefijo Base64, cantidad de bytes y firma PNG. No se comprueba estructura completa, dimensiones ni decodificación en esa rama. Las capas, la foto y el PDF tienen controles separados.
- **Impacto y escenario de riesgo:** Se pueden guardar imágenes inválidas o con costo de decodificación desproporcionado. Una vista pública o administrativa puede quedar rota. No se constató ejecución de código.
- **Solución recomendada:** Usar validación estructural y decodificación acotada por dimensiones y píxeles. Guardar una recodificación canónica y rechazar temprano.
- **Regresión propuesta:** [T-12](SECURITY_TEST_PLAN.md#matriz-automatizada). Usar fixtures sintéticos de PNG válido, truncado, de dimensiones fuera del contrato y con tipo inconsistente. Verificar rechazo antes de escribir o notificar.

### SEC-13 · Inyección SQL y filtros de datos

- **Estado y severidad:** SEGURO · INFORMATIVA
- **Calificación:** Control estático
- **Archivos y líneas:** `src/app/admin/page.tsx:71,239-254`, `src/lib/order-reference.ts:1-19`, `src/app/api/designs/route.ts:173-186`, `supabase/migrations/20261203071036_temporary_transfer_storage.sql:17-43`
- **Evidencia y diagnóstico:** Los valores de consulta van por parámetros del SDK. El filtro PostgREST interpolado se reserva para entrada convertida a referencia numérica. La RPC usa SQL estático.
- **Impacto y escenario de riesgo:** No se encontró SQL dinámico que construya sentencias con datos del usuario en los puntos revisados.
- **Solución recomendada:** Conservar validación previa al filtro compuesto y acotar el tamaño de búsqueda.
- **Regresión propuesta:** [T-13](SECURITY_TEST_PLAN.md#matriz-automatizada). Afirmar que las búsquedas con caracteres especiales conservan el alcance del filtro y que el adaptador no construye SQL con valores recibidos.

### SEC-14 · Backups y recuperación ante ransomware

- **Estado y severidad:** NO VERIFICADO · ALTA
- **Calificación:** Brecha de evidencia operativa
- **Archivos y líneas:** `README.md:98-112`, `scripts/copy-order-artwork-to-r2.mjs:1-85`
- **Evidencia y diagnóstico:** Existe un procedimiento de copia por migración. No se verificó frecuencia, retención, inmutabilidad ni un restablecimiento conjunto de la base, imágenes y PDFs.
- **Impacto y escenario de riesgo:** La pérdida o el borrado de un proveedor puede dejar pedidos sin arte o sin archivo de impresión. No hay evidencia para asignar RPO ni RTO reales.
- **Solución recomendada:** Definir objetivos, respaldos fuera de la cuenta operativa y ensayar una restauración coordinada en un entorno aislado.
- **Regresión propuesta:** [T-14](SECURITY_TEST_PLAN.md#matriz-automatizada). Restaurar una instantánea sintética en un entorno aislado y comprobar objetos, metadatos, permisos y concordancia de identificadores y hashes.

### SEC-15 · Registro, monitoreo y alertas

- **Estado y severidad:** PARCIALMENTE PROTEGIDO · MEDIA
- **Calificación:** Control estático y operación pendiente
- **Archivos y líneas:** `src/app/api/designs/route.ts:219-235,257-260,355-358`, `src/app/api/admin/production/[id]/route.ts:131-136`, `src/app/api/reference-design/route.ts:119-171`
- **Evidencia y diagnóstico:** Hay registros acotados de fallos de correo, IA y Drive. No se encontró en el repositorio un registro duradero y estructurado de eventos administrativos o configuración de alertas de seguridad.
- **Impacto y escenario de riesgo:** Cambios de estado, eliminaciones e incrementos de consumo pueden carecer de trazabilidad o detectarse tarde. Paneles y alertas externas no se inspeccionaron.
- **Solución recomendada:** Registrar actor, acción, objeto y resultado con identificador de correlación, sin datos personales ni secretos. Definir umbrales y dueños de alertas.
- **Regresión propuesta:** [T-15](SECURITY_TEST_PLAN.md#matriz-automatizada). Con capturador de logs y sumidero de alertas falsos, verificar clasificación, correlación y redacción. Confirmar que las acciones administrativas quedan registradas.

### SEC-16 · CSRF

- **Estado y severidad:** PARCIALMENTE PROTEGIDO · BAJA
- **Calificación:** Control estático y prueba de navegador pendiente
- **Archivos y líneas:** `src/lib/order-edit-session.ts:22-28`, `src/app/api/designs/route.ts:40-62,269-284`, `src/app/api/designs/edit/[code]/route.ts:26-47`, `src/app/api/admin/drive/callback/route.ts:11-29`
- **Evidencia y diagnóstico:** Las mutaciones administrativas usan Bearer explícito. Las del cliente usan cookie Strict y rechazo de Fetch Metadata cross-site. OAuth de Drive valida state y PKCE.
- **Impacto y escenario de riesgo:** Hay dependencia de cookies, tipos de solicitud y metadatos del navegador. Falta corroborar la política frente a orígenes distintos del mismo sitio y ausencia de cabecera. No se confirmó una mutación cruzada.
- **Solución recomendada:** Unificar la política de Origin para mutaciones con cookies, conservar la comprobación OAuth y cubrir navegadores con pruebas aisladas.
- **Regresión propuesta:** [T-16](SECURITY_TEST_PLAN.md#matriz-automatizada). Con dos orígenes locales y sesión de prueba, verificar el rechazo de mutaciones de otro origen y el funcionamiento equivalente desde el origen autorizado.

### SEC-17 · CORS

- **Estado y severidad:** SEGURO · INFORMATIVA
- **Calificación:** Control estático de la aplicación
- **Archivos y líneas:** `next.config.ts:3-20`, `src/lib/order-image-response.ts:4-8`, `src/lib/order-transfer-client.ts:24-31`
- **Evidencia y diagnóstico:** No se halló CORS permisivo en rutas de aplicación. Los archivos privados usan CORP same-origin y el cliente sube transferencias firmadas sin credenciales.
- **Impacto y escenario de riesgo:** La política efectiva de Supabase Storage, R2 y el proxy queda sin verificación en SEC-28.
- **Solución recomendada:** Comprobar en staging orígenes y preflight de los servicios que sí admiten cargas directas.
- **Regresión propuesta:** [T-17](SECURITY_TEST_PLAN.md#matriz-automatizada). Probar preflight, origen autorizado y origen ajeno en staging aislado. Comprobar que nunca se habilitan comodines con credenciales.

### SEC-18 · SSRF

- **Estado y severidad:** SEGURO · INFORMATIVA
- **Calificación:** Control estático
- **Archivos y líneas:** `src/lib/production-drive.ts:5-6,78-82,141-155`, `src/lib/reference-vision.ts:9-18`, `src/lib/order-images.ts:20-38`
- **Evidencia y diagnóstico:** Los proveedores usan destinos constantes o configurados por el operador. La imagen se envía en bytes. Drive comprueba el destino de la subida y R2 impide seguir redirecciones.
- **Impacto y escenario de riesgo:** No se halló un destino de red controlable directamente por datos del cliente. La protección de salida de infraestructura sigue sin verificación.
- **Solución recomendada:** Reutilizar validadores de destinos permitidos y verificar con mocks que no se envíen credenciales fuera del proveedor.
- **Regresión propuesta:** [T-18](SECURITY_TEST_PLAN.md#matriz-automatizada). Con adaptadores de red simulados, verificar que una configuración de destino inválida se rechaza y que jamás se envía autorización fuera del proveedor permitido.

### SEC-19 · Path Traversal

- **Estado y severidad:** SEGURO · INFORMATIVA
- **Calificación:** Control estático
- **Archivos y líneas:** `src/app/image-runtime/[file]/route.ts:4-13`, `src/app/flags/[code]/route.ts:5-14`, `src/app/emojis/[code]/route.ts:4-13`, `src/app/api/designs/route.ts:169-171,289-290,319-322`
- **Evidencia y diagnóstico:** La lectura de archivos locales usa catálogo o formato restringido. Las claves de escritura resultan de hashes o IDs. El path previo de una edición se compara con la fila que el usuario está autorizado a editar.
- **Impacto y escenario de riesgo:** No se halló lectura local arbitraria ni escritura directa a una clave elegida por el cliente en las rutas revisadas.
- **Solución recomendada:** Mantener el catálogo explícito y verificar que un valor rechazado nunca alcance el filesystem ni storage.
- **Regresión propuesta:** [T-19](SECURITY_TEST_PLAN.md#matriz-automatizada). Pasar valores fuera de catálogo y comprobar que lectura local y storage quedan intactos.

### SEC-20 · Dependencias con avisos

- **Estado y severidad:** VULNERABLE · CRÍTICA
- **Calificación:** Confirmado en tooling · DEP-01 a DEP-04
- **Archivos y líneas:** `pnpm-lock.yaml:1403,2288,4088,5064`, `package.json:48-68`
- **Evidencia y diagnóstico:** El registro npm devolvió cuatro avisos sobre dos paquetes transitivos de desarrollo. ESLint arrastra cross-spawn 7.0.6 y la cadena TypeScript ESLint arrastra minimatch 11.0.9. El escaneo con --prod devolvió cero avisos.
- **Impacto y escenario de riesgo:** La severidad de la fila es la máxima del proveedor. El alcance demostrado es el tooling. No se identificó una ruta de explotación web ni se auditó la imagen del emulador con el escaneo npm.
- **Solución recomendada:** Actualizar las dependencias ascendentes o resolver versiones transitivas corregidas compatibles. Validar lint en Windows y evaluar la cadena de CI y los contenedores por separado.
- **Regresión propuesta:** [T-20](SECURITY_TEST_PLAN.md#matriz-automatizada). Hacer fallar el control de CI ante un aviso de la severidad acordada. Escanear lockfile de ejecución, desarrollo, imagen Docker y pesos estáticos con reglas separadas.

### SEC-21 · Sesiones, JWT y cookies

- **Estado y severidad:** VULNERABLE · MEDIA
- **Calificación:** Confirmado · APP-04
- **Archivos y líneas:** `src/lib/order-edit-session.ts:4-29`, `src/app/api/designs/edit/[code]/route.ts:26-47`, `src/app/admin/page.tsx:120-126`
- **Evidencia y diagnóstico:** El permiso del cliente se deriva por HMAC determinista a partir del código con la llave de servicio. La cookie dura un año y el material validado no tiene expiración propia ni revocación individual. Sí aplica HttpOnly, Strict y Secure en HTTPS.
- **Impacto y escenario de riesgo:** Si se divulga un permiso, puede conservar su validez mientras el pedido siga editable. Cerrar la cookie o caducarla localmente no invalida el material emitido.
- **Solución recomendada:** Usar credenciales aleatorias expirables y revocables, guardar solo hashes, separar llaves por propósito y limitar la vigencia. Revisar la custodia de la sesión de admin por separado.
- **Regresión propuesta:** [T-21](SECURITY_TEST_PLAN.md#matriz-automatizada). Emitir, renovar, revocar y caducar un permiso de prueba con reloj simulado. Verificar rechazo posterior, atributos de cookies y aislamiento entre pedidos.

### SEC-22 · Cabeceras de seguridad

- **Estado y severidad:** PARCIALMENTE PROTEGIDO · BAJA
- **Calificación:** Brecha confirmada del repositorio · APP-05
- **Archivos y líneas:** `next.config.ts:3-20`, `src/lib/order-image-response.ts:4-8`, `src/app/api/admin/drive/callback/route.ts:25-30`
- **Evidencia y diagnóstico:** Hay cabeceras de archivos y callback. Falta una política general versionada para CSP y framing, referrer y permisos. Tampoco hay una verificación automatizada de las cabeceras del despliegue.
- **Impacto y escenario de riesgo:** La defensa depende de políticas externas. El clickjacking o la pérdida de contexto necesitan confirmación de la configuración efectiva antes de declararlos explotables.
- **Solución recomendada:** Agregar una política compatible con editor, 3D, workers y Picker. Desplegar CSP primero en Report-Only y verificar en staging. Definir HSTS en el borde tras comprobar HTTPS.
- **Regresión propuesta:** [T-22](SECURITY_TEST_PLAN.md#matriz-automatizada). Comprobar cabeceras de portada, admin, editor, vista 3D y API en entorno aislado, y verificar que editor, WebAssembly, Drive Picker y fullscreen siguen funcionando.

### SEC-23 · RLS y aislamiento

- **Estado y severidad:** PARCIALMENTE PROTEGIDO · MEDIA
- **Calificación:** Control en migraciones y despliegue pendiente
- **Archivos y líneas:** `supabase/migrations/20261129230244_restrict_admin_to_google.sql:1-21`, `supabase/migrations/20261201172738_production_exports.sql:18-21`, `supabase/migrations/20261203071036_temporary_transfer_storage.sql:12-21,46-47`
- **Evidencia y diagnóstico:** RLS separa la cuenta de administración y las tablas privadas. La aplicación tiene un solo negocio y no modela tenants. Las rutas de servidor privilegiadas aplican su propia autorización.
- **Impacto y escenario de riesgo:** Los controles solo son efectivos si migraciones, grants y claves activos coinciden con el diseño. No se comprobaron roles reales ni políticas heredadas en la instancia desplegada.
- **Solución recomendada:** Probar la matriz de roles en Supabase local limpio y pedir evidencia de migraciones y grants de producción en modo lectura cuando se autorice.
- **Regresión propuesta:** [T-23](SECURITY_TEST_PLAN.md#matriz-automatizada). Levantar el esquema nuevo en Supabase local aislado y probar permisos con roles anónimo, autenticado no habilitado, Google habilitado y servicio.

### SEC-24 · Cifrado y gestión de claves

- **Estado y severidad:** PARCIALMENTE PROTEGIDO · MEDIA
- **Calificación:** Control estático y operación pendiente
- **Archivos y líneas:** `src/lib/production-drive.ts:10-16,48-75`, `src/lib/gmail-notification.ts:17-25`, `src/lib/order-images.ts:20-38`
- **Evidencia y diagnóstico:** El refresh token de Drive se cifra con AES-256-GCM y un IV aleatorio. Gmail usa TLS. R2 toma el endpoint del entorno. La app no aplica cifrado por campo a contacto y nombres.
- **Impacto y escenario de riesgo:** No se verificaron cifrado efectivo en reposo, separación de claves, TLS extremo a extremo ni rotación en los proveedores. El cifrado por campo requiere decisión según riesgo.
- **Solución recomendada:** Documentar evidencias de cifrado, separar privilegios, verificar HTTPS fuera de desarrollo y definir rotación y recuperación de las claves.
- **Regresión propuesta:** [T-24](SECURITY_TEST_PLAN.md#matriz-automatizada). Verificar cifrado y lectura con credenciales sintéticas, fallo cerrado ante datos alterados y funcionamiento durante una rotación simulada.

### SEC-25 · Redirecciones abiertas

- **Estado y severidad:** SEGURO · INFORMATIVA
- **Calificación:** Control estático
- **Archivos y líneas:** `src/app/api/admin/drive/callback/route.ts:7-25`, `src/app/api/admin/drive/route.ts:27-42`, `src/app/admin/page.tsx:610-619`, `src/lib/order-reference.ts:22-24`
- **Evidencia y diagnóstico:** Los redirects de Drive convergen en /admin del origen configurado. Admin OAuth usa una ruta local fija y el visor codifica su referencia.
- **Impacto y escenario de riesgo:** No se identificó un parámetro de retorno arbitrario consumido por la aplicación. La allowlist real de Google y Supabase queda pendiente.
- **Solución recomendada:** Mantener los destinos relativos o preconfigurados y comparar allowlists en staging.
- **Regresión propuesta:** [T-25](SECURITY_TEST_PLAN.md#matriz-automatizada). Afirmar que el inicio y retorno OAuth apuntan al dominio y a la ruta esperados, con URLs sintéticas y redirecciones simuladas.

### SEC-26 · Denegación de servicio y abuso de recursos

- **Estado y severidad:** VULNERABLE · MEDIA
- **Calificación:** Confirmado · APP-06
- **Archivos y líneas:** `src/app/api/designs/route.ts:40-52,76-87,139-186,214-235`, `src/lib/order-transfer-server.ts:27-51`, `supabase/migrations/20261203071036_temporary_transfer_storage.sql:24-41`
- **Evidencia y diagnóstico:** El alta pública por solicitud en línea valida tamaño y contenido pero carece de cuota de creación. Las reservas de partes tienen un presupuesto global y por actor, con vencimiento. Alta, almacenamiento y correo implican recursos posteriores.
- **Impacto y escenario de riesgo:** Las altas repetidas pueden consumir storage, ejecutar trabajo y llenar la bandeja del equipo. La presión sobre la cola de transferencias es un riesgo adicional a medir. IA se contabiliza aparte en APP-02.
- **Solución recomendada:** Limitar confirmaciones por actor y globalmente, aplicar mecanismos de verificación según abuso y medir saturación del presupuesto de transferencias.
- **Regresión propuesta:** [T-26](SECURITY_TEST_PLAN.md#matriz-automatizada). Medir cuotas y contrapresión en integración aislada con almacenamiento y notificaciones simulados. Afirmar que el rechazo ocurre antes de efectos externos.

### SEC-27 · Exposición de errores internos

- **Estado y severidad:** PARCIALMENTE PROTEGIDO · BAJA
- **Calificación:** Riesgo potencial
- **Archivos y líneas:** `src/app/api/designs/route.ts:257-260`, `src/app/api/admin/drive/callback/route.ts:18-27`, `src/app/api/admin/production/[id]/route.ts:77-79,131-134`
- **Evidencia y diagnóstico:** La mayoría de las respuestas usa mensajes fijos y evita detalles del proveedor. En producción de PDF se devuelve el mensaje del Error de una validación interna al equipo autenticado.
- **Impacto y escenario de riesgo:** No se constató un error público con secretos. Futuros cambios en la función podrían ampliar la información devuelta si se mantiene el catch genérico.
- **Solución recomendada:** Responder por códigos de dominio permitidos y conservar detalles solo en telemetría redactada.
- **Regresión propuesta:** [T-27](SECURITY_TEST_PLAN.md#matriz-automatizada). Simular errores internos de múltiples proveedores y afirmar respuestas genéricas, registro redactado y ausencia de trazas o credenciales en el cliente.

### SEC-28 · Configuración de infraestructura

- **Estado y severidad:** NO VERIFICADO · ALTA
- **Calificación:** Brecha de evidencia operativa
- **Archivos y líneas:** `compose.yaml:1-11`, `docker/r2/Dockerfile:1-7`, `supabase/config.toml:160-181,245-253`, `README.md:42-79`
- **Evidencia y diagnóstico:** El emulador liga el host a loopback y hay instrucciones de producción. No se inspeccionaron Vercel, Cloudflare, Supabase, GitHub, Google Cloud ni los permisos de Drive activos.
- **Impacto y escenario de riesgo:** Pueden divergir entornos, dominios OAuth, acceso público de buckets, MFA, protección de ramas y cuotas. La auditoría no confirma exposición real.
- **Solución recomendada:** Validar inventario, entornos aislados, WAF, permisos, MFA, ACL y redirects mediante evidencia redactada. Escanear y fijar imágenes base y activos de CI.
- **Regresión propuesta:** [T-28](SECURITY_TEST_PLAN.md#matriz-automatizada). Evaluar un manifiesto redactado de staging y comprobar reglas de acceso, DNS/TLS, restricción de buckets, separación de entorno, redirects y MFA.

### SEC-29 · Almacenamiento y recuperación de contraseñas

- **Estado y severidad:** NO APLICA · INFORMATIVA
- **Calificación:** Fuera del alcance de la aplicación
- **Archivos y líneas:** `src/app/admin/page.tsx:610-619`, `supabase/config.toml:224-252`, `src/lib/gmail-notification.ts:5-25`
- **Evidencia y diagnóstico:** El producto autentica al equipo por Google. No se halló registro, formulario de contraseña, reset ni almacén propio de contraseñas de usuario. SMTP usa una credencial de integración del servidor.
- **Impacto y escenario de riesgo:** La recuperación y MFA de la cuenta delegada dependen de Google. La contraseña de aplicación no es una contraseña de un usuario de Vaso Güira.
- **Solución recomendada:** Revisar la recuperación de la cuenta Google, MFA y revocación SMTP como parte de SEC-28.
- **Regresión propuesta:** [T-29](SECURITY_TEST_PLAN.md#matriz-automatizada). Confirmar en el entorno local que el panel ofrece Google y que un proveedor de contraseña no habilita permisos de administración.

### SEC-30 · Privacidad y presencia de datos personales en URL

- **Estado y severidad:** VULNERABLE · MEDIA
- **Calificación:** Confirmado · APP-07
- **Archivos y líneas:** `src/app/disenar/page.tsx:10-21`, `src/components/designer/designer-workspace.tsx:38-45,188-211`, `src/app/privacidad/page.tsx:38-55`
- **Evidencia y diagnóstico:** Nombre y teléfono pueden viajar en el query del primer acceso. La limpieza ocurre después, en el editor. El borrador persiste datos en almacenamiento del navegador. La política advierte sobre información incrustada en el arte.
- **Impacto y escenario de riesgo:** La URL con contacto puede quedar en historial, copia del mensaje y sistemas que registren la primera solicitud. Se confirmó el transporte del dato, sin determinar que proveedores lo estén registrando.
- **Solución recomendada:** Sustituir los datos en la URL por un identificador opaco y expirable, excluir queries de logs, limitar la retención del borrador y revisar borrado en proveedores.
- **Regresión propuesta:** [T-30](SECURITY_TEST_PLAN.md#matriz-automatizada). Verificar que los enlaces de invitación, el registro de requests, telemetría y el visor omitan datos de contacto. Comprobar expiración del borrador con reloj testigo.

## Avisos de dependencias

| ID | Paquete resuelto | Severidad del aviso | Versión corregida según aviso | Fuente |
| --- | --- | --- | --- | --- |
| DEP-01 | `cross-spawn@7.0.6` | Crítica | `>=7.1.0` | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) |
| DEP-02 | `cross-spawn@7.0.6` | Alta | `>=7.1.0` | [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) |
| DEP-03 | `cross-spawn@7.0.6` | Alta | `>=7.1.1` | [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) |
| DEP-04 | `minimatch@11.0.9` | Baja | `>=11.0.10` | [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w) |

El alcance confirmado es el árbol de desarrollo. Las cuatro entradas cuentan avisos distintos, aunque tres recaen en la misma versión de un paquete. `pnpm audit --prod` informó cero avisos conocidos en la consulta realizada. El resultado no cubre imágenes de contenedor, artefactos de terceros ni fallos sin aviso publicado.

## Riesgos pendientes de validación

- Recuperación conjunta de PostgreSQL, arte y archivos de impresión con objetivos aprobados y tiempos medidos.
- Coincidencia de migraciones y grants, bucket privado efectivo, accesos de Drive, MFA de Google, aislamiento de entornos, reglas de proxy, WAF y permisos de CI.
- Retención del proveedor de IA, supresión de datos personales en logs y plazos de borrado de backups y borradores.
- Rendimiento con concurrencia en un entorno aislado, respuestas reales del navegador y simulación de fallos parciales de proveedores.
- Escaneo de secretos del historial remoto, paquetes Docker, activos binarios y bundles. Las firmas locales no detectan todos los tipos de credenciales.

Documentación de referencia consultada para contrastar configuración y permisos. [Cabeceras de Next.js](https://nextjs.org/docs/app/api-reference/config/next-config-js/headers) · [RLS de Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Acceso a Supabase Storage](https://supabase.com/docs/guides/storage/security/access-control).
