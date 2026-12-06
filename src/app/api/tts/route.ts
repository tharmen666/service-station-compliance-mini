import { NextResponse } from "next/server";
import { EdgeTTS } from "@andresaya/edge-tts";
import {
  ALLOWED_MALE_NEURAL_VOICES,
  DEFAULT_NEURAL_MALE_VOICE,
  formatEdgeRate,
  sanitizeRequestedMaleVoice,
} from "@/lib/tts/neural-voices";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_TEXT_LENGTH = 2500;

export async function GET() {
  return NextResponse.json({
    ok: true,
    engine: "edge-neural-tts",
    maleOnly: true,
    defaultVoice: DEFAULT_NEURAL_MALE_VOICE,
    voices: Array.from(ALLOWED_MALE_NEURAL_VOICES),
  });
}

export async function POST(req: Request) {
  let body: {
    text?: unknown;
    countryCode?: unknown;
    lang?: unknown;
    rate?: unknown;
    voiceId?: unknown;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const rawText = typeof body?.text === "string" ? body.text.trim() : "";
  if (!rawText) {
    return NextResponse.json({ ok: false, error: "Missing text" }, { status: 400 });
  }

  const text = rawText.slice(0, MAX_TEXT_LENGTH);
  const countryCode = typeof body?.countryCode === "string" ? body.countryCode : undefined;
  const lang = typeof body?.lang === "string" ? body.lang : undefined;
  const voiceId = typeof body?.voiceId === "string" ? body.voiceId : undefined;
  const rateNum = typeof body?.rate === "number" ? body.rate : undefined;

  const resolved = sanitizeRequestedMaleVoice(voiceId, countryCode, lang);
  const edgeRate = formatEdgeRate(rateNum);

  try {
    const tts = new EdgeTTS();
    const result = await tts.generate(text, resolved.voiceId, {
      rate: edgeRate,
      pitch: "+0Hz",
      outputFormat: "audio-24khz-48kbitrate-mono-mp3",
      timeout: 20000,
    });

    const audioBytes = new Uint8Array(result.audio);
    return new NextResponse(audioBytes, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=86400",
        "X-Nelly-Voice": resolved.voiceId,
        "X-Nelly-Locale": resolved.locale,
        "X-Nelly-Accent": resolved.accentRegion,
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "TTS synthesis unavailable" },
      { status: 502 }
    );
  }
}

