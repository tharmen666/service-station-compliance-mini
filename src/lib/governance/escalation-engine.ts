/**
 * Pillar 3: Threshold-Driven, Time-Bound 4-Tier Statutory Escalation Ladder
 * Tier 1: Forecourt Attendant / Operator
 * Tier 2: Site / Shift Supervisor (SLA: 15 mins)
 * Tier 3: Section 16.2 Appointee / H&S Officer (SLA: 30 mins)
 * Tier 4: Executive HES / Petroleum Operator HQ (SLA: 60 mins)
 */

export type EscalationTier = 1 | 2 | 3 | 4;
export type EscalationSeverity = "MEDIUM" | "HIGH" | "CRITICAL";
export type EscalationStatus = "ACTIVE" | "ACKNOWLEDGED" | "ESCALATED" | "RESOLVED";

export interface EscalationTierMeta {
  tier: EscalationTier;
  roleTitle: string;
  slaMinutes: number;
  mandate: string;
}

export const ESCALATION_LADDER_TIERS: readonly EscalationTierMeta[] = [
  {
    tier: 1,
    roleTitle: "Forecourt Attendant / Operator",
    slaMinutes: 5,
    mandate: "Immediate pump isolation, spill kit deployment, and hazard perimeter control.",
  },
  {
    tier: 2,
    roleTitle: "Site / Shift Supervisor",
    slaMinutes: 15,
    mandate: "Critical hazard triage, shift lock enforcement, and dipstick/ATG verification (15m SLA).",
  },
  {
    tier: 3,
    roleTitle: "Section 16.2 Appointee / H&S Officer",
    slaMinutes: 30,
    mandate: "Statutory root-cause verification, CAPA assignment, and OHSA Sec 16.2 clearance (30m SLA).",
  },
  {
    tier: 4,
    roleTitle: "Executive HES / Petroleum Operator HQ",
    slaMinutes: 60,
    mandate: "Corporate HES command, regulatory notification (DMRE/EPRA/EWURA), and license protection (60m SLA).",
  },
];

export interface EscalationStepLog {
  ts: string;
  fromTier: EscalationTier;
  toTier: EscalationTier;
  actorId: string;
  note: string;
}

export interface EscalationRecord {
  id: string;
  siteCode: string;
  country: string;
  triggerType: string;
  title: string;
  statutoryReference: string;
  severity: EscalationSeverity;
  currentTier: EscalationTier;
  status: EscalationStatus;
  createdAt: string;
  slaMinutes: number;
  slaDueAt: string;
  acknowledgedAt?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  linkedReceiptId?: string;
  linkedCapaId?: string;
  history: EscalationStepLog[];
}

export function getTierMeta(tier: EscalationTier): EscalationTierMeta {
  return ESCALATION_LADDER_TIERS.find((t) => t.tier === tier) ?? ESCALATION_LADDER_TIERS[1];
}

export function createEscalation(params: {
  id?: string;
  siteCode: string;
  country: string;
  triggerType: string;
  title: string;
  statutoryReference: string;
  severity: EscalationSeverity;
  initialTier?: EscalationTier;
  targetTier: EscalationTier;
  actorId: string;
  note: string;
  linkedReceiptId?: string;
  linkedCapaId?: string;
  createdAt?: string;
}): EscalationRecord {
  const createdAt = params.createdAt ?? new Date().toISOString();
  const initialTier = params.initialTier ?? 1;
  const meta = getTierMeta(params.targetTier);
  const dueMs = new Date(createdAt).getTime() + meta.slaMinutes * 60 * 1000;
  const id =
    params.id ??
    `ESC-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  return {
    id,
    siteCode: params.siteCode,
    country: params.country,
    triggerType: params.triggerType,
    title: params.title,
    statutoryReference: params.statutoryReference,
    severity: params.severity,
    currentTier: params.targetTier,
    status: params.targetTier > initialTier ? "ESCALATED" : "ACTIVE",
    createdAt,
    slaMinutes: meta.slaMinutes,
    slaDueAt: new Date(dueMs).toISOString(),
    linkedReceiptId: params.linkedReceiptId,
    linkedCapaId: params.linkedCapaId,
    history: [
      {
        ts: createdAt,
        fromTier: initialTier,
        toTier: params.targetTier,
        actorId: params.actorId,
        note: params.note,
      },
    ],
  };
}

export function advanceEscalationTier(
  record: EscalationRecord,
  actorId: string,
  note?: string
): EscalationRecord {
  if (record.status === "RESOLVED" || record.currentTier >= 4) return record;
  const nextTier = Math.min(4, record.currentTier + 1) as EscalationTier;
  const meta = getTierMeta(nextTier);
  const nowIso = new Date().toISOString();
  const nextDue = new Date(Date.now() + meta.slaMinutes * 60 * 1000).toISOString();

  return {
    ...record,
    currentTier: nextTier,
    status: "ESCALATED",
    slaMinutes: meta.slaMinutes,
    slaDueAt: nextDue,
    history: [
      ...record.history,
      {
        ts: nowIso,
        fromTier: record.currentTier,
        toTier: nextTier,
        actorId,
        note: note || `Escalated to Tier ${nextTier} (${meta.roleTitle}, SLA ${meta.slaMinutes}m).`,
      },
    ],
  };
}

export function acknowledgeEscalation(
  record: EscalationRecord,
  actorId: string
): EscalationRecord {
  if (record.status === "RESOLVED") return record;
  const nowIso = new Date().toISOString();
  return {
    ...record,
    status: "ACKNOWLEDGED",
    acknowledgedAt: record.acknowledgedAt ?? nowIso,
    history: [
      ...record.history,
      {
        ts: nowIso,
        fromTier: record.currentTier,
        toTier: record.currentTier,
        actorId,
        note: `Acknowledged at Tier ${record.currentTier} (${getTierMeta(record.currentTier).roleTitle}).`,
      },
    ],
  };
}

export function resolveEscalation(
  record: EscalationRecord,
  actorId: string,
  note: string
): EscalationRecord {
  const nowIso = new Date().toISOString();
  return {
    ...record,
    status: "RESOLVED",
    resolvedAt: nowIso,
    resolvedBy: actorId,
    history: [
      ...record.history,
      {
        ts: nowIso,
        fromTier: record.currentTier,
        toTier: record.currentTier,
        actorId,
        note,
      },
    ],
  };
}

export function computeSlaCountdown(
  record: EscalationRecord,
  nowMs: number = Date.now()
): { remainingSec: number; formatted: string; isOverdue: boolean; pctRemaining: number } {
  if (record.status === "RESOLVED") {
    return { remainingSec: 0, formatted: "RESOLVED", isOverdue: false, pctRemaining: 100 };
  }
  const dueMs = new Date(record.slaDueAt).getTime();
  const diffSec = Math.floor((dueMs - nowMs) / 1000);
  const totalSec = Math.max(1, record.slaMinutes * 60);
  const isOverdue = diffSec < 0;
  const absSec = Math.abs(diffSec);
  const mins = Math.floor(absSec / 60);
  const secs = absSec % 60;
  const mmss = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  return {
    remainingSec: diffSec,
    formatted: isOverdue ? `OVERDUE +${mmss}` : `${mmss} left`,
    isOverdue,
    pctRemaining: isOverdue ? 0 : Math.min(100, Math.max(0, Math.round((diffSec / totalSec) * 100))),
  };
}

