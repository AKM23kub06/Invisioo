import "server-only";
import sharp from "sharp";
import { YOLO_CLASSES, type Detection, type YoloClass } from "@/lib/features";
import { loadModel, once, type Model } from "@/lib/models";

const SIZE = 512; // как в датасете

// Фото смотрят обе модели. Для каждого элемента берём ответ той, что точнее на проверочных фото.
// Пороги — с какой уверенности верим. Больше единицы — не верим совсем.
// Таблички и парковка строже: на вывесках модели их путают.
const YOLO_MIN: Record<YoloClass, number> = {
  accessible_toilet: 0.6,
  call_button: 0.7,
  curb_cut: 1.1,
  disabled_parking: 0.6,
  elevator: 0.4,
  ramp: 0.4,
  stairs: 0.35,
  tactile_paving: 0.35,
};
const RTDETR_MIN: Partial<Record<YoloClass, number>> = {};

type Scores = Float32Array; // лучшая уверенность по каждому классу

const yolo = once(() => loadModel("invisioo-yolo.onnx"));
const rtdetr = once(() => loadModel("invisioo-rtdetr.onnx"));

// Версия проверки. Сменилась модель — старые фото перепроверятся. null — моделей ещё нет.
export async function photoVersion(): Promise<string | null> {
  const found = (await Promise.all([yolo(), rtdetr()])).filter((m) => m !== null);
  return found.length ? found.map((m) => m.version).join("+") : null;
}

// null — моделей ещё нет; [] — посмотрели и ничего не нашли.
export async function detect(photos: Uint8Array[]): Promise<Detection[] | null> {
  const [y, r] = await Promise.all([yolo(), rtdetr()]);
  if (!y && !r) return null;

  const best = new Map<YoloClass, Detection>();
  for (const photo of photos) {
    const pixels = await toTensor(photo);
    const byYolo = y && (await run(y, pixels));
    const byRtdetr = r && (await run(r, pixels));
    YOLO_CLASSES.forEach((cls, c) => {
      const min = byRtdetr ? RTDETR_MIN[cls] : undefined;
      const model = min !== undefined ? "RT-DETR" : "YOLO";
      const confidence = (min !== undefined ? byRtdetr : byYolo)?.[c] ?? 0;
      if (confidence < (min ?? YOLO_MIN[cls])) return;
      if (confidence > (best.get(cls)?.confidence ?? 0))
        best.set(cls, { cls, confidence: +confidence.toFixed(3), model });
    });
  }
  return [...best.values()].sort((a, b) => b.confidence - a.confidence);
}

async function run({ ort, session }: Model, pixels: Float32Array): Promise<Scores> {
  const input = new ort.Tensor("float32", pixels, [1, 3, SIZE, SIZE]);
  const result = await session.run({ [session.inputNames[0]]: input });
  const out = result[session.outputNames[0]];
  return bestScores(out.data as Float32Array, out.dims);
}

async function toTensor(photo: Uint8Array): Promise<Float32Array> {
  const px = await sharp(photo)
    .resize(SIZE, SIZE, { fit: "fill" }) // в датасете фото тоже растянуты до квадрата
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  const area = SIZE * SIZE;
  const out = new Float32Array(area * 3);
  for (let i = 0; i < area; i++)
    for (let c = 0; c < 3; c++) out[i + area * c] = px[i * 3 + c] / 255;
  return out;
}

// Рамки не нужны, важен сам факт «элемент есть на фото»: берём лучшую уверенность по классу.
function bestScores(data: Float32Array, dims: readonly number[]): Scores {
  const n = YOLO_CLASSES.length;
  const best = new Float32Array(n);
  const see = (c: number, score: number) => {
    if (c >= 0 && c < n && score > best[c]) best[c] = score;
  };

  const [, a, b] = dims;
  if (dims.length === 3 && b === n) {
    // RT-DETR: [1, рамки, классы]
    for (let i = 0; i < a; i++) for (let c = 0; c < n; c++) see(c, data[i * n + c]);
  } else if (dims.length === 3 && b === 6) {
    // YOLO без дублей: [1, N, x1 y1 x2 y2 score class]
    for (let i = 0; i < a; i++) see(Math.round(data[i * 6 + 5]), data[i * 6 + 4]);
  } else if (dims.length === 3 && a === 4 + n) {
    // Обычный выход YOLO: [1, 4 + классы, N]
    for (let c = 0; c < n; c++) for (let i = 0; i < b; i++) see(c, data[(4 + c) * b + i]);
  } else {
    throw new Error(`Неожиданный выход модели: [${dims.join(", ")}]`);
  }
  return best;
}
