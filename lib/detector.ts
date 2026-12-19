import "server-only";
import sharp from "sharp";
import { YOLO_CLASSES, type Detection, type YoloClass } from "@/lib/features";
import { loadModel, modelVersion, once, type Model } from "@/lib/models";

const SIZE = 512; // как в датасете

// Каждое фото смотрят три модели: YOLO11n, YOLO11s и RT-DETR. Их уверенности по каждому классу
// усредняются. Порог для класса подобран на проверочной части датасета (ноутбук сравнения методов).
// Больше единицы — классу не верим совсем.
const MIN: Record<YoloClass, number> = {
  accessible_toilet: 0.19,
  call_button: 0.38,
  curb_cut: 2, // съезд с бордюра модели пока путают с обычным тротуаром — не показываем
  disabled_parking: 0.59,
  elevator: 0.22,
  ramp: 0.32,
  stairs: 0.32,
  tactile_paving: 0.23,
};

type Scores = Float32Array; // лучшая уверенность по каждому классу

const FILES = ["invisioo-yolo.onnx", "invisioo-yolo-s.onnx", "invisioo-rtdetr.onnx"];
const models = FILES.map((f) => once(() => loadModel(f)));
const versions = once(() => Promise.all(FILES.map(modelVersion)));

// Версия проверки. Сменилась модель или пороги (тогда поднять THRESHOLDS) — старые фото перепроверятся. null — моделей ещё нет.
const THRESHOLDS = "4";
export async function photoVersion(): Promise<string | null> {
  const files = (await versions()).filter(Boolean);
  return files.length === FILES.length ? [...files, THRESHOLDS].join("+") : null;
}

// null — моделей ещё нет; [] — посмотрели и ничего не нашли.
export async function detect(photos: Uint8Array[]): Promise<Detection[] | null> {
  const loaded = await Promise.all(models.map((m) => m()));
  if (loaded.some((m) => !m)) return null;

  const best = new Float32Array(YOLO_CLASSES.length);
  for (const photo of photos) {
    const pixels = await toTensor(sharp(photo), SIZE);
    const all: Scores[] = [];
    for (const m of loaded) all.push(await run(m!, pixels));
    YOLO_CLASSES.forEach((_, c) => {
      const mean = all.reduce((s, x) => s + x[c], 0) / all.length;
      best[c] = Math.max(best[c], mean);
    });
  }
  return YOLO_CLASSES.flatMap((cls, c) =>
    best[c] >= MIN[cls] ? [{ cls, confidence: +best[c].toFixed(3) }] : []
  ).sort((a, b) => b.confidence - a.confidence);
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
