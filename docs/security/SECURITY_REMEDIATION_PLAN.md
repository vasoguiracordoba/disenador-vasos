# Plan de remediación de seguridad

Propuesta sujeta a aprobación. Las fases agrupan cambios que pueden probarse y revertirse por separado. El [informe](SECURITY_AUDIT.md) contiene la evidencia y el [plan de pruebas](SECURITY_TEST_PLAN.md) define las comprobaciones de cierre.

| Prioridad | Hallazgo | Corrección | Criterio de aceptación |
| --- | --- | --- | --- |
| P0 | APP-02 · SEC-09 | Unificar cuota de IA por actor, presupuesto global y concurrencia en almacenamiento compartido. Aplicar el control antes del proveedor y configurar alertas de uso. | El mismo límite se respeta con varias instancias y los rechazos consumen cero llamadas de proveedor. |
| P0 | DEP-01 a DEP-04 · SEC-20 | Actualizar dependencias de desarrollo de forma compatible. Usar `cross-spawn >=7.1.1` y `minimatch >=11.0.10` dentro de la rama compatible o versiones corregidas posteriores. Añadir escaneo al flujo de entrega. | Lockfile sin los cuatro avisos y lint, pruebas y build pasan, incluido Windows. |
| P1 | APP-01, APP-04 · SEC-01/21 | Separar código de referencia, permiso de vista y permiso de edición. Guardar hashes, vigencia y revocación independientes. Acordar qué hacer con enlaces vigentes y conservar compatibilidad solo durante el período acordado. | Un enlace válido abre únicamente el arte autorizado. La edición exige su propio permiso vigente. Se puede revocar por pedido. |
| P1 | APP-06 · SEC-26 | Limitar altas públicas y reservas por actor y con presupuesto global. Proteger el presupuesto de almacenamiento y notificación. | Se mantiene la idempotencia y las solicitudes fuera de cuota terminan antes de almacenamiento, base y correo. |
| P1 | APP-03 · SEC-12 | Validar las plantillas con decodificador de límites explícitos y normalizar el resultado antes de subirlo. | Solo se aceptan imágenes coherentes con dimensiones, formato, píxeles y tamaño previstos. |
| P1 | APP-07 · SEC-30 | Sustituir contacto en query por una invitación opaca y acotada en el tiempo. Mantener transitoriamente el flujo de enlaces existentes según la decisión del cliente. | El contacto no aparece en URLs, referrers, registros ni telemetría. El borrador expira y se conserva el autocompletado autorizado. |
| P1 | SEC-14, SEC-28 | Obtener evidencia de MFA, ACL, WAF, migraciones, OAuth y backups. Ensayar restauración aislada. | Evidencias redactadas y fechadas. Se restaura un conjunto sintético sin perder vínculos ni abrir permisos. |
| P2 | APP-05 · SEC-22, SEC-11/16/17 | Definir cabeceras y política de origen. Evaluar CSP en modo informe y luego aplicar. | Editor, visor 3D, carga y Picker funcionan dentro de una política medida en staging. |
| P2 | SEC-06/08/15/27 | Consolidar invariantes y reconciliación de efectos. Añadir registro y alertas redactados. | Los fallos de cada proveedor quedan rastreables y se resuelven sin afectar la versión vigente. |
| P2 | SEC-04/05/10/23/24 | Revisar cadena de secretos, derechos de servicio, cifrado, RLS y tratamiento de salidas de IA. | Escáner redactado, matriz de roles validada y decisiones de retención y rotación registradas. |

## Ejemplos defensivos

Los ejemplos son contratos de implementación. Emplean interfaces ilustrativas para evitar introducir dependencias en esta fase.

### Validar el permiso de lectura al consultar un pedido

```ts
const grant = await viewGrants.findActiveByDigest(digest(presentedGrant), clock.now());
if (!grant || grant.orderId !== order.id) return unavailable();
return serializePublicArtwork(order);
```

La búsqueda de permisos debe comprobar alcance, vencimiento y revocación en servidor. La representación de arte pública sigue excluyendo la ficha privada.

### Reservar presupuesto antes de una integración

```ts
const decision = await quota.reserve({ actorId, operation: "reference-design" });
if (!decision.allowed) return tooManyRequests(decision.retryAfterSeconds);
return requestReconstruction(input);
```

`quota.reserve` debe ser atómico y compartido por las instancias. El identificador debe proceder de una identidad validada o de metadatos confiables del borde.

### Limitar el costo de decodificación

```ts
const input = await readBoundedBody(request, artworkLimits.maxBytes);
const raster = await decodeBoundedRaster(input, artworkLimits);
if (!raster) return invalidArtwork();
return storeCanonicalPng(raster);
```

Los límites deben aplicarse antes y durante la decodificación. El mismo validador debe proteger altas y revisiones.

## Secuencia de aprobación

Aprobar cada grupo de cambios y la política de compatibilidad de enlaces antes de implementar. Probar con datos sintéticos en una instancia separada. Definir rollback antes de activar cambios de permisos, credenciales o cabeceras. Cualquier paso sobre configuraciones reales requiere autorización específica.
