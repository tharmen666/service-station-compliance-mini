/**
 * Nelly's recorded voice = the same voice as the 2-Minute Executive Demo video
 * (Microsoft Neural "en-ZA-LukeNeural", generated with edge-tts).
 *
 * Every line Nelly can say (tour chapters, Q&A answers, training modules) is fixed text,
 * so each line is pre-recorded once to /public/voice/nelly/<id>.mp3, where <id> is a hash
 * of the exact spoken text. If a clip is missing, the narrator falls back to the browser voice.
 *
 * To (re)record clips: run `make-nelly-voice.bat` (Windows) in the project root.
 */

export const NELLY_RECORDED_VOICE = "en-ZA-LukeNeural";
export const NELLY_RECORDED_VOICE_LABEL = "Luke · en-ZA Neural (Demo voice)";
export const NELLY_VOICE_BASE_PATH = "/voice/nelly";

/** FNV-1a 32-bit hash of the spoken text, as 8 hex chars. Stable across Node and browsers. */
export function nellyClipId(spokenText: string): string {
  const text = spokenText.replace(/\s+/g, " ").trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export function nellyClipUrl(spokenText: string): string {
  return `${NELLY_VOICE_BASE_PATH}/${nellyClipId(spokenText)}.mp3`;
}
