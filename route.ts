import { NextRequest, NextResponse } from "next/server";
import { voskRecognize } from "@/lib/vosk";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_SECONDS = 90;

// Тело запроса — моно 16 кГц, 16-битные отсчёты (как WAV без заголовка).
export async function POST(req: NextRequest) {
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length < 2 || bytes.length > MAX_SECONDS * 16000 * 2)
    return NextResponse.json({ error: "bad_audio" }, { status: 400 });
  const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length >> 1);
  const audio = Float32Array.from(pcm, (v) => v / 32768);
  try {
    const text = await voskRecognize(audio);
    if (text === null) return NextResponse.json({ error: "not_configured" }, { status: 503 });
    return NextResponse.json({ text, model: "Vosk small-ru + словарь INvisioo" });
  } catch (e) {
    console.error("vosk", e);
    return NextResponse.json({ error: "asr_failed" }, { status: 500 });
  }
}
