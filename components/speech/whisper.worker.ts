import { pipeline, env } from "@huggingface/transformers";

// Наша дообученная Whisper base лежит на самом сайте, в /whisper/.
// Декодер больше 25 МБ (лимит GitHub), поэтому он разрезан на части и склеивается здесь.
const MODEL = "invisioo-whisper-base";
const DECODER = "decoder_model_merged_quantized.onnx";
const DECODER_PARTS = 3;

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = `${self.location.origin}/whisper/`;
env.useBrowserCache = false;
env.useCustomCache = true;

const store = caches.open("invisioo-whisper-v1");
env.customCache = {
  async match(key: string | Request) {
    const name = typeof key === "string" ? key : key.url;
    const c = await store;
    const hit = await c.match(name);
    if (hit) return hit;
    if (!name.endsWith(DECODER)) return undefined;
    const parts: Blob[] = [];
    for (let i = 0; i < DECODER_PARTS; i++) {
      const r = await fetch(`${name}.part${i}`);
      if (!r.ok) throw new Error(`decoder part ${i}: ${r.status}`);
      parts.push(await r.blob());
      self.postMessage({ type: "progress", file: DECODER, loaded: i + 1, total: DECODER_PARTS });
    }
    const res = new Response(new Blob(parts), { headers: { "content-type": "application/octet-stream" } });
    await c.put(name, res.clone());
    return res;
  },
  async put(key: string | Request, res: Response) {
    const name = typeof key === "string" ? key : key.url;
    await (await store).put(name, res);
  },
} as any;

let asr: Promise<any> | null = null;

function load() {
  if (!asr) {
    asr = pipeline("automatic-speech-recognition", MODEL, {
      dtype: { encoder_model: "q8", decoder_model_merged: "q8" },
      device: "wasm",
      progress_callback: (p: any) => {
        if (p.status === "progress" && p.total) {
          self.postMessage({ type: "progress", file: p.file, loaded: p.loaded, total: p.total });
        }
      },
    });
  }
  return asr;
}

self.onmessage = async (e: MessageEvent) => {
  const { id, audio, language } = e.data;
  try {
    const model = await load();
    self.postMessage({ type: "ready" });
    if (!audio) return;
    const out = await model(audio, {
      language: language || "russian",
      task: "transcribe",
      chunk_length_s: 30,
      stride_length_s: 5,
      no_repeat_ngram_size: 3,
    });
    const text = String(out.text || "").trim();
    self.postMessage({ type: "result", id, text: text.charAt(0).toUpperCase() + text.slice(1) });
  } catch (err: any) {
    self.postMessage({ type: "error", id, message: String(err?.message || err) });
  }
};
