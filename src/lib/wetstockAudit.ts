import type { ShiftRecon } from "./calc";
import { appendLedger } from "./ledger";
import { sha256Hex } from "./sha256";
import type {
  Delivery,
  InvestigationCause,
  InvestigationFollowUpStatus,
  LedgerEntry,
  RecordedWaybillEntry,
  Role,
  Shift,
  VarianceAuditRecord,
} from "./types";

export function normalizeWaybillKey(siteCode: string, waybillNo: string): string {
  const cleanSite = String(siteCode || "DEFAULT").trim().toUpperCase();
  const cleanWb = String(waybillNo || "").trim().toUpperCase();
  return `${cleanSite}::${cleanWb}`;
}

export function seedRecordedWaybillsFromShifts(
  siteCode: string,
  shifts: Shift[]
): RecordedWaybillEntry[] {
  const byKey = new Map<string, RecordedWaybillEntry>();
  const cleanSite = String(siteCode || "DEFAULT").trim().toUpperCase();
  for (const sh of shifts) {
    for (const d of sh.deliveries ?? []) {
      const wb = String(d.waybillNo || "").trim();
      if (!wb) continue;
      const key = normalizeWaybillKey(cleanSite, wb);
      if (!byKey.has(key)) {
        byKey.set(key, {
          key,
          siteCode: cleanSite,
          waybillNo: wb,
          shiftId: sh.id,
          tankId: d.tankId,
          deliveredL: Math.max(0, Math.round((d.postDropL - d.preDropL) * 10) / 10),
          recordedAt: sh.closedAt ?? sh.openedAt,
        });
      }
    }
  }
  return Array.from(byKey.values());
}

export function mergeRecordedWaybills(
  existing: RecordedWaybillEntry[] | undefined,
  incoming: RecordedWaybillEntry[]
): RecordedWaybillEntry[] {
  const byKey = new Map<string, RecordedWaybillEntry>();
  for (const item of existing ?? []) {
    if (item && item.key) byKey.set(item.key, item);
  }
  for (const item of incoming) {
    if (item && item.key && !byKey.has(item.key)) {
      byKey.set(item.key, item);
    }
  }
  return Array.from(byKey.values());
}

export function validateWaybillUniqueness(params: {
  siteCode: string;
  shiftId: string;
  waybillNo: string;
  tankId: string;
  preDropL: number;
  postDropL: number;
  existingShiftDeliveries: Delivery[];
  recordedWaybills: RecordedWaybillEntry[];
}): { ok: true; key: string } | { ok: false; code: "DUPLICATE_WAYBILL" | "WAYBILL_REQUIRED"; error: string } {
  const cleanSite = String(params.siteCode || "DEFAULT").trim().toUpperCase();
  const cleanWb = String(params.waybillNo || "").trim();
  if (!cleanWb) {
    return {
      ok: false,
      code: "WAYBILL_REQUIRED",
      error: "WAYBILL_REQUIRED: A waybill / delivery note number is required so each offload can only be applied once.",
    };
  }
  const key = normalizeWaybillKey(cleanSite, cleanWb);

  if (cleanWb) {
    const persistedDup = (params.recordedWaybills ?? []).find((w) => w.key === key);
    if (persistedDup) {
      return {
        ok: false,
        code: "DUPLICATE_WAYBILL",
        error: `DUPLICATE_WAYBILL: Waybill "${cleanWb}" has already been recorded for station ${cleanSite} (shift ${persistedDup.shiftId}, tank ${persistedDup.tankId}). Duplicate offloads cannot be re-applied.`,
      };
    }

    const shiftDup = (params.existingShiftDeliveries ?? []).find(
      (d) => normalizeWaybillKey(cleanSite, d.waybillNo) === key
    );
    if (shiftDup) {
      return {
        ok: false,
        code: "DUPLICATE_WAYBILL",
        error: `DUPLICATE_WAYBILL: Waybill "${cleanWb}" is already logged on active shift ${params.shiftId} (tank ${shiftDup.tankId}).`,
      };
    }
  }

  const identicalDup = (params.existingShiftDeliveries ?? []).find(
    (d) =>
      d.tankId === params.tankId &&
      d.preDropL === params.preDropL &&
      d.postDropL === params.postDropL &&
      String(d.waybillNo || "").trim().toUpperCase() === cleanWb.toUpperCase()
  );
  if (identicalDup) {
    return {
      ok: false,
      code: "DUPLICATE_WAYBILL",
      error: `DUPLICATE_WAYBILL: Identical delivery record for ${params.tankId} (${params.preDropL} -> ${params.postDropL} L) is already recorded in shift ${params.shiftId}.`,
    };
  }

  return { ok: true, key };
}

export function createRecordedWaybillEntry(params: {
  siteCode: string;
  shiftId: string;
  waybillNo: string;
  tankId: string;
  deliveredL: number;
  recordedAt?: string;
}): RecordedWaybillEntry {
  const cleanSite = String(params.siteCode || "DEFAULT").trim().toUpperCase();
  const cleanWb = String(params.waybillNo || "").trim();
  return {
    key: normalizeWaybillKey(cleanSite, cleanWb),
    siteCode: cleanSite,
    waybillNo: cleanWb,
    shiftId: params.shiftId,
    tankId: params.tankId,
    deliveredL: Math.max(0, Math.round(params.deliveredL * 10) / 10),
    recordedAt: params.recordedAt ?? new Date().toISOString(),
  };
}

/** Single source of truth for whether a shift handover leaves an open variance investigation. */
export function shiftHasOpenVariance(recon: ShiftRecon): boolean {
  return (
    recon.locked ||
    recon.tanks.some((t) => t.locked) ||
    Math.abs(recon.shortfall) > recon.cashThreshold
  );
}

export interface CloseShiftHandoverInput {
  siteCode: string;
  stationName?: string;
  shift: Shift;
  recon: ShiftRecon;
  handoverClosedBy: string;
  handoverSupervisorId?: string;
  handoverRole: Role;
  assignedOwner: string;
  preliminaryCause?: InvestigationCause;
  preliminaryNote?: string;
  governanceReceiptId?: string;
  ledger: LedgerEntry[];
}

export interface CloseShiftHandoverResult {
  closedShift: Shift;
  auditRecord: VarianceAuditRecord;
  nextLedger: LedgerEntry[];
}

/**
 * Decouples shift handover closure from variance investigation resolution.
 * When any discrepancy / trigger breach exists, this ALWAYS emits
 * `VARIANCE_OPEN_INVESTIGATION` — NEVER `VARIANCE_RESOLVED`.
 */
export function closeShiftHandover(input: CloseShiftHandoverInput): CloseShiftHandoverResult {
  const ts = new Date().toISOString();
  const hasOpenVariance = shiftHasOpenVariance(input.recon);

  const measuredVariances = input.recon.tanks
    .map((t) => t.varianceL)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const varianceLitres =
    measuredVariances.length > 0
      ? Math.round(measuredVariances.reduce((s, v) => s + v, 0) * 10) / 10
      : 0;

  const tankVarianceValue = input.recon.tanks.reduce(
    (s, t) => s + (t.varianceValue !== null && Number.isFinite(t.varianceValue) ? t.varianceValue : 0),
    0
  );
  const cashImpact =
    Math.abs(input.recon.shortfall) > input.recon.cashThreshold ? -input.recon.shortfall : 0;
  const varianceValue = Math.round((tankVarianceValue + cashImpact) * 100) / 100;

  const eventType: VarianceAuditRecord["eventType"] = hasOpenVariance
    ? "VARIANCE_OPEN_INVESTIGATION"
    : "SHIFT_HANDOVER_CLOSED_CLEAN";
  const followUpStatus: InvestigationFollowUpStatus = hasOpenVariance
    ? "OPEN_INVESTIGATION"
    : "NONE";

  const cleanClosedBy = input.handoverClosedBy.trim() || "Shift Supervisor";
  const cleanSupId = input.handoverSupervisorId?.trim() || undefined;
  const cleanOwner =
    input.assignedOwner.trim() || cleanClosedBy || "Section 16.2 Site Supervisor";

  const sha256Seal = sha256Hex(
    JSON.stringify({
      shiftId: input.shift.id,
      siteCode: input.siteCode,
      stationName: input.stationName,
      gaugingMode: input.recon.gaugingMode,
      closedAt: ts,
      handoverClosedBy: cleanClosedBy,
      handoverSupervisorId: cleanSupId,
      role: input.handoverRole,
      eventType,
      followUpStatus,
      assignedOwner: cleanOwner,
      varianceLitres,
      varianceValue,
      tanks: input.recon.tanks.map((r) => ({
        tankId: r.tankId,
        theoreticalL: r.theoreticalL,
        closingL: r.closingL,
        varianceL: r.varianceL,
        waterMm: r.waterMm,
      })),
      triggers: input.recon.triggers.map((tr) => ({ id: tr.id, status: tr.status })),
    })
  );

  const auditRecordId = `VAR-${input.siteCode}-${input.shift.id}-${Date.now().toString(36).toUpperCase()}`.replace(
    /[^A-Z0-9-]/gi,
    ""
  );

  const preliminaryCause = input.preliminaryCause ?? input.shift.investigation?.cause;
  const preliminaryNote =
    input.preliminaryNote?.trim() || input.shift.investigation?.note || undefined;

  const auditRecord: VarianceAuditRecord = {
    id: auditRecordId,
    siteCode: input.siteCode,
    shiftId: input.shift.id,
    handoverClosedAt: ts,
    handoverClosedBy: cleanClosedBy,
    handoverSupervisorId: cleanSupId,
    eventType,
    assignedOwner: cleanOwner,
    varianceLitres,
    varianceValue,
    currency: input.recon.currency,
    followUpStatus,
    preliminaryCause,
    preliminaryNote,
    sha256Seal,
  };

  const closingLForNext =
    input.recon.gaugingMode === "ATG"
      ? { ...input.shift.closingL, ...input.shift.atgL }
      : input.shift.closingL;

  const updatedInvestigation =
    hasOpenVariance && preliminaryCause && preliminaryNote
      ? {
          cause: preliminaryCause,
          note: preliminaryNote,
          role: input.handoverRole,
          ts,
          assignedOwner: cleanOwner,
          followUpStatus,
        }
      : input.shift.investigation
        ? {
            ...input.shift.investigation,
            assignedOwner: cleanOwner,
            followUpStatus,
          }
        : null;

  const closedShift: Shift = {
    ...input.shift,
    status: "CLOSED",
    closedAt: ts,
    closingL: closingLForNext,
    investigation: updatedInvestigation,
    signOff: {
      name: cleanClosedBy,
      supervisorId: cleanSupId,
      role: input.handoverRole,
      ts,
      hash: sha256Seal,
    },
  };

  let nextLedger = appendLedger(
    input.ledger,
    input.handoverRole,
    "SHIFT_CLOSED",
    `Shift ${input.shift.id} handover closed & sealed by ${cleanClosedBy}${cleanSupId ? ` (${cleanSupId})` : ""} [${followUpStatus}]`,
    {
      shiftId: input.shift.id,
      siteCode: input.siteCode,
      supervisorId: cleanSupId,
      signOffHash: sha256Seal,
      governanceReceiptId: input.governanceReceiptId,
      auditRecordId,
      followUpStatus,
      assignedOwner: cleanOwner,
      varianceLitres,
      varianceValue,
      currency: input.recon.currency,
    }
  );

  if (hasOpenVariance) {
    nextLedger = appendLedger(
      nextLedger,
      input.handoverRole,
      "VARIANCE_OPEN_INVESTIGATION",
      `Shift ${input.shift.id} closed with open variance (${varianceLitres} L / ${input.recon.currency} ${varianceValue}). Assigned owner: ${cleanOwner}`,
      {
        auditRecordId,
        shiftId: input.shift.id,
        siteCode: input.siteCode,
        assignedOwner: cleanOwner,
        varianceLitres,
        varianceValue,
        currency: input.recon.currency,
        followUpStatus: "OPEN_INVESTIGATION" as const,
        preliminaryCause,
        preliminaryNote,
        sha256Seal,
      }
    );
  }

  return { closedShift, auditRecord, nextLedger };
}

export interface ResolveVarianceInvestigationInput {
  record: VarianceAuditRecord;
  supervisorName: string;
  supervisorId: string;
  supervisorRole: Role;
  rootCause: InvestigationCause;
  correctiveAction: string;
  ledger: LedgerEntry[];
}

export function resolveVarianceInvestigation(input: ResolveVarianceInvestigationInput): {
  resolvedRecord: VarianceAuditRecord;
  nextLedger: LedgerEntry[];
} {
  if (input.supervisorRole !== "Supervisor" && input.supervisorRole !== "Station Manager") {
    throw new Error(
      "UNAUTHORIZED_ROLE: Only an authorized Supervisor or Station Manager can close a variance investigation."
    );
  }
  const supervisorName = input.supervisorName.trim();
  const supervisorId = input.supervisorId.trim();
  const correctiveAction = input.correctiveAction.trim();

  if (!supervisorName || !supervisorId) {
    throw new Error(
      "AUTHORIZED_SUPERVISOR_REQUIRED: Enter authorized Supervisor Name and Badge ID to resolve variance."
    );
  }
  if (!correctiveAction) {
    throw new Error(
      "CORRECTIVE_ACTION_REQUIRED: Document verified root-cause findings and corrective action before signing off."
    );
  }
  if (input.record.followUpStatus === "RESOLVED") {
    throw new Error(
      `ALREADY_RESOLVED: Variance investigation ${input.record.id} is already marked VARIANCE_RESOLVED.`
    );
  }

  const ts = new Date().toISOString();
  const resolutionHash = sha256Hex(
    JSON.stringify({
      auditRecordId: input.record.id,
      shiftId: input.record.shiftId,
      siteCode: input.record.siteCode,
      supervisorName,
      supervisorId,
      supervisorRole: input.supervisorRole,
      rootCause: input.rootCause,
      correctiveAction,
      resolvedAt: ts,
      priorSeal: input.record.sha256Seal,
    })
  );

  const resolvedRecord: VarianceAuditRecord = {
    ...input.record,
    eventType: "VARIANCE_RESOLVED",
    followUpStatus: "RESOLVED",
    resolvedBySupervisor: supervisorName,
    resolvedSupervisorId: supervisorId,
    resolvedSupervisorRole: input.supervisorRole,
    resolvedAt: ts,
    resolutionRootCause: input.rootCause,
    correctiveAction,
    resolutionHash,
  };

  const nextLedger = appendLedger(
    input.ledger,
    input.supervisorRole,
    "VARIANCE_RESOLVED",
    `Variance investigation resolved for shift ${input.record.shiftId} by ${supervisorName} (${supervisorId}) — ${input.rootCause}`,
    {
      auditRecordId: input.record.id,
      shiftId: input.record.shiftId,
      siteCode: input.record.siteCode,
      assignedOwner: input.record.assignedOwner,
      followUpStatus: "RESOLVED" as const,
      resolvedBySupervisor: supervisorName,
      resolvedSupervisorId: supervisorId,
      resolvedSupervisorRole: input.supervisorRole,
      rootCause: input.rootCause,
      correctiveAction,
      resolutionHash,
    }
  );

  return { resolvedRecord, nextLedger };
}

