/**
 * Nelly — Global OHS Guru & AI Governance Architect
 * Zero-hallucination statutory & governance advisory brain grounded strictly in:
 *  - SA OHSA Act 85 of 1993 (Sec 8, 9, 13, 14, 16.2, 24), Reg R638, SANS 10049, SANS 10087-1:2026, SANS 10089
 *  - Regional presets (ZA, KE EPRA/NEMA, TZ EWURA/NEMC, UG MEMD/NEMA, GH NPA/EPA)
 *  - ISO 45001:2018 (+ Amd 1:2024 & Draft 2027 Cl. 6.1.2.1), ISO/IEC 42001:2023 (Cl. 4-10, Annex A.6.2.6, A.8.4, A.9.3)
 *  - NIST AI RMF 1.0, EU AI Act high-risk safety controls, POPIA Section 71, API RP 754, UK HSE DSEAR.
 */

import type { Lang } from "../types";
import {
  assertAiCannotExecuteSignoff,
  regionalRegulatorSummary,
  resolveStandardsCrosswalk,
  tagDecisionAuthority,
  type DecisionAuthorityTag,
  type GovernanceCountryCode,
  type StandardsCrosswalk,
} from "./standards-authority";

export const NELLY_HUD_IDENTITY = {
  title: "NELLY • GLOBAL OHS GURU & AI GOVERNANCE ARCHITECT",
  badges: [
    "G.E.A.R. GATE: FAIL-CLOSED",
    "ISO 45001:2018 + 2027-READY",
    "ISO/IEC 42001:2023 ALIGNED",
    "ZERO-HALLUCINATION",
  ] as const,
};

export interface PresetExecutiveQuestion {
  id: string;
  question: string;
  topicKey: string;
}

export const PRESET_EXECUTIVE_QUESTIONS: readonly PresetExecutiveQuestion[] = [
  {
    id: "q-hallucination",
    question: "How do you prevent LLM hallucination on statutory petroleum rules?",
    topicKey: "HALLUCINATION_PREVENTION",
  },
  {
    id: "q-asymmetry",
    question: "How do you operationalize the asymmetry between intervention and irreversible harm?",
    topicKey: "ASYMMETRY_IRREVERSIBILITY",
  },
  {
    id: "q-iso-insurer",
    question: "How does this satisfy ISO 45001, ISO/IEC 42001, and insurer audit requirements?",
    topicKey: "ISO_INSURER_ASSURANCE",
  },
  {
    id: "q-delegation",
    question: "How does multi-agent delegation and revocation work across multi-site fuel networks?",
    topicKey: "MULTI_AGENT_DELEGATION",
  },
];

export interface NellyGovernanceAnswer {
  question: string;
  answer: string;
  spokenScript: string;
  authority: DecisionAuthorityTag;
  crosswalk: StandardsCrosswalk;
  citations: string[];
}

export interface VoiceTourChapter {
  chapter: 1 | 2 | 3 | 4 | 5;
  title: string;
  shortLabel: string;
  focusSectionId: string;
  buildNarration: (countryCode: GovernanceCountryCode) => string;
}

export const VOICE_TOUR_CHAPTERS: readonly VoiceTourChapter[] = [
  {
    chapter: 1,
    title: "Chapter 1 — Global OHS & AI Governance Architecture",
    shortLabel: "1. Architecture & ISO Crosswalk",
    focusSectionId: "section-authority",
    buildNarration: (code) => {
      const reg = regionalRegulatorSummary(code);
      return `Welcome to Service Station Compliance Mini. I am Nelly, your Global OHS Guru and AI Governance Architect, aligned to ${reg}. Every output separates probabilistic AI advisory from deterministic G.E.A.R. execution authority under ISO 45001:2018 plus 2027 clause 6.1.2.1 readiness, and ISO/IEC 42001:2023 Annex A.9.3. AI guidance holds canExecuteStatutorySignoff strictly false; only deterministic policy gates and authorized human appointees hold execution authority.`;
    },
  },
  {
    chapter: 2,
    title: "Chapter 2 — Asymmetric Irreversibility & Fail-Closed Blocking",
    shortLabel: "2. Irreversible Harm Gate",
    focusSectionId: "section-stress-test",
    buildNarration: () =>
      `Chapter 2 demonstrates Asymmetric Irreversibility. Because a hydrocarbon fire, underground tank leak, or un-isolated Permit-to-Work cannot be undone after execution, our G.E.A.R. pre-execution gate enforces a zero-override FAIL_CLOSED lock. Watch as missing Lock-Out Tag-Out, failed LEL gas-free testing, or a failed emergency shut-off triggers an immediate BLOCKED_PRE_EXECUTION status, mints a SHA-256 non-execution proof receipt under SANS 10089-3 and SANS 10087-1:2026, and opens a Tier 3 Section 16.2 escalation.`,
  },
  {
    chapter: 3,
    title: "Chapter 3 — Worker Stop-Work Authority & Anti-Suppression Lock",
    shortLabel: "3. Worker SWA & Anti-Suppression",
    focusSectionId: "section-swa",
    buildNarration: () =>
      `Chapter 3 enforces Frontline Worker Stop-Work Authority under ISO 45001 Clause 5.4 and OHSA Section 14. When an attendant triggers Stop-Work Authority, the affected bay freezes into SWA_ACTIVE_LOCK. Crucially, our Anti-Suppression rule blocks any single supervisor from deleting, dismissing, or overriding that freeze. Releasing the lock requires dual sign-off from both the Health and Safety Representative and the Section 16.2 Appointee with verified corrective evidence.`,
  },
  {
    chapter: 4,
    title: "Chapter 4 — Anti-Automation-Bias Human Vigilance",
    shortLabel: "4. Anti-Rubber-Stamp Dwell Gate",
    focusSectionId: "section-scenario-c",
    buildNarration: () =>
      `Chapter 4 defeats automation bias under ISO/IEC 42001 Annex A.6.2.6 and POPIA Section 71. A sub-3-second blind approval click is immediately intercepted and logged as a blocked rubber-stamp attempt, lowering vigilance telemetry if repeated. Only after an active 3-second minimum review, mandatory statutory reason code selection, and explicit human attestation does the gate unlock and seal a SHA-256 execution receipt.`,
  },
  {
    chapter: 5,
    title: "Chapter 5 — Tamper-Evident Ledger & Demonstrable Assurance Export",
    shortLabel: "5. SHA-256 Chain & Export Pack",
    focusSectionId: "section-ledger",
    buildNarration: () =>
      `Chapter 5 presents the tamper-evident SHA-256 hash-chained assurance ledger backed by Neon Postgres with fail-safe local persistence. Both approved actions and prevented blocks are cryptographically linked, automatically paired with closed-loop CAPA tickets under ISO 45001 Clause 10.2, and exportable in one click as a regulator-ready and insurer-ready Demonstrable Assurance Pack.`,
  },
];

export function answerNellyGovernanceQuestion(
  question: string,
  countryCode: GovernanceCountryCode = "ZA",
  _lang?: Lang
): NellyGovernanceAnswer {
  const q = question.trim();
  const lower = q.toLowerCase();
  const reg = regionalRegulatorSummary(countryCode);
  const authority = tagDecisionAuthority("AI_ADVISORY_ONLY", "Nelly Governance Q&A", countryCode);
  assertAiCannotExecuteSignoff(authority);

  if (lower.includes("hallucinat") || lower.includes("llm") || lower.includes("statutory")) {
    const crosswalk = resolveStandardsCrosswalk("AI_ADVISORY", countryCode);
    const answer = [
      `1. **Zero-Hallucination Grounded Lookup:** Statutory citations are never generated freehand by an LLM. They are resolved deterministically from static, versioned lookup tables anchored to SA OHSA Act 85 of 1993 (Sec 8, 13, 14, 16.2, 24), Regulation R638, SANS 10049, SANS 10087-1:2026, SANS 10089, and ${reg}.`,
      `2. **Strict Authority Decoupling:** Every AI response carries \`authorityTier: "AI_ADVISORY_ONLY"\` with \`canExecuteStatutorySignoff: false\` enforced in code (\`assertAiCannotExecuteSignoff\`).`,
      `3. **Deterministic Policy Execution:** Even if an AI brief offers advice, only the deterministic G.E.A.R. rule engine and authorized human sign-off can pass a gate.`,
    ].join("\n");
    return {
      question: q,
      answer,
      spokenScript: `To prevent LLM hallucination, statutory citations are never invented by a language model. They are deterministically bound to SA OHSA 85 of 1993, SANS 10089, SANS 10087-1:2026, Regulation R638, and ${reg}. Every AI output is locked to AI_ADVISORY_ONLY with canExecuteStatutorySignoff strictly false, while deterministic G.E.A.R. gates enforce compliance before execution.`,
      authority,
      crosswalk,
      citations: [
        "OHSA Act 85 of 1993 Sec 8 & Sec 16.2",
        "SANS 10089 / SANS 10087-1:2026 / SANS 10049 / Reg R638",
        "ISO/IEC 42001:2023 Annex A.9.3 & POPIA Section 71",
      ],
    };
  }

  if (lower.includes("asymmetr") || lower.includes("irreversib") || lower.includes("harm")) {
    const crosswalk = resolveStandardsCrosswalk("PERMIT_TO_WORK", countryCode);
    const answer = [
      `1. **Dual Irreversibility Classification:** Actions are classified as \`IRREVERSIBLE_PHYSICAL_HAZARD\` (zero-override \`FAIL_CLOSED\` lock for pre-shift shutoffs, Permit-to-Work LOTO/LEL gas-free tests, and critical wetstock/leak alerts) versus \`REVERSIBLE_ADMINISTRATIVE\` (conditional CAPA hold for training certificates).`,
      `2. **Pre-Execution Blocking:** Because fuel spills, ignition sparks, and un-isolated electrical maintenance cannot be reversed post-incident, execution is blocked *before* clearance is granted.`,
      `3. **Non-Execution Proof Receipts:** Every blocked attempt mints a SHA-256 \`BLOCKED_PRE_EXECUTION\` receipt, creates an ISO 45001 Cl. 10.2 CAPA, and auto-escalates up to Tier 3 / Tier 4.`,
    ].join("\n");
    return {
      question: q,
      answer,
      spokenScript: `We operationalize asymmetry of intervention by classifying physical forecourt hazards as IRREVERSIBLE_PHYSICAL_HAZARD with a zero-override FAIL_CLOSED lock. If emergency shutoffs, spill kits, LOTO isolation, or LEL gas-free tests fail, execution is blocked pre-action, a SHA-256 non-execution proof receipt is minted, and a Tier 3 escalation plus CAPA record are created automatically under ISO 45001 Clause 8.1.4 and SANS 10089.`,
      authority,
      crosswalk,
      citations: [
        "ISO 45001:2018 Cl. 8.1.2 & Cl. 8.1.4 (PTW)",
        "API RP 754 & UK HSE DSEAR",
        "ISO/IEC 42001:2023 Cl. 8.4 & Annex A.6.2.6",
      ],
    };
  }

  if (lower.includes("iso") || lower.includes("insurer") || lower.includes("audit") || lower.includes("45001") || lower.includes("42001")) {
    const crosswalk = resolveStandardsCrosswalk("WETSTOCK_VARIANCE", countryCode);
    const answer = [
      `1. **ISO 45001:2018 (+ Amd 1:2024 & Draft 2027 Cl. 6.1.2.1):** Covers hazard identification including digital/AI risks, Cl. 5.4 Worker Stop-Work Authority, Cl. 7.2 verified training (60s quiz + attestation), Cl. 8.1.4 Permit-to-Work, and Cl. 10.2 closed-loop CAPA.`,
      `2. **ISO/IEC 42001:2023 & NIST AI RMF 1.0:** Enforces Annex A.6.2.6 anti-rubber-stamp human vigilance, A.8.4 tamper-evident SHA-256 logging, A.9.3 human override/non-suppression, and EU AI Act Art. 14 oversight.`,
      `3. **Insurer & Regulator Assurance Pack:** Exports a cryptographically verified JSON + printable HTML audit summary proving both what was approved *and* what hazardous actions were blocked prior to loss.`,
    ].join("\n");
    return {
      question: q,
      answer,
      spokenScript: `For ISO 45001:2018 plus 2027 readiness, ISO/IEC 42001:2023, and insurers, every forecourt control maps directly to standard clauses and generates SHA-256 hash-chained proof receipts. Insurers gain demonstrable proof not only of compliant sign-offs, but of every hazardous action and rubber-stamp approval blocked pre-execution, exportable in one click.`,
      authority,
      crosswalk,
      citations: [
        "ISO 45001:2018 Cl. 5.4, 7.2, 8.1.4, 10.2 & Draft 2027 Cl. 6.1.2.1",
        "ISO/IEC 42001:2023 Cl. 8.4 & Annex A.6.2.6, A.8.4, A.9.3",
        "NIST AI RMF 1.0 & EU AI Act Art. 14",
      ],
    };
  }

  if (lower.includes("delegat") || lower.includes("revok") || lower.includes("multi-site") || lower.includes("agent") || lower.includes("network")) {
    const crosswalk = resolveStandardsCrosswalk("STOP_WORK", countryCode);
    const answer = [
      `1. **Attenuated Delegation Across Multi-Site Networks:** Each station profile (\`siteCode\`, \`section162Manager\`) receives strictly scoped authority. AI agents are permanently capped at \`AI_ADVISORY_ONLY\` (\`canExecuteStatutorySignoff: false\`) and cannot delegate execution rights upward.`,
      `2. **Time-Bound 4-Tier Escalation & Anti-Suppression:** Unacknowledged Tier 1/Tier 2 locks auto-escalate with live SLAs (15m Supervisor → 30m Section 16.2 → 60m Executive HES HQ).`,
      `3. **Immediate Revocation & SWA Lock:** Triggering SWA or failing a critical gate freezes local clearance immediately across the site; single-supervisor overrides are blocked until dual H&S Rep + Section 16.2 sign-off restores authorization.`,
    ].join("\n");
    return {
      question: q,
      answer,
      spokenScript: `Multi-agent delegation across multi-site fuel networks uses attenuated scope: AI agents remain permanently capped at AI_ADVISORY_ONLY and can never mint statutory sign-offs. Site clearances are bound to the active siteCode and 4-tier escalation ladder, while any Stop-Work Authority or gate failure immediately revokes clearance until dual Section 16.2 and H&S Representative verification restores it.`,
      authority,
      crosswalk,
      citations: [
        "OHSA Act 85 of 1993 Sec 16.2 & Sec 14",
        "ISO/IEC 42001:2023 Annex A.9.3 (Attenuated Authority)",
        "NIST AI RMF 1.0 GOVERN 1.4 & MANAGE 4.1",
      ],
    };
  }

  // General grounded fallback for custom executive questions
  const crosswalk = resolveStandardsCrosswalk("GENERAL", countryCode);
  const answer = [
    `**Grounded Advisory (${countryCode} · ${reg}):**`,
    `• **Authority Separation:** Probabilistic AI guidance is strictly \`AI_ADVISORY_ONLY\` (\`canExecuteStatutorySignoff: false\`). Deterministic G.E.A.R. gates enforce \`FAIL_CLOSED\` blocking on irreversible hazards before human statutory sign-off.`,
    `• **Active Controls:** Covers pre-shift safety & Permit-to-Work (LOTO + gas-free LEL), Worker Stop-Work Authority with dual-signature anti-suppression, >= 3.0s anti-rubber-stamp dwell telemetry, >= 60s training quiz timer, and SHA-256 hash-chained CAPA receipts.`,
  ].join("\n");

  return {
    question: q,
    answer,
    spokenScript: `Under ${reg}, Service Station Compliance Mini enforces strict separation between AI advisory and deterministic G.E.A.R. pre-execution gates. Irreversible forecourt hazards, missing Permits to Work, worker Stop-Work locks, and sub-3-second rubber-stamp approvals are blocked pre-execution and sealed into a SHA-256 assurance ledger aligned to ISO 45001 and ISO/IEC 42001.`,
    authority,
    crosswalk,
    citations: [
      "OHSA Act 85 of 1993 | SANS 10089 | SANS 10087-1:2026 | Reg R638",
      "ISO 45001:2018 (+2027-Ready) & ISO/IEC 42001:2023",
    ],
  };
}

