import "server-only";
import { FEATURE_IDS, type Answers, type FeatureId } from "@/lib/features";
import { once, readModelFile } from "@/lib/models";

// Классический ML для текста отзыва: TF-IDF (символы 2–5 и слова 1–3) + логистическая регрессия
// на каждый элемент: «не сказано» / «есть» / «нет». Обучена в ноутбуке ML2, файлы:
// models/invisioo-tfidf.json (словари и idf) и models/invisioo-tfidf-logreg.bin (веса).
export const TEXT_CLASSIC_NAME = "TF-IDF + LogReg";

type Vocab = {
  chars: Record<string, number>;
  words: Record<string, number>;
  idf_chars: number[];
  idf_words: number[];
  items: FeatureId[];
};

const model = once(async () => {
  const [v, w] = await Promise.all([
    readModelFile("invisioo-tfidf.json"),
    readModelFile("invisioo-tfidf-logreg.bin"),
  ]);
  if (!v || !w) return null;
  const vocab: Vocab = JSON.parse(v.toString("utf8"));
  const weights = new Float32Array(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength));
  return { vocab, weights };
});

// Как TfidfVectorizer(analyzer="char_wb"): каждое слово с пробелами по краям режется на куски.
function charGrams(text: string): string[] {
  const out: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = [...` ${word} `];
    for (let n = 2; n <= 5; n++) {
      if (w.length <= n) {
        out.push(w.join("")); // короткое слово считается один раз
        break;
      }
      for (let i = 0; i + n <= w.length; i++) out.push(w.slice(i, i + n).join(""));
    }
  }
  return out;
}

// Как TfidfVectorizer по словам: слова от 2 букв, сочетания из 1–3 слов.
function wordGrams(text: string): string[] {
  const tokens = text.match(/[\p{L}\p{N}_]{2,}/gu) ?? [];
  const out: string[] = [];
  for (let n = 1; n <= 3; n++)
    for (let i = 0; i + n <= tokens.length; i++) out.push(tokens.slice(i, i + n).join(" "));
  return out;
}

function tfidf(grams: string[], vocab: Record<string, number>, idf: number[], offset: number) {
  const tf = new Map<number, number>();
  for (const g of grams) {
    const i = vocab[g];
    if (i !== undefined) tf.set(i, (tf.get(i) ?? 0) + 1);
  }
  const vec = [...tf].map(([i, n]) => [i, (1 + Math.log(n)) * idf[i]] as const);
  const norm = Math.sqrt(vec.reduce((s, [, v]) => s + v * v, 0)) || 1;
  return vec.map(([i, v]) => [i + offset, v / norm] as const);
}

export async function readTextClassic(review: string): Promise<Answers | null> {
  const m = await model();
  if (!m) return null;
  const text = review.toLowerCase().replace(/ё/g, "е");
  const nChars = m.vocab.idf_chars.length;
  const size = nChars + m.vocab.idf_words.length;
  const x = [
    ...tfidf(charGrams(text), m.vocab.chars, m.vocab.idf_chars, 0),
    ...tfidf(wordGrams(text), m.vocab.words, m.vocab.idf_words, nChars),
  ];
  const out: Answers = {};
  m.vocab.items.forEach((id, item) => {
    const z = [0, 1, 2].map((k) => {
      const row = (item * 3 + k) * (size + 1);
      let s = m.weights[row + size];
      for (const [i, v] of x) s += m.weights[row + i] * v;
      return s;
    });
    const best = z.indexOf(Math.max(...z));
    if (best === 1) out[id] = "yes";
    else if (best === 2) out[id] = "no";
  });
  return Object.fromEntries(FEATURE_IDS.filter((f) => out[f]).map((f) => [f, out[f]]));
}
