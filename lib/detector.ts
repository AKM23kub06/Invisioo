import "server-only";
import sharp from "sharp";
import { YOLO_CLASSES, type Detection, type YoloClass } from "@/lib/features";
import { loadModel, modelVersion, once, type Model } from "@/lib/models";

const SIZE = 512; // как в датасете

// Каждое фото смотрят три модели, их мнения складываются с весами, получается вероятность.
// DINOv2 видела миллионы разных снимков, поэтому лучше понимает улицу, ночь и снег, а YOLO
// лучше замечает мелкие таблички. Веса подобраны на проверочных фото датасета и фото из Алматы.
// min — с какой вероятности верим; больше единицы — не верим совсем.
const MIX: Record<
  YoloClass,
  { yolo: number; rtdetr: number; dino: number; shift: number; min: number }
> = {
  accessible_toilet: { yolo: 0.403, rtdetr: 0.224, dino: 1.415, shift: -1.256, min: 0.5 },
  call_button: { yolo: 0.738, rtdetr: 0.18, dino: 0.962, shift: 0.914, min: 0.4 },
  curb_cut: { yolo: 0.9, rtdetr: 0.325, dino: 1.111, shift: 2.97, min: 2 },
  disabled_parking: { yolo: 0.86, rtdetr: 0.7, dino: 0.941, shift: -1.718, min: 0.5 },
  elevator: { yolo: 0.866, rtdetr: 0.035, dino: 1.316, shift: 0.788, min: 0.5 },
  ramp: { yolo: 0.175, rtdetr: 0.198, dino: 0.715, shift: -0.194, min: 0.5 },
  stairs: { yolo: 0.235, rtdetr: 1.051, dino: 1.67, shift: 1.096, min: 0.4 },
  tactile_paving: { yolo: 0.739, rtdetr: 0.165, dino: 0.924, shift: -0.064, min: 0.5 },
};

type Scores = Float32Array; // лучшая уверенность по каждому классу

const YOLO_FILE = "invisioo-yolo.onnx";
const RTDETR_FILE = "invisioo-rtdetr.onnx";
const DINO_FILE = "invisioo-dino.onnx";
const yolo = once(() => loadModel(YOLO_FILE));
const rtdetr = once(() => loadModel(RTDETR_FILE));
const dino = once(() => loadModel(DINO_FILE));
const versions = once(() => Promise.all([YOLO_FILE, RTDETR_FILE, DINO_FILE].map(modelVersion)));

// Версия проверки. Сменилась модель или пороги (тогда поднять THRESHOLDS) — старые фото перепроверятся. null — моделей ещё нет.
const THRESHOLDS = "3";
export async function photoVersion(): Promise<string | null> {
  const files = (await versions()).filter(Boolean);
  return files.length === 3 ? [...files, THRESHOLDS].join("+") : null;
}

// null — моделей ещё нет; [] — посмотрели и ничего не нашли.
export async function detect(photos: Uint8Array[]): Promise<Detection[] | null> {
  const [y, r, d] = await Promise.all([yolo(), rtdetr(), dino()]);
  if (!y || !r || !d) return null;

  const started = Date.now();
  const best = new Float32Array(YOLO_CLASSES.length);
  for (const photo of photos) {
    const pixels = await toTensor(sharp(photo), SIZE);
    const ys = await run(y, pixels);
    const rs = await run(r, pixels);
    const ds = await runDino(d, photo, () => Date.now() - started < PIECES_MS);
    YOLO_CLASSES.forEach((cls, c) => {
      const m = MIX[cls];
      const sum = m.yolo * logit(ys[c]) + m.rtdetr * logit(rs[c]) + m.dino * ds[c] + m.shift;
      best[c] = Math.max(best[c], 1 / (1 + Math.exp(-sum)));
    });
  }
  return YOLO_CLASSES.flatMap((cls, c) =>
    best[c] >= MIX[cls].min ? [{ cls, confidence: +best[c].toFixed(3) }] : []
  ).sort((a, b) => b.confidence - a.confidence);
}

const logit = (p: number) => {
  const q = Math.min(0.9999, Math.max(1e-4, p));
  return Math.log(q / (1 - q));
};

const DINO_SIZE = 336;
// Сервер даёт на ответ 60 секунд. Если времени мало, остальное смотрим только целиком.
const PIECES_MS = 30_000;
const PIECE = 0.62; // сторона куска от меньшей стороны фото

// Смотрим фото целиком и по кускам: мелкая табличка на куске крупнее.
async function runDino(
  { ort, session }: Model,
  photo: Uint8Array,
  hasTime: () => boolean
): Promise<Scores> {
  const { width: w, height: h } = await sharp(photo).metadata();
  const side = Math.trunc(Math.min(w, h) * PIECE);
  const starts = (length: number, n: number) =>
    Array.from({ length: n }, (_, i) => Math.trunc(((length - side) * i) / (n - 1)));
  const views = [sharp(photo)];
  for (const top of starts(h, h > 1.2 * w ? 3 : 2))
    for (const left of starts(w, w > 1.2 * h ? 3 : 2))
      views.push(sharp(photo).extract({ left, top, width: side, height: side }));

  const all: Float32Array[] = [];
  for (const view of views) {
    if (all.length && !hasTime()) break;
    const input = new ort.Tensor("float32", await toTensor(view, DINO_SIZE), [1, 3, DINO_SIZE, DINO_SIZE]);
    const out = await session.run({ [session.inputNames[0]]: input });
    all.push(out[session.outputNames[0]].data as Float32Array);
  }
  return all[0].map((whole, c) => (whole + Math.max(...all.map((v) => v[c]))) / 2);
}

async function run({ ort, session }: Model, pixels: Float32Array): Promise<Scores> {
  const input = new ort.Tensor("float32", pixels, [1, 3, SIZE, SIZE]);
  const result = await session.run({ [session.inputNames[0]]: input });
  const out = result[session.outputNames[0]];
  return bestScores(out.data as Float32Array, out.dims);
}

async function toTensor(photo: sharp.Sharp, size: number): Promise<Float32Array> {
  const px = await photo
    .resize(size, size, { fit: "fill" }) // в датасете фото тоже растянуты до квадрата
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  const area = size * size;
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
