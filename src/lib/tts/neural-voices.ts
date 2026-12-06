import type { GovernanceCountryCode } from "../governance/standards-authority";
import type { Lang } from "../types";

export const DEFAULT_NEURAL_MALE_VOICE = "en-ZA-LukeNeural" as const;

export const ALLOWED_MALE_NEURAL_VOICES = new Set<string>([
  "en-ZA-LukeNeural",
  "zu-ZA-ThembaNeural",
  "af-ZA-WillemNeural",
  "en-KE-ChilembaNeural",
  "sw-KE-RafikiNeural",
  "en-TZ-ElimuNeural",
  "sw-TZ-DaudiNeural",
  "en-NG-AbeoNeural",
  "fr-FR-YvesNeural",
  "de-DE-ChristophNeural",
  "zh-CN-YunyangNeural",
  "en-GB-RyanNeural",
  "en-US-AndrewMultilingualNeural",
]);

export interface ResolvedNeuralVoice {
  voiceId: string;
  locale: string;
  displayLabel: string;
  accentRegion: string;
  persona: "male";
}

const VOICE_METADATA: Record<
  string,
  { locale: string; displayLabel: string; accentRegion: string }
> = {
  "en-ZA-LukeNeural": {
    locale: "en-ZA",
    displayLabel: "South Africa · English (LukeNeural Male)",
    accentRegion: "South Africa (en-ZA)",
  },
  "zu-ZA-ThembaNeural": {
    locale: "zu-ZA",
    displayLabel: "South Africa · isiZulu (ThembaNeural Male)",
    accentRegion: "South Africa (zu-ZA)",
  },
  "af-ZA-WillemNeural": {
    locale: "af-ZA",
    displayLabel: "South Africa · Afrikaans (WillemNeural Male)",
    accentRegion: "South Africa (af-ZA)",
  },
  "en-KE-ChilembaNeural": {
    locale: "en-KE",
    displayLabel: "East Africa · English (ChilembaNeural Male)",
    accentRegion: "Kenya / Uganda (en-KE)",
  },
  "sw-KE-RafikiNeural": {
    locale: "sw-KE",
    displayLabel: "East Africa · Kiswahili (RafikiNeural Male)",
    accentRegion: "Kenya / Uganda / Rwanda (sw-KE)",
  },
  "en-TZ-ElimuNeural": {
    locale: "en-TZ",
    displayLabel: "Tanzania · English (ElimuNeural Male)",
    accentRegion: "Tanzania (en-TZ)",
  },
  "sw-TZ-DaudiNeural": {
    locale: "sw-TZ",
    displayLabel: "Tanzania · Kiswahili (DaudiNeural Male)",
    accentRegion: "Tanzania (sw-TZ)",
  },
  "en-NG-AbeoNeural": {
    locale: "en-GH",
    displayLabel: "West Africa · English (AbeoNeural Male)",
    accentRegion: "Ghana / West Africa (en-GH)",
  },
  "fr-FR-YvesNeural": {
    locale: "fr-FR",
    displayLabel: "France · Français (YvesNeural Male)",
    accentRegion: "France (fr-FR)",
  },
  "de-DE-ChristophNeural": {
    locale: "de-DE",
    displayLabel: "Germany · Deutsch (ChristophNeural Male)",
    accentRegion: "Germany (de-DE)",
  },
  "zh-CN-YunyangNeural": {
    locale: "zh-CN",
    displayLabel: "China · Mandarin (YunyangNeural Male)",
    accentRegion: "China (zh-CN)",
  },
  "en-GB-RyanNeural": {
    locale: "en-GB",
    displayLabel: "UK · English (RyanNeural Male)",
    accentRegion: "United Kingdom (en-GB)",
  },
  "en-US-AndrewMultilingualNeural": {
    locale: "en-US",
    displayLabel: "Global · English (AndrewMultilingual Male)",
    accentRegion: "International (en-US)",
  },
};

export function countryToGovernanceCode(country?: string): GovernanceCountryCode {
  const norm = (country || "").trim();
  if (norm === "ZA" || norm === "KE" || norm === "TZ" || norm === "UG" || norm === "GH") {
    return norm;
  }
  switch (norm.toLowerCase()) {
    case "kenya":
    case "rwanda":
    case "rw":
      return "KE";
    case "tanzania":
      return "TZ";
    case "uganda":
      return "UG";
    case "ghana":
      return "GH";
    case "south africa":
    default:
      return "ZA";
  }
}

function buildResolved(
  voiceId: string,
  localeOverride?: string,
  displayOverride?: string,
  accentOverride?: string
): ResolvedNeuralVoice {
  const meta = VOICE_METADATA[voiceId] ?? VOICE_METADATA[DEFAULT_NEURAL_MALE_VOICE];
  return {
    voiceId: ALLOWED_MALE_NEURAL_VOICES.has(voiceId) ? voiceId : DEFAULT_NEURAL_MALE_VOICE,
    locale: localeOverride ?? meta.locale,
    displayLabel: displayOverride ?? meta.displayLabel,
    accentRegion: accentOverride ?? meta.accentRegion,
    persona: "male",
  };
}

export function resolveMaleNeuralVoice(
  countryCode?: GovernanceCountryCode | string,
  lang?: Lang | string
): ResolvedNeuralVoice {
  const cc = countryToGovernanceCode(countryCode);
  const l = (lang || "").trim().toLowerCase();

  if (l === "zu" || l === "zu-za") return buildResolved("zu-ZA-ThembaNeural");
  if (l === "af" || l === "af-za") return buildResolved("af-ZA-WillemNeural");
  if (l === "xh" || l === "xh-za") {
    return buildResolved(
      "en-ZA-LukeNeural",
      "xh-ZA",
      "South Africa · isiXhosa Regional (LukeNeural Male)",
      "South Africa (xh-ZA)"
    );
  }
  if (l === "st" || l === "st-za") {
    return buildResolved(
      "en-ZA-LukeNeural",
      "st-ZA",
      "South Africa · Sesotho Regional (LukeNeural Male)",
      "South Africa (st-ZA)"
    );
  }
  if (l === "sw" || l.startsWith("sw-")) {
    if (cc === "TZ" || l === "sw-tz") return buildResolved("sw-TZ-DaudiNeural");
    if (cc === "UG" || l === "sw-ug") {
      return buildResolved(
        "sw-KE-RafikiNeural",
        "sw-UG",
        "Uganda · Kiswahili (RafikiNeural Male)",
        "Uganda (sw-UG)"
      );
    }
    return buildResolved("sw-KE-RafikiNeural");
  }
  if (l === "rw" || l === "rw-rw") {
    return buildResolved(
      "sw-KE-RafikiNeural",
      "rw-RW",
      "East Africa · Kinyarwanda Regional (RafikiNeural Male)",
      "Rwanda (rw-RW)"
    );
  }
  if (l === "fr" || l === "fr-fr") return buildResolved("fr-FR-YvesNeural");
  if (l === "de" || l === "de-de") return buildResolved("de-DE-ChristophNeural");
  if (l === "zh" || l === "zh-cn") return buildResolved("zh-CN-YunyangNeural");

  const hasExplicitCountry = Boolean(countryCode && String(countryCode).trim());

  // Country-specific English male accents (explicit countryCode takes precedence over generic en-KE store default)
  if (hasExplicitCountry) {
    if (cc === "TZ") return buildResolved("en-TZ-ElimuNeural");
    if (cc === "UG") {
      return buildResolved(
        "en-KE-ChilembaNeural",
        "en-UG",
        "Uganda · East African English (ChilembaNeural Male)",
        "Uganda (en-UG)"
      );
    }
    if (cc === "GH") return buildResolved("en-NG-AbeoNeural");
    if (cc === "KE") return buildResolved("en-KE-ChilembaNeural");
    if (cc === "ZA") return buildResolved(DEFAULT_NEURAL_MALE_VOICE);
  }

  if (l === "en-tz") return buildResolved("en-TZ-ElimuNeural");
  if (l === "en-ug") {
    return buildResolved(
      "en-KE-ChilembaNeural",
      "en-UG",
      "Uganda · East African English (ChilembaNeural Male)",
      "Uganda (en-UG)"
    );
  }
  if (l === "en-gh") return buildResolved("en-NG-AbeoNeural");
  if (l === "en-ke") return buildResolved("en-KE-ChilembaNeural");

  return buildResolved(DEFAULT_NEURAL_MALE_VOICE);
}

export function sanitizeRequestedMaleVoice(
  voiceId: string | undefined,
  countryCode?: GovernanceCountryCode | string,
  lang?: Lang | string
): ResolvedNeuralVoice {
  const clean = (voiceId || "").trim();
  if (clean && ALLOWED_MALE_NEURAL_VOICES.has(clean)) {
    const meta = VOICE_METADATA[clean];
    if (meta) {
      return {
        voiceId: clean,
        locale: meta.locale,
        displayLabel: meta.displayLabel,
        accentRegion: meta.accentRegion,
        persona: "male",
      };
    }
  }
  return resolveMaleNeuralVoice(countryCode, lang);
}

export function formatEdgeRate(rate?: number): string {
  if (typeof rate !== "number" || !Number.isFinite(rate)) return "-10%";
  const pct = Math.max(-30, Math.min(30, Math.round((rate - 1) * 100)));
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}
