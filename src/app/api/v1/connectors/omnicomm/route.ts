import { NextResponse } from "next/server";
import { validateOmnicomm } from "@/lib/connectors";

export const runtime = "nodejs";

const recordedWaybillsByStation = new Map<string, Set<string>>();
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

// Omnicomm tanker dispatch receiver. The client matches dispatchL against
// pre-drop and post-drop dips using the delivery tolerance in Settings.
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ status: "rejected", errors: ["Body must be valid JSON"] }, { status: 400 });
  }
  if (typeof body === "object" && body !== null && "resetWaybills" in body && (body as { resetWaybills?: unknown }).resetWaybills === true) {
    recordedWaybillsByStation.clear();
    return NextResponse.json({ status: "reset_ok" }, { status: 200 });
  }

  if (isRequestTargetingSealedShift(req, body)) {
    return NextResponse.json(
      {
        status: "rejected",
        code: "SHIFT_SEALED_IMMUTABLE",
        errors: [
          "SHIFT_SEALED_IMMUTABLE: Target shift is sealed/approved and cannot accept direct tanker delivery imports. Log a separate Post-Seal Adjustment instead.",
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

  const rawStation =
    typeof body === "object" && body !== null && "stationId" in body
      ? String((body as { stationId?: unknown }).stationId ?? "").trim().toUpperCase()
      : "DEFAULT";
  const siteKey = expectedSiteCode?.trim().toUpperCase() || rawStation || "DEFAULT";
  const existingWaybills = Array.from(recordedWaybillsByStation.get(siteKey) ?? []);

  const result = validateOmnicomm(body, {
    expectedSiteCode: expectedSiteCode?.trim() || undefined,
    existingWaybills,
  });
  if (!result.ok) {
    const status = result.code === "DUPLICATE_WAYBILL" ? 409 : 422;
    return NextResponse.json(
      { status: "rejected", code: result.code ?? "INVALID_PAYLOAD", errors: result.errors },
      { status }
    );
  }

  const set = recordedWaybillsByStation.get(siteKey) ?? new Set<string>();
  set.add(result.value.waybillNo.trim().toUpperCase());
  recordedWaybillsByStation.set(siteKey, set);

  return NextResponse.json({ status: "accepted", received: result.value }, { status: 202 });
}

export async function GET() {
  return NextResponse.json({
    endpoint: "/api/v1/connectors/omnicomm",
    method: "POST",
    contentType: "application/json",
    fields: {
      stationId: "string",
      waybillNo: "string",
      tankId: "string (optional)",
      dispatchL: "number > 0",
      gpsArrivalIso: "ISO-8601 timestamp",
    },
  });
}
