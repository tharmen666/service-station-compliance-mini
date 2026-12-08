import {
  type ShiftRecon,
  validateStrappingTable,
  validateTankReadingBounds,
} from "./calc";
import { sha256Hex } from "./sha256";
import type {
  ChartPoint,
  Delivery,
  GaugingMode,
  IngestedAtgImportRecord,
  LedgerEntry,
  RecordedWaybillEntry,
  Settings,
  Shift,
  Tank,
} from "./types";
import {
  assertShiftMutable,
  createRecordedWaybillEntry,
  guardShiftMutation,
  validateWaybillUniqueness,
} from "./wetstockAudit";

function csvCell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildShiftAuditJson(
  shift: Shift,
  recon: ShiftRecon,
  tanks: Tank[],
  settings: Settings,
  ledger: LedgerEntry[]
): string {
  const tankName = (id: string) => tanks.find((t) => t.id === id)?.name ?? id;
  const payload = {
    schema: "gear.wetstock.shift_audit.v1",
    generatedAt: new Date().toISOString(),
    station: {
      name: settings.stationName,
      brandNetwork: settings.brandNetwork,
      siteCode: settings.siteCode,
      physicalAddress: settings.physicalAddress,
      country: settings.country,
      currency: settings.currency,
      section162Manager: settings.section162Manager,
      emergencyContact: settings.emergencyContact,
      tankCount: settings.tankCount,
      dispenserCount: settings.dispenserCount,
      volumetricTolerancePct: settings.volumetricTolPct,
      deliveryTolerancePct: settings.deliveryTolPct,
      waterThresholdMm: settings.waterThresholdMm ?? 15,
    },
    shift: {
      id: shift.id,
      status: shift.status,
      gaugingMode: recon.gaugingMode,
      openedAt: shift.openedAt,
      closedAt: shift.closedAt,
      atgTelemetryMeta: shift.atgTelemetryMeta ?? null,
      investigation: shift.investigation,
      signOff: shift.signOff,
    },
    reconciliation: {
      locked: recon.locked,
      allClosingEntered: recon.allClosingEntered,
      expectedRevenue: Math.round(recon.expectedRevenue * 100) / 100,
      collectedRevenue: Math.round(recon.collected * 100) / 100,
      shortfall: Math.round(recon.shortfall * 100) / 100,
      tanks: recon.tanks.map((r) => ({
        tankId: r.tankId,
        tankName: tankName(r.tankId),
        product: r.product,
        openingL: r.openingL,
        deliveredL: r.deliveredL,
        dispensedL: r.dispensedL,
        theoreticalL: r.theoreticalL,
        closingL: r.closingL,
        closingSource: r.closingSource,
        varianceL: r.varianceL,
        variancePct: r.variancePct !== null ? Number(r.variancePct.toFixed(3)) : null,
        waterMm: r.waterMm,
        locked: r.locked,
        flags: r.flags,
      })),
    },
    triggers: recon.triggers,
    ledgerTipHash: ledger[ledger.length - 1]?.hash ?? null,
    ledgerEntriesCount: ledger.length,
  };
  return JSON.stringify(payload, null, 2);
}

export function buildErpCsv(
  shift: Shift,
  recon: ShiftRecon,
  tanks: Tank[],
  settings: Settings
): string {
  const headers = [
    "station_name",
    "site_code",
    "brand_network",
    "section_16_2_manager",
    "country",
    "currency",
    "shift_id",
    "shift_status",
    "gauging_mode",
    "tank_id",
    "tank_name",
    "product",
    "opening_l",
    "delivered_l",
    "dispensed_l",
    "theoretical_l",
    "closing_l",
    "closing_source",
    "variance_l",
    "variance_pct",
    "water_mm",
    "locked",
    "root_cause",
    "supervisor_name",
    "supervisor_id",
    "sha256_seal",
  ];
  const rows = recon.tanks.map((r) => {
    const tk = tanks.find((t) => t.id === r.tankId);
    return [
      settings.stationName,
      settings.siteCode,
      settings.brandNetwork,
      settings.section162Manager,
      settings.country,
      settings.currency,
      shift.id,
      shift.status,
      recon.gaugingMode,
      r.tankId,
      tk?.name ?? r.tankId,
      r.product,
      r.openingL,
      r.deliveredL,
      r.dispensedL,
      r.theoreticalL,
      r.closingL ?? "",
      r.closingSource,
      r.varianceL ?? "",
      r.variancePct !== null ? r.variancePct.toFixed(3) : "",
      r.waterMm ?? "",
      r.locked ? "YES" : "NO",
      shift.investigation?.cause ?? "",
      shift.signOff?.name ?? "",
      shift.signOff?.supervisorId ?? "",
      shift.signOff?.hash ?? "",
    ];
  });
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

export function buildWebhookPayload(
  shift: Shift,
  recon: ShiftRecon,
  tanks: Tank[],
  settings: Settings
): string {
  const body = {
    event: "forecourt.shift.wetstock_snapshot",
    version: "1.0",
    compatibleSystems: ["SAP", "Prizm", "Sage", "TitanCloud", "OMIS-4"],
    sentAt: new Date().toISOString(),
    stationName: settings.stationName,
    brandNetwork: settings.brandNetwork,
    siteCode: settings.siteCode,
    physicalAddress: settings.physicalAddress,
    section162Manager: settings.section162Manager,
    emergencyContact: settings.emergencyContact,
    tankCount: settings.tankCount,
    dispenserCount: settings.dispenserCount,
    country: settings.country,
    currency: settings.currency,
    shiftId: shift.id,
    gaugingMode: recon.gaugingMode,
    locked: recon.locked,
    blockingTriggers: recon.triggers.filter((t) => t.blocksClose).map((t) => t.id),
    totals: {
      expectedRevenue: Math.round(recon.expectedRevenue * 100) / 100,
      collected: Math.round(recon.collected * 100) / 100,
      shortfall: Math.round(recon.shortfall * 100) / 100,
    },
    tanks: recon.tanks.map((r) => ({
      tankId: r.tankId,
      tankName: tanks.find((t) => t.id === r.tankId)?.name ?? r.tankId,
      product: r.product,
      theoreticalL: r.theoreticalL,
      closingL: r.closingL,
      varianceL: r.varianceL,
      variancePct: r.variancePct !== null ? Number(r.variancePct.toFixed(3)) : null,
      waterMm: r.waterMm,
      locked: r.locked,
    })),
    investigation: shift.investigation,
    signOff: shift.signOff,
  };
  const signatureSha256 = sha256Hex(JSON.stringify(body));
  return JSON.stringify({ ...body, signatureSha256 }, null, 2);
}

export function buildSampleAtgJson(siteCode = "KE-PILOT-01"): string {
  return JSON.stringify(
    {
      probeSchema: "Veeder-Root-TLS / Gilbarco Standardized v1",
      stationId: siteCode,
      capturedAt: new Date().toISOString(),
      readings: [
        { tankId: "T1", closingL: 23392, waterMm: 2 },
        { tankId: "T2", closingL: 14485, waterMm: 4 },
        { tankId: "T3", closingL: 8291, waterMm: 0 },
      ],
    },
    null,
    2
  );
}

export function buildSamplePosJson(siteCode = "KE-PILOT-01"): string {
  return JSON.stringify(
    {
      posSystem: "Generic Forecourt POS / Prizm Export",
      stationId: siteCode,
      sales: [
        { tankId: "T1", dispensedL: 3500 },
        { tankId: "T2", dispensedL: 1700 },
        { tankId: "T3", dispensedL: 500 },
      ],
      cash: { cash: 510000, mobileMoney: 440000, card: 54500 },
    },
    null,
    2
  );
}

export function buildSampleCsv(siteCode = "KE-PILOT-01"): string {
  return [
    "station_id,tank_id,closing_l,water_mm,pos_sales_l",
    `${siteCode},T1,23392,2,3500`,
    `${siteCode},T2,14485,4,1700`,
    `${siteCode},T3,8291,0,500`,
  ].join("\n");
}

export const SAMPLE_ATG_JSON = buildSampleAtgJson("KE-PILOT-01");
export const SAMPLE_POS_JSON = buildSamplePosJson("KE-PILOT-01");
export const SAMPLE_CSV = buildSampleCsv("KE-PILOT-01");

export type GuardrailErrorCode =
  | "SHIFT_SEALED_IMMUTABLE"
  | "STATION_ID_MISMATCH"
  | "DUPLICATE_WAYBILL"
  | "WAYBILL_REQUIRED"
  | "DUPLICATE_ATG_IMPORT"
  | "MANUAL_READING_EXCEEDS_CAPACITY"
  | "INVALID_TANK_BOUNDS"
  | "INVALID_STRAPPING_TABLE"
  | "INVALID_PAYLOAD";

export type ParsedPayloadResult =
  | {
      ok: true;
      detectedMode: GaugingMode;
      patch: Partial<Shift>;
      newWaybills: RecordedWaybillEntry[];
      atgImportRecord?: IngestedAtgImportRecord;
      summary: string[];
    }
  | {
      ok: false;
      code?: GuardrailErrorCode;
      errors: string[];
    };

export interface ParseInboundOptions {
  expectedSiteCode?: string;
  recordedWaybills?: RecordedWaybillEntry[];
  ingestedAtgImports?: IngestedAtgImportRecord[];
  requireStationIdForAtg?: boolean;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

export function computeAtgPayloadFingerprint(params: {
  stationId: string;
  readings: Array<{
    tankId: string;
    closingL?: number | null;
    openingL?: number | null;
    waterMm?: number | null;
  }>;
  capturedAt?: string | null;
  rawFallback?: string;
}): string {
  const cleanSite = String(params.stationId || "DEFAULT").trim().toUpperCase();
  const canonicalReadings = [...(params.readings ?? [])]
    .map((r) => ({
      tankId: String(r.tankId || "").trim().toUpperCase(),
      closingL: typeof r.closingL === "number" && Number.isFinite(r.closingL) ? round1(r.closingL) : null,
      openingL: typeof r.openingL === "number" && Number.isFinite(r.openingL) ? round1(r.openingL) : null,
      waterMm: typeof r.waterMm === "number" && Number.isFinite(r.waterMm) ? round1(r.waterMm) : null,
    }))
    .filter((r) => r.tankId !== "")
    .sort((a, b) => a.tankId.localeCompare(b.tankId));

  if (canonicalReadings.length === 0 && params.rawFallback) {
    return sha256Hex(`${cleanSite}::RAW::${params.rawFallback.trim()}`);
  }

  return sha256Hex(
    JSON.stringify({
      schema: "gear.atg.fingerprint.v1",
      stationId: cleanSite,
      capturedAt: params.capturedAt ? String(params.capturedAt).trim() : "",
      readings: canonicalReadings,
    })
  );
}

export function mergeIngestedAtgImports(
  existing: IngestedAtgImportRecord[] | undefined,
  incoming: IngestedAtgImportRecord[]
): IngestedAtgImportRecord[] {
  const byFp = new Map<string, IngestedAtgImportRecord>();
  for (const item of existing ?? []) {
    if (item && item.fingerprint) byFp.set(item.fingerprint, item);
  }
  for (const item of incoming) {
    if (item && item.fingerprint && !byFp.has(item.fingerprint)) {
      byFp.set(item.fingerprint, item);
    }
  }
  return Array.from(byFp.values());
}

export function extractProposedAtgForAdjustment(
  rawText: string,
  tanks: Tank[],
  siteCode: string
):
  | { ok: true; proposedClosingL: Record<string, number>; sourceAtgHash: string }
  | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) return { ok: false, error: "Empty payload." };
  const dummyShift: Shift = {
    id: "PREVIEW",
    openedAt: new Date().toISOString(),
    closedAt: null,
    status: "OPEN",
    gaugingMode: "ATG",
    openingL: {},
    deliveries: [],
    meters: [],
    closingL: {},
    atgL: {},
    prices: {},
    cash: { cash: 0, mobileMoney: 0, card: 0 },
    investigation: null,
    signOff: null,
  };
  const parsed = parseInboundPayload(trimmed, tanks, dummyShift, {
    expectedSiteCode: siteCode,
  });
  if (!parsed.ok) {
    return { ok: false, error: parsed.errors[0] ?? "Could not parse ATG readings." };
  }
  const proposedClosingL = { ...(parsed.patch.atgL ?? parsed.patch.closingL ?? {}) };
  if (Object.keys(proposedClosingL).length === 0) {
    return { ok: false, error: "Payload contains no tank closing volumes for post-seal adjustment." };
  }
  return {
    ok: true,
    proposedClosingL,
    sourceAtgHash: parsed.atgImportRecord?.fingerprint ?? sha256Hex(trimmed),
  };
}

export function validateStationIdMatch(
  incomingSiteCode: string | undefined | null,
  expectedSiteCode: string | undefined | null
): { ok: true } | { ok: false; code: "STATION_ID_MISMATCH"; error: string } {
  const expected = String(expectedSiteCode ?? "").trim().toUpperCase();
  const incoming = String(incomingSiteCode ?? "").trim().toUpperCase();
  if (!expected || !incoming) return { ok: true };
  if (expected !== incoming) {
    return {
      ok: false,
      code: "STATION_ID_MISMATCH",
      error: `STATION_ID_MISMATCH: Incoming file is tagged for station "${incoming}" which does not match active station "${expected}".`,
    };
  }
  return { ok: true };
}

function normalizeStrappingPoints(raw: unknown): ChartPoint[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.map((item) => {
    if (!item || typeof item !== "object") return { cm: NaN, litres: NaN };
    const pt = item as Record<string, unknown>;
    const cm =
      typeof pt.cm === "number"
        ? pt.cm
        : typeof pt.mm === "number"
          ? pt.mm / 10
          : Number(pt.cm ?? NaN);
    const litres = Number(pt.litres ?? pt.volumeL ?? NaN);
    return { cm, litres };
  });
}

function hasAnyNonZeroCash(c: Shift["cash"] | undefined): boolean {
  if (!c) return false;
  return (c.cash ?? 0) > 0 || (c.mobileMoney ?? 0) > 0 || (c.card ?? 0) > 0;
}

/**
 * Merges an incoming POS or ATG import patch into a Shift without allowing a late
 * ATG import (with zero sales/cash) to overwrite previously imported POS sales or cash tenders.
 */
export function mergeShiftImportPatch(shift: Shift, patch: Partial<Shift>): Shift {
  assertShiftMutable(shift, "merge import patch");
  const mergedPos: Record<string, number> = { ...(shift.posSalesL ?? {}) };
  if (patch.posSalesL) {
    for (const [tankId, val] of Object.entries(patch.posSalesL)) {
      if (typeof val === "number" && Number.isFinite(val)) {
        if (val > 0 || !(tankId in mergedPos) || mergedPos[tankId] === 0) {
          mergedPos[tankId] = val;
        }
      }
    }
  }

  const mergedAtg: Record<string, number> = {
    ...(shift.atgL ?? {}),
    ...(patch.atgL ?? {}),
  };
  const mergedClosing: Record<string, number> = {
    ...(shift.closingL ?? {}),
    ...(patch.closingL ?? {}),
  };
  const mergedOpening: Record<string, number> = {
    ...(shift.openingL ?? {}),
    ...(patch.openingL ?? {}),
  };
  const mergedWater: Record<string, number> = {
    ...(shift.waterMm ?? {}),
    ...(patch.waterMm ?? {}),
  };

  const mergedCash =
    patch.cash && (hasAnyNonZeroCash(patch.cash) || !hasAnyNonZeroCash(shift.cash))
      ? patch.cash
      : shift.cash;

  const existingDeliveries = shift.deliveries ?? [];
  const incomingDeliveries = patch.deliveries ?? [];
  const mergedDeliveries =
    incomingDeliveries.length > 0 && incomingDeliveries.length >= existingDeliveries.length
      ? incomingDeliveries
      : existingDeliveries;

  const mergedMeters =
    patch.meters && patch.meters.length > 0
      ? patch.meters.map((pm) => {
          const prev = shift.meters.find((m) => m.id === pm.id);
          if (prev && prev.close > prev.open && pm.close <= pm.open) {
            return prev;
          }
          return pm;
        })
      : shift.meters;

  const hasAtg = Object.keys(mergedAtg).length > 0;
  const hasPos = Object.values(mergedPos).some((v) => v > 0) || Object.keys(mergedPos).length > 0;
  const nextMode: GaugingMode = hasAtg
    ? "ATG"
    : hasPos
      ? "HYBRID"
      : patch.gaugingMode ?? shift.gaugingMode ?? "MANUAL";

  return {
    ...shift,
    ...patch,
    gaugingMode: nextMode,
    openingL: mergedOpening,
    closingL: mergedClosing,
    atgL: mergedAtg,
    waterMm: mergedWater,
    posSalesL: mergedPos,
    cash: mergedCash,
    deliveries: mergedDeliveries,
    meters: mergedMeters,
  };
}

export function parseInboundPayload(
  rawText: string,
  tanks: Tank[],
  shift: Shift,
  options: ParseInboundOptions = {}
): ParsedPayloadResult {
  const sealedCheck = guardShiftMutation(shift, "import ATG/POS/delivery payload");
  if (!sealedCheck.ok) {
    return {
      ok: false,
      code: "SHIFT_SEALED_IMMUTABLE",
      errors: [sealedCheck.error],
    };
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, code: "INVALID_PAYLOAD", errors: ["Paste a JSON or CSV payload first."] };
  }

  const expectedSite = options.expectedSiteCode?.trim() ?? "";
  const recordedWaybills = options.recordedWaybills ?? [];
  const ingestedAtgImports = options.ingestedAtgImports ?? [];

  const nextOpeningL = { ...shift.openingL };
  const nextClosingL = { ...shift.closingL };
  const nextAtgL = { ...shift.atgL };
  const nextWaterMm = { ...(shift.waterMm ?? {}) };
  const nextPosSalesL = { ...(shift.posSalesL ?? {}) };
  const nextDeliveries: Delivery[] = [...shift.deliveries];
  const newWaybills: RecordedWaybillEntry[] = [];
  let nextCash = { ...shift.cash };
  const summary: string[] = [];

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { ok: false, code: "INVALID_PAYLOAD", errors: ["Invalid JSON syntax."] };
    }

    const root = Array.isArray(parsed) ? { readings: parsed } : (parsed as Record<string, unknown>);

    // 1. Validate optional strapping table monotonicity before any calculations
    const rootStrap = normalizeStrappingPoints(root.strappingTable ?? root.calibrationTable);
    if (rootStrap) {
      const strapCheck = validateStrappingTable(rootStrap);
      if (!strapCheck.ok) {
        return { ok: false, code: "INVALID_STRAPPING_TABLE", errors: strapCheck.errors };
      }
    }

    // 2. Station ID hard block
    const rootSiteRaw = root.stationId ?? root.siteCode ?? root.station_id ?? root.site_code;
    const rootSiteStr = typeof rootSiteRaw === "string" ? rootSiteRaw.trim() : "";
    const siteCheck = validateStationIdMatch(rootSiteStr, expectedSite);
    if (!siteCheck.ok) {
      return { ok: false, code: "STATION_ID_MISMATCH", errors: [siteCheck.error] };
    }

    const readings = Array.isArray(root.readings)
      ? root.readings
      : Array.isArray(root.tanks)
        ? root.tanks
        : [];
    const sales = Array.isArray(root.sales) ? root.sales : [];
    const deliveriesRaw = Array.isArray(root.deliveries) ? root.deliveries : [];

    let hasAtg = false;
    let hasPos = false;
    const atgReadingsForFp: Array<{
      tankId: string;
      closingL?: number | null;
      openingL?: number | null;
      waterMm?: number | null;
    }> = [];

    for (const item of readings) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;

      const itemStrap = normalizeStrappingPoints(r.strappingTable ?? r.calibrationTable);
      if (itemStrap) {
        const strapCheck = validateStrappingTable(itemStrap);
        if (!strapCheck.ok) {
          return { ok: false, code: "INVALID_STRAPPING_TABLE", errors: strapCheck.errors };
        }
      }

      const itemSite = r.stationId ?? r.siteCode ?? r.station_id ?? r.site_code;
      if (typeof itemSite === "string" && itemSite.trim()) {
        const itemSiteCheck = validateStationIdMatch(itemSite, expectedSite);
        if (!itemSiteCheck.ok) {
          return { ok: false, code: "STATION_ID_MISMATCH", errors: [itemSiteCheck.error] };
        }
      }

      const tankId = String(r.tankId ?? r.tank_id ?? "").trim();
      const tank = tanks.find((t) => t.id.toUpperCase() === tankId.toUpperCase());
      if (!tank) continue;

      const openRaw = r.openingL ?? r.opening_l;
      const volRaw = r.closingL ?? r.volumeL ?? r.productVolumeL ?? r.closing_l;
      const waterMmRaw =
        r.waterMm !== undefined
          ? r.waterMm
          : r.water_mm !== undefined
            ? r.water_mm
            : typeof r.waterCm === "number"
              ? r.waterCm * 10
              : typeof r.water_cm === "number"
                ? r.water_cm * 10
                : undefined;

      const boundsCheck = validateTankReadingBounds(tank, {
        openingL: typeof openRaw === "number" ? openRaw : openRaw !== undefined ? Number(openRaw) : undefined,
        closingL: typeof volRaw === "number" ? volRaw : volRaw !== undefined ? Number(volRaw) : undefined,
        waterMm:
          typeof waterMmRaw === "number"
            ? waterMmRaw
            : waterMmRaw !== undefined
              ? Number(waterMmRaw)
              : undefined,
      });
      if (!boundsCheck.ok) {
        return { ok: false, code: "INVALID_TANK_BOUNDS", errors: boundsCheck.errors };
      }

      if (openRaw !== undefined) {
        const openNum = Number(openRaw);
        nextOpeningL[tank.id] = openNum;
        summary.push(`${tank.id} opening: ${openNum.toLocaleString()} L`);
      }

      if (volRaw !== undefined) {
        const volNum = Number(volRaw);
        nextAtgL[tank.id] = volNum;
        nextClosingL[tank.id] = volNum;
        hasAtg = true;
        summary.push(`${tank.id} closing: ${volNum.toLocaleString()} L`);
      }

      if (waterMmRaw !== undefined) {
        const mmNum = Number(waterMmRaw);
        nextWaterMm[tank.id] = Math.round(mmNum * 10) / 10;
        summary.push(`${tank.id} water: ${nextWaterMm[tank.id]} mm`);
      }

      if (volRaw !== undefined || openRaw !== undefined || waterMmRaw !== undefined) {
        atgReadingsForFp.push({
          tankId: tank.id,
          closingL: volRaw !== undefined ? Number(volRaw) : null,
          openingL: openRaw !== undefined ? Number(openRaw) : null,
          waterMm: waterMmRaw !== undefined ? Math.round(Number(waterMmRaw) * 10) / 10 : null,
        });
      }

      const posRaw = r.dispensedL ?? r.posSalesL ?? r.pos_sales_l;
      if (posRaw !== undefined) {
        const posNum = Number(posRaw);
        if (!Number.isFinite(posNum) || posNum < 0) {
          return {
            ok: false,
            code: "INVALID_TANK_BOUNDS",
            errors: [`INVALID_TANK_BOUNDS: ${tank.name} (${tank.id}) POS sales cannot be negative (${posRaw}).`],
          };
        }
        if (posNum > 0 || !(tank.id in nextPosSalesL)) {
          nextPosSalesL[tank.id] = posNum;
          hasPos = true;
          summary.push(`${tank.id} POS sales: ${posNum.toLocaleString()} L`);
        }
      }
    }

    if (options.requireStationIdForAtg && hasAtg && expectedSite && !rootSiteStr) {
      return {
        ok: false,
        code: "STATION_ID_MISMATCH",
        errors: [
          `STATION_ID_MISMATCH: ATG payload is missing stationId/siteCode (expected "${expectedSite}").`,
        ],
      };
    }

    for (const item of deliveriesRaw) {
      if (!item || typeof item !== "object") continue;
      const d = item as Record<string, unknown>;
      const tankId = String(d.tankId ?? d.tank_id ?? "").trim();
      const tank = tanks.find((t) => t.id.toUpperCase() === tankId.toUpperCase());
      if (!tank) continue;

      const waybillNo = String(d.waybillNo ?? d.waybillRef ?? d.waybill_no ?? "").trim();
      const preDropL = Number(d.preDropL ?? d.pre_drop_l ?? 0);
      const deliveryLitres = d.deliveryLitres ?? d.delivery_l ?? d.deliveryNoteL ?? d.omnicommL;
      const postDropL =
        d.postDropL !== undefined || d.post_drop_l !== undefined
          ? Number(d.postDropL ?? d.post_drop_l)
          : preDropL + Number(deliveryLitres ?? 0);

      const delBounds = validateTankReadingBounds(tank, { preDropL, postDropL });
      if (!delBounds.ok) {
        return { ok: false, code: "INVALID_TANK_BOUNDS", errors: delBounds.errors };
      }
      if (postDropL < preDropL) {
        return {
          ok: false,
          code: "INVALID_TANK_BOUNDS",
          errors: [
            `INVALID_TANK_BOUNDS: ${tank.name} delivery post-drop (${postDropL} L) cannot be less than pre-drop (${preDropL} L).`,
          ],
        };
      }

      const dupCheck = validateWaybillUniqueness({
        siteCode: expectedSite || rootSiteStr || "DEFAULT",
        shiftId: shift.id,
        waybillNo,
        tankId: tank.id,
        preDropL,
        postDropL,
        existingShiftDeliveries: nextDeliveries,
        recordedWaybills: [...recordedWaybills, ...newWaybills],
      });
      if (!dupCheck.ok) {
        return { ok: false, code: dupCheck.code, errors: [dupCheck.error] };
      }

      const expectedDrop =
        deliveryLitres !== undefined && deliveryLitres !== null && Number.isFinite(Number(deliveryLitres))
          ? Number(deliveryLitres)
          : postDropL - preDropL;

      const newDel: Delivery = {
        tankId: tank.id,
        preDropL,
        postDropL,
        omnicommL: expectedDrop,
        deliveryNoteL: expectedDrop,
        waybillNo,
        gpsArrivalIso: typeof d.gpsArrivalIso === "string" ? d.gpsArrivalIso : null,
      };
      nextDeliveries.push(newDel);
      if (waybillNo) {
        newWaybills.push(
          createRecordedWaybillEntry({
            siteCode: expectedSite || rootSiteStr || "DEFAULT",
            shiftId: shift.id,
            waybillNo,
            tankId: tank.id,
            deliveredL: postDropL - preDropL,
          })
        );
      }
      summary.push(`${tank.id} delivery ${waybillNo || "(no waybill)"}: +${(postDropL - preDropL).toLocaleString()} L`);
    }

    for (const item of sales) {
      if (!item || typeof item !== "object") continue;
      const s = item as Record<string, unknown>;
      const tankId = String(s.tankId ?? s.tank_id ?? "").trim();
      const tank = tanks.find((t) => t.id.toUpperCase() === tankId.toUpperCase());
      if (!tank) continue;
      const litres = Number(s.dispensedL ?? s.litres ?? s.volumeL ?? s.pos_sales_l);
      if (!Number.isFinite(litres) || litres < 0) {
        return {
          ok: false,
          code: "INVALID_TANK_BOUNDS",
          errors: [`INVALID_TANK_BOUNDS: ${tank.name} (${tank.id}) POS sales cannot be negative.`],
        };
      }
      if (litres > 0 || !(tank.id in nextPosSalesL)) {
        nextPosSalesL[tank.id] = litres;
        hasPos = true;
        summary.push(`${tank.id} POS sales: ${litres.toLocaleString()} L`);
      }
    }

    if (root.cash && typeof root.cash === "object") {
      const c = root.cash as Record<string, unknown>;
      const incomingCash = {
        cash: typeof c.cash === "number" && c.cash >= 0 ? c.cash : nextCash.cash,
        mobileMoney:
          typeof c.mobileMoney === "number" && c.mobileMoney >= 0
            ? c.mobileMoney
            : nextCash.mobileMoney,
        card: typeof c.card === "number" && c.card >= 0 ? c.card : nextCash.card,
      };
      if (hasAnyNonZeroCash(incomingCash) || !hasAnyNonZeroCash(shift.cash)) {
        nextCash = incomingCash;
        summary.push("Cash/Mobile/Card totals updated");
      }
    }

    if (summary.length === 0) {
      return {
        ok: false,
        code: "INVALID_PAYLOAD",
        errors: [
          `No matching tank records found. Expected tankId in [${tanks.map((t) => t.id).join(", ")}] inside readings[], tanks[], deliveries[], or sales[].`,
        ],
      };
    }

    const totalHasAtg = hasAtg || Object.keys(nextAtgL).length > 0;
    const totalHasPos = hasPos || Object.values(nextPosSalesL).some((v) => v > 0);
    const detectedMode: GaugingMode = totalHasAtg
      ? "ATG"
      : totalHasPos
        ? "HYBRID"
        : shift.gaugingMode ?? "MANUAL";

    let atgImportRecord: IngestedAtgImportRecord | undefined;
    if (hasAtg) {
      const fpSite = (rootSiteStr || expectedSite || "DEFAULT").trim().toUpperCase();
      const capturedAt = typeof root.capturedAt === "string" ? root.capturedAt : null;
      const fingerprint = computeAtgPayloadFingerprint({
        stationId: fpSite,
        capturedAt,
        readings: atgReadingsForFp,
        rawFallback: trimmed,
      });
      const existingDup = ingestedAtgImports.find((rec) => rec.fingerprint === fingerprint);
      if (existingDup) {
        return {
          ok: false,
          code: "DUPLICATE_ATG_IMPORT",
          errors: [
            `DUPLICATE_ATG_IMPORT: This ATG file/payload (${fingerprint.slice(0, 12)}…) was already imported at ${existingDup.importedAt} (Ref: ${existingDup.reference}, Shift: ${existingDup.shiftId}). Duplicate ATG imports are blocked.`,
          ],
        };
      }
      atgImportRecord = {
        fingerprint,
        siteCode: fpSite,
        shiftId: shift.id,
        source: String(root.probeSchema ?? root.stationId ?? "Imported ATG JSON"),
        importedAt: new Date().toISOString(),
        reference: `ATG-${fpSite}-${fingerprint.slice(0, 8).toUpperCase()}`,
        readingCount: atgReadingsForFp.length,
      };
    }

    return {
      ok: true,
      detectedMode,
      newWaybills,
      atgImportRecord,
      patch: {
        gaugingMode: detectedMode,
        openingL: nextOpeningL,
        atgL: nextAtgL,
        closingL: nextClosingL,
        waterMm: nextWaterMm,
        posSalesL: nextPosSalesL,
        deliveries: nextDeliveries,
        cash: nextCash,
        atgTelemetryMeta: hasAtg
          ? {
              source: String(root.probeSchema ?? root.stationId ?? "Imported ATG JSON"),
              capturedAt:
                typeof root.capturedAt === "string" ? root.capturedAt : new Date().toISOString(),
              probeSchema: String(root.probeSchema ?? "Standardized ATG JSON"),
            }
          : shift.atgTelemetryMeta,
      },
      summary,
    };
  }

  // CSV mode
  const rawLines = trimmed.split(/\r?\n/).map((l) => l.trim());
  let commentSite = "";
  for (const l of rawLines) {
    const match = /^#\s*(?:station_id|site_code)\s*[:=]\s*(.+)$/i.exec(l);
    if (match) commentSite = match[1].trim();
  }
  if (commentSite) {
    const check = validateStationIdMatch(commentSite, expectedSite);
    if (!check.ok) {
      return { ok: false, code: "STATION_ID_MISMATCH", errors: [check.error] };
    }
  }

  const lines = rawLines.filter((l) => l && !l.startsWith("#"));
  if (lines.length < 2) {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      errors: ["CSV must have a header row and at least one data row."],
    };
  }

  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const idxTank = headers.findIndex((h) => h === "tank_id" || h === "tankid");
  if (idxTank < 0) {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      errors: ["CSV header must include tank_id (or tankId)."],
    };
  }
  const idxSite = headers.findIndex((h) => h === "station_id" || h === "site_code" || h === "stationid" || h === "sitecode");
  const idxOpen = headers.findIndex((h) => h === "opening_l" || h === "openingl");
  const idxClose = headers.findIndex((h) => h === "closing_l" || h === "volumel" || h === "closingl");
  const idxWaterMm = headers.findIndex((h) => h === "water_mm" || h === "watermm");
  const idxWaterCm = headers.findIndex((h) => h === "water_cm" || h === "watercm");
  const idxPos = headers.findIndex((h) => h === "pos_sales_l" || h === "dispensed_l" || h === "dispensedl");
  const idxWaybill = headers.findIndex((h) => h === "waybill_no" || h === "waybill_ref" || h === "waybillno");
  const idxPreDrop = headers.findIndex((h) => h === "pre_drop_l" || h === "predropl");
  const idxPostDrop = headers.findIndex((h) => h === "post_drop_l" || h === "postdropl");
  const idxDelL = headers.findIndex((h) => h === "delivery_l" || h === "deliveryl");

  let hasAtg = false;
  let hasPos = false;
  let sawStationId = Boolean(commentSite);
  const csvAtgReadingsForFp: Array<{
    tankId: string;
    closingL?: number | null;
    openingL?: number | null;
    waterMm?: number | null;
  }> = [];
  let csvSite = commentSite;

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.trim());

    if (idxSite >= 0 && cols[idxSite]) {
      sawStationId = true;
      if (!csvSite) csvSite = cols[idxSite];
      const siteCheck = validateStationIdMatch(cols[idxSite], expectedSite);
      if (!siteCheck.ok) {
        return { ok: false, code: "STATION_ID_MISMATCH", errors: [siteCheck.error] };
      }
    }

    const rawId = cols[idxTank] ?? "";
    const tank = tanks.find((t) => t.id.toUpperCase() === rawId.toUpperCase());
    if (!tank) continue;

    const openVal = idxOpen >= 0 && cols[idxOpen] !== "" ? Number(cols[idxOpen]) : undefined;
    const closeVal = idxClose >= 0 && cols[idxClose] !== "" ? Number(cols[idxClose]) : undefined;
    const waterVal =
      idxWaterMm >= 0 && cols[idxWaterMm] !== ""
        ? Number(cols[idxWaterMm])
        : idxWaterCm >= 0 && cols[idxWaterCm] !== ""
          ? Number(cols[idxWaterCm]) * 10
          : undefined;

    const bounds = validateTankReadingBounds(tank, {
      openingL: openVal,
      closingL: closeVal,
      waterMm: waterVal,
    });
    if (!bounds.ok) {
      return { ok: false, code: "INVALID_TANK_BOUNDS", errors: bounds.errors };
    }

    if (openVal !== undefined) {
      nextOpeningL[tank.id] = openVal;
      summary.push(`${tank.id} opening: ${openVal.toLocaleString()} L`);
    }
    if (closeVal !== undefined) {
      nextAtgL[tank.id] = closeVal;
      nextClosingL[tank.id] = closeVal;
      hasAtg = true;
      summary.push(`${tank.id} closing: ${closeVal.toLocaleString()} L`);
    }
    if (waterVal !== undefined) {
      nextWaterMm[tank.id] = Math.round(waterVal * 10) / 10;
      summary.push(`${tank.id} water: ${nextWaterMm[tank.id]} mm`);
    }
    if (closeVal !== undefined || openVal !== undefined || waterVal !== undefined) {
      csvAtgReadingsForFp.push({
        tankId: tank.id,
        closingL: closeVal ?? null,
        openingL: openVal ?? null,
        waterMm: waterVal !== undefined ? Math.round(waterVal * 10) / 10 : null,
      });
    }
    if (idxPos >= 0 && cols[idxPos] !== "") {
      const pos = Number(cols[idxPos]);
      if (!Number.isFinite(pos) || pos < 0) {
        return {
          ok: false,
          code: "INVALID_TANK_BOUNDS",
          errors: [`INVALID_TANK_BOUNDS: Row ${i + 1}: POS sales cannot be negative.`],
        };
      }
      if (pos > 0 || !(tank.id in nextPosSalesL)) {
        nextPosSalesL[tank.id] = pos;
        hasPos = true;
        summary.push(`${tank.id} POS sales: ${pos.toLocaleString()} L`);
      }
    }

    const waybillNo = idxWaybill >= 0 ? cols[idxWaybill] ?? "" : "";
    const hasDelData =
      waybillNo !== "" ||
      (idxDelL >= 0 && cols[idxDelL] !== "") ||
      (idxPostDrop >= 0 && cols[idxPostDrop] !== "");
    if (hasDelData) {
      const preDropL = idxPreDrop >= 0 && cols[idxPreDrop] !== "" ? Number(cols[idxPreDrop]) : 0;
      const delL = idxDelL >= 0 && cols[idxDelL] !== "" ? Number(cols[idxDelL]) : 0;
      const postDropL =
        idxPostDrop >= 0 && cols[idxPostDrop] !== "" ? Number(cols[idxPostDrop]) : preDropL + delL;

      const delBounds = validateTankReadingBounds(tank, { preDropL, postDropL });
      if (!delBounds.ok) {
        return { ok: false, code: "INVALID_TANK_BOUNDS", errors: delBounds.errors };
      }
      if (postDropL < preDropL) {
        return {
          ok: false,
          code: "INVALID_TANK_BOUNDS",
          errors: [
            `INVALID_TANK_BOUNDS: ${tank.name} delivery post-drop (${postDropL} L) cannot be less than pre-drop (${preDropL} L).`,
          ],
        };
      }

      const dupCheck = validateWaybillUniqueness({
        siteCode: expectedSite || commentSite || "DEFAULT",
        shiftId: shift.id,
        waybillNo,
        tankId: tank.id,
        preDropL,
        postDropL,
        existingShiftDeliveries: nextDeliveries,
        recordedWaybills: [...recordedWaybills, ...newWaybills],
      });
      if (!dupCheck.ok) {
        return { ok: false, code: dupCheck.code, errors: [dupCheck.error] };
      }

      const expectedDrop = delL > 0 ? delL : postDropL - preDropL;
      nextDeliveries.push({
        tankId: tank.id,
        preDropL,
        postDropL,
        omnicommL: expectedDrop,
        deliveryNoteL: expectedDrop,
        waybillNo,
        gpsArrivalIso: null,
      });
      if (waybillNo) {
        newWaybills.push(
          createRecordedWaybillEntry({
            siteCode: expectedSite || commentSite || "DEFAULT",
            shiftId: shift.id,
            waybillNo,
            tankId: tank.id,
            deliveredL: postDropL - preDropL,
          })
        );
      }
      summary.push(`${tank.id} delivery ${waybillNo || "(no waybill)"}: +${(postDropL - preDropL).toLocaleString()} L`);
    }
  }

  if (options.requireStationIdForAtg && hasAtg && expectedSite && !sawStationId) {
    return {
      ok: false,
      code: "STATION_ID_MISMATCH",
      errors: [
        `STATION_ID_MISMATCH: ATG CSV is missing station_id/site_code (expected "${expectedSite}").`,
      ],
    };
  }

  if (summary.length === 0) {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      errors: ["No valid numeric tank rows parsed from CSV."],
    };
  }

  const totalHasAtg = hasAtg || Object.keys(nextAtgL).length > 0;
  const totalHasPos = hasPos || Object.values(nextPosSalesL).some((v) => v > 0);
  const detectedMode: GaugingMode = totalHasAtg
    ? "ATG"
    : totalHasPos
      ? "HYBRID"
      : shift.gaugingMode ?? "MANUAL";

  let atgImportRecord: IngestedAtgImportRecord | undefined;
  if (hasAtg) {
    const fpSite = (csvSite || expectedSite || "DEFAULT").trim().toUpperCase();
    const fingerprint = computeAtgPayloadFingerprint({
      stationId: fpSite,
      readings: csvAtgReadingsForFp,
      rawFallback: trimmed,
    });
    const existingDup = ingestedAtgImports.find((rec) => rec.fingerprint === fingerprint);
    if (existingDup) {
      return {
        ok: false,
        code: "DUPLICATE_ATG_IMPORT",
        errors: [
          `DUPLICATE_ATG_IMPORT: This ATG CSV file/payload (${fingerprint.slice(0, 12)}…) was already imported at ${existingDup.importedAt} (Ref: ${existingDup.reference}, Shift: ${existingDup.shiftId}). Duplicate ATG imports are blocked.`,
        ],
      };
    }
    atgImportRecord = {
      fingerprint,
      siteCode: fpSite,
      shiftId: shift.id,
      source: "Imported CSV Telemetry",
      importedAt: new Date().toISOString(),
      reference: `ATG-${fpSite}-${fingerprint.slice(0, 8).toUpperCase()}`,
      readingCount: csvAtgReadingsForFp.length,
    };
  }

  return {
    ok: true,
    detectedMode,
    newWaybills,
    atgImportRecord,
    patch: {
      gaugingMode: detectedMode,
      openingL: nextOpeningL,
      atgL: nextAtgL,
      closingL: nextClosingL,
      waterMm: nextWaterMm,
      posSalesL: nextPosSalesL,
      deliveries: nextDeliveries,
      atgTelemetryMeta: hasAtg
        ? {
            source: "Imported CSV Telemetry",
            capturedAt: new Date().toISOString(),
            probeSchema: "CSV Standardized ATG/POS",
          }
        : shift.atgTelemetryMeta,
    },
    summary,
  };
}

export function buildSimulatedAtgPatch(
  tanks: Tank[],
  shift: Shift,
  scenario: "normal" | "alert"
): Partial<Shift> {
  // Ensure realistic meter delta exists if meters haven't moved yet and no POS sales exist
  const hasAnyPos = Object.values(shift.posSalesL ?? {}).some((v) => typeof v === "number" && v > 0);
  const meters = hasAnyPos
    ? shift.meters
    : shift.meters.map((m, idx) => {
        if (m.close > m.open) return m;
        const delta = idx === 0 ? 1850 : idx === 1 ? 1420 : idx === 2 ? 1650 : 580;
        return { ...m, close: m.open + delta };
      });

  const atgL: Record<string, number> = {};
  const closingL: Record<string, number> = { ...shift.closingL };
  const waterMm: Record<string, number> = { ...(shift.waterMm ?? {}) };

  let expectedCash = 0;

  tanks.forEach((tank, idx) => {
    const open = shift.openingL[tank.id] ?? 0;
    const delivered = shift.deliveries
      .filter((d) => d.tankId === tank.id)
      .reduce((s, d) => s + (d.postDropL - d.preDropL), 0);
    const posSale = shift.posSalesL?.[tank.id];
    const meterDispensed = meters
      .filter((m) => m.tankId === tank.id && m.close >= m.open)
      .reduce((s, m) => s + (m.close - m.open), 0);
    const dispensed =
      typeof posSale === "number" && Number.isFinite(posSale) && posSale > 0
        ? posSale
        : meterDispensed;
    const theoretical = open + delivered - dispensed;

    expectedCash += dispensed * (shift.prices[tank.id] ?? 170);

    if (scenario === "alert" && idx === 0) {
      // Inject a ~1.1% shortage on Tank 1 to demonstrate Trigger 1 + Trigger 5 lock
      const drop = Math.max(45, Math.round(dispensed * 0.011));
      const val = Math.min(tank.capacityL, Math.max(0, Math.round((theoretical - drop) * 10) / 10));
      atgL[tank.id] = val;
      closingL[tank.id] = val;
      waterMm[tank.id] = 3;
    } else if (scenario === "alert" && idx === 1) {
      const val = Math.min(tank.capacityL, Math.max(0, Math.round((theoretical - 3) * 10) / 10));
      atgL[tank.id] = val;
      closingL[tank.id] = val;
      // Inject 22 mm water ingress on Tank 2 to trigger Water Ingress Alert (> 15 mm)
      waterMm[tank.id] = 22;
    } else {
      const offset = idx === 0 ? -4 : idx === 1 ? 3 : -1;
      const val = Math.min(tank.capacityL, Math.max(0, Math.round((theoretical + offset) * 10) / 10));
      atgL[tank.id] = val;
      closingL[tank.id] = val;
      waterMm[tank.id] = idx === 1 ? 4 : 0;
    }
  });

  const cashTotal = shift.cash.cash + shift.cash.mobileMoney + shift.cash.card;
  const cash =
    cashTotal > 0
      ? shift.cash
      : {
          cash: Math.round(expectedCash * 0.52),
          mobileMoney: Math.round(expectedCash * 0.41),
          card: Math.round(expectedCash * 0.07),
        };

  return {
    gaugingMode: "ATG",
    meters,
    atgL,
    closingL,
    waterMm,
    posSalesL: shift.posSalesL,
    cash,
    atgTelemetryMeta: {
      source:
        scenario === "alert"
          ? "Veeder-Root TLS-450PLUS (Simulated Fault Probe)"
          : "Veeder-Root TLS-450PLUS / Gilbarco Live Probe",
      capturedAt: new Date().toISOString(),
      probeSchema: "Standardized ATG Telemetry v1",
    },
  };
}
