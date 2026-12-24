import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { once, readModelFile } from "@/lib/models";

// Vosk small-ru (Zipformer2 от alphacep) через sherpa-onnx. Запись распознаётся на сервере
// и нигде не сохраняется. «Наш словарь» — слова про доступность (models/vosk/hotwords.txt):
// при поиске гипотез (modified beam search) эти слова получают бонус, и модель реже путает
// «пандус», «тактильная плитка», «кнопка вызова» с похожими словами.
const DIR = "vosk";
const FILES = ["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx", "tokens.txt", "unigram_500.vocab"];
const MAX_PIECE = 15 * 16000; // модель не принимает записи длиннее ~20 с — режем на куски

type Recognizer = {
  createStream(): { acceptWaveform(sr: number, s: Float32Array): void; free?: () => void };
  decode(s: unknown): void;
  getResult(s: unknown): { text: string };
};

const recognizer = once(async (): Promise<Recognizer | null> => {
  const tmp = join("/tmp", "invisioo-vosk");
  await mkdir(tmp, { recursive: true });
  for (const f of FILES) {
    const bytes = await readModelFile(`${DIR}/${f}`); // большие файлы собираются из кусков
    if (!bytes) return null;
    await writeFile(join(tmp, f), bytes);
  }
  const hot = (await readModelFile(`${DIR}/hotwords.txt`))?.toString("utf8") ?? "";
  const mod = await import("sherpa-onnx");
  const sherpa = (mod as { default?: typeof mod }).default ?? mod;
  return sherpa.createOfflineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      transducer: {
        encoder: join(tmp, "encoder.int8.onnx"),
        decoder: join(tmp, "decoder.int8.onnx"),
        joiner: join(tmp, "joiner.int8.onnx"),
      },
      tokens: join(tmp, "tokens.txt"),
      numThreads: 1,
      provider: "cpu",
      debug: 0,
      modelingUnit: "bpe",
      bpeVocab: join(tmp, "unigram_500.vocab"),
    },
    decodingMethod: "modified_beam_search",
    maxActivePaths: 4,
    hotwordsBuf: hot,
    hotwordsBufSize: Buffer.byteLength(hot),
    hotwordsScore: 2,
  });
});

// Режем по самому тихому месту в последних 3 секундах куска.
function pieces(audio: Float32Array): Float32Array[] {
  const out: Float32Array[] = [];
  let start = 0;
  while (audio.length - start > MAX_PIECE) {
    let cut = start + MAX_PIECE, quiet = Infinity;
    for (let p = start + MAX_PIECE - 3 * 16000; p < start + MAX_PIECE; p += 160) {
      let e = 0;
      for (let i = p; i < p + 320; i++) e += audio[i] * audio[i];
      if (e < quiet) [quiet, cut] = [e, p + 160];
    }
    out.push(audio.subarray(start, cut));
    start = cut;
  }
  out.push(audio.subarray(start));
  return out;
}

export async function voskRecognize(audio: Float32Array): Promise<string | null> {
  const r = await recognizer();
  if (!r) return null;
  const text: string[] = [];
  for (const piece of pieces(audio)) {
    const s = r.createStream();
    s.acceptWaveform(16000, piece);
    r.decode(s);
    text.push(r.getResult(s).text.trim());
    s.free?.();
  }
  return text.filter(Boolean).join(" ");
}

