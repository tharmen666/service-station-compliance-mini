/**
 * Country-Authentic Accent & Language Voice Engine (Cloned & Upgraded from voiceBriefing.ts)
 * Prioritizes Edge/Windows Online (Natural) & Neural voices (Leah, Luke, Ayanda, Asilia,
 * Chilemba, Wanjiku, Abeo, Sonia, Libby, Aria, Jenny), strictly avoids robotic desktop SAPI
 * voices (David, Zira, Mark) and generic UK robots, and speaks in calm breath-paced
 * sentences (default 0.88x rate, pitch 1.0, 260ms pause between sentences).
 */

import type { Lang } from "../types";
import type { GovernanceCountryCode } from "./standards-authority";

export const DEFAULT_EXECUTIVE_RATE = 0.88;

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
  elevenLabsVoiceId: string;
}

export const COUNTRY_ACCENT_PROFILES: Record<GovernanceCountryCode, CountryAccentProfile> = {
  ZA: {
    countryCode: "ZA",
    flag: "🇿🇦",
    countryName: "South Africa",
    defaultEnglishLocale: "en-ZA",
    badgeText: "🇿🇦 South Africa (en-ZA)",
    supportedLangs: [
      { lang: "en-ZA", locale: "en-ZA", label: "English (SA)" },
      { lang: "zu", locale: "zu-ZA", label: "isiZulu (zu-ZA)" },
      { lang: "st", locale: "st-ZA", label: "Sesotho (st-ZA)" },
      { lang: "af", locale: "af-ZA", label: "Afrikaans (af-ZA)" },
    ],
    elevenLabsVoiceId: "za-forecourt-sentinel-v1",
  },
  KE: {
    countryCode: "KE",
    flag: "🇰🇪",
    countryName: "Kenya",
    defaultEnglishLocale: "en-KE",
    badgeText: "🇰🇪 Kenya (en-KE / sw-KE)",
    supportedLangs: [
      { lang: "en-KE", locale: "en-KE", label: "English (Kenya)" },
      { lang: "sw", locale: "sw-KE", label: "Kiswahili (sw-KE)" },
    ],
    elevenLabsVoiceId: "ke-forecourt-sentinel-v1",
  },
  TZ: {
    countryCode: "TZ",
    flag: "🇹🇿",
    countryName: "Tanzania",
    defaultEnglishLocale: "en-TZ",
    badgeText: "🇹🇿 Tanzania (en-TZ / sw-TZ)",
    supportedLangs: [
      { lang: "en-KE", locale: "en-TZ", label: "English (Tanzania)" },
      { lang: "sw", locale: "sw-TZ", label: "Kiswahili (sw-TZ)" },
    ],
    elevenLabsVoiceId: "tz-forecourt-sentinel-v1",
  },
  UG: {
    countryCode: "UG",
    flag: "🇺🇬",
    countryName: "Uganda",
    defaultEnglishLocale: "en-UG",
    badgeText: "🇺🇬 Uganda (en-UG / sw-UG)",
    supportedLangs: [
      { lang: "en-KE", locale: "en-UG", label: "English (Uganda)" },
      { lang: "sw", locale: "sw-UG", label: "Kiswahili (sw-UG)" },
    ],
    elevenLabsVoiceId: "ug-forecourt-sentinel-v1",
  },
  GH: {
    countryCode: "GH",
    flag: "🇬🇭",
    countryName: "Ghana",
    defaultEnglishLocale: "en-GH",
    badgeText: "🇬🇭 Ghana (en-GH)",
    supportedLangs: [{ lang: "en-GH", locale: "en-GH", label: "English (Ghana)" }],
    elevenLabsVoiceId: "gh-forecourt-sentinel-v1",
  },
};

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

export function isRoboticDesktopVoice(v: SpeechSynthesisVoice): boolean {
  const name = v.name.toLowerCase();
  if (/natural|online|neural/.test(name)) return false;
  return /\bmicrosoft\s+(david|zira|mark|george|hazel|susan|richard|linda|james)\b|espeak/i.test(
    name
  );
}

function isNaturalOnlineVoice(v: SpeechSynthesisVoice): boolean {
  const name = v.name.toLowerCase();
  return (
    /natural|online|neural/.test(name) ||
    /\b(leah|luke|ayanda|asilia|chilemba|wanjiku|rafiki|rehema|thando|adri|abeo|sonia|libby|aria|jenny|ava|emma)\b/.test(
      name
    )
  );
}

function isUkRobotVoice(v: SpeechSynthesisVoice): boolean {
  const tag = v.lang.toLowerCase();
  const name = v.name.toLowerCase();
  if (name.includes("google uk english")) return true;
  if (tag === "en-gb" && !isNaturalOnlineVoice(v)) return true;
  return false;
}

function scoreVoiceQuality(v: SpeechSynthesisVoice): number {
  const name = v.name.toLowerCase();
  let score = 0;
  if (isNaturalOnlineVoice(v)) score += 100;
  if (/online \(natural\)|neural/.test(name)) score += 40;
  if (/\b(ayanda|leah|wanjiku|asilia|abeo|rehema|thando|adri|sonia|libby|aria|jenny|ava|emma)\b/.test(name)) {
    score += 20;
  }
  if (/google/i.test(name) && !isUkRobotVoice(v)) score += 15;
  if (isUkRobotVoice(v)) score -= 60;
  if (isRoboticDesktopVoice(v)) score -= 120;
  return score;
}

function pickBestInPool(pool: SpeechSynthesisVoice[]): SpeechSynthesisVoice {
  return [...pool].sort((a, b) => scoreVoiceQuality(b) - scoreVoiceQuality(a))[0];
}

export interface VoiceMatchResult {
  voice: SpeechSynthesisVoice | null;
  resolvedLocale: string;
  voiceName: string;
  matchQuality: "EXACT" | "AFRICAN_REGIONAL" | "NEUTRAL_FALLBACK";
}

export function selectCountryAuthenticVoice(
  targetLocale: string,
  voices: SpeechSynthesisVoice[],
  countryCode: GovernanceCountryCode = "ZA"
): VoiceMatchResult {
  if (!voices.length) {
    return {
      voice: null,
      resolvedLocale: targetLocale,
      voiceName: `${targetLocale} (Browser Synthesis Pending)`,
      matchQuality: "NEUTRAL_FALLBACK",
    };
  }

  const targetLower = targetLocale.toLowerCase();
  const nonRobotPool = voices.filter((v) => !isRoboticDesktopVoice(v) && !isUkRobotVoice(v));
  const preferredPool = nonRobotPool.length > 0 ? nonRobotPool : voices;

  // 1. Exact regional locale match (preferring Natural/Online voices)
  const exactPool = preferredPool.filter((v) => v.lang.toLowerCase() === targetLower);
  if (exactPool.length > 0) {
    const v = pickBestInPool(exactPool);
    return {
      voice: v,
      resolvedLocale: v.lang,
      voiceName: `${v.name} (${v.lang})`,
      matchQuality: "EXACT",
    };
  }

  // 2. African regional chain (e.g. en-KE -> en-TZ / en-ZA / sw-KE / en-NG)
  const regionalOrder = [
    targetLocale,
    ...AFRICAN_FALLBACK_CHAIN[countryCode].filter((x) => x.toLowerCase() !== targetLower),
  ];

  for (const candidate of regionalOrder) {
    const cLower = candidate.toLowerCase();
    const exactRegional = preferredPool.filter((v) => v.lang.toLowerCase() === cLower);
    if (exactRegional.length > 0) {
      const v = pickBestInPool(exactRegional);
      return {
        voice: v,
        resolvedLocale: v.lang,
        voiceName: `${v.name} (${v.lang})`,
        matchQuality: "AFRICAN_REGIONAL",
      };
    }

    const prefix = cLower.split("-")[0];
    if (prefix !== "en") {
      const prefixRegional = preferredPool.filter((v) => v.lang.toLowerCase().startsWith(prefix));
      if (prefixRegional.length > 0) {
        const v = pickBestInPool(prefixRegional);
        return {
          voice: v,
          resolvedLocale: v.lang,
          voiceName: `${v.name} (${v.lang})`,
          matchQuality: "AFRICAN_REGIONAL",
        };
      }
    }
  }

  // 3. Natural / Online / warm English voices (never robotic David/Zira/Mark or Google UK English when alternatives exist)
  const naturalEnglish = preferredPool.filter(
    (v) => v.lang.toLowerCase().startsWith("en") && isNaturalOnlineVoice(v)
  );
  if (naturalEnglish.length > 0) {
    const v = pickBestInPool(naturalEnglish);
    return {
      voice: v,
      resolvedLocale: v.lang,
      voiceName: `${v.name} (${v.lang})`,
      matchQuality: "NEUTRAL_FALLBACK",
    };
  }

  // 4. Clean non-robot neutral English fallback
  const neutralEnglish = preferredPool.filter((v) => v.lang.toLowerCase().startsWith("en"));
  if (neutralEnglish.length > 0) {
    const v = pickBestInPool(neutralEnglish);
    return {
      voice: v,
      resolvedLocale: v.lang,
      voiceName: `${v.name} (${v.lang})`,
      matchQuality: "NEUTRAL_FALLBACK",
    };
  }

  const bestRemaining = pickBestInPool(voices);
  return {
    voice: bestRemaining,
    resolvedLocale: bestRemaining.lang,
    voiceName: `${bestRemaining.name} (${bestRemaining.lang})`,
    matchQuality: "NEUTRAL_FALLBACK",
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
let narrationSessionId = 0;
let pendingPauseTimer: number | null = null;
let isManuallyPaused = false;

export function stopNarration(): void {
  narrationSessionId += 1;
  isManuallyPaused = false;
  if (pendingPauseTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(pendingPauseTimer);
    pendingPauseTimer = null;
  }
  if (activeAudioEl) {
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
  const voices = await loadSpeechVoices();
  const match = selectCountryAuthenticVoice(targetLocale, voices, params.countryCode);

  stopNarration();
  const sessionId = narrationSessionId;

  if (params.muted) {
    params.onStart?.(match);
    params.onEnd?.();
    return match;
  }

  const spokenText = normalizeForNaturalSpeech(params.text);

  // Optional ElevenLabs /api/tts hook when explicitly enabled
  if (process.env.NEXT_PUBLIC_ELEVENLABS_ENABLED === "true") {
    try {
      const profile = COUNTRY_ACCENT_PROFILES[params.countryCode];
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text: spokenText,
          countryCode: params.countryCode,
          locale: targetLocale,
          voiceId: profile.elevenLabsVoiceId,
        }),
      });
      if (res.ok && sessionId === narrationSessionId) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        activeAudioEl = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          activeAudioEl = null;
          params.onEnd?.();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          activeAudioEl = null;
          params.onError?.();
        };
        params.onStart?.({ ...match, voiceName: `ElevenLabs ${targetLocale}` });
        await audio.play();
        return match;
      }
    } catch {
      // Fall through seamlessly to paced browser speechSynthesis
    }
  }

  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    params.onStart?.(match);
    params.onEnd?.();
    return match;
  }

  const sentences = splitIntoBreathSentences(spokenText);
  const effectiveRate = params.rate ?? DEFAULT_EXECUTIVE_RATE;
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
    utterance.pitch = 1.0;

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
