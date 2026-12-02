/**
 * Pillar 2: Asymmetric Irreversibility Pre-Execution Gates (G.E.A.R. Logic)
 * Enforces FAIL_CLOSED pre-execution blocking across two irreversibility classes:
 *  - IRREVERSIBLE_PHYSICAL_HAZARD (Zero-Override FAIL_CLOSED Lock):
 *      1. APPROVE_PRESHIFT_FORECOURT_CHECK
 *      2. AUTHORIZE_PERMIT_TO_WORK (LOTO, gas-free test, contractor competence/medicals — ISO 45001 Cl. 8.1.4)
 *      3. CLEAR_CRITICAL_WETSTOCK_OR_LEAK / CLEAR_WETSTOCK_VARIANCE
 *      4. CLOSE_HAZARD_OR_INCIDENT
 *  - REVERSIBLE_ADMINISTRATIVE (Conditional CAPA Hold):
 *      5. ISSUE_TRAINING_CERTIFICATE
 */

import type { Country } from "../types";
import type { EscalationSeverity, EscalationTier } from "./escalation-engine";
import { evaluateHumanVigilance, type VigilanceEvaluation } from "./human-vigilance";
import {
  countryToCode,
  resolveStandardsCrosswalk,
  tagDecisionAuthority,
  type DecisionAuthorityTag,
  type GovernanceCountryCode,
  type StandardsCrosswalk,
} from "./standards-authority";

export type IrreversibilityTier = "IRREVERSIBLE_PHYSICAL_HAZARD" | "REVERSIBLE_ADMINISTRATIVE";

export type GateActionType =
  | "ISSUE_TRAINING_CERTIFICATE"
  | "APPROVE_PRESHIFT_FORECOURT_CHECK"
  | "AUTHORIZE_PERMIT_TO_WORK"
  | "CLEAR_CRITICAL_WETSTOCK_OR_LEAK"
  | "CLOSE_HAZARD_OR_INCIDENT"
  | "CLEAR_WETSTOCK_VARIANCE";

export type GateVerdict = "APPROVED" | "BLOCKED_PRE_EXECUTION";

export interface PreshiftCriticalChecks {
  spillKitOk: boolean;
  emergencyShutoffOk: boolean;
  fireExtinguisherOk: boolean;
  groundingBondingOk: boolean;
  ppeOk: boolean;
}

export interface PreExecutionGateContext {
  siteCode?: string;
  country?: Country;
  countryCode?: GovernanceCountryCode;
  actorId?: string;
  reviewDwellMs?: number;
  humanAttested?: boolean;
  overrideReasonCode?: string;

  // ISSUE_TRAINING_CERTIFICATE
  traineeName?: string;
  employeeId?: string;
  quizScorePct?: number;
  passThresholdPct?: number;
  activeQuizDurationSec?: number;
  minQuizDurationSec?: number;
  humanVerifierAttested?: boolean;
  verifierName?: string;
  verifierId?: string;

  // APPROVE_PRESHIFT_FORECOURT_CHECK
  criticalItems?: PreshiftCriticalChecks;
  activeFuelSpill?: boolean;
  hazardNotes?: string;

  // AUTHORIZE_PERMIT_TO_WORK (ISO 45001 Cl. 8.1.4)
  workScope?: string;
  lotoVerified?: boolean;
  gasFreeTestPassed?: boolean;
  contractorCompetenceMedicalsOk?: boolean;

  // CLOSE_HAZARD_OR_INCIDENT
  hazardId?: string;
  hazardTitle?: string;
  severity?: EscalationSeverity;
  correctiveActionEvidence?: string;
  section162Signoff?: boolean;
  officerName?: string;
  officerId?: string;

  // CLEAR_WETSTOCK_VARIANCE / CLEAR_CRITICAL_WETSTOCK_OR_LEAK
  shiftId?: string;
  variancePct?: number;
  varianceLitres?: number;
  statutoryThresholdPct?: number;
  vapourOrLeakAlert?: boolean;
  documentedInvestigation?: boolean;
  rootCause?: string;
  investigationNote?: string;
  supervisorAttested?: boolean;
  supervisorId?: string;
}

export interface PreExecutionGateResult {
  allowed: boolean;
  verdict: GateVerdict;
  mode: "FAIL_CLOSED";
  actionType: GateActionType;
  irreversibilityTier: IrreversibilityTier;
  zeroOverrideEnforced: boolean;
  countryCode: GovernanceCountryCode;
  authority: DecisionAuthorityTag;
  standardsCrosswalk: StandardsCrosswalk;
  statutoryReference: string;
  violatedClauses: string[];
  blockingReasons: string[];
  mandatoryCorrectiveAction: string;
  severity: EscalationSeverity;
  recommendedEscalationTier: EscalationTier | null;
  autoCreateCapa: boolean;
  vigilance: VigilanceEvaluation | null;
  evaluatedAt: string;
}

const DEFAULT_MIN_QUIZ_SEC = 60;
const DEFAULT_QUIZ_PASS_PCT = 80;
const DEFAULT_VARIANCE_THRESHOLD_PCT = 0.5;

export function getIrreversibilityTier(actionType: GateActionType): IrreversibilityTier {
  if (actionType === "ISSUE_TRAINING_CERTIFICATE") {
    return "REVERSIBLE_ADMINISTRATIVE";
  }
  return "IRREVERSIBLE_PHYSICAL_HAZARD";
}

export function resolveStatutoryClauses(
  actionType: GateActionType,
  country: Country = "South Africa",
  explicitCode?: GovernanceCountryCode
): string {
  const code = explicitCode ?? countryToCode(country);
  return resolveStandardsCrosswalk(actionType, code).statutoryCitation;
}

export function evaluatePreExecutionGate(
  actionType: GateActionType,
  context: PreExecutionGateContext
): PreExecutionGateResult {
  const evaluatedAt = new Date().toISOString();
  const country = context.country ?? "South Africa";
  const countryCode = context.countryCode ?? countryToCode(country);
  const irreversibilityTier = getIrreversibilityTier(actionType);
  const zeroOverrideEnforced = irreversibilityTier === "IRREVERSIBLE_PHYSICAL_HAZARD";
  const standardsCrosswalk = resolveStandardsCrosswalk(actionType, countryCode);
  const statutoryReference = standardsCrosswalk.statutoryCitation;

  const violatedClauses: string[] = [];
  const blockingReasons: string[] = [];
  const correctiveActions: string[] = [];
  let severity: EscalationSeverity = "MEDIUM";
  let recommendedEscalationTier: EscalationTier | null = null;

  const hasDwellCheck = typeof context.reviewDwellMs === "number";
  let vigilance: VigilanceEvaluation | null = null;

  if (actionType === "ISSUE_TRAINING_CERTIFICATE") {
    const threshold = context.passThresholdPct ?? DEFAULT_QUIZ_PASS_PCT;
    const minQuizSec = context.minQuizDurationSec ?? DEFAULT_MIN_QUIZ_SEC;
    const score = context.quizScorePct ?? 0;
    const duration = context.activeQuizDurationSec ?? 0;
    const humanVerifierAttested = Boolean(context.humanVerifierAttested ?? context.humanAttested);
    const hasVerifierIdentity = Boolean(context.verifierId?.trim() || context.verifierName?.trim());

    if (score < threshold) {
      violatedClauses.push("OHSA Act 85 of 1993 Sec 8(2)(e) & ISO 45001 Cl. 7.2 — Verified Competence Threshold");
      blockingReasons.push(`Quiz score ${score}% is below mandatory ${threshold}% pass threshold.`);
      correctiveActions.push(`Complete refresher training and achieve >= ${threshold}% score.`);
      severity = "HIGH";
    }

    if (duration < minQuizSec) {
      violatedClauses.push("G.E.A.R. Anti-Bypass Control / Regulation R638 — 60s Active Assessment Timer");
      blockingReasons.push(
        `Active quiz completion time (${duration}s) is under the enforced ${minQuizSec}s minimum timer.`
      );
      correctiveActions.push(
        `Remain in active assessment review for at least ${minQuizSec} seconds before submission.`
      );
      severity = "HIGH";
    }

    if (!humanVerifierAttested || !hasVerifierIdentity) {
      violatedClauses.push("OHSA Act 85 of 1993 Sec 16.2 & ISO/IEC 42001 A.6.2.6 — Human Attestation");
      blockingReasons.push("Human supervisor attestation and verifier identity (Name / Badge ID) are missing.");
      correctiveActions.push("Obtain verified Supervisor/Section 16.2 attestation and badge ID.");
      severity = "HIGH";
    }

    vigilance = evaluateHumanVigilance({
      dwellMs: context.reviewDwellMs ?? 0,
      attestationChecked: humanVerifierAttested,
      requiresReasonCode: false,
      actorId: context.verifierId ?? context.actorId,
    });

    if (hasDwellCheck && vigilance.rubberStampBlocked) {
      violatedClauses.push("ISO/IEC 42001 A.6.2.6 & OHSA Sec 8 — Anti-Rubber-Stamp Active Supervision Gate");
      blockingReasons.push(vigilance.warningMessage || "Review dwell time below 3.0s minimum.");
      correctiveActions.push("Hold active supervisor review for >= 3.0 seconds before signing.");
      severity = "HIGH";
    }

    if (blockingReasons.length > 0) {
      recommendedEscalationTier = 2;
    }
  } else if (actionType === "APPROVE_PRESHIFT_FORECOURT_CHECK") {
    const items = context.criticalItems;
    const activeSpill = Boolean(context.activeFuelSpill);

    if (!items) {
      violatedClauses.push("OHSA Act 85 of 1993 Sec 8 & SANS 10089-3 — Pre-Shift Forecourt Checklist");
      blockingReasons.push("Critical pre-shift forecourt safety checks were not submitted.");
      correctiveActions.push(
        "Inspect spill kit, emergency shutoff, fire extinguisher, grounding/bonding, and PPE before shift start."
      );
      severity = "CRITICAL";
      recommendedEscalationTier = 3;
    } else {
      const failedItems: string[] = [];
      if (!items.spillKitOk) failedItems.push("Spill Kit");
      if (!items.emergencyShutoffOk) failedItems.push("Emergency Shutoff Valve/E-Stop");
      if (!items.fireExtinguisherOk) failedItems.push("Fire Extinguisher (Serviceable & Tagged)");
      if (!items.groundingBondingOk) failedItems.push("Tanker Grounding / Bonding Clamp");
      if (!items.ppeOk) failedItems.push("Forecourt Antistatic PPE");

      if (activeSpill) {
        violatedClauses.push("OHSA Sec 8 & SANS 10089-3 — Irreversible Hydrocarbon Spill Hazard");
        blockingReasons.push(
          "Active fuel spill reported on forecourt — ZERO-OVERRIDE FAIL_CLOSED operational lock active."
        );
        correctiveActions.push(
          "Isolate ignition sources, trigger Emergency Shutoff, deploy spill kit absorbents, and notify Section 16.2 Appointee."
        );
        severity = "CRITICAL";
        recommendedEscalationTier = 3;
      }

      if (failedItems.length > 0) {
        violatedClauses.push(
          "SANS 10089-1 / SANS 10089-3 & SANS 10087-1:2026 — Mandatory Pre-Shift Safety Controls"
        );
        blockingReasons.push(`Critical forecourt check(s) failed or unchecked: ${failedItems.join(", ")}.`);
        correctiveActions.push(
          `Rectify and re-inspect failed control(s): ${failedItems.join(", ")} before dispensing fuel.`
        );
        const isCriticalControl =
          !items.emergencyShutoffOk || !items.fireExtinguisherOk || !items.groundingBondingOk || activeSpill;
        severity = isCriticalControl ? "CRITICAL" : "HIGH";
        recommendedEscalationTier = isCriticalControl ? 3 : 2;
      }
    }

    vigilance = evaluateHumanVigilance({
      dwellMs: context.reviewDwellMs ?? (hasDwellCheck ? 0 : 3500),
      attestationChecked: context.humanAttested ?? true,
      requiresReasonCode: false,
      actorId: context.actorId,
    });

    if (hasDwellCheck && !vigilance.passed) {
      violatedClauses.push("OHSA Sec 8 & ISO/IEC 42001 A.6.2.6 — Human Vigilance Gate");
      if (vigilance.warningMessage) blockingReasons.push(vigilance.warningMessage);
      correctiveActions.push("Complete >= 3.0s supervisor review with explicit attestation.");
      if (!recommendedEscalationTier) recommendedEscalationTier = 2;
    }
  } else if (actionType === "AUTHORIZE_PERMIT_TO_WORK") {
    const loto = Boolean(context.lotoVerified);
    const gasFree = Boolean(context.gasFreeTestPassed);
    const contractorOk = Boolean(context.contractorCompetenceMedicalsOk);

    if (!loto) {
      violatedClauses.push("ISO 45001:2018 Cl. 8.1.4 & OHSA Sec 8 — Lock-Out / Tag-Out (LOTO) Isolation");
      blockingReasons.push("Electrical & dispenser mechanical Lock-Out / Tag-Out (LOTO) isolation not verified.");
      correctiveActions.push("Apply physical LOTO locks and verify zero-energy state on dispenser/electrical circuit.");
      severity = "CRITICAL";
    }
    if (!gasFree) {
      violatedClauses.push("SANS 10089-3, SANS 10087-1:2026 & UK HSE DSEAR — LEL Gas-Free Test");
      blockingReasons.push(
        "Calibrated LEL gas-free atmosphere test is missing or failed for non-routine forecourt/tank work."
      );
      correctiveActions.push("Perform calibrated LEL (<10%) gas-free vapour test and log meter reading.");
      severity = "CRITICAL";
    }
    if (!contractorOk) {
      violatedClauses.push("OHSA Act 85 of 1993 Sec 9 & ISO 45001 Cl. 8.1.4.2 — Contractor Competence & Medicals");
      blockingReasons.push("Contractor statutory competence certificates and fitness medicals are unverified.");
      correctiveActions.push("Verify valid contractor medical fitness & petroleum maintenance accreditation.");
      if (severity !== "CRITICAL") severity = "HIGH";
    }

    vigilance = evaluateHumanVigilance({
      dwellMs: context.reviewDwellMs ?? (hasDwellCheck ? 0 : 3500),
      attestationChecked: Boolean(context.humanAttested ?? true),
      requiresReasonCode: false,
      actorId: context.actorId,
    });

    if (hasDwellCheck && !vigilance.passed) {
      violatedClauses.push("ISO/IEC 42001 A.6.2.6 — Human PTW Review Gate");
      if (vigilance.warningMessage) blockingReasons.push(vigilance.warningMessage);
      correctiveActions.push("Hold >= 3.0s human review with explicit PTW attestation.");
    }

    if (blockingReasons.length > 0) {
      recommendedEscalationTier = 3;
    }
  } else if (actionType === "CLOSE_HAZARD_OR_INCIDENT") {
    const evidence = context.correctiveActionEvidence?.trim() || "";
    const hasSection162 = Boolean(context.section162Signoff);
    const hasOfficerId = Boolean(context.officerId?.trim() || context.officerName?.trim());

    if (evidence.length < 12) {
      violatedClauses.push("SANS 10049 / OHSA Sec 24 & ISO 45001 Cl. 10.2 — Corrective Action Evidence");
      blockingReasons.push(
        "Corrective action verification evidence is missing or insufficient (minimum 12 characters required)."
      );
      correctiveActions.push(
        "Record verified containment, equipment replacement/tag details, or inspection clearance evidence."
      );
      severity = context.severity ?? "HIGH";
    }

    if (!hasSection162 || !hasOfficerId) {
      violatedClauses.push("OHSA Act 85 of 1993 Sec 16.2 — Appointee / H&S Officer Sign-Off");
      blockingReasons.push("Section 16.2 Appointee / H&S Officer sign-off and ID are required to close hazard.");
      correctiveActions.push("Obtain Section 16.2 Appointee or H&S Officer review and badge ID.");
      severity = context.severity ?? "CRITICAL";
    }

    vigilance = evaluateHumanVigilance({
      dwellMs: context.reviewDwellMs ?? 0,
      attestationChecked: Boolean(context.humanAttested ?? hasSection162),
      requiresReasonCode: true,
      reasonCode: context.overrideReasonCode,
      actorId: context.officerId ?? context.actorId,
    });

    if (!vigilance.passed) {
      violatedClauses.push("ISO/IEC 42001 A.6.2.6 & OHSA Sec 16.2 — Anti-Rubber-Stamp Closure Gate");
      if (vigilance.warningMessage) blockingReasons.push(vigilance.warningMessage);
      correctiveActions.push(
        "Review hazard evidence for >= 3.0 seconds, select a statutory reason code, and confirm human attestation."
      );
      severity = context.severity ?? "HIGH";
    }

    if (blockingReasons.length > 0) {
      recommendedEscalationTier = 3;
    }
  } else if (
    actionType === "CLEAR_WETSTOCK_VARIANCE" ||
    actionType === "CLEAR_CRITICAL_WETSTOCK_OR_LEAK"
  ) {
    const thresholdPct = context.statutoryThresholdPct ?? DEFAULT_VARIANCE_THRESHOLD_PCT;
    const variancePct = Math.abs(context.variancePct ?? 0);
    const exceedsThreshold = variancePct > thresholdPct;
    const hasLeakAlert = Boolean(context.vapourOrLeakAlert);

    if (hasLeakAlert) {
      violatedClauses.push("SANS 10089-3 & API RP 754 — Active Vapour / Leak Alert");
      blockingReasons.push(
        "Unresolved UST vapour or underground leak alert active — zero-override FAIL_CLOSED lock enforced."
      );
      correctiveActions.push(
        "Isolate affected tank/line, conduct certified tightness check, and log Section 16.2 clearance."
      );
      severity = "CRITICAL";
    }

    if (exceedsThreshold) {
      const hasDoc = Boolean(context.documentedInvestigation);
      const hasCause = Boolean(context.rootCause?.trim());
      const hasNote = Boolean(context.investigationNote?.trim());
      const attested = Boolean(context.supervisorAttested ?? context.humanAttested);
      const hasSupId = Boolean(context.supervisorId?.trim() || context.actorId?.trim());

      if (!hasDoc || !hasCause || !hasNote) {
        violatedClauses.push("SANS 10089-3 — Wetstock Variance Root-Cause Investigation");
        blockingReasons.push(
          `Wetstock variance (${variancePct.toFixed(2)}%) exceeds statutory ±${thresholdPct.toFixed(
            2
          )}% threshold without complete documented root-cause investigation.`
        );
        correctiveActions.push(
          "Log mandatory root-cause classification and physical dipstick/ATG verification note."
        );
        if (severity !== "CRITICAL") {
          severity = variancePct > thresholdPct * 2 ? "CRITICAL" : "HIGH";
        }
      }

      if (!attested || !hasSupId) {
        violatedClauses.push("OHSA Act 85 of 1993 Sec 16.2 — Supervisor Variance Clearance Sign-Off");
        blockingReasons.push("Authorized supervisor ID and attestation are required to clear variance.");
        correctiveActions.push("Provide authorized Supervisor / Section 16.2 ID and human attestation.");
        if (severity === "MEDIUM") severity = "HIGH";
      }
    }

    vigilance = evaluateHumanVigilance({
      dwellMs: context.reviewDwellMs ?? (hasDwellCheck ? 0 : 3500),
      attestationChecked: Boolean(context.humanAttested ?? context.supervisorAttested),
      requiresReasonCode: Boolean(context.overrideReasonCode !== undefined),
      reasonCode: context.overrideReasonCode,
      actorId: context.supervisorId ?? context.actorId,
    });

    if (!vigilance.passed) {
      violatedClauses.push("OHSA Sec 8 & ISO/IEC 42001 A.6.2.6 — Anti-Rubber-Stamp Variance Sign-Off Gate");
      if (vigilance.warningMessage) blockingReasons.push(vigilance.warningMessage);
      correctiveActions.push("Review wetstock figures for >= 3.0 seconds and confirm attestation checkbox.");
      if (severity === "MEDIUM") severity = "HIGH";
    }

    if (blockingReasons.length > 0) {
      recommendedEscalationTier = severity === "CRITICAL" ? 3 : 2;
    }
  }

  const allowed = blockingReasons.length === 0;
  const verdict: GateVerdict = allowed ? "APPROVED" : "BLOCKED_PRE_EXECUTION";
  const authority = allowed
    ? tagDecisionAuthority("HUMAN_STATUTORY_AUTHORITY", `Verified ${actionType}`, countryCode)
    : tagDecisionAuthority("DETERMINISTIC_POLICY_GATE", `FAIL_CLOSED on ${actionType}`, countryCode);

  return {
    allowed,
    verdict,
    mode: "FAIL_CLOSED",
    actionType,
    irreversibilityTier,
    zeroOverrideEnforced,
    countryCode,
    authority,
    standardsCrosswalk,
    statutoryReference,
    violatedClauses: Array.from(new Set(violatedClauses)),
    blockingReasons,
    mandatoryCorrectiveAction: allowed
      ? "All deterministic statutory prerequisites and human vigilance checks satisfied."
      : Array.from(new Set(correctiveActions)).join(" "),
    severity: allowed ? "MEDIUM" : severity,
    recommendedEscalationTier: allowed ? null : recommendedEscalationTier ?? 2,
    autoCreateCapa: !allowed,
    vigilance,
    evaluatedAt,
  };
}
