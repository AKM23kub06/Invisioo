import "server-only";
import sharp from "sharp";
import { YOLO_CLASSES, type Detection, type YoloClass } from "@/lib/features";
import { loadModel, modelVersion, once, type Model } from "@/lib/models";

const SIZE = 512; // как в датасете

// Фото смотрят обе модели, в отзыв идёт ответ той, что точнее. На 344 проверочных фото YOLO
// точнее или наравне по всем элементам, поэтому первое слово за ней. RT-DETR дополняет: если
// YOLO элемент не увидела, верим RT-DETR, но только при высокой уверенности (сравнение — models/README.md).
// Пороги — с какой уверенности верим. Больше единицы — не верим совсем.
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
const RTDETR_MIN: Record<YoloClass, number> = {
  accessible_toilet: 0.8, // путала с табличкой кнопки вызова, уверенность 0,70
  call_button: 0.65,
  curb_cut: 1.1,
  disabled_parking: 0.8, // на вывесках магазинов ошибалась с уверенностью до 0,73
  elevator: 0.8,
  ramp: 0.7,
  stairs: 0.7,
  tactile_paving: 0.75,
};

type Scores = Float32Array; // лучшая уверенность по каждому классу

const YOLO_FILE = "invisioo-yolo.onnx";
const RTDETR_FILE = "invisioo-rtdetr.onnx";
const yolo = once(() => loadModel(YOLO_FILE));
const rtdetr = once(() => loadModel(RTDETR_FILE));
const versions = once(() => Promise.all([YOLO_FILE, RTDETR_FILE].map(modelVersion)));

// Версия проверки. Сменилась модель или пороги (тогда поднять THRESHOLDS) — старые фото перепроверятся. null — моделей ещё нет.
const THRESHOLDS = "2";
export async function photoVersion(): Promise<string | null> {
  const files = (await versions()).filter(Boolean);
  return files.length ? [...files, THRESHOLDS].join("+") : null;
}

// null — моделей ещё нет; [] — посмотрели и ничего не нашли.
export async function detect(photos: Uint8Array[]): Promise<Detection[] | null> {
  const [y, r] = await Promise.all([yolo(), rtdetr()]);
  if (!y && !r) return null;

  const byYolo: Scores[] = [];
  const byRtdetr: Scores[] = [];
  for (const photo of photos) {
    const pixels = await toTensor(photo);
    if (y) byYolo.push(await run(y, pixels));
    if (r) byRtdetr.push(await run(r, pixels));
  }

  const found: Detection[] = [];
  YOLO_CLASSES.forEach((cls, c) => {
    const top = (scores: Scores[]) => Math.max(0, ...scores.map((s) => s[c]));
    const add = (model: Detection["model"], score: number) =>
      found.push({ cls, confidence: +score.toFixed(3), model });
    const [ys, rs] = [top(byYolo), top(byRtdetr)];
    if (ys >= YOLO_MIN[cls]) add("YOLO", ys);
    else if (rs >= RTDETR_MIN[cls]) add("RT-DETR", rs);
  });
  return found.sort((a, b) => b.confidence - a.confidence);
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
