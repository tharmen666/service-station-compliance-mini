"use client";

import { useMemo, useState } from "react";
import { Download, ShieldCheck, ShieldAlert } from "lucide-react";
import { useStore } from "@/lib/store";
import { verifyLedger } from "@/lib/ledger";
import { Alert, FOOTER_TEXT, PageHeader, useT } from "@/components/ui";
import type { DipstickType } from "@/lib/types";

function extractDipstickType(payload: unknown): DipstickType | "" {
  if (payload && typeof payload === "object" && "dipstickType" in payload) {
    const v = (payload as { dipstickType?: unknown }).dipstickType;
    if (v === "wooden" || v === "aluminium") return v;
  }
  return "";
}

function extractFollowUp(payload: unknown): { owner?: string; status?: string } {
  if (payload && typeof payload === "object") {
    const p = payload as { assignedOwner?: unknown; followUpStatus?: unknown };
    return {
      owner: typeof p.assignedOwner === "string" ? p.assignedOwner : undefined,
      status: typeof p.followUpStatus === "string" ? p.followUpStatus : undefined,
    };
  }
  return {};
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function LedgerPage() {
  const { state } = useStore();
  const { t } = useT();
  const [result, setResult] = useState<ReturnType<typeof verifyLedger> | null>(null);
  const reversed = useMemo(() => [...state.ledger].reverse(), [state.ledger]);

  const exportAuditCsv = () => {
    const rows = [
      ["seq", "ts", "role", "type", "dipstick_type", "summary", "hash"],
      ...state.ledger.map((e) => [
        e.seq,
        e.ts,
        e.role,
        e.type,
        extractDipstickType(e.payload),
        e.summary,
        e.hash,
      ]),
    ];
    const body = rows.map((r) => r.map(csvCell).join(",")).join("\n");
    const blob = new Blob([`${body}\n# ${FOOTER_TEXT}\n`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "service-station-audit-ledger.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <PageHeader title={t("ledgerTitle")} sub={t("ledgerSub")} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          className="btn w-full"
          onClick={() => setResult(verifyLedger(state.ledger, state.shifts, state.settings.siteCode))}
        >
          <ShieldCheck size={20} aria-hidden="true" />
          {t("verify")}
        </button>
        <button type="button" className="btn-ghost w-full" onClick={exportAuditCsv}>
          <Download size={20} aria-hidden="true" />
          {t("exportAuditCsv")}
        </button>
      </div>

      {result ? (
        result.ok ? (
          <Alert tone="ok">
            {t("ledgerOk")} · {state.ledger.length} entries · All sealed shift payload hashes verified
          </Alert>
        ) : (
          <Alert tone="danger">
            <ShieldAlert size={20} aria-hidden="true" className="mr-1 inline" />
            {result.code === "SEAL_TAMPER_DETECTED" ? (
              <span>
                <strong>SEAL_TAMPER_DETECTED</strong> — Tampered sealed shift(s):{" "}
                {result.tamperedShiftIds.join(", ") || "Unknown"}.{" "}
                {result.details.map((d) => d.reason).join(" · ")}
              </span>
            ) : (
              <span>
                {t("ledgerBroken")} #{result.brokenAt}
              </span>
            )}
          </Alert>
        )
      ) : null}

      <ol className="space-y-2">
        {reversed.map((e) => {
          const dipType = extractDipstickType(e.payload);
          const followUp = extractFollowUp(e.payload);
          const isOpenInv = e.type === "VARIANCE_OPEN_INVESTIGATION";
          const isResolved = e.type === "VARIANCE_RESOLVED";
          const isPostSeal = e.type === "POST_SEAL_ADJUSTMENT";
          const isApproveAdj = e.type === "APPROVE_ADJUSTMENT";
          return (
            <li
              key={e.seq}
              data-testid="ledger-entry"
              className={`card p-3 ${
                isOpenInv || isPostSeal
                  ? "border-amber-500/60"
                  : isResolved || isApproveAdj
                    ? "border-emerald-500/60"
                    : ""
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-muted">
                  #{e.seq} · {new Date(e.ts).toLocaleString()} · {e.role}
                </p>
                {dipType ? (
                  <span
                    className={
                      dipType === "aluminium"
                        ? "rounded-full border border-amber-500/60 bg-amber-950/60 px-2.5 py-0.5 text-xs font-extrabold uppercase text-amber-200"
                        : "rounded-full border border-emerald-500/60 bg-emerald-950/60 px-2.5 py-0.5 text-xs font-extrabold uppercase text-emerald-200"
                    }
                  >
                    {dipType === "aluminium" ? "Dipstick: Aluminium (Legacy)" : "Dipstick: Wooden"}
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-lg font-extrabold text-amber-300">{e.type}</p>
                {isOpenInv ? (
                  <span className="rounded-full border border-amber-500/60 bg-amber-950/60 px-2.5 py-0.5 text-xs font-extrabold uppercase text-amber-200">
                    Open Investigation
                  </span>
                ) : null}
                {isResolved ? (
                  <span className="rounded-full border border-emerald-500/60 bg-emerald-950/60 px-2.5 py-0.5 text-xs font-extrabold uppercase text-emerald-200">
                    Supervisor Resolved
                  </span>
                ) : null}
                {isPostSeal ? (
                  <span className="rounded-full border border-amber-500/60 bg-amber-950/60 px-2.5 py-0.5 text-xs font-extrabold uppercase text-amber-200">
                    Post-Seal Adjustment (Pending)
                  </span>
                ) : null}
                {isApproveAdj ? (
                  <span className="rounded-full border border-emerald-500/60 bg-emerald-950/60 px-2.5 py-0.5 text-xs font-extrabold uppercase text-emerald-200">
                    Adjustment Approved
                  </span>
                ) : null}
              </div>
              {followUp.owner || followUp.status ? (
                <p className="text-xs font-mono text-slate-300">
                  {followUp.owner ? `Owner: ${followUp.owner}` : ""}
                  {followUp.owner && followUp.status ? " · " : ""}
                  {followUp.status ? `followUpStatus: ${followUp.status}` : ""}
                </p>
              ) : null}
              <p className="text-base text-slate-100">{e.summary}</p>
              <p className="mt-1 break-all font-mono text-xs text-muted">sha256: {e.hash}</p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
