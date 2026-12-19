import { pipeline, env } from "@huggingface/transformers";

env.allowLocalModels = false;

const MODEL = "onnx-community/whisper-base";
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
    });
    self.postMessage({ type: "result", id, text: String(out.text || "").trim() });
  } catch (err: any) {
    self.postMessage({ type: "error", id, message: String(err?.message || err) });
  }
};
