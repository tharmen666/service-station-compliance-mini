/**
 * Pillar 1: Decision Authority & Global Standards Crosswalk
 * Decouples probabilistic AI guidance (Nelly / Hybrid AI) from deterministic
 * execution gates (G.E.A.R. Logic) and human statutory authority, anchored to
 * ISO 45001:2018 (+ Amd 1:2024 / 2027-ready), ISO/IEC 42001:2023, NIST AI RMF 1.0,
 * EU AI Act high-risk controls, SA OHSA 85 of 1993, Reg R638, SANS 10049 / 10087-1:2026 / 10089,
 * and regional African petroleum regulations (ZA, KE, TZ, UG, GH).
 */

import { STATUTORY } from "../statutory";
import type { Country } from "../types";

export type GovernanceCountryCode = "ZA" | "KE" | "TZ" | "UG" | "GH";

export type AuthorityTier =
  | "AI_ADVISORY_ONLY"
  | "DETERMINISTIC_POLICY_GATE"
  | "HUMAN_STATUTORY_AUTHORITY";

export interface StandardsCrosswalk {
  iso45001Clause: string;
  iso42001Control: string;
  nistAiRmfFunction: string;
  statutoryCitation: string;
}

export interface DecisionAuthorityTag {
  authorityTier: AuthorityTier;
  canExecuteStatutorySignoff: boolean;
  badgeLabel: string;
  shortLabel: string;
  rationale: string;
  enforcedBy: string;
  standardsCrosswalk: StandardsCrosswalk;
}

export interface AuthorityTierGuideEntry {
  tier: AuthorityTier;
  title: string;
  canExecuteStatutorySignoff: boolean;
  roleOwner: string;
  description: string;
  crosswalk: StandardsCrosswalk;
}

export function countryToCode(country: Country | string): GovernanceCountryCode {
  switch (country) {
    case "Kenya":
      return "KE";
    case "Tanzania":
      return "TZ";
    case "Uganda":
      return "UG";
    case "Ghana":
      return "GH";
    case "South Africa":
    default:
      return "ZA";
  }
}

export function codeToCountry(code: GovernanceCountryCode): Country {
  switch (code) {
    case "KE":
      return "Kenya";
    case "TZ":
      return "Tanzania";
    case "UG":
      return "Uganda";
    case "GH":
      return "Ghana";
    case "ZA":
    default:
      return "South Africa";
  }
}

export function regionalRegulatorSummary(code: GovernanceCountryCode): string {
  const c = codeToCountry(code);
  const s = STATUTORY[c];
  if (code === "ZA") {
    return "DMRE / DFFE | OHSA Act 85 of 1993 | SANS 10089 & SANS 10087-1:2026";
  }
  return `${s.energy} / ${s.environment} / ${s.ohs} (${s.standards})`;
}

export function resolveStandardsCrosswalk(
  topicOrAction: string,
  countryCode: GovernanceCountryCode = "ZA"
): StandardsCrosswalk {
  const regSuffix = regionalRegulatorSummary(countryCode);
  const upper = topicOrAction.toUpperCase();

  if (upper.includes("PERMIT_TO_WORK") || upper.includes("PTW") || upper.includes("LOTO")) {
    return {
      iso45001Clause: "ISO 45001:2018 Cl. 8.1.4 (Contractors & PTW) & 2027 Cl. 6.1.2.1",
      iso42001Control: "ISO/IEC 42001:2023 Cl. 8.4 & Annex A.6.2.6 (Pre-Execution Gate)",
      nistAiRmfFunction: "NIST AI RMF 1.0: MANAGE 2.3 & GOVERN 1.4",
      statutoryCitation: `OHSA Act 85 of 1993 Sec 8 & Sec 9 | SANS 10089-3 | SANS 10087-1:2026 | ${regSuffix}`,
    };
  }

  if (upper.includes("STOP_WORK") || upper.includes("SWA") || upper.includes("SUPPRESSION")) {
    return {
      iso45001Clause: "ISO 45001:2018 Cl. 5.4 (Worker Participation & SWA Protection)",
      iso42001Control: "ISO/IEC 42001:2023 Annex A.9.3 (Human Override & Non-Suppression)",
      nistAiRmfFunction: "NIST AI RMF 1.0: GOVERN 3.2 & MANAGE 4.1",
      statutoryCitation: `OHSA Act 85 of 1993 Sec 14 & Sec 26 | EU AI Act Art. 14 | ${regSuffix}`,
    };
  }

  if (upper.includes("CERTIFICATE") || upper.includes("TRAINING")) {
    return {
      iso45001Clause: "ISO 45001:2018 Cl. 7.2 (Competence) & Cl. 7.3 (Awareness)",
      iso42001Control: "ISO/IEC 42001:2023 Annex A.6.2.6 & A.8.4 (Verified Human Sign-off)",
      nistAiRmfFunction: "NIST AI RMF 1.0: GOVERN 2.1 & MEASURE 2.6",
      statutoryCitation: `OHSA Act 85 of 1993 Sec 8(2)(e) & Sec 13 | Regulation R638 | SANS 10049 | ${regSuffix}`,
    };
  }

  if (upper.includes("WETSTOCK") || upper.includes("LEAK") || upper.includes("VARIANCE")) {
    return {
      iso45001Clause: "ISO 45001:2018 Cl. 8.1.2 & Cl. 10.2 (Hazard Control & CAPA)",
      iso42001Control: "ISO/IEC 42001:2023 Annex A.8.4 & A.9.3 (Audit Trail & Oversight)",
      nistAiRmfFunction: "NIST AI RMF 1.0: MEASURE 2.5 & MANAGE 2.2",
      statutoryCitation: `OHSA Act 85 of 1993 Sec 8 & Sec 16.2 | SANS 10089-3 | API RP 754 | UK HSE DSEAR | ${regSuffix}`,
    };
  }

  if (upper.includes("AI_ADVISORY")) {
    return {
      iso45001Clause: "ISO 45001:2018 + Amd 1:2024 & Draft 2027 Cl. 6.1.2.1 (AI Hazard Awareness)",
      iso42001Control: "ISO/IEC 42001:2023 Cl. 6.1, A.6.2.6 & A.9.3 (Non-Executing Advisory)",
      nistAiRmfFunction: "NIST AI RMF 1.0: MAP 1.1 & GOVERN 1.2",
      statutoryCitation: `POPIA Section 71 (Automated Decision Safeguard) | OHSA 85/1993 Sec 16.2 | ${regSuffix}`,
    };
  }

  return {
    iso45001Clause: "ISO 45001:2018 Cl. 6.1.2 & Cl. 8.1 (Operational Control) + 2027-Ready",
    iso42001Control: "ISO/IEC 42001:2023 Cl. 8.4 & Annex A.6.2.6 / A.8.4 / A.9.3",
    nistAiRmfFunction: "NIST AI RMF 1.0: GOVERN / MAP / MEASURE / MANAGE",
    statutoryCitation: `OHSA Act 85 of 1993 Sec 8, 14, 16.2 & 24 | SANS 10089 | SANS 10087-1:2026 | SANS 10049 | Reg R638 | ${regSuffix}`,
  };
}

export const AUTHORITY_TIER_GUIDE: readonly AuthorityTierGuideEntry[] = [
  {
    tier: "AI_ADVISORY_ONLY",
    title: "AI Advisory Only (Nelly / Hybrid AI)",
    canExecuteStatutorySignoff: false,
    roleOwner: "Probabilistic LLM / On-Device Gemini Nano",
    description:
      "Provides statutory orientation, shift diagnostics, and multilingual briefings. Strictly non-executing (canExecuteStatutorySignoff = false) per ISO/IEC 42001 A.9.3 & POPIA Sec 71.",
    crosswalk: resolveStandardsCrosswalk("AI_ADVISORY", "ZA"),
  },
  {
    tier: "DETERMINISTIC_POLICY_GATE",
    title: "Deterministic Policy Gate (G.E.A.R. Logic)",
    canExecuteStatutorySignoff: false,
    roleOwner: "Fail-Closed Pre-Execution Engine (OHSA 85/1993 & SANS)",
    description:
      "Evaluates hard irreversibility rules (emergency shut-off, PTW gas-free/LOTO, 60s quiz timer, >=3s anti-rubber-stamp dwell, SWA anti-suppression). Blocks hazardous execution before it occurs.",
    crosswalk: resolveStandardsCrosswalk("PRESHIFT_CHECK", "ZA"),
  },
  {
    tier: "HUMAN_STATUTORY_AUTHORITY",
    title: "Human Statutory Authority (Section 16.2 / H&S Rep)",
    canExecuteStatutorySignoff: true,
    roleOwner: "Authorized Supervisor / Section 16.2 Appointee / H&S Rep",
    description:
      "Holds exclusive legal sign-off authority once deterministic gates pass and active human vigilance checks (>= 3s dwell + attestation + reason code) are verified.",
    crosswalk: resolveStandardsCrosswalk("HAZARD_CLOSURE", "ZA"),
  },
];

export function tagDecisionAuthority(
  tier: AuthorityTier,
  contextNote?: string,
  countryCode: GovernanceCountryCode = "ZA"
): DecisionAuthorityTag {
  const noteSuffix = contextNote ? ` (${contextNote})` : "";
  const crosswalk = resolveStandardsCrosswalk(
    tier === "AI_ADVISORY_ONLY" ? "AI_ADVISORY" : contextNote || tier,
    countryCode
  );

  switch (tier) {
    case "AI_ADVISORY_ONLY":
      return {
        authorityTier: "AI_ADVISORY_ONLY",
        canExecuteStatutorySignoff: false,
        badgeLabel: "AI ADVISORY ONLY · Non-Executing Guidance",
        shortLabel: "AI Advisory",
        rationale: `Probabilistic AI output provides guidance only; deterministic G.E.A.R. gates and authorized humans retain execution authority.${noteSuffix}`,
        enforcedBy: "ISO/IEC 42001 Annex A.9.3 · POPIA Sec 71 · G.E.A.R. Policy",
        standardsCrosswalk: crosswalk,
      };
    case "DETERMINISTIC_POLICY_GATE":
      return {
        authorityTier: "DETERMINISTIC_POLICY_GATE",
        canExecuteStatutorySignoff: false,
        badgeLabel: "DETERMINISTIC POLICY GATE · Fail-Closed Enforcement",
        shortLabel: "G.E.A.R. Gate",
        rationale: `Deterministic rule engine enforces statutory prerequisites before human sign-off can execute.${noteSuffix}`,
        enforcedBy: "G.E.A.R. Pre-Execution Gate Engine (ISO/IEC 42001 Cl. 8.4)",
        standardsCrosswalk: crosswalk,
      };
    case "HUMAN_STATUTORY_AUTHORITY":
      return {
        authorityTier: "HUMAN_STATUTORY_AUTHORITY",
        canExecuteStatutorySignoff: true,
        badgeLabel: "HUMAN STATUTORY AUTHORITY · Verified Sign-Off",
        shortLabel: "Human Authority",
        rationale: `Authorized human appointee verified active review, attestation, and statutory compliance.${noteSuffix}`,
        enforcedBy: "OHSA Act 85 of 1993 Sec 16.2 / ISO 45001 Cl. 5.3",
        standardsCrosswalk: crosswalk,
      };
  }
}

export function assertAiCannotExecuteSignoff(tag: DecisionAuthorityTag): void {
  if (tag.authorityTier === "AI_ADVISORY_ONLY" && tag.canExecuteStatutorySignoff) {
    throw new Error(
      "GOVERNANCE_VIOLATION: AI_ADVISORY_ONLY tier must strictly have canExecuteStatutorySignoff === false."
    );
  }
}

