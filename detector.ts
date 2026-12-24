import "server-only";
import sharp from "sharp";
import { YOLO_CLASSES, type Detection, type YoloClass } from "@/lib/features";
import { loadModel, modelVersion, once, type Model } from "@/lib/models";
import { classifyPhoto, photoModelsVersion, spec } from "@/lib/photoModels";

const SIZE = 512; // как в датасете

// Итог проверки — объединение трёх детекторов: YOLO11n, YOLO11s и RT-DETR. Их уверенности
// по каждому классу усредняются, порог для класса — из ноутбука ML2 (подобран на valid).
// Кроме итога каждое фото смотрят все 10 моделей из отчёта и сегментация, их находки
// сохраняются отдельно с названием модели — на сайте видно, что нашла каждая.
// Съезд с бордюра модели путают с обычным тротуаром — в итог его не берём.
const OFF: YoloClass[] = ["curb_cut"];

type Scores = Float32Array; // лучшая уверенность по каждому классу

const FILES = ["invisioo-yolo.onnx", "invisioo-yolo-s.onnx", "invisioo-rtdetr.onnx"];
const models = FILES.map((f) => once(() => loadModel(f)));
const versions = once(() => Promise.all(FILES.map(modelVersion)));

// Версия проверки. Сменилась модель или пороги (тогда поднять THRESHOLDS) — старые фото перепроверятся. null — моделей ещё нет.
const THRESHOLDS = "5";
export async function photoVersion(): Promise<string | null> {
  const files = (await versions()).filter(Boolean);
  const others = await photoModelsVersion();
  return files.length === FILES.length && others ? [...files, others, THRESHOLDS].join("+") : null;
}

// Только итог (объединение), без находок отдельных моделей.
export const ensembleOnly = (found: Detection[] | null) => (found ?? []).filter((d) => !d.model);

// null — моделей ещё нет; [] — посмотрели и ничего не нашли.
export async function detect(photos: Uint8Array[]): Promise<Detection[] | null> {
  const loaded = await Promise.all(models.map((m) => m()));
  const s = await spec();
  if (loaded.some((m) => !m) || !s) return null;

  const best: Record<string, number[]> = {};
  const keep = (name: string, scores: ArrayLike<number>) => {
    const b = (best[name] ??= YOLO_CLASSES.map(() => 0));
    YOLO_CLASSES.forEach((_, c) => (b[c] = Math.max(b[c], scores[c])));
  };
  for (const photo of photos) {
    const rgb = await toRgb(sharp(photo), SIZE);
    const pixels = toTensor(rgb, SIZE);
    const all: Scores[] = [];
    for (const m of loaded) all.push(await run(m!, pixels));
    keep("YOLO11n", all[0]);
    keep("RT-DETRv2", all[2]);
    keep("Объединение", YOLO_CLASSES.map((_, c) => all.reduce((sum, x) => sum + x[c], 0) / all.length));
    const others = await classifyPhoto(photo, rgb, pixels);
    if (!others) return null;
    for (const [name, scores] of Object.entries(others)) keep(name, scores);
  }

  const out: Detection[] = [];
  for (const m of s.models) {
    const scores = best[m.name];
    if (!scores) continue;
    const found = YOLO_CLASSES.flatMap((cls, c) =>
      scores[c] >= m.thresholds[cls] && !(m.kind === "итог" && OFF.includes(cls))
        ? [{ cls, confidence: +scores[c].toFixed(3) }]
        : []
    ).sort((a, b) => b.confidence - a.confidence);
    if (m.kind === "итог") out.push(...found);
    else
      out.push(
        { cls: "none", confidence: 0, model: m.name, kind: m.kind },
        ...found.map((d) => ({ ...d, model: m.name, kind: m.kind }))
      );
  }
  return out;
}

async function run({ ort, session }: Model, pixels: Float32Array): Promise<Scores> {
  const input = new ort.Tensor("float32", pixels, [1, 3, SIZE, SIZE]);
  const result = await session.run({ [session.inputNames[0]]: input });
  const out = result[session.outputNames[0]];
  return bestScores(out.data as Float32Array, out.dims);
}

async function toRgb(photo: sharp.Sharp, size: number): Promise<Uint8Array> {
  const px = await photo
    .resize(size, size, { fit: "fill" }) // в датасете фото тоже растянуты до квадрата
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  return new Uint8Array(px.buffer, px.byteOffset, px.byteLength);
}

function toTensor(px: Uint8Array, size: number): Float32Array {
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
