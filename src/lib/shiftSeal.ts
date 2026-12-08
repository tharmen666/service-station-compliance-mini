import { sha256Hex } from "./sha256";
import type { GaugingMode, Shift, ShiftSealMetadata } from "./types";

const round1 = (n: number): number => Math.round(n * 10) / 10;

export function isShiftSealed(
  shift: Pick<Shift, "status" | "signOff" | "sealedAt" | "payloadHash"> | null | undefined
): boolean {
  if (!shift) return false;
  if (shift.status === "CLOSED" || shift.status === "SEALED" || shift.status === "APPROVED") {
    return true;
  }
  return Boolean(shift.payloadHash || shift.sealedAt || shift.signOff?.hash);
}

export interface CanonicalShiftSealPayload {
  stationId: string;
  shiftId: string;
  openingBalanceL: Record<string, number>;
  deliveriesL: Record<string, number>;
  salesL: Record<string, number>;
  closingBalanceL: Record<string, number>;
  varianceL: Record<string, number | null>;
  sealRef: string;
  approvedBy: string;
  sealedAt: string;
}

export function buildCanonicalShiftSealPayload(params: {
  stationId: string;
  shift: Shift;
  sealRef: string;
  approvedBy: string;
  sealedAt: string;
}): CanonicalShiftSealPayload {
  const { shift } = params;
  const stationId = String(params.stationId || shift.stationId || "DEFAULT").trim().toUpperCase();
  const mode: GaugingMode = shift.gaugingMode ?? "MANUAL";

  const tankIds = new Set<string>([
    ...Object.keys(shift.openingL ?? {}),
    ...Object.keys(shift.closingL ?? {}),
    ...Object.keys(shift.atgL ?? {}),
    ...Object.keys(shift.posSalesL ?? {}),
    ...(shift.deliveries ?? []).map((d) => d.tankId),
    ...(shift.meters ?? []).map((m) => m.tankId),
  ]);
  const sortedTankIds = Array.from(tankIds).sort((a, b) => a.localeCompare(b));

  const openingBalanceL: Record<string, number> = {};
  const deliveriesL: Record<string, number> = {};
  const salesL: Record<string, number> = {};
  const closingBalanceL: Record<string, number> = {};
  const varianceL: Record<string, number | null> = {};

  for (const id of sortedTankIds) {
    const open = round1(Number(shift.openingL?.[id] ?? 0));
    const delivered = round1(
      (shift.deliveries ?? [])
        .filter((d) => d.tankId === id)
        .reduce((s, d) => s + (d.postDropL - d.preDropL), 0)
    );

    const posOverride = shift.posSalesL?.[id];
    const hasPosOverride =
      typeof posOverride === "number" &&
      Number.isFinite(posOverride) &&
      (posOverride > 0 || (mode === "HYBRID" && posOverride >= 0));
    const meterDispensed = (shift.meters ?? [])
      .filter((m) => m.tankId === id)
      .reduce((s, m) => s + Math.max(0, m.close - m.open), 0);
    const sales = round1(hasPosOverride ? Math.max(0, posOverride!) : meterDispensed);

    const rawClosing =
      typeof shift.closingL?.[id] === "number" && Number.isFinite(shift.closingL[id])
        ? shift.closingL[id]
        : typeof shift.atgL?.[id] === "number" && Number.isFinite(shift.atgL[id])
          ? shift.atgL[id]
          : null;

    openingBalanceL[id] = open;
    deliveriesL[id] = delivered;
    salesL[id] = sales;
    if (rawClosing !== null) {
      const closing = round1(rawClosing);
      closingBalanceL[id] = closing;
      const theoretical = open + delivered - sales;
      varianceL[id] = round1(closing - theoretical);
    } else {
      varianceL[id] = null;
    }
  }

  return {
    stationId,
    shiftId: shift.id,
    openingBalanceL,
    deliveriesL,
    salesL,
    closingBalanceL,
    varianceL,
    sealRef: String(params.sealRef || "").trim(),
    approvedBy: String(params.approvedBy || "").trim(),
    sealedAt: String(params.sealedAt || "").trim(),
  };
}

export function computeShiftPayloadHash(canonical: CanonicalShiftSealPayload): string {
  return sha256Hex(
    JSON.stringify({
      stationId: canonical.stationId,
      shiftId: canonical.shiftId,
      openingBalanceL: canonical.openingBalanceL,
      deliveriesL: canonical.deliveriesL,
      salesL: canonical.salesL,
      closingBalanceL: canonical.closingBalanceL,
      varianceL: canonical.varianceL,
      sealRef: canonical.sealRef,
      approvedBy: canonical.approvedBy,
      sealedAt: canonical.sealedAt,
    })
  );
}

export function sealShiftRecord(params: {
  stationId: string;
  shift: Shift;
  sealRef: string;
  approvedBy: string;
  sealedAt: string;
}): {
  canonical: CanonicalShiftSealPayload;
  payloadHash: string;
  seal: ShiftSealMetadata;
} {
  const canonical = buildCanonicalShiftSealPayload(params);
  const payloadHash = computeShiftPayloadHash(canonical);
  return {
    canonical,
    payloadHash,
    seal: {
      stationId: canonical.stationId,
      sealRef: canonical.sealRef,
      approvedBy: canonical.approvedBy,
      sealedAt: canonical.sealedAt,
      payloadHash,
    },
  };
}

