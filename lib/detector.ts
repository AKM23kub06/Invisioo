import "server-only";
import sharp from "sharp";
import { YOLO_CLASSES, type Detection, type YoloClass } from "@/lib/features";
import { loadModel, once } from "@/lib/models";

// YOLO: yolo export model=best.pt format=onnx imgsz=512 → models/invisioo-yolo.onnx
const SIZE = 512; // как в датасете

// С какой уверенности верим модели. Таблички и парковка строже: на вывесках она их путает.
// curb_cut выше единицы — не используем: съезды модель пока не выучила (AP50 0,08).
const MIN_CONFIDENCE: Record<YoloClass, number> = {
  accessible_toilet: 0.6,
  call_button: 0.7,
  curb_cut: 1.1,
  disabled_parking: 0.6,
  elevator: 0.4,
  ramp: 0.4,
  stairs: 0.35,
  tactile_paving: 0.35,
};

export const photoModel = once(() => loadModel("invisioo-yolo.onnx"));

// null — модели ещё нет; [] — модель посмотрела и ничего не нашла.
export async function detect(photos: Uint8Array[]): Promise<Detection[] | null> {
  const model = await photoModel();
  if (!model) return null;
  const { ort, session } = model;

  const best = new Map<number, number>();
  for (const photo of photos) {
    const input = new ort.Tensor("float32", await toTensor(photo), [1, 3, SIZE, SIZE]);
    const result = await session.run({ [session.inputNames[0]]: input });
    const out = result[session.outputNames[0]];
    collect(out.data as Float32Array, out.dims, best);
  }
  return [...best]
    .map(([c, confidence]) => ({ cls: YOLO_CLASSES[c], confidence: +confidence.toFixed(3) }))
    .sort((x, y) => y.confidence - x.confidence);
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
function collect(data: Float32Array, dims: readonly number[], best: Map<number, number>) {
  const see = (cls: number, score: number) => {
    const name = YOLO_CLASSES[cls];
    if (name && score >= MIN_CONFIDENCE[name] && score > (best.get(cls) ?? 0))
      best.set(cls, score);
  };

  const [, a, b] = dims;
  if (dims.length === 3 && b === 6) {
    // Выход без дублей: [1, N, x1 y1 x2 y2 score class]
    for (let i = 0; i < a; i++) see(Math.round(data[i * 6 + 5]), data[i * 6 + 4]);
  } else if (dims.length === 3 && a === 4 + YOLO_CLASSES.length) {
    // Обычный выход YOLO: [1, 4 + классы, N]
    for (let c = 0; c < YOLO_CLASSES.length; c++)
      for (let i = 0; i < b; i++) see(c, data[(4 + c) * b + i]);
  } else {
    throw new Error(`Неожиданный выход модели: [${dims.join(", ")}]`);
  }
}
