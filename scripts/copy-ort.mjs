// Кладёт движок для YOLO в public/ort. Запускается сам после npm install.
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public/ort", { recursive: true });
for (const ext of ["mjs", "wasm"])
  copyFileSync(
    `node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.${ext}`,
    `public/ort/ort-wasm-simd-threaded.${ext}`
  );
