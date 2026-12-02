/**
 * Pillar 5: Closed-Loop CAPA & Tamper-Evident SHA-256 Hash-Chained Assurance Ledger
 * Uses Web Crypto API (crypto.subtle.digest('SHA-256', ...)) with synchronous pure-JS fallback
 * for insecure HTTP LAN origins.
 */

import { sha256Hex } from "../sha256";
import {
  createEscalation,
  type EscalationRecord,
  type EscalationSeverity,
} from "./escalation-engine";
import type { GateActionType, GateVerdict, IrreversibilityTier } from "./gear-pre-execution-gate";
import type { VigilanceTelemetryEvent } from "./human-vigilance";
import {
  assertAiCannotExecuteSignoff,
  countryToCode,
  resolveStandardsCrosswalk,
  type AuthorityTier,
  type GovernanceCountryCode,
} from "./standards-authority";
import type { StopWorkOrder } from "./stop-work-authority";

export const GOVERNANCE_GENESIS_HASH = "0".repeat(64);

export type ReceiptActionType =
  | GateActionType
  | "CAPA_VERIFIED_CLOSURE"
  | "TRIGGER_STOP_WORK_AUTHORITY"
  | "SWA_ANTI_SUPPRESSION_BLOCK"
  | "SWA_DUAL_VERIFIED_RELEASE";

export interface AssuranceReceipt {
  receiptId: string;
  seq: number;
  timestamp: string;
  siteCode: string;
  country: string;
  countryCode: GovernanceCountryCode;
  actionType: ReceiptActionType;
  irreversibilityTier: IrreversibilityTier;
  verdict: GateVerdict;
  authorityTier: AuthorityTier;
  canExecuteStatutorySignoff: boolean;
  iso45001Clause: string;
  iso42001Control: string;
  nistAiRmfFunction: string;
  statutoryCitation: string;
  statutoryReference: string;
  actorId: string;
  summary: string;
  blockingReasons?: string[];
  mandatoryCorrectiveAction?: string;
  linkedCapaId?: string;
  linkedEscalationId?: string;
  linkedSwaId?: string;
  isBaselineSeed?: boolean;
  previousHash: string;
  recordHash: string;
}

export type CapaStatus = "OPEN" | "IN_PROGRESS" | "VERIFIED_CLOSED";

export interface CapaRecord {
  capaId: string;
  createdAt: string;
  siteCode: string;
  country: string;
  sourceReceiptId: string;
  actionType: ReceiptActionType;
  title: string;
  statutoryReference: string;
  severity: EscalationSeverity;
  rootCause: string;
  assignedOwner: string;
  targetResolutionAt: string;
  status: CapaStatus;
  closureEvidence?: string;
  closureReasonCode?: string;
  closedByActorId?: string;
  closedAt?: string;
  closureReceiptId?: string;
  isBaselineSeed?: boolean;
}

export interface GovernanceState {
  version: 1;
  receipts: AssuranceReceipt[];
  escalations: EscalationRecord[];
  capas: CapaRecord[];
  swaOrders: StopWorkOrder[];
  vigilanceEvents: VigilanceTelemetryEvent[];
  storageMode: "neon_postgres" | "local_failsafe";
  lastSyncedAt: string | null;
}

export interface ChainVerificationResult {
  valid: boolean;
  total: number;
  tamperedCount: number;
  brokenAtReceiptId: string | null;
}

export async function computeWebCryptoSha256(message: string): Promise<string> {
  try {
    if (typeof globalThis !== "undefined" && globalThis.crypto?.subtle) {
      const encoded = new TextEncoder().encode(message);
      const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
  } catch {
    // Fallback for restricted contexts (e.g. non-HTTPS LAN IP)
  }
  return sha256Hex(message);
}

export function buildReceiptCanonicalString(r: Omit<AssuranceReceipt, "recordHash">): string {
  return JSON.stringify([
    r.receiptId,
    r.seq,
    r.timestamp,
    r.siteCode,
    r.country,
    r.countryCode,
    r.actionType,
    r.irreversibilityTier,
    r.verdict,
    r.authorityTier,
    r.canExecuteStatutorySignoff,
    r.iso45001Clause,
    r.iso42001Control,
    r.nistAiRmfFunction,
    r.statutoryCitation,
    r.statutoryReference,
    r.actorId,
    r.summary,
    r.blockingReasons ?? [],
    r.mandatoryCorrectiveAction ?? "",
    r.linkedCapaId ?? "",
    r.linkedEscalationId ?? "",
    r.linkedSwaId ?? "",
    Boolean(r.isBaselineSeed),
    r.previousHash,
  ]);
}

export async function createHashChainedReceipt(
  existingReceipts: AssuranceReceipt[],
  draft: Omit<
    AssuranceReceipt,
    | "receiptId"
    | "seq"
    | "previousHash"
    | "recordHash"
    | "countryCode"
    | "irreversibilityTier"
    | "iso45001Clause"
    | "iso42001Control"
    | "nistAiRmfFunction"
    | "statutoryCitation"
  > & {
    receiptId?: string;
    countryCode?: GovernanceCountryCode;
    irreversibilityTier?: IrreversibilityTier;
    iso45001Clause?: string;
    iso42001Control?: string;
    nistAiRmfFunction?: string;
    statutoryCitation?: string;
  }
): Promise<AssuranceReceipt> {
  const countryCode = draft.countryCode ?? countryToCode(draft.country);
  const crosswalk = resolveStandardsCrosswalk(draft.actionType, countryCode);

  assertAiCannotExecuteSignoff({
    authorityTier: draft.authorityTier,
    canExecuteStatutorySignoff: draft.canExecuteStatutorySignoff,
    badgeLabel: "",
    shortLabel: "",
    rationale: "",
    enforcedBy: "",
    standardsCrosswalk: crosswalk,
  });

  const seq = existingReceipts.length + 1;
  const previousHash =
    existingReceipts.length > 0
      ? existingReceipts[existingReceipts.length - 1].recordHash
      : GOVERNANCE_GENESIS_HASH;
  const receiptId =
    draft.receiptId ??
    `RCPT-${String(seq).padStart(4, "0")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  const irreversibilityTier: IrreversibilityTier =
    draft.irreversibilityTier ??
    (draft.actionType === "ISSUE_TRAINING_CERTIFICATE"
      ? "REVERSIBLE_ADMINISTRATIVE"
      : "IRREVERSIBLE_PHYSICAL_HAZARD");

  const statutoryCitation = draft.statutoryCitation ?? draft.statutoryReference ?? crosswalk.statutoryCitation;

  const base: Omit<AssuranceReceipt, "recordHash"> = {
    receiptId,
    seq,
    timestamp: draft.timestamp,
    siteCode: draft.siteCode,
    country: draft.country,
    countryCode,
    actionType: draft.actionType,
    irreversibilityTier,
    verdict: draft.verdict,
    authorityTier: draft.authorityTier,
    canExecuteStatutorySignoff: draft.canExecuteStatutorySignoff,
    iso45001Clause: draft.iso45001Clause ?? crosswalk.iso45001Clause,
    iso42001Control: draft.iso42001Control ?? crosswalk.iso42001Control,
    nistAiRmfFunction: draft.nistAiRmfFunction ?? crosswalk.nistAiRmfFunction,
    statutoryCitation,
    statutoryReference: draft.statutoryReference ?? statutoryCitation,
    actorId: draft.actorId,
    summary: draft.summary,
    blockingReasons: draft.blockingReasons,
    mandatoryCorrectiveAction: draft.mandatoryCorrectiveAction,
    linkedCapaId: draft.linkedCapaId,
    linkedEscalationId: draft.linkedEscalationId,
    linkedSwaId: draft.linkedSwaId,
    isBaselineSeed: draft.isBaselineSeed,
    previousHash,
  };

  const recordHash = await computeWebCryptoSha256(buildReceiptCanonicalString(base));
  return { ...base, recordHash };
}

export async function verifyAssuranceChain(
  receipts: AssuranceReceipt[]
): Promise<ChainVerificationResult> {
  let prev = GOVERNANCE_GENESIS_HASH;
  let tamperedCount = 0;
  let brokenAtReceiptId: string | null = null;

  for (let i = 0; i < receipts.length; i++) {
    const r = receipts[i];
    const { recordHash, ...rest } = r;
    const expectedHash = await computeWebCryptoSha256(buildReceiptCanonicalString(rest));
    const linkBroken = r.seq !== i + 1 || r.previousHash !== prev || expectedHash !== recordHash;

    if (linkBroken) {
      tamperedCount += 1;
      if (!brokenAtReceiptId) brokenAtReceiptId = r.receiptId;
    }
    prev = recordHash;
  }

  return {
    valid: tamperedCount === 0,
    total: receipts.length,
    tamperedCount,
    brokenAtReceiptId,
  };
}

export function createCapaFromBlock(params: {
  capaId?: string;
  createdAt?: string;
  siteCode: string;
  country: string;
  sourceReceiptId: string;
  actionType: ReceiptActionType;
  title: string;
  statutoryReference: string;
  severity: EscalationSeverity;
  rootCause: string;
  assignedOwner: string;
  slaMinutes?: number;
  isBaselineSeed?: boolean;
}): CapaRecord {
  const createdAt = params.createdAt ?? new Date().toISOString();
  const slaMins = params.slaMinutes ?? (params.severity === "CRITICAL" ? 30 : 60);
  const targetResolutionAt = new Date(
    new Date(createdAt).getTime() + slaMins * 60 * 1000
  ).toISOString();

  return {
    capaId:
      params.capaId ??
      `CAPA-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    createdAt,
    siteCode: params.siteCode,
    country: params.country,
    sourceReceiptId: params.sourceReceiptId,
    actionType: params.actionType,
    title: params.title,
    statutoryReference: params.statutoryReference,
    severity: params.severity,
    rootCause: params.rootCause,
    assignedOwner: params.assignedOwner,
    targetResolutionAt,
    status: "OPEN",
    isBaselineSeed: params.isBaselineSeed,
  };
}

export function closeCapaRecord(
  capa: CapaRecord,
  params: {
    closureEvidence: string;
    closureReasonCode: string;
    closedByActorId: string;
    closureReceiptId: string;
    closedAt?: string;
  }
): CapaRecord {
  return {
    ...capa,
    status: "VERIFIED_CLOSED",
    closureEvidence: params.closureEvidence,
    closureReasonCode: params.closureReasonCode,
    closedByActorId: params.closedByActorId,
    closedAt: params.closedAt ?? new Date().toISOString(),
    closureReceiptId: params.closureReceiptId,
  };
}

export async function buildSeededGovernanceState(
  siteCode = "ZA-JHB-001",
  country = "South Africa"
): Promise<GovernanceState> {
  const now = Date.now();
  const ts1 = new Date(now - 42 * 60 * 1000).toISOString();
  const ts2 = new Date(now - 24 * 60 * 1000).toISOString();
  const ts3 = new Date(now - 8 * 60 * 1000).toISOString();
  const countryCode = countryToCode(country);

  const receipts: AssuranceReceipt[] = [];

  // Baseline Record 1: Blocked pre-shift forecourt check (OHSA 85 of 1993 / SANS 10089 / ISO 45001)
  const rcpt1 = await createHashChainedReceipt(receipts, {
    receiptId: "RCPT-SEED-0001",
    timestamp: ts1,
    siteCode,
    country,
    countryCode,
    actionType: "APPROVE_PRESHIFT_FORECOURT_CHECK",
    irreversibilityTier: "IRREVERSIBLE_PHYSICAL_HAZARD",
    verdict: "BLOCKED_PRE_EXECUTION",
    authorityTier: "DETERMINISTIC_POLICY_GATE",
    canExecuteStatutorySignoff: false,
    iso45001Clause: "ISO 45001:2018 Cl. 8.1.2 & Draft 2027 Cl. 6.1.2.1",
    iso42001Control: "ISO/IEC 42001:2023 Cl. 8.4 & Annex A.6.2.6",
    nistAiRmfFunction: "NIST AI RMF 1.0: MANAGE 2.3",
    statutoryCitation: "OHSA Act 85 of 1993 Sec 8 & Sec 14 | SANS 10089-3 | SANS 10087-1:2026",
    statutoryReference: "OHSA Act 85 of 1993 Sec 8 & Sec 14 | SANS 10089-3 | SANS 10087-1:2026",
    actorId: "ATTENDANT-04",
    summary:
      "[BASELINE SEED] Blocked pre-shift pump island sign-off: hydrocarbon spill kit seal missing and Bay 2 DCP fire extinguisher pressure gauge in red zone.",
    blockingReasons: [
      "Critical forecourt check(s) failed or unchecked: Spill Kit, Fire Extinguisher (Serviceable & Tagged).",
    ],
    mandatoryCorrectiveAction:
      "Replace tagged DCP 9kg extinguisher, restock 100L forecourt spill kit, and obtain Supervisor re-inspection.",
    linkedCapaId: "CAPA-SEED-001",
    linkedEscalationId: "ESC-SEED-001",
    isBaselineSeed: true,
  });
  receipts.push(rcpt1);

  // Baseline Record 2: Blocked training certificate & rubber-stamp attempt (OHSA / SANS 10049 / R638 / ISO 42001)
  const rcpt2 = await createHashChainedReceipt(receipts, {
    receiptId: "RCPT-SEED-0002",
    timestamp: ts2,
    siteCode,
    country,
    countryCode,
    actionType: "ISSUE_TRAINING_CERTIFICATE",
    irreversibilityTier: "REVERSIBLE_ADMINISTRATIVE",
    verdict: "BLOCKED_PRE_EXECUTION",
    authorityTier: "DETERMINISTIC_POLICY_GATE",
    canExecuteStatutorySignoff: false,
    iso45001Clause: "ISO 45001:2018 Cl. 7.2 & Cl. 7.3",
    iso42001Control: "ISO/IEC 42001:2023 Annex A.6.2.6 & A.8.4",
    nistAiRmfFunction: "NIST AI RMF 1.0: GOVERN 2.1",
    statutoryCitation: "OHSA Act 85 of 1993 Sec 8(2)(e) | Regulation R638 | SANS 10049",
    statutoryReference: "OHSA Act 85 of 1993 Sec 8(2)(e) | Regulation R638 | SANS 10049",
    actorId: "SUP-DEMO-02",
    summary:
      "[BASELINE SEED] Blocked unverified awareness certificate issuance: active quiz duration 24s (< 60s minimum) and 1.1s supervisor rubber-stamp dwell time.",
    blockingReasons: [
      "Active quiz completion time (24s) is under the enforced 60s minimum timer.",
      "Anti-Rubber-Stamp Gate triggered: active review dwell time was 1.1s (minimum 3s required).",
    ],
    mandatoryCorrectiveAction:
      "Retake awareness assessment respecting >= 60s timer and complete >= 3.0s supervisor verification.",
    linkedCapaId: "CAPA-SEED-002",
    isBaselineSeed: true,
  });
  receipts.push(rcpt2);

  // Baseline Record 3: Verified human sign-off & wetstock variance clearance (OHSA Sec 16.2 / SANS 10089 / ISO 45001 / ISO 42001)
  const rcpt3 = await createHashChainedReceipt(receipts, {
    receiptId: "RCPT-SEED-0003",
    timestamp: ts3,
    siteCode,
    country,
    countryCode,
    actionType: "CLEAR_WETSTOCK_VARIANCE",
    irreversibilityTier: "IRREVERSIBLE_PHYSICAL_HAZARD",
    verdict: "APPROVED",
    authorityTier: "HUMAN_STATUTORY_AUTHORITY",
    canExecuteStatutorySignoff: true,
    iso45001Clause: "ISO 45001:2018 Cl. 8.1.2 & Cl. 10.2",
    iso42001Control: "ISO/IEC 42001:2023 Annex A.8.4 & A.9.3",
    nistAiRmfFunction: "NIST AI RMF 1.0: MEASURE 2.5",
    statutoryCitation: "OHSA Act 85 of 1993 Sec 16.2 | SANS 10089-3 (UST Wetstock Reconciliation)",
    statutoryReference: "OHSA Act 85 of 1993 Sec 16.2 | SANS 10089-3 (UST Wetstock Reconciliation)",
    actorId: "SEC162-MGR-01",
    summary:
      "[BASELINE SEED] Verified Section 16.2 human clearance (6.4s active dwell) after calibrated wooden dipstick cross-check resolved +0.62% Tank 1 thermal expansion variance.",
    linkedCapaId: "CAPA-SEED-003",
    isBaselineSeed: true,
  });
  receipts.push(rcpt3);

  const esc1 = createEscalation({
    id: "ESC-SEED-001",
    siteCode,
    country,
    triggerType: "APPROVE_PRESHIFT_FORECOURT_CHECK",
    title: "[BASELINE SEED] Bay 2 DCP Extinguisher & Spill Kit Deficiency",
    statutoryReference: "OHSA Act 85 of 1993 Sec 8 | SANS 10089-3 | SANS 10087-1:2026 | ISO 45001 Cl. 8.1.2",
    severity: "CRITICAL",
    initialTier: 1,
    targetTier: 2,
    actorId: "GEAR-GATE",
    note: "Auto-escalated from Tier 1 Attendant to Tier 2 Site Supervisor (15m SLA).",
    linkedReceiptId: rcpt1.receiptId,
    linkedCapaId: "CAPA-SEED-001",
    createdAt: new Date(now - 5 * 60 * 1000).toISOString(),
  });

  const capa1 = createCapaFromBlock({
    capaId: "CAPA-SEED-001",
    createdAt: ts1,
    siteCode,
    country,
    sourceReceiptId: rcpt1.receiptId,
    actionType: "APPROVE_PRESHIFT_FORECOURT_CHECK",
    title: "[BASELINE SEED] Restock Spill Kit & Replace Bay 2 Fire Extinguisher",
    statutoryReference: "OHSA Act 85 of 1993 Sec 8 | SANS 10089-3 | ISO 45001 Cl. 10.2",
    severity: "CRITICAL",
    rootCause: "Spill kit absorbent bags depleted; Bay 2 DCP gauge below operable pressure.",
    assignedOwner: "Site / Shift Supervisor (Tier 2)",
    slaMinutes: 15,
    isBaselineSeed: true,
  });

  const capa2 = createCapaFromBlock({
    capaId: "CAPA-SEED-002",
    createdAt: ts2,
    siteCode,
    country,
    sourceReceiptId: rcpt2.receiptId,
    actionType: "ISSUE_TRAINING_CERTIFICATE",
    title: "[BASELINE SEED] Enforce 60s Training Assessment & Supervisor Attestation",
    statutoryReference: "OHSA Act 85 of 1993 Sec 8(2)(e) | Reg R638 | SANS 10049 | ISO/IEC 42001 A.6.2.6",
    severity: "HIGH",
    rootCause: "Attempted fast-track quiz completion (24s) with 1.1s rubber-stamp review.",
    assignedOwner: "Section 16.2 Appointee / H&S Officer",
    slaMinutes: 30,
    isBaselineSeed: true,
  });

  const capa3Base = createCapaFromBlock({
    capaId: "CAPA-SEED-003",
    createdAt: new Date(now - 20 * 60 * 1000).toISOString(),
    siteCode,
    country,
    sourceReceiptId: rcpt3.receiptId,
    actionType: "CLEAR_WETSTOCK_VARIANCE",
    title: "[BASELINE SEED] Tank 1 Wetstock Thermal Drift Cross-Check",
    statutoryReference: "OHSA Act 85 of 1993 Sec 16.2 | SANS 10089-3 | ISO 45001 Cl. 10.2",
    severity: "HIGH",
    rootCause: "Delivery temperature differential caused +0.62% apparent gain; verified via calibrated wooden dipstick.",
    assignedOwner: "Section 16.2 Appointee",
    slaMinutes: 30,
    isBaselineSeed: true,
  });
  const capa3 = closeCapaRecord(capa3Base, {
    closureEvidence: "Calibrated wooden dipstick + ATG density check verified within ±0.20% post-settling.",
    closureReasonCode: "CALIBRATED_RETEST_CONFIRMED",
    closedByActorId: "SEC162-MGR-01",
    closureReceiptId: rcpt3.receiptId,
    closedAt: ts3,
  });

  const vigilanceEvents: VigilanceTelemetryEvent[] = [
    {
      id: "VIG-SEED-1",
      timestamp: ts2,
      actionType: "ISSUE_TRAINING_CERTIFICATE",
      actorId: "SUP-DEMO-02",
      dwellMs: 1100,
      passed: false,
      rubberStampBlocked: true,
    },
    {
      id: "VIG-SEED-2",
      timestamp: ts3,
      actionType: "CLEAR_WETSTOCK_VARIANCE",
      actorId: "SEC162-MGR-01",
      dwellMs: 6400,
      passed: true,
      rubberStampBlocked: false,
      reasonCode: "CALIBRATED_RETEST_CONFIRMED",
    },
  ];

  return {
    version: 1,
    receipts,
    escalations: [esc1],
    capas: [capa1, capa2, capa3],
    swaOrders: [],
    vigilanceEvents,
    storageMode: "local_failsafe",
    lastSyncedAt: null,
  };
}

export function buildAssuranceExportPack(
  state: GovernanceState,
  verification: ChainVerificationResult,
  siteMeta: {
    stationName: string;
    siteCode: string;
    country: string;
    section162Manager: string;
  }
) {
  return {
    schema: "gear-demonstrable-assurance-pack/v2",
    exportedAt: new Date().toISOString(),
    branding: "ErgoSafe / Forecourt Sentinel / LogiGuard / OHS Haven | G.E.A.R. Compliance Architecture",
    standardsAlignment: [
      "ISO 45001:2018 (+ Amd 1:2024 & Draft 2027 Cl. 6.1.2.1)",
      "ISO/IEC 42001:2023 (Clauses 4-10 & Annex A.6.2.6, A.8.4, A.9.3)",
      "NIST AI RMF 1.0",
      "SA OHSA Act 85 of 1993 | Reg R638 | SANS 10049 | SANS 10087-1:2026 | SANS 10089",
      "POPIA Section 71",
    ],
    site: siteMeta,
    popiaGdprNotice:
      "Data Minimisation Enforced: No unconsented personal PII, biometric data, or raw media stored in assurance receipts.",
    chainVerification: verification,
    summaryMetrics: {
      totalReceipts: state.receipts.length,
      preExecutionBlocksPrevented: state.receipts.filter(
        (r) => r.verdict === "BLOCKED_PRE_EXECUTION"
      ).length,
      approvedExecutions: state.receipts.filter((r) => r.verdict === "APPROVED").length,
      activeEscalations: state.escalations.filter((e) => e.status !== "RESOLVED").length,
      activeSwaLocks: state.swaOrders.filter((s) => s.status === "SWA_ACTIVE_LOCK").length,
      openCapas: state.capas.filter((c) => c.status !== "VERIFIED_CLOSED").length,
      verifiedClosedCapas: state.capas.filter((c) => c.status === "VERIFIED_CLOSED").length,
    },
    receipts: state.receipts,
    escalations: state.escalations,
    swaOrders: state.swaOrders,
    capas: state.capas,
    vigilanceEvents: state.vigilanceEvents,
  };
}

function escHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildPrintableAuditSummaryHtml(
  state: GovernanceState,
  verification: ChainVerificationResult,
  siteMeta: {
    stationName: string;
    siteCode: string;
    country: string;
    section162Manager: string;
  }
): string {
  const blockedCount = state.receipts.filter((r) => r.verdict === "BLOCKED_PRE_EXECUTION").length;
  const openCapas = state.capas.filter((c) => c.status !== "VERIFIED_CLOSED").length;
  const closedCapas = state.capas.filter((c) => c.status === "VERIFIED_CLOSED").length;
  const activeEsc = state.escalations.filter((e) => e.status !== "RESOLVED").length;

  const rows = state.receipts
    .map(
      (r) => `<tr>
        <td>#${r.seq}</td>
        <td><code>${escHtml(r.receiptId)}</code></td>
        <td><strong>${escHtml(r.verdict)}</strong><br/><small>${escHtml(r.irreversibilityTier)}</small></td>
        <td>${escHtml(r.authorityTier)}</td>
        <td>${escHtml(r.iso45001Clause)}<br/>${escHtml(r.iso42001Control)}</td>
        <td>${escHtml(r.statutoryCitation)}<br/>${escHtml(r.summary)}</td>
        <td><code>${escHtml(r.recordHash.slice(0, 14))}…</code></td>
      </tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Demonstrable Assurance Pack — ${escHtml(siteMeta.siteCode)}</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; margin: 28px; line-height: 1.45; }
  h1 { color: #0b3a6f; margin-bottom: 4px; }
  .meta { color: #475569; font-size: 13px; margin-bottom: 18px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 16px 0; }
  .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #f8fafc; }
  .kpi strong { display: block; font-size: 20px; color: #0f172a; }
  .badge { display: inline-block; padding: 4px 10px; border-radius: 6px; font-weight: bold; font-size: 12px; background: ${
    verification.valid ? "#dcfce7" : "#fee2e2"
  }; color: ${verification.valid ? "#166534" : "#991b1b"}; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 11px; }
  th, td { border: 1px solid #cbd5e1; padding: 7px; text-align: left; vertical-align: top; }
  th { background: #e2e8f0; }
  .foot { margin-top: 18px; font-size: 11px; color: #64748b; border-top: 1px solid #cbd5e1; padding-top: 8px; }
</style>
</head>
<body>
  <h1>Forecourt Sentinel · Demonstrable Assurance Audit Summary</h1>
  <div class="meta">
    Site: <strong>${escHtml(siteMeta.stationName)}</strong> (${escHtml(siteMeta.siteCode)}, ${escHtml(
    siteMeta.country
  )}) · Section 16.2: ${escHtml(siteMeta.section162Manager)} · Exported: ${escHtml(
    new Date().toISOString()
  )}
  </div>
  <span class="badge">${
    verification.valid
      ? `SHA-256 CHAIN VERIFIED — 0 TAMPERED RECORDS (${verification.total} RECEIPTS)`
      : `CHAIN INTEGRITY ALERT — ${verification.tamperedCount} TAMPERED`
  }</span>
  <div class="grid">
    <div class="kpi"><span>Pre-Execution Blocks</span><strong>${blockedCount}</strong></div>
    <div class="kpi"><span>Active Escalations</span><strong>${activeEsc}</strong></div>
    <div class="kpi"><span>Open CAPAs</span><strong>${openCapas}</strong></div>
    <div class="kpi"><span>Verified Closed CAPAs</span><strong>${closedCapas}</strong></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Seq</th><th>Receipt ID</th><th>Verdict &amp; Irreversibility</th><th>Authority Tier</th><th>ISO 45001 / ISO 42001</th><th>Statutory Anchor &amp; Summary</th><th>SHA-256</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="foot">
    ErgoSafe / Forecourt Sentinel / LogiGuard / OHS Haven | G.E.A.R. Compliance Architecture · ISO 45001:2018 (+2027-Ready) · ISO/IEC 42001:2023 · AI Advisory strictly holds canExecuteStatutorySignoff = false · POPIA Sec 71 / GDPR Data Minimisation Applied.
  </div>
</body>
</html>`;
}
