import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Resolve extensionless relative imports inside src/lib/*.ts for direct Node execution.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && !path.extname(specifier) && context.parentURL) {
      const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      if (existsSync(`${base}.ts`)) return nextResolve(pathToFileURL(`${base}.ts`).href, context);
      if (existsSync(`${base}.tsx`)) return nextResolve(pathToFileURL(`${base}.tsx`).href, context);
    }
    return nextResolve(specifier, context);
  },
});

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const toUrl = (rel) => pathToFileURL(path.join(rootDir, rel)).href;

const calc = await import(toUrl("src/lib/calc.ts"));
const audit = await import(toUrl("src/lib/wetstockAudit.ts"));
const payloads = await import(toUrl("src/lib/integrationPayloads.ts"));

const TEST_TANKS = [
  {
    id: "T1",
    name: "Tank 1 · PMS",
    product: "PMS",
    capacityL: 30000,
    calibration: { mode: "geometry", diameterCm: 200, lengthCm: 955 },
  },
  {
    id: "T2",
    name: "Tank 2 · AGO",
    product: "AGO",
    capacityL: 30000,
    calibration: {
      mode: "table",
      points: [
        { cm: 0, litres: 0 },
        { cm: 50, litres: 5850 },
        { cm: 100, litres: 15000 },
        { cm: 150, litres: 24150 },
        { cm: 200, litres: 30000 },
      ],
    },
  },
  {
    id: "T3",
    name: "Tank 3 · IK",
    product: "IK",
    capacityL: 15000,
    calibration: { mode: "geometry", diameterCm: 180, lengthCm: 589 },
  },
];

const TEST_SETTINGS = {
  stationName: "Nairobi Westlands Corridor Forecourt",
  brandNetwork: "Savanna Fuels Network",
  siteCode: "KE-NBO-01",
  physicalAddress: "Corridor Arterial Way, Plot 14, Nairobi",
  section162Manager: "J. Mwangi",
  emergencyContact: "999",
  tankCount: 3,
  dispenserCount: 6,
  country: "Kenya",
  currency: "KES",
  role: "Supervisor",
  lang: "en-KE",
  tenant: "neutral",
  volumetricTolPct: 0.5,
  deliveryTolPct: 0.5,
  waterThresholdMm: 15,
  thresholds: { KES: 5000, TZS: 120000, GHS: 500, ZAR: 1000, UGX: 150000, RWF: 50000 },
};

function makeBaseShift() {
  return {
    id: "SH-2026-001",
    openedAt: "2026-12-08T06:00:00.000Z",
    closedAt: null,
    status: "OPEN",
    gaugingMode: "MANUAL",
    openingL: { T1: 20000, T2: 18000, T3: 9000 },
    deliveries: [],
    meters: [
      { id: "N1", name: "Pump 1 · PMS", tankId: "T1", open: 10000, close: 10000 },
      { id: "N2", name: "Pump 2 · AGO", tankId: "T2", open: 20000, close: 20000 },
      { id: "N3", name: "Pump 3 · IK", tankId: "T3", open: 5000, close: 5000 },
    ],
    closingL: {},
    atgL: {},
    waterMm: {},
    posSalesL: {},
    prices: { T1: 183, T2: 170, T3: 150 },
    cash: { cash: 0, mobileMoney: 0, card: 0 },
    investigation: null,
    signOff: null,
  };
}

// ---------------------------------------------------------------------------
// Guardrail 1: Station ID mismatch hard block (STATION_ID_MISMATCH)
// ---------------------------------------------------------------------------
{
  const shift = makeBaseShift();
  const wrongAtgJson = JSON.stringify({
    stationId: "TZ-DAR-02",
    readings: [{ tankId: "T1", closingL: 16500, waterMm: 2 }],
  });
  const atgRes = payloads.parseInboundPayload(wrongAtgJson, TEST_TANKS, shift, {
    expectedSiteCode: "KE-NBO-01",
    requireStationIdForAtg: true,
  });
  assert.equal(atgRes.ok, false);
  assert.equal(atgRes.code, "STATION_ID_MISMATCH");

  const wrongPosJson = JSON.stringify({
    stationId: "GH-ACC-03",
    sales: [{ tankId: "T1", dispensedL: 3500 }],
  });
  const posRes = payloads.parseInboundPayload(wrongPosJson, TEST_TANKS, shift, {
    expectedSiteCode: "KE-NBO-01",
  });
  assert.equal(posRes.ok, false);
  assert.equal(posRes.code, "STATION_ID_MISMATCH");

  const missingStationAtg = JSON.stringify({
    readings: [{ tankId: "T1", closingL: 16500, waterMm: 0 }],
  });
  const missingIdRes = payloads.parseInboundPayload(missingStationAtg, TEST_TANKS, shift, {
    expectedSiteCode: "KE-NBO-01",
    requireStationIdForAtg: true,
  });
  assert.equal(missingIdRes.ok, false);
  assert.equal(missingIdRes.code, "STATION_ID_MISMATCH");

  const wrongCsv = [
    "station_id,tank_id,closing_l,water_mm,pos_sales_l",
    "ZA-JHB-04,T1,16500,0,3500",
  ].join("\n");
  const csvRes = payloads.parseInboundPayload(wrongCsv, TEST_TANKS, shift, {
    expectedSiteCode: "KE-NBO-01",
    requireStationIdForAtg: true,
  });
  assert.equal(csvRes.ok, false);
  assert.equal(csvRes.code, "STATION_ID_MISMATCH");

  console.log("PASS [1/5] STATION_ID_MISMATCH hard block verified on ATG/POS JSON & CSV imports.");
}

// ---------------------------------------------------------------------------
// Guardrail 2: Duplicate delivery waybill & missing waybill hard block
// ---------------------------------------------------------------------------
{
  const shift = makeBaseShift();

  // Missing waybill -> WAYBILL_REQUIRED
  const missingDirect = audit.validateWaybillUniqueness({
    siteCode: "KE-NBO-01",
    shiftId: shift.id,
    waybillNo: "   ",
    tankId: "T1",
    preDropL: 12000,
    postDropL: 22000,
    existingShiftDeliveries: [],
    recordedWaybills: [],
  });
  assert.equal(missingDirect.ok, false);
  assert.equal(missingDirect.code, "WAYBILL_REQUIRED");

  const missingPayload = payloads.parseInboundPayload(
    JSON.stringify({
      stationId: "KE-NBO-01",
      deliveries: [{ tankId: "T1", preDropL: 12000, postDropL: 22000, waybillNo: "" }],
    }),
    TEST_TANKS,
    shift,
    { expectedSiteCode: "KE-NBO-01" }
  );
  assert.equal(missingPayload.ok, false);
  assert.equal(missingPayload.code, "WAYBILL_REQUIRED");

  // First offload with valid waybill succeeds
  const firstPayload = payloads.parseInboundPayload(
    JSON.stringify({
      stationId: "KE-NBO-01",
      deliveries: [{ tankId: "T1", preDropL: 12000, postDropL: 22000, waybillNo: "WB-2026-001" }],
    }),
    TEST_TANKS,
    shift,
    { expectedSiteCode: "KE-NBO-01", recordedWaybills: [] }
  );
  assert.equal(firstPayload.ok, true);
  assert.equal(firstPayload.newWaybills.length, 1);

  // Re-applying same waybill (case-insensitive) across recordedWaybills is blocked
  const dupAcrossShift = payloads.parseInboundPayload(
    JSON.stringify({
      stationId: "KE-NBO-01",
      deliveries: [{ tankId: "T1", preDropL: 10000, postDropL: 20000, waybillNo: "wb-2026-001" }],
    }),
    TEST_TANKS,
    makeBaseShift(),
    { expectedSiteCode: "KE-NBO-01", recordedWaybills: firstPayload.newWaybills }
  );
  assert.equal(dupAcrossShift.ok, false);
  assert.equal(dupAcrossShift.code, "DUPLICATE_WAYBILL");

  // Re-applying within active shift is also blocked
  const shiftWithDelivery = payloads.mergeShiftImportPatch(shift, firstPayload.patch);
  const dupInShift = audit.validateWaybillUniqueness({
    siteCode: "KE-NBO-01",
    shiftId: shiftWithDelivery.id,
    waybillNo: "WB-2026-001",
    tankId: "T1",
    preDropL: 12000,
    postDropL: 22000,
    existingShiftDeliveries: shiftWithDelivery.deliveries,
    recordedWaybills: [],
  });
  assert.equal(dupInShift.ok, false);
  assert.equal(dupInShift.code, "DUPLICATE_WAYBILL");

  console.log("PASS [2/5] WAYBILL_REQUIRED and DUPLICATE_WAYBILL hard blocks verified.");
}

// ---------------------------------------------------------------------------
// Guardrail 3: Order-independent POS -> ATG vs ATG -> POS merge preserving sales
// ---------------------------------------------------------------------------
{
  const posJson = JSON.stringify({
    stationId: "KE-NBO-01",
    sales: [
      { tankId: "T1", dispensedL: 3500 },
      { tankId: "T2", dispensedL: 1700 },
      { tankId: "T3", dispensedL: 500 },
    ],
    cash: { cash: 510000, mobileMoney: 440000, card: 54500 },
  });

  // Include explicit zero posSalesL in ATG payload to prove late ATG cannot clobber POS sales
  const atgJson = JSON.stringify({
    stationId: "KE-NBO-01",
    readings: [
      { tankId: "T1", closingL: 16500, waterMm: 2, posSalesL: 0 },
      { tankId: "T2", closingL: 16300, waterMm: 4, posSalesL: 0 },
      { tankId: "T3", closingL: 8500, waterMm: 0, posSalesL: 0 },
    ],
  });

  // Order A: POS -> ATG
  const baseA = makeBaseShift();
  const posParsedA = payloads.parseInboundPayload(posJson, TEST_TANKS, baseA, { expectedSiteCode: "KE-NBO-01" });
  assert.equal(posParsedA.ok, true);
  const afterPosA = payloads.mergeShiftImportPatch(baseA, posParsedA.patch);
  const atgParsedA = payloads.parseInboundPayload(atgJson, TEST_TANKS, afterPosA, {
    expectedSiteCode: "KE-NBO-01",
    requireStationIdForAtg: true,
  });
  assert.equal(atgParsedA.ok, true);
  const finalA = payloads.mergeShiftImportPatch(afterPosA, atgParsedA.patch);

  // Order B: ATG -> POS
  const baseB = makeBaseShift();
  const atgParsedB = payloads.parseInboundPayload(atgJson, TEST_TANKS, baseB, {
    expectedSiteCode: "KE-NBO-01",
    requireStationIdForAtg: true,
  });
  assert.equal(atgParsedB.ok, true);
  const afterAtgB = payloads.mergeShiftImportPatch(baseB, atgParsedB.patch);
  const posParsedB = payloads.parseInboundPayload(posJson, TEST_TANKS, afterAtgB, { expectedSiteCode: "KE-NBO-01" });
  assert.equal(posParsedB.ok, true);
  const finalB = payloads.mergeShiftImportPatch(afterAtgB, posParsedB.patch);

  assert.deepEqual(finalA.posSalesL, { T1: 3500, T2: 1700, T3: 500 });
  assert.deepEqual(finalA.posSalesL, finalB.posSalesL);
  assert.deepEqual(finalA.atgL, finalB.atgL);
  assert.deepEqual(finalA.cash, finalB.cash);
  assert.equal(finalA.gaugingMode, "ATG");
  assert.equal(finalB.gaugingMode, "ATG");

  const reconA = calc.computeShiftRecon(finalA, TEST_TANKS, TEST_SETTINGS);
  const reconB = calc.computeShiftRecon(finalB, TEST_TANKS, TEST_SETTINGS);
  assert.deepEqual(
    reconA.tanks.map((t) => ({ id: t.tankId, dispensedL: t.dispensedL, closingL: t.closingL, varianceL: t.varianceL })),
    reconB.tanks.map((t) => ({ id: t.tankId, dispensedL: t.dispensedL, closingL: t.closingL, varianceL: t.varianceL }))
  );

  console.log("PASS [3/5] Order-independent POS <-> ATG merge preserves non-zero pump sales.");
}

// ---------------------------------------------------------------------------
// Guardrail 4: Physical tank bounds & strapping-table monotonicity
// ---------------------------------------------------------------------------
{
  const negBounds = calc.validateTankReadingBounds(TEST_TANKS[0], { closingL: -10 });
  assert.equal(negBounds.ok, false);
  assert.equal(negBounds.code, "INVALID_TANK_BOUNDS");

  const overCapBounds = calc.validateTankReadingBounds(TEST_TANKS[0], { closingL: 35000 });
  assert.equal(overCapBounds.ok, false);
  assert.equal(overCapBounds.code, "INVALID_TANK_BOUNDS");

  const overDip = calc.safeLitresFromCm(TEST_TANKS[0], 250);
  assert.equal(overDip.ok, false);
  assert.equal(overDip.code, "INVALID_TANK_BOUNDS");

  const negDip = calc.safeLitresFromCm(TEST_TANKS[0], -5);
  assert.equal(negDip.ok, false);
  assert.equal(negDip.code, "INVALID_TANK_BOUNDS");

  const overAtgRes = payloads.parseInboundPayload(
    JSON.stringify({
      stationId: "KE-NBO-01",
      readings: [{ tankId: "T1", closingL: 45000, waterMm: 0 }],
    }),
    TEST_TANKS,
    makeBaseShift(),
    { expectedSiteCode: "KE-NBO-01", requireStationIdForAtg: true }
  );
  assert.equal(overAtgRes.ok, false);
  assert.equal(overAtgRes.code, "INVALID_TANK_BOUNDS");

  // Non-monotonic strapping tables (decreasing volume and duplicate cm)
  const invertedTable = calc.validateStrappingTable([
    { cm: 0, litres: 0 },
    { cm: 50, litres: 6000 },
    { cm: 100, litres: 5500 },
  ]);
  assert.equal(invertedTable.ok, false);
  assert.equal(invertedTable.code, "INVALID_STRAPPING_TABLE");

  const dupCmParsed = calc.parseChart("0,0\n50,5850\n50,7000");
  assert.equal(dupCmParsed.code, "INVALID_STRAPPING_TABLE");
  assert.ok(dupCmParsed.errors.length > 0);

  const badStrapPayload = payloads.parseInboundPayload(
    JSON.stringify({
      stationId: "KE-NBO-01",
      strappingTable: [
        { cm: 0, litres: 0 },
        { cm: 50, litres: 8000 },
        { cm: 100, litres: 4000 },
      ],
      readings: [{ tankId: "T2", closingL: 15000, waterMm: 0 }],
    }),
    TEST_TANKS,
    makeBaseShift(),
    { expectedSiteCode: "KE-NBO-01" }
  );
  assert.equal(badStrapPayload.ok, false);
  assert.equal(badStrapPayload.code, "INVALID_STRAPPING_TABLE");

  const badShift = makeBaseShift();
  badShift.closingL = { T1: 32000, T2: 16000, T3: 8500 };
  assert.throws(
    () => calc.computeShiftRecon(badShift, TEST_TANKS, TEST_SETTINGS, [], [], { strict: true }),
    /INVALID_TANK_BOUNDS/
  );

  console.log("PASS [4/5] Tank bounds and strapping-table monotonicity checks enforced.");
}

// ---------------------------------------------------------------------------
// Guardrail 5: Decoupled shift closure vs. variance investigation closure
// ---------------------------------------------------------------------------
{
  const shift = makeBaseShift();
  shift.gaugingMode = "ATG";
  shift.posSalesL = { T1: 3500, T2: 1700, T3: 500 };
  // Inject -250 L variance on T1 (exceeds +-0.5% tolerance)
  shift.atgL = { T1: 16250, T2: 16300, T3: 8500 };
  shift.closingL = { T1: 16250, T2: 16300, T3: 8500 };
  shift.cash = { cash: 510000, mobileMoney: 440000, card: 54500 };

  const recon = calc.computeShiftRecon(shift, TEST_TANKS, TEST_SETTINGS);
  assert.equal(audit.shiftHasOpenVariance(recon), true);

  const handover = audit.closeShiftHandover({
    siteCode: "KE-NBO-01",
    stationName: TEST_SETTINGS.stationName,
    shift,
    recon,
    handoverClosedBy: "P. Ochieng",
    handoverSupervisorId: "SUP-104",
    handoverRole: "Supervisor",
    assignedOwner: "J. Mwangi (Sec 16.2)",
    preliminaryCause: "METER_ERROR",
    preliminaryNote: "T1 nozzle 1 under-reading suspected; meter calibration booked.",
    ledger: [],
  });

  assert.equal(handover.closedShift.status, "CLOSED");
  assert.equal(handover.auditRecord.eventType, "VARIANCE_OPEN_INVESTIGATION");
  assert.notEqual(handover.auditRecord.eventType, "VARIANCE_RESOLVED");
  assert.equal(handover.auditRecord.followUpStatus, "OPEN_INVESTIGATION");
  assert.equal(handover.auditRecord.assignedOwner, "J. Mwangi (Sec 16.2)");
  assert.ok(handover.nextLedger.some((e) => e.type === "SHIFT_CLOSED"));
  assert.ok(handover.nextLedger.some((e) => e.type === "VARIANCE_OPEN_INVESTIGATION"));
  assert.equal(handover.nextLedger.some((e) => e.type === "VARIANCE_RESOLVED"), false);

  // Unauthorized role or missing corrective action cannot resolve variance
  assert.throws(
    () =>
      audit.resolveVarianceInvestigation({
        record: handover.auditRecord,
        supervisorName: "Attendant User",
        supervisorId: "ATT-01",
        supervisorRole: "Attendant",
        rootCause: "METER_ERROR",
        correctiveAction: "Checked pump.",
        ledger: handover.nextLedger,
      }),
    /UNAUTHORIZED_ROLE/
  );

  // Explicit authorized supervisor sign-off transitions to VARIANCE_RESOLVED
  const resolved = audit.resolveVarianceInvestigation({
    record: handover.auditRecord,
    supervisorName: "J. Mwangi",
    supervisorId: "MGR-162",
    supervisorRole: "Station Manager",
    rootCause: "METER_ERROR",
    correctiveAction: "Weights & Measures re-calibrated Pump 1; variance reconciled.",
    ledger: handover.nextLedger,
  });

  assert.equal(resolved.resolvedRecord.eventType, "VARIANCE_RESOLVED");
  assert.equal(resolved.resolvedRecord.followUpStatus, "RESOLVED");
  assert.ok(resolved.resolvedRecord.resolutionHash && resolved.resolvedRecord.resolutionHash.length === 64);
  assert.equal(resolved.nextLedger[resolved.nextLedger.length - 1].type, "VARIANCE_RESOLVED");

  console.log("PASS [5/5] Decoupled shift handover (VARIANCE_OPEN_INVESTIGATION) -> supervisor VARIANCE_RESOLVED verified.");
}

console.log("\nALL 5 WETSTOCK IT/OT GUARDRAILS VERIFIED SUCCESSFULLY.");

