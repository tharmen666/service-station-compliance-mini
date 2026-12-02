/**
 * Country-Authentic Accent & Language Voice Engine
 * Binds Web Speech synthesis (or optional ElevenLabs /api/tts) strictly to active
 * country preset (ZA, KE, TZ, UG, GH) and language (English, Swahili, isiZulu, Sesotho, Afrikaans).
 * NEVER selects generic UK British (en-GB / Google UK English) when an African or neutral voice is available.
 */

import type { Lang } from "../types";
import type { GovernanceCountryCode } from "./standards-authority";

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
  ZA: ["en-ZA", "zu-ZA", "st-ZA", "af-ZA", "en-KE", "en-NG", "en-Africa", "en"],
  KE: ["en-KE", "sw-KE", "en-TZ", "en-UG", "en-ZA", "en-NG", "en-Africa", "en"],
  TZ: ["en-TZ", "sw-TZ", "sw-KE", "en-KE", "en-UG", "en-ZA", "en-Africa", "en"],
  UG: ["en-UG", "sw-UG", "en-KE", "sw-KE", "en-TZ", "en-ZA", "en-Africa", "en"],
  GH: ["en-GH", "en-NG", "en-KE", "en-ZA", "en-Africa", "en"],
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

function isUkBritishVoice(v: SpeechSynthesisVoice): boolean {
  const tag = v.lang.toLowerCase();
  const name = v.name.toLowerCase();
  return tag === "en-gb" || name.includes("google uk english") || name.includes("british");
}

function pickBestInPool(pool: SpeechSynthesisVoice[]): SpeechSynthesisVoice {
  return (
    pool.find((v) => /natural|online|microsoft|google/i.test(v.name) && !isUkBritishVoice(v)) ??
    pool[0]
  );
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
  const exactPool = voices.filter((v) => v.lang.toLowerCase() === targetLower);
  if (exactPool.length > 0) {
    const v = pickBestInPool(exactPool);
    return {
      voice: v,
      resolvedLocale: v.lang,
      voiceName: `${v.name} (${v.lang})`,
      matchQuality: "EXACT",
    };
  }

  // Regional African English / Bantu family match
  const regionalOrder = [
    targetLocale,
    ...AFRICAN_FALLBACK_CHAIN[countryCode].filter((x) => x.toLowerCase() !== targetLower),
  ];

  for (const candidate of regionalOrder) {
    const cLower = candidate.toLowerCase();
    const exactRegional = voices.filter(
      (v) => v.lang.toLowerCase() === cLower && !isUkBritishVoice(v)
    );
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
      const prefixRegional = voices.filter(
        (v) => v.lang.toLowerCase().startsWith(prefix) && !isUkBritishVoice(v)
      );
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

  // Neutral non-UK English fallback (explicitly avoids Google UK English when alternatives exist)
  const nonUkEnglish = voices.filter(
    (v) => v.lang.toLowerCase().startsWith("en") && !isUkBritishVoice(v)
  );
  if (nonUkEnglish.length > 0) {
    const v = pickBestInPool(nonUkEnglish);
    return {
      voice: v,
      resolvedLocale: v.lang,
      voiceName: `${v.name} (${v.lang})`,
      matchQuality: "NEUTRAL_FALLBACK",
    };
  }

  const lastResort = voices.find((v) => !isUkBritishVoice(v)) ?? voices[0];
  return {
    voice: lastResort,
    resolvedLocale: lastResort.lang,
    voiceName: `${lastResort.name} (${lastResort.lang})`,
    matchQuality: "NEUTRAL_FALLBACK",
  };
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

export function stopNarration(): void {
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
  if (activeAudioEl && !activeAudioEl.paused) {
    activeAudioEl.pause();
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.pause();
  }
}

export function resumeNarration(): void {
  if (activeAudioEl && activeAudioEl.paused) {
    void activeAudioEl.play();
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.resume();
  }
}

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

  if (params.muted) {
    params.onStart?.(match);
    params.onEnd?.();
    return match;
  }

  // Optional ElevenLabs /api/tts hook when explicitly enabled
  if (process.env.NEXT_PUBLIC_ELEVENLABS_ENABLED === "true") {
    try {
      const profile = COUNTRY_ACCENT_PROFILES[params.countryCode];
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text: params.text,
          countryCode: params.countryCode,
          locale: targetLocale,
          voiceId: profile.elevenLabsVoiceId,
        }),
      });
      if (res.ok) {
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
      // Fall through seamlessly to browser speechSynthesis
    }
  }

  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    params.onStart?.(match);
    params.onEnd?.();
    return match;
  }

  const utterance = new SpeechSynthesisUtterance(params.text);
  utterance.lang = match.voice?.lang ?? targetLocale;
  if (match.voice) {
    utterance.voice = match.voice;
  }
  utterance.rate = params.rate ?? 0.98;
  utterance.pitch = 1.0;

  utterance.onstart = () => params.onStart?.(match);
  utterance.onend = () => params.onEnd?.();
  utterance.onerror = () => params.onError?.();

  window.speechSynthesis.speak(utterance);
  return match;
}

