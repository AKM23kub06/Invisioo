import "server-only";
import { FEATURE_IDS, type Answers } from "@/lib/features";
import { loadModel, once, readModelFile } from "@/lib/models";
import { textRules } from "@/lib/textRules";

// Дообученная rubert-tiny2: models/invisioo-text.onnx и словарь models/invisioo-text-vocab.txt.
// Пока файлов нет, отзыв разбирают простые правила из textRules.ts.
const MAX_TOKENS = 96;
const RULES_VERSION = "rules-1";

const textModel = once(async () => {
  const [model, vocab] = await Promise.all([
    loadModel("invisioo-text.onnx"),
    readModelFile("invisioo-text-vocab.txt"),
  ]);
  if (!model || !vocab) return null;
  const ids = new Map(vocab.toString("utf8").split("\n").map((t, i) => [t, i]));
  return { ...model, ids };
});

export const textVersion = async () => {
  const m = await textModel();
  return m ? `rubert-${m.version}` : RULES_VERSION;
};

export async function readText(review: string): Promise<Answers> {
  const m = await textModel();
  if (!m) return textRules(review);

  const ids = tokenize(review, m.ids);
  const tensor = (v: number[]) =>
    new m.ort.Tensor("int64", BigInt64Array.from(v, BigInt), [1, v.length]);
  const result = await m.session.run({
    input_ids: tensor(ids),
    attention_mask: tensor(ids.map(() => 1)),
  });
  const logits = result[m.session.outputNames[0]].data as Float32Array; // [1, 8, 3]

  const out: Answers = {};
  FEATURE_IDS.forEach((id, i) => {
    const [none, yes, no] = logits.subarray(i * 3, i * 3 + 3);
    if (yes > none && yes >= no) out[id] = "yes";
    else if (no > none) out[id] = "no";
  });
  return out;
}

// Тот же WordPiece, что у BERT: слова и знаки по отдельности, длинные слова — по кускам.
export function tokenize(review: string, vocab: Map<string, number>): number[] {
  const unk = vocab.get("[UNK]")!;
  const words =
    review.toLowerCase().replace(/ё/g, "е").match(/[\p{P}\p{S}]|[^\s\p{P}\p{S}]+/gu) ?? [];

  const ids: number[] = [];
  for (const word of words) {
    const pieces: number[] = [];
    let start = 0;
    while (start < word.length) {
      let end = word.length;
      let id: number | undefined;
      for (; end > start; end--) {
        id = vocab.get((start ? "##" : "") + word.slice(start, end));
        if (id !== undefined) break;
      }
      if (id === undefined) break;
      pieces.push(id);
      start = end;
    }
    ids.push(...(start < word.length ? [unk] : pieces));
  }
  return [vocab.get("[CLS]")!, ...ids.slice(0, MAX_TOKENS - 2), vocab.get("[SEP]")!];
}
