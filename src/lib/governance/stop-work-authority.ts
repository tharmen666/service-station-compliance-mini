/**
 * Pillar 3: Frontline Worker Stop-Work Authority (SWA) & Anti-Suppression Lock
 * Aligned to ISO 45001:2018 Clause 5.4 & South African OHSA Act 85 of 1993 Section 14.
 * Anti-Suppression Rule: Blocks any single site supervisor from deleting, dismissing,
 * or overriding an active SWA without dual sign-off from H&S Representative AND Section 16.2 Appointee.
 */

import type { Lang } from "../types";
import { evaluateHumanVigilance } from "./human-vigilance";
import {
  resolveStandardsCrosswalk,
  type GovernanceCountryCode,
  type StandardsCrosswalk,
} from "./standards-authority";

export interface SwaLocalizedCopy {
  buttonLabel: string;
  activeBadge: string;
  antiSuppressionNotice: string;
}

export const SWA_LABELS: Record<Lang, SwaLocalizedCopy> = {
  "en-ZA": {
    buttonLabel: "WORKER STOP-WORK AUTHORITY (SWA) — FREEZE BAY / PUMP",
    activeBadge: "SWA_ACTIVE_LOCK · ANTI-SUPPRESSION ENFORCED",
    antiSuppressionNotice:
      "ISO 45001 Cl. 5.4 & OHSA Sec 14: Single supervisor cannot dismiss or override; requires dual H&S Rep + Section 16.2 sign-off.",
  },
  "en-KE": {
    buttonLabel: "WORKER STOP-WORK AUTHORITY (SWA) — FREEZE BAY / PUMP",
    activeBadge: "SWA_ACTIVE_LOCK · ANTI-SUPPRESSION ENFORCED",
    antiSuppressionNotice:
      "ISO 45001 Cl. 5.4 & OSHA 2007: Single supervisor cannot dismiss or override; requires dual H&S Rep + Section 16.2 sign-off.",
  },
  "en-GH": {
    buttonLabel: "WORKER STOP-WORK AUTHORITY (SWA) — FREEZE BAY / PUMP",
    activeBadge: "SWA_ACTIVE_LOCK · ANTI-SUPPRESSION ENFORCED",
    antiSuppressionNotice:
      "ISO 45001 Cl. 5.4: Single supervisor cannot dismiss or override; requires dual H&S Rep + Site Manager sign-off.",
  },
  sw: {
    buttonLabel: "MAMLAKA YA MFANYAKAZI KUSIMAMISHA KAZI (SWA) — FUNGA PAMPU",
    activeBadge: "SWA_ACTIVE_LOCK · KUZUIA UKANDAMIZAJI",
    antiSuppressionNotice:
      "ISO 45001 Kifungu 5.4: Msimamizi mmoja hawezi kufuta SWA; saini mbili (Mwakilishi wa Afya na Meneja) zinahitajika.",
  },
  zu: {
    buttonLabel: "IGUNYA LOMSEBENZI LOKUMISA UMSEBENZI (SWA) — VALA IPHAMPU",
    activeBadge: "SWA_ACTIVE_LOCK · UKUVIKELA UKUCINDEZELA",
    antiSuppressionNotice:
      "ISO 45001 Cl. 5.4 & OHSA Sec 14: Isuphavayiza eyodwa ayikwazi ukucisha i-SWA; kudingeka ababili (H&S Rep + Section 16.2).",
  },
  st: {
    buttonLabel: "MATLA A MOSEBETSI A HO EMISA MOSEBETSI (SWA) — NOTLELA POMPO",
    activeBadge: "SWA_ACTIVE_LOCK · THIBELO YA KHATELLO",
    antiSuppressionNotice:
      "ISO 45001 Cl. 5.4 & OHSA Sec 14: Mookamedi a le mong a ke ke a hlakola SWA; ho hlokahala mesaeno e mmedi (H&S Rep + Sec 16.2).",
  },
  af: {
    buttonLabel: "WERKER STOP-WERK GESAG (SWA) — SLUIT POMP / BAAI",
    activeBadge: "SWA_ACTIVE_LOCK · TEEN-ONDERDRUKKING AKTIEF",
    antiSuppressionNotice:
      "ISO 45001 Kl. 5.4 & OHSA Art. 14: Enkele toesighouer kan nie SWA ophef nie; dubbele H&S Rep + Art. 16.2 handtekening vereis.",
  },
  rw: {
    buttonLabel: "UBURENGANZIRA BW'UMUKOZI BWO GUHAGARIKA AKAZI (SWA) — FUNGA IPOMPO",
    activeBadge: "SWA_ACTIVE_LOCK · KURWANYA IHONYORA",
    antiSuppressionNotice:
      "ISO 45001 Cl. 5.4: Umugenzuzi umwe ntashobora gukuraho SWA; hakenewe imikono ibiri y'abagenzuzi.",
  },
};

export interface SwaSuppressionAttempt {
  ts: string;
  actorId: string;
  attemptedAction: "DELETE" | "DISMISS" | "SINGLE_OVERRIDE";
  blocked: true;
  reason: string;
  statutoryReference: string;
}

export interface StopWorkOrder {
  swaId: string;
  siteCode: string;
  countryCode: GovernanceCountryCode;
  bayOrAsset: string;
  hazardDescription: string;
  triggeredByActorId: string;
  triggeredAt: string;
  status: "SWA_ACTIVE_LOCK" | "DUAL_VERIFIED_RELEASED";
  frozenAssets: string[];
  antiSuppressionEnforced: true;
  crosswalk: StandardsCrosswalk;
  suppressionAttempts: SwaSuppressionAttempt[];
  linkedReceiptId?: string;
  linkedCapaId?: string;
  dualSignoff?: {
    hsRepId: string;
    section162Id: string;
    evidence: string;
    releasedAt: string;
    releaseReceiptId: string;
  };
}

export interface SwaReleaseEvaluation {
  allowed: boolean;
  verdict: "APPROVED" | "BLOCKED_PRE_EXECUTION";
  antiSuppressionBlocked: boolean;
  reasons: string[];
  statutoryReference: string;
}

export function triggerStopWorkAuthority(params: {
  swaId?: string;
  siteCode: string;
  countryCode: GovernanceCountryCode;
  bayOrAsset: string;
  hazardDescription: string;
  triggeredByActorId: string;
  frozenAssets?: string[];
  linkedReceiptId?: string;
  linkedCapaId?: string;
}): StopWorkOrder {
  const triggeredAt = new Date().toISOString();
  const swaId =
    params.swaId ??
    `SWA-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

  return {
    swaId,
    siteCode: params.siteCode,
    countryCode: params.countryCode,
    bayOrAsset: params.bayOrAsset,
    hazardDescription: params.hazardDescription,
    triggeredByActorId: params.triggeredByActorId,
    triggeredAt,
    status: "SWA_ACTIVE_LOCK",
    frozenAssets: params.frozenAssets ?? [params.bayOrAsset],
    antiSuppressionEnforced: true,
    crosswalk: resolveStandardsCrosswalk("STOP_WORK_AUTHORITY", params.countryCode),
    suppressionAttempts: [],
    linkedReceiptId: params.linkedReceiptId,
    linkedCapaId: params.linkedCapaId,
  };
}

export function evaluateSwaReleaseOrDismissal(
  order: StopWorkOrder,
  attempt: {
    attemptedAction: "DELETE" | "DISMISS" | "SINGLE_OVERRIDE" | "DUAL_RELEASE";
    actorId: string;
    hsRepId?: string;
    section162Id?: string;
    evidence?: string;
    dwellMs?: number;
    attestationChecked?: boolean;
  }
): SwaReleaseEvaluation {
  const crosswalk = resolveStandardsCrosswalk("STOP_WORK_AUTHORITY", order.countryCode);
  const reasons: string[] = [];
  let antiSuppressionBlocked = false;

  if (
    attempt.attemptedAction === "DELETE" ||
    attempt.attemptedAction === "DISMISS" ||
    attempt.attemptedAction === "SINGLE_OVERRIDE"
  ) {
    antiSuppressionBlocked = true;
    reasons.push(
      `ANTI_SUPPRESSION_ENFORCED: Single actor (${attempt.actorId}) cannot ${attempt.attemptedAction.toLowerCase()} active Stop-Work Order ${order.swaId} under ISO 45001 Cl. 5.4 & OHSA Sec 14.`
    );
  } else {
    const hsRep = attempt.hsRepId?.trim() || "";
    const sec162 = attempt.section162Id?.trim() || "";
    const evidence = attempt.evidence?.trim() || "";

    if (!hsRep || !sec162) {
      antiSuppressionBlocked = true;
      reasons.push(
        "Dual sign-off required: both H&S Representative ID and Section 16.2 Appointee ID must be supplied."
      );
    } else if (hsRep.toLowerCase() === sec162.toLowerCase()) {
      antiSuppressionBlocked = true;
      reasons.push(
        "ANTI_SUPPRESSION_ENFORCED: H&S Representative and Section 16.2 Appointee must be two distinct individuals."
      );
    }

    if (evidence.length < 12) {
      reasons.push(
        "Verified corrective hazard abatement evidence (min 12 chars) is required before lifting SWA lock."
      );
    }

    const vigilance = evaluateHumanVigilance({
      dwellMs: attempt.dwellMs ?? 0,
      attestationChecked: Boolean(attempt.attestationChecked),
      requiresReasonCode: false,
      actorId: sec162 || attempt.actorId,
    });

    if (!vigilance.passed && vigilance.warningMessage) {
      reasons.push(vigilance.warningMessage);
    }
  }

  return {
    allowed: reasons.length === 0,
    verdict: reasons.length === 0 ? "APPROVED" : "BLOCKED_PRE_EXECUTION",
    antiSuppressionBlocked,
    reasons,
    statutoryReference: `${crosswalk.iso45001Clause} | ${crosswalk.statutoryCitation}`,
  };
}

