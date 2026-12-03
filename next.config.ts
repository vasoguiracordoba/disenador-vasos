import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: {
    "/flags/*": ["./node_modules/flag-icons/flags/4x3/*.svg"],
    "/emojis/*": ["./node_modules/@twemoji/svg/*.svg"],
    "/image-runtime/*": ["./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
