import { sha256Hex } from "./sha256";
import {
  buildCanonicalShiftSealPayload,
  computeShiftPayloadHash,
  isShiftSealed,
} from "./shiftSeal";
import type { LedgerEntry, Role, Shift } from "./types";

export const GENESIS_HASH = "0".repeat(64);

export interface LedgerTamperDetail {
  code: "LEDGER_CHAIN_BROKEN" | "SEAL_TAMPER_DETECTED";
  seq: number | null;
  shiftId?: string;
  expectedHash?: string;
  actualHash?: string;
  reason: string;
}

export interface LedgerVerificationResult {
  ok: boolean;
  code?: "LEDGER_CHAIN_BROKEN" | "SEAL_TAMPER_DETECTED";
  brokenAt: number | null;
  tamperedShiftIds: string[];
  details: LedgerTamperDetail[];
}

function entryHash(e: Omit<LedgerEntry, "hash">): string {
  // Fixed field order so the hash is reproducible on any device.
  return sha256Hex(
    JSON.stringify([e.seq, e.ts, e.role, e.type, e.summary, e.payload, e.prevHash])
  );
}

/** Append-only: returns a NEW array; existing entries are never mutated. */
export function appendLedger(
  ledger: LedgerEntry[],
  role: Role,
  type: string,
  summary: string,
  payload: unknown
): LedgerEntry[] {
  const seq = ledger.length + 1;
  const prevHash = ledger.length ? ledger[ledger.length - 1].hash : GENESIS_HASH;
  const base = { seq, ts: new Date().toISOString(), role, type, summary, payload, prevHash };
  const entry: LedgerEntry = { ...base, hash: entryHash(base) };
  return [...ledger, entry];
}

interface LedgerSealRecord {
  seq: number;
  shiftId: string;
  stationId?: string;
  sealRef?: string;
  approvedBy?: string;
  sealedAt?: string;
  payloadHash?: string;
}

function extractLedgerSeals(ledger: LedgerEntry[]): Map<string, LedgerSealRecord> {
  const byShiftId = new Map<string, LedgerSealRecord>();
  for (const e of ledger) {
    if (e.type !== "SHIFT_CLOSED" || !e.payload || typeof e.payload !== "object") continue;
    const p = e.payload as Record<string, unknown>;
    const shiftId = typeof p.shiftId === "string" ? p.shiftId : "";
    if (!shiftId) continue;
    const payloadHash =
      typeof p.payloadHash === "string"
        ? p.payloadHash
        : typeof p.signOffHash === "string"
          ? p.signOffHash
          : undefined;
    byShiftId.set(shiftId, {
      seq: e.seq,
      shiftId,
      stationId: typeof p.stationId === "string" ? p.stationId : typeof p.siteCode === "string" ? p.siteCode : undefined,
      sealRef: typeof p.sealRef === "string" ? p.sealRef : undefined,
      approvedBy: typeof p.approvedBy === "string" ? p.approvedBy : undefined,
      sealedAt: typeof p.sealedAt === "string" ? p.sealedAt : undefined,
      payloadHash,
    });
  }
  return byShiftId;
}

export function verifyLedger(
  ledger: LedgerEntry[],
  shifts?: Shift[],
  stationId?: string
): LedgerVerificationResult {
  let prev = GENESIS_HASH;
  for (let i = 0; i < ledger.length; i++) {
    const e = ledger[i];
    if (e.seq !== i + 1 || e.prevHash !== prev) {
      return {
        ok: false,
        code: "LEDGER_CHAIN_BROKEN",
        brokenAt: e.seq,
        tamperedShiftIds: [],
        details: [
          {
            code: "LEDGER_CHAIN_BROKEN",
            seq: e.seq,
            reason: `Ledger sequence or prevHash mismatch at entry #${e.seq}.`,
          },
        ],
      };
    }
    const { hash, ...rest } = e;
    if (entryHash(rest) !== hash) {
      return {
        ok: false,
        code: "LEDGER_CHAIN_BROKEN",
        brokenAt: e.seq,
        tamperedShiftIds: [],
        details: [
          {
            code: "LEDGER_CHAIN_BROKEN",
            seq: e.seq,
            reason: `SHA-256 entry hash mismatch at ledger entry #${e.seq} (${e.type}).`,
          },
        ],
      };
    }
    prev = hash;
  }

  if (Array.isArray(shifts) && shifts.length > 0) {
    const ledgerSeals = extractLedgerSeals(ledger);
    const details: LedgerTamperDetail[] = [];

    for (const shift of shifts) {
      if (!isShiftSealed(shift)) continue;

      const ledgerSeal = ledgerSeals.get(shift.id);
      const expectedHash =
        ledgerSeal?.payloadHash ??
        shift.payloadHash ??
        shift.seal?.payloadHash ??
        shift.signOff?.payloadHash;

      if (!expectedHash) {
        if (shift.status === "SEALED" || shift.status === "APPROVED") {
          details.push({
            code: "SEAL_TAMPER_DETECTED",
            seq: ledgerSeal?.seq ?? null,
            shiftId: shift.id,
            reason: `SEAL_TAMPER_DETECTED: Sealed shift ${shift.id} is missing its cryptographic payloadHash.`,
          });
        }
        continue;
      }

      const resolvedStationId =
        ledgerSeal?.stationId ?? shift.seal?.stationId ?? shift.stationId ?? stationId ?? "DEFAULT";
      const resolvedSealRef =
        ledgerSeal?.sealRef ?? shift.seal?.sealRef ?? shift.sealRef ?? shift.signOff?.sealRef ?? "";
      const resolvedApprovedBy =
        ledgerSeal?.approvedBy ??
        shift.seal?.approvedBy ??
        (shift.signOff?.supervisorId
          ? `${shift.signOff.name} (${shift.signOff.supervisorId})`
          : shift.signOff?.name ?? "");
      const resolvedSealedAt =
        ledgerSeal?.sealedAt ??
        shift.seal?.sealedAt ??
        shift.sealedAt ??
        shift.closedAt ??
        shift.signOff?.ts ??
        "";

      const canonical = buildCanonicalShiftSealPayload({
        stationId: resolvedStationId,
        shift,
        sealRef: resolvedSealRef,
        approvedBy: resolvedApprovedBy,
        sealedAt: resolvedSealedAt,
      });
      const actualHash = computeShiftPayloadHash(canonical);

      const storedPayloadHash = shift.payloadHash ?? shift.seal?.payloadHash ?? shift.signOff?.payloadHash;
      const hashMismatch = actualHash !== expectedHash;
      const storedVsLedgerMismatch = Boolean(
        storedPayloadHash && ledgerSeal?.payloadHash && storedPayloadHash !== ledgerSeal.payloadHash
      );

      let atgDivergence = false;
      if (shift.gaugingMode === "ATG") {
        for (const [tankId, closeVal] of Object.entries(shift.closingL ?? {})) {
          const atgVal = shift.atgL?.[tankId];
          if (typeof atgVal === "number" && Number.isFinite(atgVal) && atgVal !== closeVal) {
            atgDivergence = true;
            break;
          }
        }
      }

      if (hashMismatch || storedVsLedgerMismatch || atgDivergence) {
        details.push({
          code: "SEAL_TAMPER_DETECTED",
          seq: ledgerSeal?.seq ?? null,
          shiftId: shift.id,
          expectedHash,
          actualHash,
          reason: atgDivergence
            ? `SEAL_TAMPER_DETECTED: Sealed ATG shift ${shift.id} closingL diverges from sealed atgL.`
            : storedVsLedgerMismatch
              ? `SEAL_TAMPER_DETECTED: Sealed shift ${shift.id} stored payloadHash diverges from ledger seal.`
              : `SEAL_TAMPER_DETECTED: Live shift ${shift.id} payloadHash (${actualHash.slice(0, 12)}…) does not match sealed payloadHash (${expectedHash.slice(0, 12)}…).`,
        });
      }
    }

    if (details.length > 0) {
      return {
        ok: false,
        code: "SEAL_TAMPER_DETECTED",
        brokenAt: details[0].seq,
        tamperedShiftIds: Array.from(new Set(details.map((d) => d.shiftId).filter((x): x is string => Boolean(x)))),
        details,
      };
    }
  }

  return { ok: true, brokenAt: null, tamperedShiftIds: [], details: [] };
}
