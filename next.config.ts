import type { NextConfig } from "next";

const REVIEWS_EXCLUDE = [
  "./models/vosk/**",
  "./node_modules/sherpa-onnx/**",
  "./node_modules/@huggingface/**",
  "./node_modules/@img/sharp-libvips-linuxmusl-x64/**",
  "./node_modules/@img/sharp-linuxmusl-x64/**",
];

const nextConfig: NextConfig = {
  // Модели и движок читаются с диска, поэтому их надо явно положить рядом с функциями
  outputFileTracingIncludes: {
    "/api/route": ["./data/graph.json"],
    "/api/registry": ["./data/registry.json"],
    "/api/reviews": [
      "./data/registry.json",
      "./models/invisioo-*",
      "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}",
    ],
    "/api/reviews/summary": [
      "./models/invisioo-*",
      "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}",
    ],
    "/api/asr/vosk": ["./models/vosk/**", "./node_modules/sherpa-onnx/**"],
    "/api/reviews/check": [
      "./models/invisioo-*",
      "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}",
    ],
  },
  // Сборщик кладёт папку models/ во все функции целиком — убираем лишнее, чтобы влезть в лимит Vercel 250 МБ
  outputFileTracingExcludes: {
    "/api/asr/vosk": ["./models/invisioo-*", "./node_modules/onnxruntime-web/**", "./node_modules/@huggingface/**", "./node_modules/@img/**"],
    "/api/reviews": REVIEWS_EXCLUDE,
    "/api/reviews/summary": REVIEWS_EXCLUDE,
    "/api/reviews/check": REVIEWS_EXCLUDE,
  },
  serverExternalPackages: ["onnxruntime-web", "sherpa-onnx"],
};

export default nextConfig;
