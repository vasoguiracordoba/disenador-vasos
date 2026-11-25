# Diseñador de Vaso Güira

## Desarrollo local en Windows

Con Docker Desktop en ejecución, desde la raíz del proyecto ejecutá en PowerShell:

```powershell
pnpm install
pnpm exec supabase start
.\scripts\setup-local.ps1
pnpm dev --port 3001
```

El script aplica las migraciones locales y prepara el acceso del equipo. Las credenciales de prueba quedan en `.env.equipo.local`, excluido de Git.

- [Diseñador público](http://localhost:3001/disenar). El borrador vive en el navegador. Al preparar el diseño, completá contacto y lista de nombres para recibir el código.
- [Panel del equipo](http://localhost:3001/admin). Permite buscar pedidos, consultar la muestra privada y editar el diseño, los datos de contacto, el estado y la lista.
- [Bandeja de prueba](http://127.0.0.1:54324). Mailpit captura el aviso con el código y el enlace al pedido.
- [Supabase Studio local](http://127.0.0.1:54323). Las migraciones están en `supabase/migrations`.

La extracción de imágenes se procesa en el navegador. Recortá la estampa y elegí cuántos colores separar. Cada tinta se agrega al lienzo como una capa vectorial. La foto de referencia se descarta. El resultado conserva la perspectiva y los pliegues visibles en el recorte. Los textos fotografiados quedan convertidos en formas. Los logos incorporados como imágenes independientes necesitan volver a adjuntarse al reabrir el diseño para generar una nueva muestra.

## Verificación

Con el entorno local preparado, ejecutá `pnpm run lint`, `pnpm run typecheck`, `pnpm test`, `pnpm run test:e2e` y `pnpm run build`. Playwright usa el puerto 3001 y los envíos de prueba quedan registrados en la base y la bandeja locales.
