import type { ShiftRecon } from "./calc";
import type { GovernanceCountryCode } from "./governance/standards-authority";
import type { Lang } from "./types";

export { countryToGovernanceCode, resolveMaleNeuralVoice } from "./tts/neural-voices";

export const NELLY_MALE_PITCH = 0.96;

const LOCALE_PREFERENCE: Record<Lang, string[]> = {
  "en-KE": ["en-KE", "en-TZ", "en-UG", "en-ZA", "en-NG", "en-GH", "en"],
  sw: ["sw-KE", "sw-TZ", "sw-UG", "sw", "en-KE", "en-TZ", "en"],
  "en-GH": ["en-GH", "en-NG", "en-KE", "en-ZA", "en"],
  "en-ZA": ["en-ZA", "en-KE", "en-NG", "en"],
  zu: ["zu-ZA", "zu", "en-ZA", "en"],
  st: ["st-ZA", "st", "zu-ZA", "en-ZA", "en"],
  af: ["af-ZA", "af", "en-ZA", "en"],
  rw: ["rw-RW", "rw", "sw-KE", "en-KE", "en"],
};

const COUNTRY_DEFAULT_LANG: Record<GovernanceCountryCode, Lang> = {
  ZA: "en-ZA",
  KE: "en-KE",
  TZ: "en-KE",
  UG: "en-KE",
  GH: "en-GH",
};

const COUNTRY_TARGET_LOCALE: Record<GovernanceCountryCode, string> = {
  ZA: "en-ZA",
  KE: "en-KE",
  TZ: "en-TZ",
  UG: "en-UG",
  GH: "en-GH",
};

const COUNTRY_REGIONAL_MALE_HINTS: Record<GovernanceCountryCode, RegExp> = {
  ZA: /\b(luke|themba|willem)\b/i,
  KE: /\b(elimu|chilemba|rafiki|luke|abeo)\b/i,
  TZ: /\b(elimu|chilemba|rafiki|luke|abeo)\b/i,
  UG: /\b(elimu|chilemba|rafiki|luke|abeo)\b/i,
  GH: /\b(abeo|luke|elimu|chilemba)\b/i,
};

const EXCLUDED_FEMALE_NAMES =
  /\b(ayanda|leah|wanjiku|asilia|ezinne|sonia|libby|maisie|hazel|susan|zira|jenny|aria|michelle|natasha|samantha|victoria|karen|moira|tessa|ava|emma|rehema|thando|adri|imani|zuri|tanja|yvette|xiaoxiao|xiaoyi|claire|elena|laura|helena|sabina|hedda|hortense|julie|pauline|female|woman|girl)\b/i;

const WARM_MALE_NEURAL_NAMES =
  /\b(luke|abeo|elimu|chilemba|rafiki|themba|willem|andrew|brian|guy|steffan|christopher|eric|george|daniel|ryan|liam|mark)\b/i;

export function isExcludedFemaleVoice(v: SpeechSynthesisVoice): boolean {
  return EXCLUDED_FEMALE_NAMES.test(v.name || "");
}

function isNamedMaleVoice(v: SpeechSynthesisVoice): boolean {
  const n = v.name || "";
  return /\bmale\b/i.test(n) || WARM_MALE_NEURAL_NAMES.test(n);
}

function isUkRobotVoice(v: SpeechSynthesisVoice): boolean {
  const tag = (v.lang || "").toLowerCase();
  const n = (v.name || "").toLowerCase();
  if (n.includes("google uk english") && !isNamedMaleVoice(v)) return true;
  if (tag === "en-gb" && !/natural|online|neural/i.test(n) && !isNamedMaleVoice(v)) return true;
  return false;
}

function scoreMaleVoice(
  v: SpeechSynthesisVoice,
  countryCode: GovernanceCountryCode
): number {
  const n = (v.name || "").toLowerCase();
  const lang = (v.lang || "").toLowerCase();
  let score = 0;

  if (COUNTRY_REGIONAL_MALE_HINTS[countryCode].test(n)) score += 220;
  if (/\bmale\b/i.test(n)) score += 140;
  if (WARM_MALE_NEURAL_NAMES.test(n)) score += 110;
  if (/natural|online|neural/i.test(n)) score += 85;
  if (/-(za|ke|tz|ug|gh|ng)$/.test(lang)) score += 60;
  if (n.includes("google us english")) score += 45;
  if (n.includes("microsoft mark")) score += 35;
  if (isUkRobotVoice(v)) score -= 80;
  if (isExcludedFemaleVoice(v)) score -= 500;
  return score;
}

function pickHighestScoredMale(
  pool: SpeechSynthesisVoice[],
  countryCode: GovernanceCountryCode
): SpeechSynthesisVoice {
  return [...pool].sort(
    (a, b) => scoreMaleVoice(b, countryCode) - scoreMaleVoice(a, countryCode)
  )[0];
}

export interface NellyMaleVoiceSelection {
  voice: SpeechSynthesisVoice | null;
  resolvedLocale: string;
  matchedLabel: string;
  matchQuality: "EXACT" | "AFRICAN_REGIONAL" | "NEUTRAL_FALLBACK";
}

function inferCountryFromLang(lang?: Lang): GovernanceCountryCode {
  if (lang === "en-GH") return "GH";
  if (lang === "en-ZA" || lang === "zu" || lang === "st" || lang === "af") return "ZA";
  return "KE";
}

/**
 * Single canonical male voice selector shared identically across
 * Demo briefings, VoiceGovernanceTour, and GovernanceTrainingSuite.
 */
export function selectNellyMaleVoice(
  countryCode?: GovernanceCountryCode,
  lang?: Lang,
  voicesArg?: SpeechSynthesisVoice[]
): NellyMaleVoiceSelection {
  const resolvedCountry = countryCode ?? inferCountryFromLang(lang);
  const effectiveLang = lang ?? COUNTRY_DEFAULT_LANG[resolvedCountry];
  const targetLocale =
    effectiveLang === "zu"
      ? "zu-ZA"
      : effectiveLang === "st"
      ? "st-ZA"
      : effectiveLang === "af"
      ? "af-ZA"
      : effectiveLang === "sw"
      ? resolvedCountry === "TZ"
        ? "sw-TZ"
        : resolvedCountry === "UG"
        ? "sw-UG"
        : "sw-KE"
      : COUNTRY_TARGET_LOCALE[resolvedCountry];

  const voices =
    voicesArg ??
    (typeof window !== "undefined" && "speechSynthesis" in window
      ? window.speechSynthesis.getVoices()
      : []);

  if (!voices.length) {
    return {
      voice: null,
      resolvedLocale: targetLocale,
      matchedLabel: `${targetLocale} (Male Profile Pending)`,
      matchQuality: "NEUTRAL_FALLBACK",
    };
  }

  const nonFemale = voices.filter((v) => !isExcludedFemaleVoice(v));
  if (nonFemale.length === 0) {
    return {
      voice: null,
      resolvedLocale: targetLocale,
      matchedLabel: `${targetLocale} (Male Neural Fallback)`,
      matchQuality: "NEUTRAL_FALLBACK",
    };
  }
  const pool = nonFemale;

  // Priority 1: Male regional African voice matching active country/locale
  const localeCandidates = Array.from(
    new Set([
      targetLocale,
      COUNTRY_TARGET_LOCALE[resolvedCountry],
      ...(LOCALE_PREFERENCE[effectiveLang] ?? []),
    ])
  );

  for (const tag of localeCandidates) {
    const tagLower = tag.toLowerCase();
    const isAfricanTag = /-(za|ke|tz|ug|gh|ng)$/.test(tagLower) || /^(sw|zu|st|af)/.test(tagLower);

    const exact = pool.filter(
      (v) =>
        (v.lang || "").toLowerCase() === tagLower &&
        (!isUkRobotVoice(v) || isNamedMaleVoice(v))
    );
    if (exact.length > 0) {
      const chosen = pickHighestScoredMale(exact, resolvedCountry);
      return {
        voice: chosen,
        resolvedLocale: chosen.lang,
        matchedLabel: `${chosen.name} (${chosen.lang})`,
        matchQuality: tagLower === targetLocale.toLowerCase() ? "EXACT" : "AFRICAN_REGIONAL",
      };
    }

    if (isAfricanTag) {
      const prefix = tagLower.split("-")[0];
      const prefixPool = pool.filter(
        (v) =>
          (v.lang || "").toLowerCase().startsWith(prefix) &&
          (!isUkRobotVoice(v) || isNamedMaleVoice(v))
      );
      if (prefixPool.length > 0) {
        const chosen = pickHighestScoredMale(prefixPool, resolvedCountry);
        return {
          voice: chosen,
          resolvedLocale: chosen.lang,
          matchedLabel: `${chosen.name} (${chosen.lang})`,
          matchQuality: "AFRICAN_REGIONAL",
        };
      }
    }
  }

  // Priority 1b: Any regional African male voice (e.g. Luke en-ZA, Abeo en-NG, Elimu sw-KE)
  const anyAfricanMale = pool.filter(
    (v) =>
      (/-(za|ke|tz|ug|gh|ng)$/i.test(v.lang || "") ||
        COUNTRY_REGIONAL_MALE_HINTS[resolvedCountry].test(v.name || "")) &&
      !isUkRobotVoice(v)
  );
  if (anyAfricanMale.length > 0) {
    const chosen = pickHighestScoredMale(anyAfricanMale, resolvedCountry);
    return {
      voice: chosen,
      resolvedLocale: chosen.lang,
      matchedLabel: `${chosen.name} (${chosen.lang})`,
      matchQuality: "AFRICAN_REGIONAL",
    };
  }

  // Priority 2: Warm male neural/natural English voices (Andrew, Brian, Guy, Steffan, etc.)
  const warmMaleEnglish = pool.filter(
    (v) =>
      (v.lang || "").toLowerCase().startsWith("en") &&
      isNamedMaleVoice(v) &&
      !isUkRobotVoice(v)
  );
  if (warmMaleEnglish.length > 0) {
    const chosen = pickHighestScoredMale(warmMaleEnglish, resolvedCountry);
    return {
      voice: chosen,
      resolvedLocale: chosen.lang,
      matchedLabel: `${chosen.name} (${chosen.lang})`,
      matchQuality: "NEUTRAL_FALLBACK",
    };
  }

  // Priority 3: Any remaining non-female voice on the system
  const fallback = pickHighestScoredMale(pool, resolvedCountry);
  return {
    voice: fallback,
    resolvedLocale: fallback.lang,
    matchedLabel: `${fallback.name} (${fallback.lang})`,
    matchQuality: "NEUTRAL_FALLBACK",
  };
}

export function pickBestVoice(
  lang: Lang,
  voices: SpeechSynthesisVoice[]
): { voice: SpeechSynthesisVoice | null; matchedLabel: string } {
  const res = selectNellyMaleVoice(undefined, lang, voices);
  return { voice: res.voice, matchedLabel: res.matchedLabel };
}

export function buildShiftBriefingScript({
  lang,
  stationName,
  shiftId,
  recon,
}: {
  lang: Lang;
  stationName: string;
  shiftId: string;
  recon: ShiftRecon;
}): string {
  const totalDispensed = recon.tanks.reduce((sum, t) => sum + t.dispensedL, 0);
  const breached = recon.triggers.filter((t) => t.status === "BREACH");
  const warned = recon.triggers.filter((t) => t.status === "WARN");
  const pending = recon.triggers.filter((t) => t.status === "PENDING");
  const breachSummary = breached.map((b) => `${b.title}: ${b.metric}`).join(". ");
  const warnSummary = warned.map((w) => `${w.title}: ${w.metric}`).join(". ");

  if (lang === "sw") {
    const statusLine = recon.locked
      ? `Tahadhari: Zamu ${shiftId} imefungwa kwa ukaguzi. Kuna vichocheo ${breached.length} vilivyokiuka kiwango.`
      : pending.length > 0
      ? `Zamu ${shiftId} iko wazi na inasubiri vipimo vya mwisho.`
      : `Zamu ${shiftId} iko ndani ya kiwango cha usalama.`;
    const triggerLine = breachSummary ? ` Vichocheo vilivyovuka kiwango: ${breachSummary}.` : "";
    const actionLine = recon.locked
      ? " Hatua ya msimamizi: chagua chanzo kikuu na uweke jina na kitambulisho kabla ya kufunga zamu."
      : " Hatua inayofuata: hakiki fedha taslimu na usaini kufunga zamu kwa SHA-256.";
    return `${stationName}. Hali ya upimaji: ${recon.gaugingMode}. Jumla ya lita zilizouzwa: ${Math.round(totalDispensed)} lita. ${statusLine}${triggerLine}${actionLine}`;
  }

  if (lang === "zu") {
    const statusLine = recon.locked
      ? `Isexwayiso: Ishifu ${shiftId} ikhiyiwe. Kunezinkinga ezi-${breached.length} ezidinga uphenyo.`
      : `Ishifu ${shiftId} isesimweni esiphephile.`;
    const actionLine = recon.locked
      ? " Isinyathelo esilandelayo: khetha imbangela eyinhloko bese ufaka igama ne-ID yesuphavayiza."
      : " Isinyathelo esilandelayo: qinisekisa imali bese usayina ishifu nge-SHA-256.";
    return `${stationName}. Indlela yokulinganisa: ${recon.gaugingMode}. Uphethiloli othengisiwe: amalitha ayi-${Math.round(totalDispensed)}. ${statusLine}${breachSummary ? ` ${breachSummary}.` : ""}${actionLine}`;
  }

  if (lang === "st") {
    const statusLine = recon.locked
      ? `Tlhokomeliso: Shifte ${shiftId} e notletsoe. Ho na le litlhokomeliso tse ${breached.length} tse hlokang phuputso.`
      : `Shifte ${shiftId} e maemong a sireletsehileng.`;
    const actionLine = recon.locked
      ? " Kgato e latelang: khetha sesosa sa mantlha mme o kenye lebitso le ID ya mookamedi pele o tekena."
      : " Kgato e latelang: netefatsa chelete mme o tekene shifte ka SHA-256.";
    return `${stationName}. Mokhoa wa tekanyo: ${recon.gaugingMode}. Peterole e rekisitsoeng: lilitara tse ${Math.round(totalDispensed)}. ${statusLine}${breachSummary ? ` ${breachSummary}.` : ""}${actionLine}`;
  }

  if (lang === "af") {
    const statusLine = recon.locked
      ? `Waarskuwing: Skof ${shiftId} is gesluit. Daar is ${breached.length} kritieke sneller(s).`
      : `Skof ${shiftId} is binne verdraagsaamheid.`;
    const actionLine = recon.locked
      ? " Vereiste aksie: kies 'n verpligte oorsaak en voer toesighouer naam en ID in."
      : " Volgende stap: bevestig kontantversameling en teken skof af met SHA-256.";
    return `${stationName}. Metingsmodus: ${recon.gaugingMode}. Totaal verkoop: ${Math.round(totalDispensed)} liter. ${statusLine}${breachSummary ? ` ${breachSummary}.` : ""}${actionLine}`;
  }

  if (lang === "rw") {
    const statusLine = recon.locked
      ? `Umuburo: Akazi ${shiftId} karafunze. Hari ibibazo ${breached.length} bisaba iperereza.`
      : `Akazi ${shiftId} kari ku murongo mwiza.`;
    return `${stationName}. Uburyo bwo gupima: ${recon.gaugingMode}. Litiro zagurishijwe: ${Math.round(totalDispensed)}. ${statusLine}${breachSummary ? ` ${breachSummary}.` : ""}`;
  }

  // English regional briefing (Kenya / Ghana / South Africa)
  const statusLine = recon.locked
    ? `Alert: Shift ${shiftId} is locked with ${breached.length} active trigger breach${breached.length === 1 ? "" : "es"}.`
    : pending.length > 0
    ? `Shift ${shiftId} is open and awaiting closing tank readings.`
    : `Shift ${shiftId} is within tolerance across all five wetstock and environmental checks.`;

  const detailLine = breachSummary
    ? ` Active breaches: ${breachSummary}.`
    : warnSummary
    ? ` Early warnings: ${warnSummary}.`
    : "";

  const actionLine = recon.locked
    ? " Required supervisor action: select a mandatory root-cause classification and enter Supervisor Name and ID before SHA-256 sign-off."
    : pending.length > 0
    ? " Next step: record closing dips or ATG telemetry for all tanks."
    : " Ready for supervisor SHA-256 sign-off and shift closure.";

  return `${stationName}. Gauging mode: ${recon.gaugingMode}. Total dispensed: ${Math.round(totalDispensed).toLocaleString()} litres. Expected revenue: ${recon.currency} ${Math.round(recon.expectedRevenue).toLocaleString()}. ${statusLine}${detailLine}${actionLine}`;
}

