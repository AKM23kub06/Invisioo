import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Модели и движок читаются с диска, поэтому их надо явно положить рядом с функциями
  outputFileTracingIncludes: {
    "/api/route": ["./data/graph.json"],
    "/api/registry": ["./data/registry.json"],
    "/api/reviews": [
      "./data/registry.json",
      "./models/**",
      "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}",
    ],
    "/api/reviews/summary": [
      "./models/**",
      "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}",
    ],
    "/api/reviews/check": [
      "./models/**",
      "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}",
    ],
  },
  serverExternalPackages: ["onnxruntime-web"],
};

export default nextConfig;
