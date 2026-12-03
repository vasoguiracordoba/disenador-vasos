import { separateReferencePixels } from "./reference-layer-pixels";
import type { ReferenceLayerPlan } from "./reference-layer-plan";

self.onmessage = ({ data }: MessageEvent<{ pixels: ImageData; plan: ReferenceLayerPlan }>) => {
  const layers = separateReferencePixels(data.pixels, data.plan);
  const background = layers.detailed ? data.pixels : null;
  const buffers = layers.objects.map(object => object.pixels.data.buffer);
  if (background) buffers.push(background.data.buffer);
  self.postMessage({ layers, background }, { transfer: buffers });
};
