// Признаки для классических моделей (LogReg, SVM, Random Forest, XGBoost) — те же, что в ноутбуке ML2:
// фото 512×512 → 128×128 (суммы блоков 4×4) → HOG 1764 + LBP 40 + цвет HSV 192 = 1996 чисел.
export const FEATURES_SIZE = 1996;

export function classicFeatures(rgb512: Uint8Array): Float64Array {
  const N = 128;
  const R = new Int32Array(N * N), G = new Int32Array(N * N), B = new Int32Array(N * N);
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++) {
      const i = (y * 512 + x) * 3, j = (y >> 2) * N + (x >> 2);
      R[j] += rgb512[i];
      G[j] += rgb512[i + 1];
      B[j] += rgb512[i + 2];
    }
  const gray = new Float64Array(N * N);
  for (let j = 0; j < N * N; j++) gray[j] = 299 * R[j] + 587 * G[j] + 114 * B[j];
  const at = (y: number, x: number) =>
    gray[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];

  const out = new Float64Array(FEATURES_SIZE);

  // HOG: 9 направлений, клетки 16×16, блоки 2×2 с L2-нормой
  const cells = new Float64Array(8 * 8 * 9);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const gx = at(y, x + 1) - at(y, x - 1);
      const gy = at(y + 1, x) - at(y - 1, x);
      const mag = Math.sqrt(gx * gx + gy * gy);
      let ang = (Math.atan2(gy, gx) * 180) / Math.PI;
      if (ang < 0) ang += 180;
      const bin = Math.min(Math.trunc(ang / 20), 8);
      cells[((y >> 4) * 8 + (x >> 4)) * 9 + bin] += mag;
    }
  let k = 0;
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 7; j++) {
      const v: number[] = [];
      for (let di = 0; di < 2; di++)
        for (let dj = 0; dj < 2; dj++)
          for (let b = 0; b < 9; b++) v.push(cells[((i + di) * 8 + j + dj) * 9 + b]);
      const norm = Math.sqrt(v.reduce((s, a) => s + a * a, 0) + 1);
      for (const a of v) out[k++] = a / norm;
    }

  // LBP: 8 соседей, «равномерные» коды (10 значений), гистограмма по 4 четвертям
  const NB = [[-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1]];
  const lbp = new Float64Array(40);
  for (let y = 1; y < N - 1; y++)
    for (let x = 1; x < N - 1; x++) {
      const c = gray[y * N + x];
      const bits = NB.map(([dy, dx]) => (gray[(y + dy) * N + x + dx] >= c ? 1 : 0));
      let u = 0, ones = 0;
      for (let t = 0; t < 8; t++) {
        if (bits[t] !== bits[(t + 7) % 8]) u++;
        ones += bits[t];
      }
      const code = u <= 2 ? ones : 9;
      const q = (y - 1 < 63 ? 0 : 2) + (x - 1 < 63 ? 0 : 1);
      lbp[q * 10 + code] += 1;
    }
  for (let t = 0; t < 40; t++) out[k++] = lbp[t] / (63 * 63);

  // Цвет: гистограмма HSV 12 × 4 × 4 (как в OpenCV)
  const col = new Float64Array(192);
  for (let j = 0; j < N * N; j++) {
    const r = R[j], g = G[j], b = B[j];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d !== 0) {
      h = mx === r ? (60 * (g - b)) / d : mx === g ? 120 + (60 * (b - r)) / d : 240 + (60 * (r - g)) / d;
      if (h < 0) h += 360;
    }
    const s = mx > 0 ? (d * 255) / mx : 0;
    const hb = Math.min(Math.trunc(h / 30), 11);
    const sb = Math.min(Math.trunc(s / 64), 3);
    const vb = Math.min(Math.trunc(mx / 1024), 3);
    col[hb * 16 + sb * 4 + vb] += 1;
  }
  for (let t = 0; t < 192; t++) out[k++] = col[t] / 16384;
  return out;
}
