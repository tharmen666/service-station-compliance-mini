/**
 * Pillar 4: Anti-Automation-Bias Human Intervention Gates
 * Prevents "human-as-a-rubber-stamp" blind approvals via minimum review dwell-time checks,
 * explicit attestation confirmation, mandatory statutory reason codes, and vigilance telemetry.
 */

export const MIN_REVIEW_DWELL_MS = 3000;

export interface OverrideReasonOption {
  code: string;
  label: string;
  statutoryNote: string;
}

export const OVERRIDE_REASON_CODES: readonly OverrideReasonOption[] = [
  {
    code: "PHYSICAL_VERIFICATION_COMPLETE",
    label: "Physical Forecourt Verification Completed",
    statutoryNote: "OHSA Act 85 of 1993 Sec 8(2) — Physical hazard control verified on-site.",
  },
  {
    code: "CALIBRATED_RETEST_CONFIRMED",
    label: "Calibrated Re-Test / Dipstick Cross-Check Confirmed",
    statutoryNote: "SANS 10089-3 — Secondary physical measurement reconciled within tolerance.",
  },
  {
    code: "SECTION_16_2_CONTAINMENT_VERIFIED",
    label: "Section 16.2 Appointee Containment & Isolation Verified",
    statutoryNote: "OHSA Act 85 of 1993 Sec 16.2 — Management control & spill containment confirmed.",
  },
  {
    code: "EQUIPMENT_REPLACED_AND_TAGGED",
    label: "Safety Equipment Replaced, Pressure-Checked & Tagged",
    statutoryNote: "SANS 10049 / SANS 10087-1 — Certified fire/spill equipment restored to service.",
  },
  {
    code: "REGULATORY_INSPECTOR_CLEARANCE",
    label: "Authorized Inspector / HES Directorate Clearance Logged",
    statutoryNote: "Regulation R638 / Regional Petroleum Inspectorate clearance reference recorded.",
  },
];

export interface VigilanceInput {
  dwellMs: number;
  attestationChecked: boolean;
  requiresReasonCode?: boolean;
  reasonCode?: string;
  actorId?: string;
}

export interface VigilanceEvaluation {
  passed: boolean;
  rubberStampBlocked: boolean;
  dwellMs: number;
  minDwellMs: number;
  attestationConfirmed: boolean;
  reasonCodeValid: boolean;
  warningMessage: string | null;
}

export interface VigilanceTelemetryEvent {
  id: string;
  timestamp: string;
  actionType: string;
  actorId: string;
  dwellMs: number;
  passed: boolean;
  rubberStampBlocked: boolean;
  reasonCode?: string;
}

export interface VigilanceTelemetrySummary {
  totalReviews: number;
  verifiedActiveReviews: number;
  blockedRubberStamps: number;
  avgDwellMs: number;
  vigilanceScorePct: number;
  statusBand: "HIGH_VIGILANCE" | "MODERATE" | "AT_RISK";
}

const VALID_REASON_CODES = new Set(OVERRIDE_REASON_CODES.map((r) => r.code));

export function evaluateHumanVigilance(input: VigilanceInput): VigilanceEvaluation {
  const dwellMs = Math.max(0, Math.round(input.dwellMs));
  const requiresReasonCode = Boolean(input.requiresReasonCode);
  const trimmedReason = input.reasonCode?.trim() || "";
  const reasonCodeValid = !requiresReasonCode || VALID_REASON_CODES.has(trimmedReason);
  const attestationConfirmed = Boolean(input.attestationChecked);
  const rubberStampBlocked = dwellMs < MIN_REVIEW_DWELL_MS;

  const warnings: string[] = [];
  if (rubberStampBlocked) {
    warnings.push(
      `Anti-Rubber-Stamp Gate triggered: active review dwell time was ${(dwellMs / 1000).toFixed(
        1
      )}s (minimum ${(MIN_REVIEW_DWELL_MS / 1000).toFixed(
        0
      )}s required under OHSA Sec 8 & Sec 16.2 active supervision duties).`
    );
  }
  if (!attestationConfirmed) {
    warnings.push(
      "Explicit human statutory attestation checkbox is required prior to execution."
    );
  }
  if (!reasonCodeValid) {
    warnings.push(
      "A mandatory statutory override/closure reason code must be selected."
    );
  }

  return {
    passed: !rubberStampBlocked && attestationConfirmed && reasonCodeValid,
    rubberStampBlocked,
    dwellMs,
    minDwellMs: MIN_REVIEW_DWELL_MS,
    attestationConfirmed,
    reasonCodeValid,
    warningMessage: warnings.length > 0 ? warnings.join(" ") : null,
  };
}

export function computeVigilanceTelemetry(
  events: VigilanceTelemetryEvent[]
): VigilanceTelemetrySummary {
  if (events.length === 0) {
    return {
      totalReviews: 0,
      verifiedActiveReviews: 0,
      blockedRubberStamps: 0,
      avgDwellMs: 0,
      vigilanceScorePct: 100,
      statusBand: "HIGH_VIGILANCE",
    };
  }

  const totalReviews = events.length;
  const verifiedActiveReviews = events.filter((e) => e.passed && !e.rubberStampBlocked).length;
  const blockedRubberStamps = events.filter((e) => e.rubberStampBlocked).length;
  const avgDwellMs = Math.round(
    events.reduce((acc, e) => acc + Math.max(0, e.dwellMs), 0) / totalReviews
  );
  const vigilanceScorePct = Math.round((verifiedActiveReviews / totalReviews) * 100);
  const statusBand: VigilanceTelemetrySummary["statusBand"] =
    vigilanceScorePct >= 75 ? "HIGH_VIGILANCE" : vigilanceScorePct >= 50 ? "MODERATE" : "AT_RISK";

  return {
    totalReviews,
    verifiedActiveReviews,
    blockedRubberStamps,
    avgDwellMs,
    vigilanceScorePct,
    statusBand,
  };
}

