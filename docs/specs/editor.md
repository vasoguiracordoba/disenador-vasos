# ED · Editor y reconstrucción desde foto

## Entrada, borradores y tour

- **ED-01** · La portada permite diseñar a mano o con una foto. Si hay un borrador local, ofrece continuarlo o empezar de cero. Empezar de cero limpia el documento y sus imágenes antes de iniciar el flujo elegido.
- **ED-02** · El inicio manual permite elegir plantillas. El inicio por foto conserva `startMode: "reference"` y carga solo la composición importada. Debe abrir el mismo diseño que se confirmó en la vista previa, sin plantillas ni contenido de otro borrador superpuestos. Los documentos antiguos pasan por `restoreDraftStartMode`.
- **ED-03** · El tour de Driver.js se inicia al abrir el editor. Puede omitirse o repetirse. El recorrido de una referencia omite los modelos prearmados. La edición desde administración no inicia el tour.
- **ED-04** · En diseños por foto, **Reemplazar imagen** permite generar otra referencia. Antes se advierte que el diseño actual será reemplazado. Cancelar o fallar conserva la composición anterior. Aplicar el reemplazo descarta el arte anterior y evita capas mezcladas.

Código principal · `src/components/design-start.tsx`, `src/components/designer/designer-workspace.tsx`, `editor-tour.tsx`, `replace-reference.tsx`, `src/lib/submitted-draft.ts`, `src/lib/design.ts`.

## Lienzo, edición y exportación

- **ED-05** · Las piezas nuevas se colocan por encima de las existentes. El orden se interpreta con `orderedPieces` y las herramientas permiten mover capas de forma explícita. Arrastrar, rotar, duplicar, eliminar y redimensionar operan sobre la pieza seleccionada. El redimensionado permite esquinas y laterales y cada gesto debe poder deshacerse.
- **ED-06** · Un texto ocupa una línea salvo saltos explícitos. Un nombre más largo conserva la línea y puede ajustarse desde el editor. Una pieza de texto, vector o imagen separada se modifica de forma independiente.
- **ED-07** · Lienzo, vista del vaso y plantilla exportada parten del mismo documento y geometría. La vista 3D admite giro y ampliación. Ante falta de WebGL queda disponible la vista de frente y dorso. Los recursos de banderas y emojis se sirven desde las rutas locales y deben cargar también en móvil.
- **ED-08** · El documento del borrador público vive en `localStorage` y sus recursos de imagen en IndexedDB. El editor del equipo usa los recursos del pedido, incluidos los paquetes de capas cuando existen. Para un pedido histórico con PNG plano y sin capas, se conserva la composición como imagen única si está disponible.
- **ED-09** · El procesamiento de imágenes insertadas (mejorar resolución, recortar, quitar fondo) usa un Web Worker con ONNX Runtime Web y modelos locales. Conserva el original del borrador para restaurarlo. El escalado de previsualización de una imagen grande debe preservar el original. Estos recursos del editor son independientes de la reconstrucción con OpenAI.

Código principal · `src/lib/design.ts`, `print-layout.ts`, `templates.ts`, `model-vectors.ts`, `src/components/designer/design-canvas.tsx`, `cup-viewer.tsx`, `piece-adjustment.tsx`, `image-editor.tsx`, `use-image-assets.ts`, `src/lib/image-processing/`.

## Reconstrucción con IA

- **ED-10** · El navegador permite elegir la foto y recortarla. Envía al servidor solo el recorte JPEG, con un máximo de 2 MB. Durante la reconstrucción muestra el vaso animado genérico y un aviso sobre el uso de la referencia. El diálogo permanece abierto mientras procesa, incluso ante clic exterior o Escape. La app no persiste la foto original como parte del pedido. El arte derivado sí se guarda al confirmar. Toda comunicación sobre privacidad debe reflejar el envío a OpenAI.
- **ED-11** · `POST /api/reference-design` analiza primero el contenido. Rechaza desnudos, contenido sexual explícito e imágenes inapropiadas con `422` y sin arte. Si la revisión es incierta, interrumpe el flujo. Una referencia admisible con un modelo en ropa interior puede usarse para extraer el diseño de la prenda. Se restringe la reconstrucción a la estampa y se revisa la salida antes de devolverla.
- **ED-12** · El modo `reconstruct` adapta fotos de prendas, banderas y vasos, mockups y diseños planos a la estampa mediante `gpt-image-2`. Responses (`gpt-5.4-mini`) analiza la estampa plana con detalle `original` y devuelve sus contornos y textos. El modo `layers` devuelve una propuesta estructurada para referencias geométricas sencillas. Se validan respuestas y límites antes de aplicar cualquier resultado. Un fallo del análisis de capas se distingue de una referencia rechazada y de una estampa sin piezas separables.
- **ED-13** · El Worker intenta aislar las figuras, ornamentos, escudos y franjas en fondos simples y complejos. En fondos complejos conserva una capa de fondo con un relleno aproximado donde extrajo las figuras. Las piezas separadas contienen las partes visibles y se pueden mover individualmente desde el lienzo, con actualización en el vaso. Los textos legibles que se puedan aislar se editan como texto, incluso si están sobre una ilustración o tienen una línea girada. Si algún texto queda rasterizado, se informa y se conservan las demás capas. Si falla toda la separación, se informa y se conserva la estampa plana. La vista previa permite elegir la estampa completa cuando hay capas disponibles.
- **ED-14** · Los límites actuales se aplican por instancia en memoria. Son 3 solicitudes concurrentes, 50 intentos diarios UTC y hasta 10 reconstrucciones dentro de ese total. Se debe sumar la revisión de contenido y las llamadas adicionales al estimar el uso. Un límite global o persistente requeriría una implementación aparte.
- **ED-15** · Cuando predomina un fondo uniforme, la separación ajusta las cajas y los contornos del plan a los píxeles de las figuras. Una caja desplazada sobre el fondo no crea una pieza vacía y las figuras aisladas omitidas por el plan se pueden recuperar. Si dos contornos cubren zonas distintas de una figura conectada, los píxeles sin asignar se reparten por proximidad dentro de esa figura. La separación intenta recuperar los textos horizontales cuando su caja tiene un desplazamiento vertical cercano. La reconstrucción solicita un pequeño espacio entre sujetos independientes.

Código principal · `src/components/reference-design-upload.tsx`, `src/app/api/reference-design/route.ts`, `src/lib/reference-content.ts`, `reference-vision.ts`, `reference-reconstruction.ts`, `reference-layer.worker.ts`, `reference-layer-plan.ts`, `reference-layer-compose.ts` y `reference-layer-pixels.ts`.

Verificación · [matriz del editor](../verification.md#matriz-de-regresión).
