# Checklist de seguridad

El estado corresponde al checkout auditado. La columna Restante identifica la condición relevante para cerrar o mantener cada control. El [informe completo](SECURITY_AUDIT.md) incluye evidencia y líneas.

| ID | Verificación | Estado | Severidad | Restante |
| --- | --- | --- | --- | --- |
| SEC-01 | IDOR y BOLA | VULNERABLE | MEDIA | Confirmado · APP-01 · [T-01](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-02 | Escalamiento de privilegios y asignación masiva | SEGURO | INFORMATIVA | Control estático · [T-02](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-03 | Acceso administrativo no autorizado | SEGURO | INFORMATIVA | Control estático · [T-03](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-04 | Exposición de llaves y tokens | PARCIALMENTE PROTEGIDO | MEDIA | Verificación pendiente · [T-04](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-05 | Secretos en archivos y en Git | PARCIALMENTE PROTEGIDO | MEDIA | Control local con cobertura limitada · [T-05](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-06 | Integridad de cantidades y precios | PARCIALMENTE PROTEGIDO | MEDIA | Control estático con brecha de defensa · [T-06](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-07 | Webhooks y pagos | NO APLICA | INFORMATIVA | Fuera del alcance funcional · [T-07](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-08 | Carreras y efectos externos | PARCIALMENTE PROTEGIDO | MEDIA | Riesgo potencial · [T-08](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-09 | Fuerza bruta y límites de frecuencia | VULNERABLE | ALTA | Confirmado · APP-02 · [T-09](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-10 | Inyección de instrucciones y permisos de IA | PARCIALMENTE PROTEGIDO | MEDIA | Riesgo potencial · [T-10](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-11 | XSS almacenado, reflejado y DOM | PARCIALMENTE PROTEGIDO | MEDIA | Control estático y prueba de navegador pendiente · [T-11](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-12 | Carga y validación de archivos | VULNERABLE | MEDIA | Confirmado · APP-03 · [T-12](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-13 | Inyección SQL y filtros de datos | SEGURO | INFORMATIVA | Control estático · [T-13](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-14 | Backups y recuperación ante ransomware | NO VERIFICADO | ALTA | Brecha de evidencia operativa · [T-14](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-15 | Registro, monitoreo y alertas | PARCIALMENTE PROTEGIDO | MEDIA | Control estático y operación pendiente · [T-15](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-16 | CSRF | PARCIALMENTE PROTEGIDO | BAJA | Control estático y prueba de navegador pendiente · [T-16](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-17 | CORS | SEGURO | INFORMATIVA | Control estático de la aplicación · [T-17](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-18 | SSRF | SEGURO | INFORMATIVA | Control estático · [T-18](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-19 | Path Traversal | SEGURO | INFORMATIVA | Control estático · [T-19](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-20 | Dependencias con avisos | VULNERABLE | CRÍTICA | Confirmado en tooling · DEP-01 a DEP-04 · [T-20](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-21 | Sesiones, JWT y cookies | VULNERABLE | MEDIA | Confirmado · APP-04 · [T-21](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-22 | Cabeceras de seguridad | PARCIALMENTE PROTEGIDO | BAJA | Brecha confirmada del repositorio · APP-05 · [T-22](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-23 | RLS y aislamiento | PARCIALMENTE PROTEGIDO | MEDIA | Control en migraciones y despliegue pendiente · [T-23](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-24 | Cifrado y gestión de claves | PARCIALMENTE PROTEGIDO | MEDIA | Control estático y operación pendiente · [T-24](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-25 | Redirecciones abiertas | SEGURO | INFORMATIVA | Control estático · [T-25](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-26 | Denegación de servicio y abuso de recursos | VULNERABLE | MEDIA | Confirmado · APP-06 · [T-26](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-27 | Exposición de errores internos | PARCIALMENTE PROTEGIDO | BAJA | Riesgo potencial · [T-27](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-28 | Configuración de infraestructura | NO VERIFICADO | ALTA | Brecha de evidencia operativa · [T-28](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-29 | Almacenamiento y recuperación de contraseñas | NO APLICA | INFORMATIVA | Fuera del alcance de la aplicación · [T-29](SECURITY_TEST_PLAN.md#matriz-automatizada) |
| SEC-30 | Privacidad y presencia de datos personales en URL | VULNERABLE | MEDIA | Confirmado · APP-07 · [T-30](SECURITY_TEST_PLAN.md#matriz-automatizada) |

**Resultado:** 30 verificaciones clasificadas. 26 de las 28 aplicables tienen evidencia estática suficiente para una evaluación inicial. Los controles operativos pendientes quedan abiertos.
