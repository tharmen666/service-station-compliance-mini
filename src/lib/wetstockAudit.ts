import { type ShiftRecon, validateManualTankReading } from "./calc";
import { appendLedger } from "./ledger";
import { sha256Hex } from "./sha256";
import {
  buildCanonicalShiftSealPayload,
  computeShiftPayloadHash,
  isShiftSealed,
  sealShiftRecord,
} from "./shiftSeal";
import type {
  Delivery,
  InvestigationCause,
  InvestigationFollowUpStatus,
  LedgerEntry,
  PostSealAdjustment,
  RecordedWaybillEntry,
  Role,
  Shift,
  Tank,
  VarianceAuditRecord,
} from "./types";

export {
  buildCanonicalShiftSealPayload,
  computeShiftPayloadHash,
  isShiftSealed,
  sealShiftRecord,
};

export function guardShiftMutation(
  shift: Shift | null | undefined,
  action = "modify shift"
): { ok: true } | { ok: false; code: "SHIFT_SEALED_IMMUTABLE"; error: string } {
  if (!shift) return { ok: true };
  if (isShiftSealed(shift)) {
    return {
      ok: false,
      code: "SHIFT_SEALED_IMMUTABLE",
      error: `SHIFT_SEALED_IMMUTABLE: Shift ${shift.id} has status ${shift.status} and is cryptographically sealed. Cannot ${action} directly — submit a separate Post-Seal Adjustment entry instead.`,
    };
  }
  return { ok: true };
}

export function assertShiftMutable(shift: Shift | null | undefined, action = "modify shift"): void {
  const check = guardShiftMutation(shift, action);
  if (!check.ok) {
    throw new Error(check.error);
  }
}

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
  assertShiftMutable(input.shift, "seal shift handover");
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

  const cleanSite = String(input.siteCode || "DEFAULT").trim().toUpperCase();
  const cleanClosedBy = input.handoverClosedBy.trim() || "Shift Supervisor";
  const cleanSupId = input.handoverSupervisorId?.trim() || undefined;
  const cleanOwner =
    input.assignedOwner.trim() || cleanClosedBy || "Section 16.2 Site Supervisor";
  const approvedBy = cleanSupId ? `${cleanClosedBy} (${cleanSupId})` : cleanClosedBy;
  const sealRef = `SEAL-${cleanSite}-${input.shift.id}-${Date.now().toString(36).toUpperCase()}`.replace(
    /[^A-Z0-9-]/gi,
    ""
  );

  const auditRecordId = `VAR-${input.siteCode}-${input.shift.id}-${Date.now().toString(36).toUpperCase()}`.replace(
    /[^A-Z0-9-]/gi,
    ""
  );

  const preliminaryCause = input.preliminaryCause ?? input.shift.investigation?.cause;
  const preliminaryNote =
    input.preliminaryNote?.trim() || input.shift.investigation?.note || undefined;

  const closingLForNext =
    input.recon.gaugingMode === "ATG"
      ? { ...input.shift.closingL, ...input.shift.atgL }
      : { ...input.shift.closingL };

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

  const candidateShift: Shift = {
    ...input.shift,
    stationId: cleanSite,
    status: "CLOSED",
    closedAt: ts,
    closingL: closingLForNext,
    investigation: updatedInvestigation,
    sealRef,
    sealedAt: ts,
  };

  const { canonical, payloadHash, seal } = sealShiftRecord({
    stationId: cleanSite,
    shift: candidateShift,
    sealRef,
    approvedBy,
    sealedAt: ts,
  });

  const closedShift: Shift = {
    ...candidateShift,
    payloadHash,
    seal,
    signOff: {
      name: cleanClosedBy,
      supervisorId: cleanSupId,
      role: input.handoverRole,
      ts,
      hash: payloadHash,
      sealRef,
      payloadHash,
    },
  };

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
    sha256Seal: payloadHash,
  };

  let nextLedger = appendLedger(
    input.ledger,
    input.handoverRole,
    "SHIFT_CLOSED",
    `Shift ${input.shift.id} handover closed & sealed by ${approvedBy} [${followUpStatus}]`,
    {
      shiftId: input.shift.id,
      siteCode: input.siteCode,
      stationId: canonical.stationId,
      sealRef,
      approvedBy,
      sealedAt: ts,
      payloadHash,
      canonicalSeal: canonical,
      supervisorId: cleanSupId,
      signOffHash: payloadHash,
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
        sha256Seal: payloadHash,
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

export interface CreatePostSealAdjustmentInput {
  siteCode: string;
  originalShift: Shift;
  tanks: Tank[];
  proposedClosingL: Record<string, number>;
  reason: string;
  sourceAtgHash?: string;
  requestedByRole: Role;
  requestedByName?: string;
  ledger: LedgerEntry[];
}

export function createPostSealAdjustment(input: CreatePostSealAdjustmentInput): {
  adjustment: PostSealAdjustment;
  nextLedger: LedgerEntry[];
} {
  if (!isShiftSealed(input.originalShift)) {
    throw new Error(
      `SHIFT_NOT_SEALED: Shift ${input.originalShift.id} is still open — edit it directly instead of creating a post-seal adjustment.`
    );
  }
  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    throw new Error("ADJUSTMENT_REASON_REQUIRED: Provide a documented reason for the post-seal adjustment.");
  }
  const cleanSite = String(input.siteCode || "DEFAULT").trim().toUpperCase();
  const entries = Object.entries(input.proposedClosingL ?? {}).filter(
    ([, val]) => typeof val === "number" && Number.isFinite(val)
  );
  if (entries.length === 0) {
    throw new Error("INVALID_PAYLOAD: At least one tank closing volume must be supplied for a post-seal adjustment.");
  }

  const originalClosingL: Record<string, number> = {};
  const proposedClosingL: Record<string, number> = {};
  const deltaL: Record<string, number> = {};
  let totalDeltaL = 0;

  for (const [tankId, proposedVal] of entries) {
    const tank = input.tanks.find((t) => t.id === tankId);
    if (!tank) {
      throw new Error(`INVALID_PAYLOAD: Unknown tankId "${tankId}" for post-seal adjustment.`);
    }
    const check = validateManualTankReading(tank, { volumeL: proposedVal });
    if (!check.ok) {
      throw new Error(check.errors[0]);
    }
    const orig = Number(
      input.originalShift.closingL?.[tankId] ?? input.originalShift.atgL?.[tankId] ?? 0
    );
    const roundedOrig = Math.round(orig * 10) / 10;
    const roundedProp = Math.round(proposedVal * 10) / 10;
    const diff = Math.round((roundedProp - roundedOrig) * 10) / 10;

    originalClosingL[tankId] = roundedOrig;
    proposedClosingL[tankId] = roundedProp;
    deltaL[tankId] = diff;
    totalDeltaL = Math.round((totalDeltaL + diff) * 10) / 10;
  }

  const requestedAt = new Date().toISOString();
  const sourceAtgHash = String(input.sourceAtgHash ?? "").trim() || sha256Hex(JSON.stringify(proposedClosingL));
  const id = `ADJ-${cleanSite}-${input.originalShift.id}-${Date.now().toString(36).toUpperCase()}`.replace(
    /[^A-Z0-9-]/gi,
    ""
  );
  const entryHash = sha256Hex(
    JSON.stringify({
      id,
      siteCode: cleanSite,
      originalShiftId: input.originalShift.id,
      originalClosingL,
      proposedClosingL,
      deltaL,
      reason: cleanReason,
      sourceAtgHash,
      status: "PENDING_APPROVAL",
      requestedByRole: input.requestedByRole,
      requestedAt,
    })
  );

  const adjustment: PostSealAdjustment = {
    id,
    siteCode: cleanSite,
    originalShiftId: input.originalShift.id,
    originalClosingL,
    proposedClosingL,
    deltaL,
    totalDeltaL,
    reason: cleanReason,
    sourceAtgHash,
    status: "PENDING_APPROVAL",
    requestedByRole: input.requestedByRole,
    requestedByName: input.requestedByName?.trim() || undefined,
    requestedAt,
    entryHash,
    appliedToShiftId: null,
  };

  const nextLedger = appendLedger(
    input.ledger,
    input.requestedByRole,
    "POST_SEAL_ADJUSTMENT",
    `Post-seal adjustment ${id} logged for sealed shift ${input.originalShift.id} (delta ${totalDeltaL >= 0 ? "+" : ""}${totalDeltaL} L) [PENDING_APPROVAL]`,
    {
      adjustmentId: id,
      siteCode: cleanSite,
      originalShiftId: input.originalShift.id,
      originalClosingL,
      proposedClosingL,
      deltaL,
      totalDeltaL,
      reason: cleanReason,
      sourceAtgHash,
      status: "PENDING_APPROVAL",
      entryHash,
    }
  );

  return { adjustment, nextLedger };
}

export interface ApprovePostSealAdjustmentInput {
  adjustment: PostSealAdjustment;
  supervisorName: string;
  supervisorId: string;
  supervisorRole: Role;
  approvalNote?: string;
  nextOpenShift?: Shift | null;
  tanks?: Tank[];
  ledger: LedgerEntry[];
}

export function approvePostSealAdjustment(input: ApprovePostSealAdjustmentInput): {
  approvedAdjustment: PostSealAdjustment;
  updatedNextOpenShift: Shift | null;
  nextLedger: LedgerEntry[];
} {
  if (input.supervisorRole !== "Supervisor" && input.supervisorRole !== "Station Manager") {
    throw new Error(
      "UNAUTHORIZED_ROLE: Only an authorized Supervisor or Station Manager can approve a post-seal adjustment."
    );
  }
  const supervisorName = input.supervisorName.trim();
  const supervisorId = input.supervisorId.trim();
  if (!supervisorName || !supervisorId) {
    throw new Error(
      "AUTHORIZED_SUPERVISOR_REQUIRED: Enter authorized Supervisor Name and Badge ID to approve adjustment."
    );
  }
  if (input.adjustment.status !== "PENDING_APPROVAL") {
    throw new Error(
      `ALREADY_PROCESSED: Post-seal adjustment ${input.adjustment.id} already has status ${input.adjustment.status}.`
    );
  }

  const approvedAt = new Date().toISOString();
  const approvalRef = `APR-${input.adjustment.id}-${Date.now().toString(36).toUpperCase()}`.replace(
    /[^A-Z0-9-]/gi,
    ""
  );
  const approvalHash = sha256Hex(
    JSON.stringify({
      adjustmentId: input.adjustment.id,
      originalShiftId: input.adjustment.originalShiftId,
      entryHash: input.adjustment.entryHash,
      deltaL: input.adjustment.deltaL,
      approvalRef,
      approvedBy: supervisorName,
      approvedById: supervisorId,
      approvedByRole: input.supervisorRole,
      approvedAt,
    })
  );

  let updatedNextOpenShift: Shift | null = null;
  let appliedToShiftId: string | null = null;

  if (input.nextOpenShift && !isShiftSealed(input.nextOpenShift)) {
    const nextOpeningL = { ...input.nextOpenShift.openingL };
    const nextAdjustments = { ...(input.nextOpenShift.openingAdjustmentsL ?? {}) };
    for (const [tankId, delta] of Object.entries(input.adjustment.deltaL)) {
      const currentOpen = Number(nextOpeningL[tankId] ?? 0);
      const adjusted = Math.round(Math.max(0, currentOpen + delta) * 10) / 10;
      const tank = input.tanks?.find((t) => t.id === tankId);
      if (tank) {
        const bounds = validateManualTankReading(tank, { volumeL: adjusted });
        if (!bounds.ok) {
          throw new Error(bounds.errors[0]);
        }
      }
      nextOpeningL[tankId] = adjusted;
      nextAdjustments[tankId] = Math.round(((nextAdjustments[tankId] ?? 0) + delta) * 10) / 10;
    }
    appliedToShiftId = input.nextOpenShift.id;
    updatedNextOpenShift = {
      ...input.nextOpenShift,
      openingL: nextOpeningL,
      openingAdjustmentsL: nextAdjustments,
      appliedAdjustmentIds: [
        ...(input.nextOpenShift.appliedAdjustmentIds ?? []),
        input.adjustment.id,
      ],
    };
  }

  const approvedAdjustment: PostSealAdjustment = {
    ...input.adjustment,
    status: "APPROVED",
    approvalRef,
    approvedBy: supervisorName,
    approvedById: supervisorId,
    approvedByRole: input.supervisorRole,
    approvedAt,
    approvalHash,
    appliedToShiftId,
  };

  const nextLedger = appendLedger(
    input.ledger,
    input.supervisorRole,
    "APPROVE_ADJUSTMENT",
    `Post-seal adjustment ${input.adjustment.id} approved by ${supervisorName} (${supervisorId}) [${approvalRef}]${appliedToShiftId ? ` -> applied to shift ${appliedToShiftId}` : " (queued for next open shift)"}`,
    {
      adjustmentId: input.adjustment.id,
      originalShiftId: input.adjustment.originalShiftId,
      deltaL: input.adjustment.deltaL,
      totalDeltaL: input.adjustment.totalDeltaL,
      approvalRef,
      approvedBy: supervisorName,
      approvedById: supervisorId,
      approvedByRole: input.supervisorRole,
      approvedAt,
      approvalNote: input.approvalNote?.trim() || undefined,
      approvalHash,
      appliedToShiftId,
    }
  );

  return { approvedAdjustment, updatedNextOpenShift, nextLedger };
}

export function applyApprovedAdjustmentsToNewShift(
  shift: Shift,
  adjustments: PostSealAdjustment[],
  sourceClosedShiftId: string | null,
  tanks?: Tank[]
): { shift: Shift; updatedAdjustments: PostSealAdjustment[]; appliedCount: number } {
  if (!sourceClosedShiftId || !adjustments.length) {
    return { shift, updatedAdjustments: adjustments, appliedCount: 0 };
  }
  const eligible = adjustments.filter(
    (adj) =>
      adj.status === "APPROVED" &&
      adj.originalShiftId === sourceClosedShiftId &&
      !adj.appliedToShiftId
  );
  if (eligible.length === 0) {
    return { shift, updatedAdjustments: adjustments, appliedCount: 0 };
  }

  const nextOpeningL = { ...shift.openingL };
  const nextAdjustmentsL = { ...(shift.openingAdjustmentsL ?? {}) };
  const appliedIds = new Set<string>(shift.appliedAdjustmentIds ?? []);

  for (const adj of eligible) {
    for (const [tankId, delta] of Object.entries(adj.deltaL)) {
      const nextVal = Math.round(Math.max(0, (nextOpeningL[tankId] ?? 0) + delta) * 10) / 10;
      const tank = tanks?.find((t) => t.id === tankId);
      nextOpeningL[tankId] = tank ? Math.min(tank.capacityL, nextVal) : nextVal;
      nextAdjustmentsL[tankId] = Math.round(((nextAdjustmentsL[tankId] ?? 0) + delta) * 10) / 10;
    }
    appliedIds.add(adj.id);
  }

  const eligibleIds = new Set(eligible.map((a) => a.id));
  const updatedAdjustments = adjustments.map((adj) =>
    eligibleIds.has(adj.id) ? { ...adj, appliedToShiftId: shift.id } : adj
  );

  return {
    shift: {
      ...shift,
      openingL: nextOpeningL,
      openingAdjustmentsL: nextAdjustmentsL,
      appliedAdjustmentIds: Array.from(appliedIds),
    },
    updatedAdjustments,
    appliedCount: eligible.length,
  };
}

