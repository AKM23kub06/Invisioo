import { YOLO_CLASSES, type Detection } from "@/lib/features";
import type { InferenceSession } from "onnxruntime-web/wasm";

// Модель считается прямо в браузере. Файл появится после обучения:
//   yolo export model=best.pt format=onnx imgsz=640
//   best.onnx → public/models/invisioo-yolo.onnx
const MODEL_URL = "/models/invisioo-yolo.onnx";
const SIZE = 640;
const MIN_CONFIDENCE = 0.5;

type Ort = typeof import("onnxruntime-web/wasm");
type Loaded = { ort: Ort; session: InferenceSession };

let loading: Promise<Loaded | null> | null = null;

async function load(): Promise<Loaded | null> {
  const res = await fetch(MODEL_URL);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`model ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const ort = await import("onnxruntime-web/wasm");
  ort.env.wasm.wasmPaths = "/ort/";
  ort.env.wasm.numThreads = 1;
  return { ort, session: await ort.InferenceSession.create(bytes) };
}

// null — модели ещё нет; [] — модель посмотрела и ничего не нашла.
export async function detect(photo: Blob): Promise<Detection[] | null> {
  loading ??= load().catch((e) => {
    loading = null;
    throw e;
  });
  const loaded = await loading;
  if (!loaded) return null;
  const { ort, session } = loaded;

  const input = new ort.Tensor("float32", await toTensor(photo), [1, 3, SIZE, SIZE]);
  const result = await session.run({ [session.inputNames[0]]: input });
  const out = result[session.outputNames[0]];
  return decode(out.data as Float32Array, out.dims);
}

async function toTensor(photo: Blob): Promise<Float32Array> {
  const bitmap = await createImageBitmap(photo);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "rgb(114,114,114)";
  ctx.fillRect(0, 0, SIZE, SIZE);
  const k = SIZE / Math.max(bitmap.width, bitmap.height);
  const w = Math.round(bitmap.width * k);
  const h = Math.round(bitmap.height * k);
  ctx.drawImage(bitmap, (SIZE - w) >> 1, (SIZE - h) >> 1, w, h);
  bitmap.close();

  const px = ctx.getImageData(0, 0, SIZE, SIZE).data;
  const area = SIZE * SIZE;
  const out = new Float32Array(area * 3);
  for (let i = 0; i < area; i++) {
    out[i] = px[i * 4] / 255;
    out[i + area] = px[i * 4 + 1] / 255;
    out[i + area * 2] = px[i * 4 + 2] / 255;
  }
  return out;
}

// Рамки не нужны, важен сам факт «элемент есть на фото»: берём лучшую уверенность по классу.
function decode(data: Float32Array, dims: readonly number[]): Detection[] {
  const best = new Map<number, number>();
  const see = (cls: number, score: number) => {
    if (score >= MIN_CONFIDENCE && score > (best.get(cls) ?? 0)) best.set(cls, score);
  };

  const [, a, b] = dims;
  if (dims.length === 3 && b === 6) {
    // YOLO26 / YOLOv10: [1, N, x1 y1 x2 y2 score class]
    for (let i = 0; i < a; i++) see(Math.round(data[i * 6 + 5]), data[i * 6 + 4]);
  } else if (dims.length === 3 && a === 4 + YOLO_CLASSES.length) {
    // YOLOv8 / YOLO11: [1, 4 + классы, N]
    for (let c = 0; c < YOLO_CLASSES.length; c++)
      for (let i = 0; i < b; i++) see(c, data[(4 + c) * b + i]);
  } else {
    throw new Error(`Неожиданный выход модели: [${dims.join(", ")}]`);
  }

  return [...best]
    .filter(([c]) => c in YOLO_CLASSES)
    .map(([c, confidence]) => ({ cls: YOLO_CLASSES[c], confidence }))
    .sort((x, y) => y.confidence - x.confidence);
}
