<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Continuidad del proyecto

Empezá por [el índice SDD](docs/specs/README.md). Resume el producto actual y enlaza cada especificación, sus reglas, los archivos que las implementan y las pruebas relevantes. Para arrancar el entorno y ubicar las credenciales requeridas, usá [README.md](README.md). Consultá [Arquitectura](docs/architecture.md) antes de modificar persistencia, edición, renderizado o integraciones.

1. Revisá `git status --short` y preservá el trabajo existente, incluidos archivos nuevos todavía sin seguimiento. Usá `rg` para localizar la implementación antes de crear otra.
2. Identificá la especificación afectada y contrastala con el código y las pruebas. Si aparece una discrepancia, documentala y resolvela según el cambio pedido. Para una feature nueva, partí de [la plantilla SDD](docs/specs/template.md) y definí criterios verificables antes de implementar.
3. Conservá los contratos de acceso público, edición privada, persistencia local y producción. Actualizá las capas afectadas del flujo y la especificación cuando cambie un comportamiento. Aplicá cambios de esquema mediante migraciones nuevas y probalas en Supabase local.
4. Usá los componentes y estilos vigentes. Verificá escritorio, móvil, teclado y estados de espera/error si se toca la UI. Conservá el voseo, la terminología y la jerarquía visual de [la guía de interfaz](docs/ui.md).
5. Ejecutá los scripts que apliquen de [verificación](docs/verification.md). Con Playwright usá recursos locales o simulados. Informá qué se ejecutó y qué quedó sin verificar.

Guardá credenciales solo en el entorno o en archivos de configuración privados. Evitá registrar secretos, sesiones, datos de pedidos y capturas con datos reales. Para operar sobre servicios remotos, cambiar permisos o borrar datos reales, verificá el destino y la autorización explícita.
