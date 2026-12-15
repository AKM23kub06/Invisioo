import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { InferenceSession } from "onnxruntime-web/wasm";

// Обученные модели лежат в папке models/ и считаются на сервере:
// так результат проверки нельзя подделать из браузера.
type Ort = typeof import("onnxruntime-web/wasm");
export type Model = { ort: Ort; session: InferenceSession; version: string };

let ortReady: Promise<Ort> | null = null;

function loadOrt(): Promise<Ort> {
  ortReady ??= (async () => {
    const ort = await import("onnxruntime-web/wasm");
    const wasm = await readFile(
      join(process.cwd(), "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm")
    );
    ort.env.wasm.wasmBinary = new Uint8Array(wasm).buffer;
    ort.env.wasm.numThreads = 1;
    return ort;
  })();
  return ortReady;
}

export async function readModelFile(name: string): Promise<Buffer | null> {
  try {
    return await readFile(join(process.cwd(), "models", name));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

// null — файла модели нет. Версия меняется вместе с файлом, и старые отзывы перепроверяются.
export async function loadModel(name: string): Promise<Model | null> {
  const bytes = await readModelFile(name);
  if (!bytes) return null;
  const ort = await loadOrt();
  const session = await ort.InferenceSession.create(new Uint8Array(bytes));
  const version = createHash("sha256").update(bytes).digest("hex").slice(0, 8);
  return { ort, session, version };
}

// Загружаем один раз на процесс; после ошибки даём попробовать снова.
export function once<T>(load: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | null = null;
  return () =>
    (cached ??= load().catch((e) => {
      cached = null;
      throw e;
    }));
}
