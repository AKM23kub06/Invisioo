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
      join(/* turbopackIgnore: true */ process.cwd(), "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm")
    );
    ort.env.wasm.wasmBinary = new Uint8Array(wasm).buffer;
    ort.env.wasm.numThreads = 1;
    return ort;
  })();
  return ortReady;
}

async function readOne(path: string): Promise<Buffer | null> {
  try {
    return await readFile(path);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

// GitHub не принимает файлы больше 25 МБ, поэтому большие модели лежат кусками: name.part0, name.part1…
export async function readModelFile(name: string): Promise<Buffer | null> {
  const path = join(/* turbopackIgnore: true */ process.cwd(), "models", name);
  const whole = await readOne(path);
  if (whole) return whole;
  const parts: Buffer[] = [];
  for (let i = 0; ; i++) {
    const part = await readOne(`${path}.part${i}`);
    if (!part) break;
    parts.push(part);
  }
  return parts.length ? Buffer.concat(parts) : null;
}

const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex").slice(0, 8);

// Версия меняется вместе с файлом, и старые отзывы перепроверяются. Саму модель не загружаем.
export async function modelVersion(name: string): Promise<string | null> {
  const bytes = await readModelFile(name);
  return bytes && hash(bytes);
}

// null — файла модели нет.
export async function loadModel(name: string): Promise<Model | null> {
  const bytes = await readModelFile(name);
  if (!bytes) return null;
  const ort = await loadOrt();
  const session = await ort.InferenceSession.create(new Uint8Array(bytes));
  return { ort, session, version: hash(bytes) };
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
