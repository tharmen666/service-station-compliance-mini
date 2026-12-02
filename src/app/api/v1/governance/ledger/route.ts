import { NextResponse } from "next/server";
import type { AssuranceReceipt, CapaRecord } from "@/lib/governance/assurance-ledger";
import type { EscalationRecord } from "@/lib/governance/escalation-engine";
import type { StopWorkOrder } from "@/lib/governance/stop-work-authority";
import {
  loadGovernanceFromServer,
  persistGovernanceRecords,
} from "@/lib/governance/neon-persistence";

export const runtime = "nodejs";

export async function GET() {
  const data = await loadGovernanceFromServer();
  return NextResponse.json({
    ok: true,
    ...data,
  });
}

export async function POST(req: Request) {
  let body: {
    receipt?: AssuranceReceipt | null;
    escalation?: EscalationRecord | null;
    capa?: CapaRecord | null;
    swaOrder?: StopWorkOrder | null;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const result = await persistGovernanceRecords({
    receipt: body?.receipt ?? null,
    escalation: body?.escalation ?? null,
    capa: body?.capa ?? null,
    swaOrder: body?.swaOrder ?? null,
  });

  return NextResponse.json({
    ok: true,
    ...result,
    syncedAt: new Date().toISOString(),
  });
}

