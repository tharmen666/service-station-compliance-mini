import { NextResponse } from "next/server";
import { validateTitan } from "@/lib/connectors";
import { computeAtgPayloadFingerprint } from "@/lib/integrationPayloads";

export const runtime = "nodejs";

interface IngestedRecord {
  fingerprint: string;
  importedAt: string;
  reference: string;
}

const ingestedAtgByStation = new Map<string, Map<string, IngestedRecord>>();
const SEALED_STATUSES = new Set(["CLOSED", "SEALED", "APPROVED"]);

function isRequestTargetingSealedShift(req: Request, body: unknown): boolean {
  const headerStatus = (req.headers.get("x-shift-status") ?? "").trim().toUpperCase();
  if (SEALED_STATUSES.has(headerStatus)) return true;
  if (typeof body === "object" && body !== null) {
    const obj = body as { shiftStatus?: unknown; shiftSealed?: unknown };
    if (obj.shiftSealed === true) return true;
    const bodyStatus = typeof obj.shiftStatus === "string" ? obj.shiftStatus.trim().toUpperCase() : "";
    if (SEALED_STATUSES.has(bodyStatus)) return true;
  }
  return false;
}

// Titan Cloud ATG ingest. Validates, enforces sealed-shift immutability and duplicate ATG protection,
// and echoes the normalised record.
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ status: "rejected", errors: ["Body must be valid JSON"] }, { status: 400 });
  }

  if (
    typeof body === "object" &&
    body !== null &&
    "resetFingerprints" in body &&
    (body as { resetFingerprints?: unknown }).resetFingerprints === true
  ) {
    ingestedAtgByStation.clear();
    return NextResponse.json({ status: "reset_ok" }, { status: 200 });
  }

  if (isRequestTargetingSealedShift(req, body)) {
    return NextResponse.json(
      {
        status: "rejected",
        code: "SHIFT_SEALED_IMMUTABLE",
        errors: [
          "SHIFT_SEALED_IMMUTABLE: Target shift is sealed/approved and cannot accept direct ATG imports. Log a separate Post-Seal Adjustment instead.",
        ],
      },
      { status: 409 }
    );
  }

  const expectedSiteCode =
    req.headers.get("x-site-code") ??
    req.headers.get("x-station-id") ??
    (typeof body === "object" && body !== null && "expectedSiteCode" in body
      ? String((body as { expectedSiteCode?: unknown }).expectedSiteCode ?? "")
      : undefined);
  const result = validateTitan(body, {
    expectedSiteCode: expectedSiteCode?.trim() || undefined,
  });
  if (!result.ok) {
    return NextResponse.json(
      { status: "rejected", code: result.code ?? "INVALID_PAYLOAD", errors: result.errors },
      { status: 422 }
    );
  }

  const siteKey = result.value.stationId.trim().toUpperCase();
  const fingerprint = computeAtgPayloadFingerprint({
    stationId: siteKey,
    capturedAt: result.value.date,
    readings: result.value.readings.map((r) => ({
      tankId: r.tankId,
      closingL: r.closingL,
      waterMm: r.waterCm !== null ? Math.round(r.waterCm * 10 * 10) / 10 : null,
    })),
  });

  const stationMap = ingestedAtgByStation.get(siteKey) ?? new Map<string, IngestedRecord>();
  const existing = stationMap.get(fingerprint);
  if (existing) {
    return NextResponse.json(
      {
        status: "rejected",
        code: "DUPLICATE_ATG_IMPORT",
        fingerprint,
        originalImport: existing,
        errors: [
          `DUPLICATE_ATG_IMPORT: ATG payload (${fingerprint.slice(0, 12)}…) was already ingested at ${existing.importedAt} (Ref: ${existing.reference}).`,
        ],
      },
      { status: 409 }
    );
  }

  const record: IngestedRecord = {
    fingerprint,
    importedAt: new Date().toISOString(),
    reference: `ATG-${siteKey}-${fingerprint.slice(0, 8).toUpperCase()}`,
  };
  stationMap.set(fingerprint, record);
  ingestedAtgByStation.set(siteKey, stationMap);

  return NextResponse.json(
    {
      status: "accepted",
      fingerprint: record.fingerprint,
      reference: record.reference,
      importedAt: record.importedAt,
      received: result.value,
    },
    { status: 202 }
  );
}

export async function GET() {
  return NextResponse.json({
    endpoint: "/api/v1/connectors/titan-cloud",
    method: "POST",
    contentType: "application/json",
    fields: {
      stationId: "string",
      date: "YYYY-MM-DD",
      readings: "[{ tankId: string, closingL: number >= 0, waterCm?: number >= 0 }]",
    },
  });
}
