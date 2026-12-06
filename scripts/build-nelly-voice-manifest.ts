/**
 * Lists every line Nelly can speak and writes scripts/nelly-voice-manifest.json
 * ({ id, file, text }), used by scripts/generate_nelly_voice.py to record each clip
 * in the Demo voice (en-ZA-LukeNeural).
 *
 * Run: npx tsx scripts/build-nelly-voice-manifest.ts
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  PRESET_EXECUTIVE_QUESTIONS,
  VOICE_TOUR_CHAPTERS,
  answerNellyGovernanceQuestion,
} from "../src/lib/governance/nelly-governance-brain";
import { normalizeForNaturalSpeech } from "../src/lib/governance/voice-narrator";
import { nellyClipId } from "../src/lib/governance/nelly-voice-clips";
import { TRAINING_MODULES } from "../src/lib/governance/training-modules";
import type { GovernanceCountryCode } from "../src/lib/governance/standards-authority";

const COUNTRIES: GovernanceCountryCode[] = ["ZA", "KE", "TZ", "UG", "GH"];
// Any question that matches none of the preset topics gets the general answer.
const GENERAL_QUESTION = "general";

const lines = new Map<string, { id: string; file: string; source: string; text: string }>();
const add = (source: string, raw: string) => {
  const text = normalizeForNaturalSpeech(raw);
  const id = nellyClipId(text);
  if (!lines.has(id)) lines.set(id, { id, file: `public/voice/nelly/${id}.mp3`, source, text });
};

for (const code of COUNTRIES) {
  for (const ch of VOICE_TOUR_CHAPTERS) add(`tour-ch${ch.chapter}-${code}`, ch.buildNarration(code));
  for (const q of PRESET_EXECUTIVE_QUESTIONS) {
    add(`qa-${q.id}-${code}`, answerNellyGovernanceQuestion(q.question, code).spokenScript);
  }
  add(`qa-general-${code}`, answerNellyGovernanceQuestion(GENERAL_QUESTION, code).spokenScript);
}
for (const m of TRAINING_MODULES) add(`training-${m.id}`, `${m.title}. ${m.narrationScript}`);

const out = { voice: "en-ZA-LukeNeural", clips: [...lines.values()] };
writeFileSync(join(__dirname, "nelly-voice-manifest.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`Wrote ${out.clips.length} Nelly voice lines to scripts/nelly-voice-manifest.json`);
