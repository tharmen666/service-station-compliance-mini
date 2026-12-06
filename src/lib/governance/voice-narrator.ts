/**
 * Country-Authentic Accent & Language Voice Engine (Cloned & Upgraded from voiceBriefing.ts)
 * Prioritizes Edge/Windows Online (Natural) & Neural voices (Leah, Luke, Ayanda, Asilia,
 * Chilemba, Wanjiku, Abeo, Sonia, Libby, Aria, Jenny), strictly avoids robotic desktop SAPI
 * voices (David, Zira, Mark) and generic UK robots, and speaks in calm breath-paced
 * sentences (default 0.88x rate, pitch 1.0, 260ms pause between sentences).
 */

import type { Lang } from "../types";
import { NELLY_MALE_PITCH, selectNellyMaleVoice } from "../voiceBriefing";
import { resolveMaleNeuralVoice } from "../tts/neural-voices";
import type { GovernanceCountryCode } from "./standards-authority";

// 1.0x = exactly as recorded (same pace as the Demo video voiceover)
export const DEFAULT_EXECUTIVE_RATE = 1.0;

export const EXECUTIVE_SPEED_PRESETS = [
  { value: 0.8, label: "0.80x Calm" },
  { value: 0.88, label: "0.88x Natural" },
  { value: 1.0, label: "1.0x Normal" },
] as const;

export interface CountryAccentProfile {
  countryCode: GovernanceCountryCode;
  flag: string;
  countryName: string;
  defaultEnglishLocale: string;
  badgeText: string;
  supportedLangs: { lang: Lang; locale: string; label: string }[];
  neuralVoiceId: string;
  elevenLabsVoiceId: string;
}

export const COUNTRY_ACCENT_PROFILES: Record<GovernanceCountryCode, CountryAccentProfile> = {
  ZA: {
    countryCode: "ZA",
    flag: "🇿🇦",
    countryName: "South Africa",
    defaultEnglishLocale: "en-ZA",
    badgeText: "🇿🇦 South Africa · en-ZA-LukeNeural (Male)",
    supportedLangs: [
      { lang: "en-ZA", locale: "en-ZA", label: "English (SA)" },
      { lang: "zu", locale: "zu-ZA", label: "isiZulu (zu-ZA)" },
      { lang: "st", locale: "st-ZA", label: "Sesotho (st-ZA)" },
      { lang: "af", locale: "af-ZA", label: "Afrikaans (af-ZA)" },
    ],
    neuralVoiceId: "en-ZA-LukeNeural",
    elevenLabsVoiceId: "za-forecourt-sentinel-v1",
  },
  KE: {
    countryCode: "KE",
    flag: "🇰🇪",
    countryName: "Kenya",
    defaultEnglishLocale: "en-KE",
    badgeText: "🇰🇪 Kenya · en-KE-ChilembaNeural / sw-KE-RafikiNeural (Male)",
    supportedLangs: [
      { lang: "en-KE", locale: "en-KE", label: "English (Kenya)" },
      { lang: "sw", locale: "sw-KE", label: "Kiswahili (sw-KE)" },
    ],
    neuralVoiceId: "en-KE-ChilembaNeural",
    elevenLabsVoiceId: "ke-forecourt-sentinel-v1",
  },
  TZ: {
    countryCode: "TZ",
    flag: "🇹🇿",
    countryName: "Tanzania",
    defaultEnglishLocale: "en-TZ",
    badgeText: "🇹🇿 Tanzania · en-TZ-ElimuNeural / sw-TZ-DaudiNeural (Male)",
    supportedLangs: [
      { lang: "en-KE", locale: "en-TZ", label: "English (Tanzania)" },
      { lang: "sw", locale: "sw-TZ", label: "Kiswahili (sw-TZ)" },
    ],
    neuralVoiceId: "en-TZ-ElimuNeural",
    elevenLabsVoiceId: "tz-forecourt-sentinel-v1",
  },
  UG: {
    countryCode: "UG",
    flag: "🇺🇬",
    countryName: "Uganda",
    defaultEnglishLocale: "en-UG",
    badgeText: "🇺🇬 Uganda · en-KE-ChilembaNeural / sw-KE-RafikiNeural (Male)",
    supportedLangs: [
      { lang: "en-KE", locale: "en-UG", label: "English (Uganda)" },
      { lang: "sw", locale: "sw-UG", label: "Kiswahili (sw-UG)" },
    ],
    neuralVoiceId: "en-KE-ChilembaNeural",
    elevenLabsVoiceId: "ug-forecourt-sentinel-v1",
  },
  GH: {
    countryCode: "GH",
    flag: "🇬🇭",
    countryName: "Ghana",
    defaultEnglishLocale: "en-GH",
    badgeText: "🇬🇭 Ghana · en-NG-AbeoNeural (Male)",
    supportedLangs: [{ lang: "en-GH", locale: "en-GH", label: "English (Ghana)" }],
    neuralVoiceId: "en-NG-AbeoNeural",
    elevenLabsVoiceId: "gh-forecourt-sentinel-v1",
  },
};

export function getNeuralVoiceDisplay(
  countryCode: GovernanceCountryCode,
  lang?: Lang
): string {
  return resolveMaleNeuralVoice(countryCode, lang).displayLabel;
}

const AFRICAN_FALLBACK_CHAIN: Record<GovernanceCountryCode, string[]> = {
  ZA: ["en-ZA", "zu-ZA", "st-ZA", "af-ZA", "en-KE", "en-NG", "en-TZ", "en-UG", "en-GH"],
  KE: ["en-KE", "sw-KE", "en-TZ", "en-UG", "en-ZA", "en-NG", "en-GH"],
  TZ: ["en-TZ", "sw-TZ", "sw-KE", "en-KE", "en-UG", "en-ZA", "en-NG"],
  UG: ["en-UG", "sw-UG", "en-KE", "sw-KE", "en-TZ", "en-ZA", "en-NG"],
  GH: ["en-GH", "en-NG", "en-KE", "en-ZA", "en-TZ"],
};

export function resolveCountryAccentLocale(
  countryCode: GovernanceCountryCode,
  lang?: Lang
): string {
  if (lang === "zu") return "zu-ZA";
  if (lang === "st") return "st-ZA";
  if (lang === "af") return "af-ZA";
  if (lang === "sw") {
    if (countryCode === "TZ") return "sw-TZ";
    if (countryCode === "UG") return "sw-UG";
    return "sw-KE";
  }
  return COUNTRY_ACCENT_PROFILES[countryCode].defaultEnglishLocale;
}

export interface VoiceMatchResult {
  voice: SpeechSynthesisVoice | null;
  resolvedLocale: string;
  voiceName: string;
  matchQuality: "EXACT" | "AFRICAN_REGIONAL" | "NEUTRAL_FALLBACK";
}

function inferLangFromLocale(targetLocale: string, countryCode: GovernanceCountryCode): Lang {
  const lower = targetLocale.toLowerCase();
  if (lower.startsWith("zu")) return "zu";
  if (lower.startsWith("st")) return "st";
  if (lower.startsWith("af")) return "af";
  if (lower.startsWith("sw")) return "sw";
  if (countryCode === "ZA") return "en-ZA";
  if (countryCode === "GH") return "en-GH";
  return "en-KE";
}

export function selectCountryAuthenticVoice(
  targetLocale: string,
  voices: SpeechSynthesisVoice[],
  countryCode: GovernanceCountryCode = "ZA"
): VoiceMatchResult {
  const lang = inferLangFromLocale(targetLocale, countryCode);
  const selected = selectNellyMaleVoice(countryCode, lang, voices);
  return {
    voice: selected.voice,
    resolvedLocale: selected.resolvedLocale,
    voiceName: selected.matchedLabel,
    matchQuality: selected.matchQuality,
  };
}

/**
 * Normalizes technical tokens so Web Speech reads abbreviations and statutory numbers
 * smoothly without rushing or stumbling.
 */
export function normalizeForNaturalSpeech(rawText: string): string {
  return rawText
    .replaceAll("ISO/IEC 42001:2023", "I-S-O 42001")
    .replaceAll("ISO/IEC 42001", "I-S-O 42001")
    .replaceAll("ISO 45001:2018", "I-S-O 45001")
    .replaceAll("ISO 45001:2027", "I-S-O 45001 2027")
    .replaceAll("ISO 45001", "I-S-O 45001")
    .replace(/\bCl\.\s*(\d+(?:\.\d+)*)/gi, "Clause $1")
    .replace(/\bSec(?:tion)?\.?\s*16\.2\b/gi, "Section 16 point 2")
    .replace(/\bSec(?:tion)?\.?\s*16\.1\b/gi, "Section 16 point 1")
    .replace(/\bSec\.\s*(\d+)/gi, "Section $1")
    .replaceAll("SANS 10087-1:2026", "SANS 10087 part 1")
    .replaceAll("SANS 10089-3", "SANS 10089 part 3")
    .replaceAll("SANS 10089-1", "SANS 10089 part 1")
    .replaceAll("Reg R638", "Regulation R 6 3 8")
    .replaceAll("FAIL_CLOSED", "fail-closed")
    .replaceAll("BLOCKED_PRE_EXECUTION", "blocked before execution")
    .replaceAll("SWA_ACTIVE_LOCK", "Stop-Work active lock")
    .replaceAll("AI_ADVISORY_ONLY", "AI advisory only")
    .replaceAll("IRREVERSIBLE_PHYSICAL_HAZARD", "irreversible physical hazard")
    .replaceAll("REVERSIBLE_ADMINISTRATIVE", "reversible administrative hold")
    .replaceAll("canExecuteStatutorySignoff", "statutory sign-off permission")
    .replaceAll("G.E.A.R.", "GEAR")
    .replace(/\s+/g, " ")
    .trim();
}

export function splitIntoBreathSentences(text: string): string[] {
  const normalized = normalizeForNaturalSpeech(text);
  const parts = normalized
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [normalized];
}

export async function loadSpeechVoices(timeoutMs = 1000): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  const synth = window.speechSynthesis;
  const existing = synth.getVoices();
  if (existing.length > 0) return existing;

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener?.("voiceschanged", onChange);
      resolve(synth.getVoices());
    };
    const onChange = () => finish();
    synth.addEventListener?.("voiceschanged", onChange);
    window.setTimeout(finish, timeoutMs);
  });
}

let activeAudioEl: HTMLAudioElement | null = null;
let activeAbortController: AbortController | null = null;
let narrationSessionId = 0;
let pendingPauseTimer: number | null = null;
let isManuallyPaused = false;

const MAX_TTS_CACHE_ENTRIES = 40;
const ttsAudioUrlCache = new Map<string, string>();

function getCachedTtsUrl(cacheKey: string): string | null {
  const hit = ttsAudioUrlCache.get(cacheKey);
  if (!hit) return null;
  ttsAudioUrlCache.delete(cacheKey);
  ttsAudioUrlCache.set(cacheKey, hit);
  return hit;
}

function setCachedTtsUrl(cacheKey: string, url: string): void {
  if (ttsAudioUrlCache.has(cacheKey)) {
    ttsAudioUrlCache.delete(cacheKey);
  }
  ttsAudioUrlCache.set(cacheKey, url);
  if (ttsAudioUrlCache.size > MAX_TTS_CACHE_ENTRIES) {
    const oldestKey = ttsAudioUrlCache.keys().next().value;
    if (oldestKey) {
      const oldestUrl = ttsAudioUrlCache.get(oldestKey);
      ttsAudioUrlCache.delete(oldestKey);
      if (oldestUrl && typeof URL !== "undefined") {
        URL.revokeObjectURL(oldestUrl);
      }
    }
  }
}

export function stopNarration(): void {
  narrationSessionId += 1;
  isManuallyPaused = false;
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  if (pendingPauseTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(pendingPauseTimer);
    pendingPauseTimer = null;
  }
  if (activeAudioEl) {
    activeAudioEl.onended = null;
    activeAudioEl.onerror = null;
    activeAudioEl.pause();
    activeAudioEl.currentTime = 0;
    activeAudioEl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export function pauseNarration(): void {
  isManuallyPaused = true;
  if (activeAudioEl && !activeAudioEl.paused) {
    activeAudioEl.pause();
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.pause();
  }
}

export function resumeNarration(): void {
  isManuallyPaused = false;
  if (activeAudioEl && activeAudioEl.paused) {
    void activeAudioEl.play();
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.resume();
  }
}

const INTER_SENTENCE_PAUSE_MS = 260;

export async function speakWithCountryAccent(params: {
  text: string;
  countryCode: GovernanceCountryCode;
  lang?: Lang;
  rate?: number;
  muted?: boolean;
  onStart?: (match: VoiceMatchResult) => void;
  onEnd?: () => void;
  onError?: () => void;
}): Promise<VoiceMatchResult> {
  const targetLocale = resolveCountryAccentLocale(params.countryCode, params.lang);
  const neural = resolveMaleNeuralVoice(params.countryCode, params.lang);
  const effectiveRate = params.rate ?? DEFAULT_EXECUTIVE_RATE;

  stopNarration();
  const sessionId = narrationSessionId;

  const neuralMatch: VoiceMatchResult = {
    voice: null,
    resolvedLocale: neural.locale,
    voiceName: neural.displayLabel,
    matchQuality: "EXACT",
  };

  if (params.muted) {
    params.onStart?.(neuralMatch);
    params.onEnd?.();
    return neuralMatch;
  }

  const spokenText = normalizeForNaturalSpeech(params.text);
  if (!spokenText) {
    params.onEnd?.();
    return neuralMatch;
  }

  // Primary engine: Live Edge Neural TTS (/api/tts) with male-only country/language voices (LukeNeural default)
  if (typeof window !== "undefined" && typeof Audio !== "undefined") {
    const cacheKey = `${neural.voiceId}|${effectiveRate.toFixed(2)}|${spokenText}`;
    try {
      let audioUrl = getCachedTtsUrl(cacheKey);
      if (!audioUrl) {
        const controller = new AbortController();
        activeAbortController = controller;
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            text: spokenText,
            countryCode: params.countryCode,
            lang: params.lang,
            rate: effectiveRate,
            voiceId: neural.voiceId,
          }),
        });
        if (activeAbortController === controller) {
          activeAbortController = null;
        }
        if (sessionId !== narrationSessionId) {
          return neuralMatch;
        }
        if (res.ok) {
          const buf = await res.arrayBuffer();
          if (sessionId !== narrationSessionId) {
            return neuralMatch;
          }
          if (buf.byteLength > 256) {
            const blob = new Blob([buf], { type: "audio/mpeg" });
            audioUrl = URL.createObjectURL(blob);
            setCachedTtsUrl(cacheKey, audioUrl);
          }
        }
      }

      if (audioUrl && sessionId === narrationSessionId) {
        const audio = new Audio(audioUrl);
        activeAudioEl = audio;
        const played = await new Promise<boolean>((resolve) => {
          let settled = false;
          let hasStarted = false;
          const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            resolve(ok);
          };
          audio.onended = () => {
            if (activeAudioEl === audio) {
              activeAudioEl = null;
            }
            if (sessionId === narrationSessionId) {
              params.onEnd?.();
            }
          };
          audio.onerror = () => {
            if (activeAudioEl === audio) {
              activeAudioEl = null;
            }
            if (!hasStarted) {
              finish(false);
            } else if (sessionId === narrationSessionId) {
              params.onError?.();
            }
          };
          audio
            .play()
            .then(() => {
              if (sessionId !== narrationSessionId) {
                audio.pause();
                if (activeAudioEl === audio) {
                  activeAudioEl = null;
                }
                finish(false);
                return;
              }
              hasStarted = true;
              params.onStart?.(neuralMatch);
              finish(true);
            })
            .catch(() => {
              if (activeAudioEl === audio) {
                activeAudioEl = null;
              }
              finish(false);
            });
        });

        if (played || sessionId !== narrationSessionId) {
          return neuralMatch;
        }
      }
    } catch {
      if (sessionId !== narrationSessionId) {
        return neuralMatch;
      }
      // Fall through seamlessly to hardened male-only Web Speech synthesis
    }
  }

  const voices = await loadSpeechVoices();
  if (sessionId !== narrationSessionId) {
    return neuralMatch;
  }
  const match = selectCountryAuthenticVoice(targetLocale, voices, params.countryCode);

  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    params.onStart?.(match);
    params.onEnd?.();
    return match;
  }

  const sentences = splitIntoBreathSentences(spokenText);
  let startedReported = false;

  const speakSentenceAt = (index: number) => {
    if (sessionId !== narrationSessionId) return;
    if (index >= sentences.length) {
      params.onEnd?.();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(sentences[index]);
    utterance.lang = match.voice?.lang ?? targetLocale;
    if (match.voice) {
      utterance.voice = match.voice;
    }
    utterance.rate = effectiveRate;
    utterance.pitch = NELLY_MALE_PITCH;

    utterance.onstart = () => {
      if (sessionId !== narrationSessionId) return;
      if (!startedReported) {
        startedReported = true;
        params.onStart?.(match);
      }
    };

    utterance.onend = () => {
      if (sessionId !== narrationSessionId) return;
      if (index + 1 >= sentences.length) {
        params.onEnd?.();
        return;
      }
      pendingPauseTimer = window.setTimeout(() => {
        pendingPauseTimer = null;
        if (sessionId !== narrationSessionId) return;
        if (isManuallyPaused) {
          // Wait cleanly until resumed before speaking next sentence
          const waitForResume = window.setInterval(() => {
            if (sessionId !== narrationSessionId) {
              window.clearInterval(waitForResume);
              return;
            }
            if (!isManuallyPaused) {
              window.clearInterval(waitForResume);
              speakSentenceAt(index + 1);
            }
          }, 120);
          return;
        }
        speakSentenceAt(index + 1);
      }, INTER_SENTENCE_PAUSE_MS);
    };

    utterance.onerror = () => {
      if (sessionId !== narrationSessionId) return;
      params.onError?.();
    };

    window.speechSynthesis.speak(utterance);
  };

  speakSentenceAt(0);
  return match;
}
