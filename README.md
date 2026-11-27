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

### Créditos de los emoticones

El arte de [Twemoji](https://github.com/jdecked/twemoji), de Twitter, Inc. y sus colaboradores, se distribuye bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). El catálogo sirve esos SVG tal como vienen en el paquete local.

### Procesamiento local de imágenes

En el diseñador, seleccioná una imagen insertada y abrí **Editar → Mejorar imagen**. El análisis estima la densidad al tamaño actual de la pieza, con un objetivo de 300 ppp. Los cambios confirmados se aplican al diseño como PNG con canal alfa. Los archivos del borrador público se guardan en IndexedDB, con el original y la versión aplicada. Los resultados de prueba se descartan al cerrar el panel.

La inferencia usa ONNX Runtime Web 1.31.1 (MIT) y WebAssembly en un Web Worker. Los modelos se sirven junto con el sitio y las imágenes se quedan en el navegador. Los pesos incluidos son [U²-Net-P](https://github.com/xuebinqin/U-2-Net/issues/208) (Apache 2.0, ONNX de rembg) y [Real-ESRGAN AnimeVideo v3](https://github.com/xinntao/Real-ESRGAN) (BSD de 3 cláusulas, [conversión ONNX](https://huggingface.co/kortique/photoview-ai-models/tree/db2b050bcecf5c9b9398b92dd4fba38f573c9ae6)). Real-ESRGAN genera a 4× y el editor remuestrea ese resultado para la opción 2×. La salida mezcla el detalle inferido con el original y conserva el alfa del escalado convencional.

Archivos y hashes SHA-256 en public/modelos

- u2netp.onnx — 309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8
- realesr-animevideov3.onnx — 743f7afee385a9faa47b047febb53dc9305218079098b361c86c816229c22b00
