/**
 * Neon Postgres + Fail-Safe Server Persistence for Governance & Assurance Ledger.
 * Automatically persists to Neon when DATABASE_URL is configured (idempotent CREATE TABLE IF NOT EXISTS),
 * and cleanly falls back to an in-memory server store when DATABASE_URL is absent so the app never throws 500.
 */

import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { AssuranceReceipt, CapaRecord } from "./assurance-ledger";
import type { EscalationRecord } from "./escalation-engine";
import type { StopWorkOrder } from "./stop-work-authority";

export type GovernanceStorageMode = "neon_postgres" | "local_failsafe";

interface MemoryFallbackStore {
  receipts: AssuranceReceipt[];
  escalations: EscalationRecord[];
  capas: CapaRecord[];
  swaOrders: StopWorkOrder[];
}

const g = globalThis as unknown as { __gearGovernanceMem?: MemoryFallbackStore };
if (!g.__gearGovernanceMem) {
  g.__gearGovernanceMem = { receipts: [], escalations: [], capas: [], swaOrders: [] };
}

let tablesInitialized = false;

function getDatabaseUrl(): string {
  return process.env.DATABASE_URL?.trim() || "";
}

async function ensureTables(sql: NeonQueryFunction<false, false>): Promise<void> {
  if (tablesInitialized) return;
  await sql`
    CREATE TABLE IF NOT EXISTS governance_receipts (
      receipt_id TEXT PRIMARY KEY,
      seq INTEGER NOT NULL,
      timestamp TEXT NOT NULL,
      site_code TEXT NOT NULL,
      country TEXT NOT NULL,
      action_type TEXT NOT NULL,
      verdict TEXT NOT NULL,
      authority_tier TEXT NOT NULL,
      can_execute_statutory_signoff BOOLEAN NOT NULL,
      statutory_reference TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      previous_hash TEXT NOT NULL,
      record_hash TEXT NOT NULL,
      payload JSONB NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS governance_escalations (
      id TEXT PRIMARY KEY,
      site_code TEXT NOT NULL,
      severity TEXT NOT NULL,
      current_tier INTEGER NOT NULL,
      status TEXT NOT NULL,
      sla_due_at TEXT NOT NULL,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS governance_capas (
      capa_id TEXT PRIMARY KEY,
      site_code TEXT NOT NULL,
      severity TEXT NOT NULL,
      status TEXT NOT NULL,
      source_receipt_id TEXT NOT NULL,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS governance_swa_orders (
      swa_id TEXT PRIMARY KEY,
      site_code TEXT NOT NULL,
      status TEXT NOT NULL,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  tablesInitialized = true;
}

export async function loadGovernanceFromServer(): Promise<{
  storageMode: GovernanceStorageMode;
  receipts: AssuranceReceipt[];
  escalations: EscalationRecord[];
  capas: CapaRecord[];
  swaOrders: StopWorkOrder[];
}> {
  const dbUrl = getDatabaseUrl();
  if (!dbUrl) {
    return {
      storageMode: "local_failsafe",
      receipts: g.__gearGovernanceMem!.receipts,
      escalations: g.__gearGovernanceMem!.escalations,
      capas: g.__gearGovernanceMem!.capas,
      swaOrders: g.__gearGovernanceMem!.swaOrders,
    };
  }

  try {
    const sql = neon(dbUrl);
    await ensureTables(sql);
    const receiptRows = (await sql`
      SELECT payload FROM governance_receipts ORDER BY seq ASC
    `) as { payload: AssuranceReceipt }[];
    const escalationRows = (await sql`
      SELECT payload FROM governance_escalations ORDER BY updated_at DESC
    `) as { payload: EscalationRecord }[];
    const capaRows = (await sql`
      SELECT payload FROM governance_capas ORDER BY updated_at DESC
    `) as { payload: CapaRecord }[];
    const swaRows = (await sql`
      SELECT payload FROM governance_swa_orders ORDER BY updated_at DESC
    `) as { payload: StopWorkOrder }[];

    return {
      storageMode: "neon_postgres",
      receipts: receiptRows.map((r) => r.payload),
      escalations: escalationRows.map((r) => r.payload),
      capas: capaRows.map((r) => r.payload),
      swaOrders: swaRows.map((r) => r.payload),
    };
  } catch {
    return {
      storageMode: "local_failsafe",
      receipts: g.__gearGovernanceMem!.receipts,
      escalations: g.__gearGovernanceMem!.escalations,
      capas: g.__gearGovernanceMem!.capas,
      swaOrders: g.__gearGovernanceMem!.swaOrders,
    };
  }
}

export async function persistGovernanceRecords(input: {
  receipt?: AssuranceReceipt | null;
  escalation?: EscalationRecord | null;
  capa?: CapaRecord | null;
  swaOrder?: StopWorkOrder | null;
}): Promise<{ storageMode: GovernanceStorageMode; persisted: boolean }> {
  const mem = g.__gearGovernanceMem!;
  if (input.receipt) {
    const idx = mem.receipts.findIndex((r) => r.receiptId === input.receipt!.receiptId);
    if (idx >= 0) mem.receipts[idx] = input.receipt;
    else mem.receipts.push(input.receipt);
  }
  if (input.escalation) {
    const idx = mem.escalations.findIndex((e) => e.id === input.escalation!.id);
    if (idx >= 0) mem.escalations[idx] = input.escalation;
    else mem.escalations.unshift(input.escalation);
  }
  if (input.capa) {
    const idx = mem.capas.findIndex((c) => c.capaId === input.capa!.capaId);
    if (idx >= 0) mem.capas[idx] = input.capa;
    else mem.capas.unshift(input.capa);
  }
  if (input.swaOrder) {
    const idx = mem.swaOrders.findIndex((s) => s.swaId === input.swaOrder!.swaId);
    if (idx >= 0) mem.swaOrders[idx] = input.swaOrder;
    else mem.swaOrders.unshift(input.swaOrder);
  }

  const dbUrl = getDatabaseUrl();
  if (!dbUrl) {
    return { storageMode: "local_failsafe", persisted: true };
  }

  try {
    const sql = neon(dbUrl);
    await ensureTables(sql);

    if (input.receipt) {
      const r = input.receipt;
      const payloadJson = JSON.stringify(r);
      await sql`
        INSERT INTO governance_receipts (
          receipt_id, seq, timestamp, site_code, country, action_type, verdict,
          authority_tier, can_execute_statutory_signoff, statutory_reference,
          actor_id, summary, previous_hash, record_hash, payload
        ) VALUES (
          ${r.receiptId}, ${r.seq}, ${r.timestamp}, ${r.siteCode}, ${r.country},
          ${r.actionType}, ${r.verdict}, ${r.authorityTier},
          ${r.canExecuteStatutorySignoff}, ${r.statutoryReference}, ${r.actorId},
          ${r.summary}, ${r.previousHash}, ${r.recordHash}, ${payloadJson}::jsonb
        )
        ON CONFLICT (receipt_id) DO NOTHING
      `;
    }

    if (input.escalation) {
      const e = input.escalation;
      const payloadJson = JSON.stringify(e);
      await sql`
        INSERT INTO governance_escalations (
          id, site_code, severity, current_tier, status, sla_due_at, payload
        ) VALUES (
          ${e.id}, ${e.siteCode}, ${e.severity}, ${e.currentTier}, ${e.status},
          ${e.slaDueAt}, ${payloadJson}::jsonb
        )
        ON CONFLICT (id) DO UPDATE SET
          current_tier = EXCLUDED.current_tier,
          status = EXCLUDED.status,
          sla_due_at = EXCLUDED.sla_due_at,
          payload = EXCLUDED.payload,
          updated_at = NOW()
      `;
    }

    if (input.capa) {
      const c = input.capa;
      const payloadJson = JSON.stringify(c);
      await sql`
        INSERT INTO governance_capas (
          capa_id, site_code, severity, status, source_receipt_id, payload
        ) VALUES (
          ${c.capaId}, ${c.siteCode}, ${c.severity}, ${c.status}, ${c.sourceReceiptId},
          ${payloadJson}::jsonb
        )
        ON CONFLICT (capa_id) DO UPDATE SET
          status = EXCLUDED.status,
          payload = EXCLUDED.payload,
          updated_at = NOW()
      `;
    }

    if (input.swaOrder) {
      const s = input.swaOrder;
      const payloadJson = JSON.stringify(s);
      await sql`
        INSERT INTO governance_swa_orders (
          swa_id, site_code, status, payload
        ) VALUES (
          ${s.swaId}, ${s.siteCode}, ${s.status}, ${payloadJson}::jsonb
        )
        ON CONFLICT (swa_id) DO UPDATE SET
          status = EXCLUDED.status,
          payload = EXCLUDED.payload,
          updated_at = NOW()
      `;
    }

    return { storageMode: "neon_postgres", persisted: true };
  } catch {
    return { storageMode: "local_failsafe", persisted: true };
  }
}
