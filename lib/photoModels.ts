import "server-only";
import sharp from "sharp";
import { classicFeatures } from "@/lib/classicFeatures";
import { YOLO_CLASSES, type YoloClass } from "@/lib/features";
import { loadModel, modelVersion, once, readModelFile, type Model } from "@/lib/models";

// Все модели из отчёта ML2. Каждая смотрит фото сама, и на сайте видно, что нашла каждая.
// Пороги для каждого класса подобраны на проверочной части датасета (ноутбук INvisioo_ML2.ipynb).
export type ModelKind = "классический ML" | "мостик" | "нейросеть" | "детектор" | "сегментация" | "итог";
export type SpecModel = {
  name: string;
  kind: ModelKind;
  about: string;
  thresholds: Record<YoloClass, number>;
  mAP_test: number;
  F1_test: number;
};
type Linear = { w: number[][]; b: number[] };
type Spec = {
  names: YoloClass[];
  models: SpecModel[];
  linear: { LogReg: Linear; SVM: Linear };
  svm_platt: [number, number][];
  xgb_base: number[];
  resnet50_head: Linear;
};

export const SPEC_FILE = "invisioo-photo-models.json";
export const SPEC_FILES = [
  SPEC_FILE,
  "invisioo-rf.bin",
  "invisioo-xgb.bin",
  "invisioo-cnn.onnx",
  "invisioo-resnet18.onnx",
  "invisioo-effnet.onnx",
  "invisioo-resnet50.onnx",
  "invisioo-seg.onnx",
];

export const spec = once(async (): Promise<Spec | null> => {
  const bytes = await readModelFile(SPEC_FILE);
  return bytes && JSON.parse(bytes.toString("utf8"));
});

type Trees = {
  roots: Int32Array;
  feat: Int32Array;
  left: Int32Array;
  right: Int32Array;
  thr: Float64Array;
  val: Float32Array;
  out: number;
};

async function loadTrees(name: string): Promise<Trees | null> {
  const b = await readModelFile(name);
  if (!b) return null;
  const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const [n, roots, out] = new Int32Array(buf, 0, 3);
  let o = 12;
  const ints = (len: number) => {
    const a = new Int32Array(buf, o, len);
    o += len * 4;
    return a;
  };
  const r = ints(roots), feat = ints(n), left = ints(n), right = ints(n);
  const thr = new Float64Array(buf.slice(o, o + n * 8));
  o += n * 8;
  const val = new Float32Array(buf.slice(o, o + n * out * 4));
  return { roots: r, feat, left, right, thr, val, out };
}

// Деревья sklearn и XGBoost сравнивают признаки в float32: «меньше или равно порога» — влево.
function runTrees(t: Trees, x: Float64Array): Float64Array {
  const sum = new Float64Array(t.out);
  const x32 = Float32Array.from(x);
  for (const root of t.roots) {
    let n = root;
    while (t.feat[n] >= 0) n = x32[t.feat[n]] <= t.thr[n] ? t.left[n] : t.right[n];
    for (let k = 0; k < t.out; k++) sum[k] += t.val[n * t.out + k];
  }
  return sum;
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const linear = (m: Linear, x: ArrayLike<number>) =>
  m.b.map((b, c) => {
    let z = b;
    const w = m.w[c];
    for (let i = 0; i < w.length; i++) z += w[i] * x[i];
    return z;
  });

const rf = once(() => loadTrees("invisioo-rf.bin"));
const xgb = once(() => loadTrees("invisioo-xgb.bin"));
const nets = {
  "Своя CNN с нуля": once(() => loadModel("invisioo-cnn.onnx")),
  "ResNet-18 дообученная": once(() => loadModel("invisioo-resnet18.onnx")),
  "EfficientNet-B0 дообученная": once(() => loadModel("invisioo-effnet.onnx")),
  "ResNet-50 (без дообучения) + LogReg": once(() => loadModel("invisioo-resnet50.onnx")),
};
const seg = once(() => loadModel("invisioo-seg.onnx"));

export const photoModelsVersion = once(async () => {
  const v = await Promise.all(SPEC_FILES.map(modelVersion));
  return v.every(Boolean) ? v.join("+") : null;
});

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

async function tensor224(photo: Uint8Array): Promise<Float32Array> {
  const px = await sharp(photo)
    .resize(224, 224, { fit: "fill" })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  const area = 224 * 224;
  const out = new Float32Array(area * 3);
  for (let i = 0; i < area; i++)
    for (let c = 0; c < 3; c++) out[i + area * c] = (px[i * 3 + c] / 255 - MEAN[c]) / STD[c];
  return out;
}

async function runNet({ ort, session }: Model, x: Float32Array): Promise<Float32Array> {
  const result = await session.run({
    [session.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, 224, 224]),
  });
  return result[session.outputNames[0]].data as Float32Array;
}

// YOLO11n-seg: выход [1, 4 + 8 классов + 32 маски, N] — берём лучшую уверенность по классу.
async function runSeg({ ort, session }: Model, pixels512: Float32Array): Promise<number[]> {
  const result = await session.run({
    [session.inputNames[0]]: new ort.Tensor("float32", pixels512, [1, 3, 512, 512]),
  });
  const out = result[session.outputNames[0]];
  const data = out.data as Float32Array;
  const anchors = out.dims[2];
  return YOLO_CLASSES.map((_, c) => {
    let best = 0;
    const row = (4 + c) * anchors;
    for (let a = 0; a < anchors; a++) best = Math.max(best, data[row + a]);
    return best;
  });
}

// Уверенности всех моделей, кроме детекторов (их считает detector.ts), для одного фото.
export async function classifyPhoto(
  photo: Uint8Array,
  rgb512: Uint8Array,
  pixels512: Float32Array
): Promise<Record<string, number[]> | null> {
  const s = await spec();
  const [forest, boost, segm] = await Promise.all([rf(), xgb(), seg()]);
  const loaded = await Promise.all(Object.values(nets).map((n) => n()));
  if (!s || !forest || !boost || !segm || loaded.some((m) => !m)) return null;

  const x = classicFeatures(rgb512);
  const out: Record<string, number[]> = {};
  out["LogReg"] = linear(s.linear.LogReg, x).map(sigmoid);
  out["SVM"] = linear(s.linear.SVM, x).map((z, c) => sigmoid(z * s.svm_platt[c][0] + s.svm_platt[c][1]));
  out["Random Forest"] = [...runTrees(forest, x)].map((v) => v / forest.roots.length);
  out["XGBoost"] = [...runTrees(boost, x)].map((v, c) => sigmoid(v + s.xgb_base[c]));

  const t = await tensor224(photo);
  const names = Object.keys(nets);
  for (let i = 0; i < names.length; i++) {
    const y = await runNet(loaded[i]!, t);
    out[names[i]] = names[i].startsWith("ResNet-50")
      ? linear(s.resnet50_head, y).map(sigmoid)
      : [...y];
  }
  out["YOLO11n-seg"] = await runSeg(segm, pixels512);
  return out;
}
