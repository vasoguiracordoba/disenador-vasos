# Plan de pruebas automatizadas de seguridad

## Alcance

El plan es para una fase posterior a la aprobación. Usar datos sintéticos, reloj controlado e integraciones falsas. Ejecutar Vitest para validaciones, Playwright para comportamiento del navegador y Supabase local descartable para comprobar roles. Para cargas y concurrencia, usar proveedores simulados y límites bajos. El estudio inicial ya ejecutó `pnpm test src/app/api` con 52 pruebas aprobadas en 6 archivos. Estas pruebas existentes no son evidencia de que todas las comprobaciones propuestas se hayan ejecutado.

### Matriz automatizada

| Prueba | Control | Entorno | Aserción de regresión |
| --- | --- | --- | --- |
| T-01 | SEC-01 | Integración aislada | Con dos pedidos sintéticos, validar que la consulta pública requiera su permiso correspondiente y que un permiso de edición no cambie el pedido asociado. |
| T-02 | SEC-02 | Unitarias y mocks | Asegurar que campos fuera del esquema de cliente se descarten o rechacen y comparar nombre, teléfono, cantidad y estado persistidos con el estado anterior. |
| T-03 | SEC-03 | Integración aislada | Con mocks y roles diferenciados, probar cada verbo administrativo con sesión ausente, caducada, otra cuenta y cuenta habilitada. Verificar cero efectos ante rechazo. |
| T-04 | SEC-04 | Unitarias y mocks | Construir con valores canario sintéticos e inspeccionar los bundles públicos y respuestas para comprobar que no contienen credenciales de servidor. |
| T-05 | SEC-05 | CI | Ejecutar escaneo redactado de historial con un secreto sintético en un repositorio temporal. Asegurar que el resultado identifica el archivo y omite el valor. |
| T-06 | SEC-06 | Integración aislada | Comprobar cantidades límite y que cada nombre tenga vaso asignado, tanto en API como en escrituras autorizadas a través de PostgREST. |
| T-07 | SEC-07 | Futura integración | Si se incorpora un proveedor de pagos, exigir pruebas de evento válido, firma inválida y entrega duplicada en un adaptador simulado. |
| T-08 | SEC-08 | Integración aislada | Simular solicitudes concurrentes legítimas y fallos de almacenamiento, Drive y SMTP con mocks. Afirmar la conservación de la revisión vigente y la deduplicación de efectos. |
| T-09 | SEC-09 | Unitarias y mocks | Simular varios procesos con contador compartido, reloj controlado y proveedor de IA falso. Afirmar cuota por actor, presupuesto global y ausencia de gasto tras rechazo. |
| T-10 | SEC-10 | Unitarias y mocks | Con proveedor de IA simulado, afirmar que una salida incierta, fuera de esquema o rechazada por moderación no se renderiza y no ejecuta acciones operativas. |
| T-11 | SEC-11 | Unitarias y mocks | Con marcadores inertes, comprobar la interpretación como texto en React y correo y el tratamiento de imágenes y SVG como raster en el navegador. |
| T-12 | SEC-12 | Unitarias y mocks | Usar fixtures sintéticos de PNG válido, truncado, de dimensiones fuera del contrato y con tipo inconsistente. Verificar rechazo antes de escribir o notificar. |
| T-13 | SEC-13 | Unitarias y mocks | Afirmar que las búsquedas con caracteres especiales conservan el alcance del filtro y que el adaptador no construye SQL con valores recibidos. |
| T-14 | SEC-14 | Operación aislada | Restaurar una instantánea sintética en un entorno aislado y comprobar objetos, metadatos, permisos y concordancia de identificadores y hashes. |
| T-15 | SEC-15 | Unitarias y mocks | Con capturador de logs y sumidero de alertas falsos, verificar clasificación, correlación y redacción. Confirmar que las acciones administrativas quedan registradas. |
| T-16 | SEC-16 | Navegador aislado | Con dos orígenes locales y sesión de prueba, verificar el rechazo de mutaciones de otro origen y el funcionamiento equivalente desde el origen autorizado. |
| T-17 | SEC-17 | Navegador aislado | Probar preflight, origen autorizado y origen ajeno en staging aislado. Comprobar que nunca se habilitan comodines con credenciales. |
| T-18 | SEC-18 | Unitarias y mocks | Con adaptadores de red simulados, verificar que una configuración de destino inválida se rechaza y que jamás se envía autorización fuera del proveedor permitido. |
| T-19 | SEC-19 | Unitarias y mocks | Pasar valores fuera de catálogo y comprobar que lectura local y storage quedan intactos. |
| T-20 | SEC-20 | CI | Hacer fallar el control de CI ante un aviso de la severidad acordada. Escanear lockfile de ejecución, desarrollo, imagen Docker y pesos estáticos con reglas separadas. |
| T-21 | SEC-21 | Unitarias y mocks | Emitir, renovar, revocar y caducar un permiso de prueba con reloj simulado. Verificar rechazo posterior, atributos de cookies y aislamiento entre pedidos. |
| T-22 | SEC-22 | Navegador aislado | Comprobar cabeceras de portada, admin, editor, vista 3D y API en entorno aislado, y verificar que editor, WebAssembly, Drive Picker y fullscreen siguen funcionando. |
| T-23 | SEC-23 | Integración aislada | Levantar el esquema nuevo en Supabase local aislado y probar permisos con roles anónimo, autenticado no habilitado, Google habilitado y servicio. |
| T-24 | SEC-24 | Unitarias y mocks | Verificar cifrado y lectura con credenciales sintéticas, fallo cerrado ante datos alterados y funcionamiento durante una rotación simulada. |
| T-25 | SEC-25 | Navegador aislado | Afirmar que el inicio y retorno OAuth apuntan al dominio y a la ruta esperados, con URLs sintéticas y redirecciones simuladas. |
| T-26 | SEC-26 | Integración aislada | Medir cuotas y contrapresión en integración aislada con almacenamiento y notificaciones simulados. Afirmar que el rechazo ocurre antes de efectos externos. |
| T-27 | SEC-27 | Unitarias y mocks | Simular errores internos de múltiples proveedores y afirmar respuestas genéricas, registro redactado y ausencia de trazas o credenciales en el cliente. |
| T-28 | SEC-28 | Operación aislada | Evaluar un manifiesto redactado de staging y comprobar reglas de acceso, DNS/TLS, restricción de buckets, separación de entorno, redirects y MFA. |
| T-29 | SEC-29 | Unitarias y mocks | Confirmar en el entorno local que el panel ofrece Google y que un proveedor de contraseña no habilita permisos de administración. |
| T-30 | SEC-30 | Navegador aislado | Verificar que los enlaces de invitación, el registro de requests, telemetría y el visor omitan datos de contacto. Comprobar expiración del borrador con reloj testigo. |

## Priorización y evidencias

1. Empezar por T-09 y T-20. Añadir T-01, T-12, T-21, T-26 y T-30 con cada corrección de aplicación. Mantener un caso permitido por cada regla de rechazo.
2. Registrar versión de lockfile, migración y entorno con cada resultado. Guardar únicamente reportes redactados y fixtures sin datos de clientes.
3. Marcar T-07 como futuro hasta que el proyecto integre pagos. T-14 y T-28 requieren evidencias operativas, aunque parte de su validación pueda automatizarse en un entorno aislado.
4. Medir duración y resultado de la restauración con arte, metadatos y PDF sintéticos. Registrar el resultado con fecha y responsable.

Los casos anteriores especifican invariantes y resultados esperados. No incluyen cargas de explotación ni tráfico sobre sistemas reales.
