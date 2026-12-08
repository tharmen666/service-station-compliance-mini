"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Cable,
  CheckCircle2,
  Cpu,
  Droplets,
  FileUp,
  Lock,
  Plus,
  Ruler,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { useGovernance } from "@/lib/governance/governance-store";
import { MIN_REVIEW_DWELL_MS } from "@/lib/governance/human-vigilance";
import {
  computeShiftRecon,
  maxCm,
  maxDipMm,
  safeLitresFromCm,
  safeLitresFromMm,
  validateManualTankReading,
  validateTankReadingBounds,
  type ShiftRecon,
} from "@/lib/calc";
import { appendLedger } from "@/lib/ledger";
import {
  buildSampleAtgJson,
  buildSamplePosJson,
  buildSimulatedAtgPatch,
  mergeIngestedAtgImports,
  mergeShiftImportPatch,
  parseInboundPayload,
} from "@/lib/integrationPayloads";
import {
  applyApprovedAdjustmentsToNewShift,
  approvePostSealAdjustment,
  closeShiftHandover,
  createPostSealAdjustment,
  createRecordedWaybillEntry,
  isShiftSealed,
  mergeRecordedWaybills,
  resolveVarianceInvestigation,
  shiftHasOpenVariance,
  validateWaybillUniqueness,
} from "@/lib/wetstockAudit";
import { FiveTriggerMonitorCard } from "@/components/FiveTriggerMonitorCard";
import { HybridAiDiagnosticCard } from "@/components/HybridAiDiagnosticCard";
import { IntegrationHubPanel } from "@/components/IntegrationHubPanel";
import { VoiceBriefingBar } from "@/components/VoiceBriefingBar";
import { Alert, Card, DipstickField, NumberField, PageHeader, fmt, useT } from "@/components/ui";
import type {
  Delivery,
  DipstickType,
  GaugingMode,
  InvestigationCause,
  PostSealAdjustment,
  Role,
  Shift,
  Tank,
  VarianceAuditRecord,
} from "@/lib/types";

const CAUSES: InvestigationCause[] = [
  "CALIBRATION_DRIFT",
  "SUSPECTED_UNDERGROUND_LEAK",
  "DELIVERY_SHORT_DROP",
  "METER_ERROR",
  "THEFT_UNACCOUNTED",
  "OTHER",
];
const SIGN_ROLES: Role[] = ["Supervisor", "Station Manager"];
const DWELL_SECONDS = (MIN_REVIEW_DWELL_MS / 1000).toFixed(1);

/** Money / price inputs: never store negative or non-numeric values. */
const nonNeg = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);

type StepId = 1 | 2 | 3;

const GAUGING_MODES: {
  id: GaugingMode;
  labelKey: "modeManual" | "modeHybrid" | "modeAtg";
  desc: string;
}[] = [
  {
    id: "MANUAL",
    labelKey: "modeManual",
    desc: "Physical dipstick cm-to-Litres strapping + manual pump totalizer entry.",
  },
  {
    id: "HYBRID",
    labelKey: "modeHybrid",
    desc: "Manual tank dip paired with POS sales CSV/JSON import (Step 2).",
  },
  {
    id: "ATG",
    labelKey: "modeAtg",
    desc: "Standardized ATG telemetry (Veeder-Root / Gilbarco / generic probe JSON or CSV).",
  },
];

function badgeTone(badge: string): string {
  if (badge === "Action Blocked") return "border-red-500/60 bg-red-950/60 text-red-200";
  if (badge === "Open Investigation Required") return "border-amber-500/60 bg-amber-950/60 text-amber-200";
  if (badge === "Pending" || badge === "Optional / Ready") return "border-slate-600 bg-slate-800 text-slate-200";
  return "border-emerald-500/60 bg-emerald-950/60 text-emerald-200";
}

export default function ShiftPage() {
  const { state, mutate } = useStore();
  const { runGovernedGate } = useGovernance();
  const { t } = useT();
  const { tanks, shifts, settings, nozzles, dips } = state;
  const role = settings.role;

  const [hubOpen, setHubOpen] = useState(false);
  const [step, setStep] = useState<StepId>(1);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  const current = shifts.find((s) => !isShiftSealed(s)) ?? null;
  const lastClosed = [...shifts].reverse().find((s) => isShiftSealed(s)) ?? null;

  const openNewShift = () => {
    const last = lastClosed;
    const openingL: Record<string, number> = {};
    tanks.forEach((tk) => (openingL[tk.id] = last?.closingL[tk.id] ?? 0));
    const meters = last
      ? last.meters.map((m) => ({ ...m, open: m.close, close: m.close }))
      : nozzles.map((n) => ({ ...n, open: n.open, close: n.open }));
    const baseShift: Shift = {
      id: `S-${Date.now().toString(36).toUpperCase()}`,
      stationId: settings.siteCode,
      openedAt: new Date().toISOString(),
      closedAt: null,
      status: "OPEN",
      gaugingMode: last?.gaugingMode ?? "MANUAL",
      openingL,
      deliveries: [],
      meters,
      closingL: {},
      atgL: {},
      waterMm: {},
      posSalesL: {},
      prices: last?.prices ?? {},
      cash: { cash: 0, mobileMoney: 0, card: 0 },
      investigation: null,
      signOff: null,
    };
    setStep(1);
    setStep2Error(null);
    mutate((s) => {
      const applied = applyApprovedAdjustmentsToNewShift(
        baseShift,
        s.postSealAdjustments ?? [],
        last?.id ?? null,
        s.tanks
      );
      return {
        ...s,
        shifts: [...s.shifts, applied.shift],
        postSealAdjustments: applied.updatedAdjustments,
        ledger: appendLedger(s.ledger, role, "SHIFT_OPENED", `Shift ${applied.shift.id} opened`, {
          shiftId: applied.shift.id,
          openingL: applied.shift.openingL,
          appliedAdjustmentIds: applied.shift.appliedAdjustmentIds,
        }),
      };
    });
  };

  const currentId = current?.id ?? null;
  const patch = (fn: (sh: Shift) => Shift) => {
    if (!currentId) return;
    mutate((s) => ({
      ...s,
      shifts: s.shifts.map((x) => {
        if (x.id !== currentId || isShiftSealed(x)) return x;
        return fn(x);
      }),
    }));
  };

  if (!current) {
    const latestInv = lastClosed
      ? (state.varianceInvestigations ?? []).find((r) => r.shiftId === lastClosed.id)
      : undefined;
    const lastFollowUp = latestInv?.followUpStatus ?? lastClosed?.investigation?.followUpStatus;
    return (
      <div className="space-y-4">
        <PageHeader
          title={t("shiftTitle")}
          sub={`${settings.siteCode} · ${settings.stationName} · ${settings.brandNetwork} · Mgr: ${settings.section162Manager}`}
        />

        {lastClosed?.signOff ? (
          <Alert tone={lastFollowUp === "OPEN_INVESTIGATION" ? "warn" : "ok"}>
            <p className="font-extrabold">
              Latest Closed Shift: {lastClosed.id} — Handover signed by {lastClosed.signOff.name}
              {lastClosed.signOff.supervisorId ? ` (${lastClosed.signOff.supervisorId})` : ""}
            </p>
            {lastFollowUp === "OPEN_INVESTIGATION" ? (
              <p className="mt-1 text-sm font-bold text-amber-200">
                Variance still under investigation (VARIANCE_OPEN_INVESTIGATION) — supervisor sign-off pending below.
              </p>
            ) : null}
            {lastClosed.signOff.hash ? (
              <p className="mt-1 break-all font-mono text-xs text-emerald-200">
                SHA-256 Handover Seal: {lastClosed.signOff.hash}
              </p>
            ) : null}
          </Alert>
        ) : null}

        <button type="button" className="btn w-full" onClick={openNewShift} data-testid="open-new-shift-btn">
          <Plus size={20} aria-hidden="true" />
          {t("newShift")}
        </button>

        <VarianceResolutionQueue />

        <PostSealAdjustmentsCard />

        <IntegrationHubPanel compact />
      </div>
    );
  }

  const gaugingMode: GaugingMode = current.gaugingMode ?? "MANUAL";
  const recon = computeShiftRecon(current, tanks, settings, shifts, dips);
  const hasGuardrailError = recon.boundsErrors.length > 0 || recon.calibrationErrors.length > 0;
  const openVariance = shiftHasOpenVariance(recon);

  const step1Badge = hasGuardrailError ? "Action Blocked" : recon.allClosingEntered ? "Ready" : "Pending";
  const posEntered = Object.values(current.posSalesL ?? {}).some((v) => v > 0);
  const cashEntered = current.cash.cash + current.cash.mobileMoney + current.cash.card > 0;
  const step2Badge = step2Error
    ? "Action Blocked"
    : current.deliveries.length > 0 || posEntered || cashEntered
      ? "Confirmed"
      : "Optional / Ready";
  const step3Badge =
    hasGuardrailError || !recon.allClosingEntered
      ? "Action Blocked"
      : openVariance
        ? "Open Investigation Required"
        : "Ready to Sign Off";

  const setMode = (mode: GaugingMode) => {
    patch((sh) => ({ ...sh, gaugingMode: mode }));
  };

  const simulateAtg = (scenario: "normal" | "alert") => {
    const simPatch = buildSimulatedAtgPatch(tanks, current, scenario);
    mutate((s) => ({
      ...s,
      shifts: s.shifts.map((x) =>
        x.id === current.id && !isShiftSealed(x) ? mergeShiftImportPatch(x, simPatch) : x
      ),
      ledger: appendLedger(
        s.ledger,
        role,
        "ATG_TELEMETRY_SIMULATED",
        `Simulated ${scenario.toUpperCase()} ATG telemetry applied to ${current.id}`,
        { shiftId: current.id, scenario, atgL: simPatch.atgL, waterMm: simPatch.waterMm }
      ),
    }));
  };

  const closeShift = async (form: HandoverFormValues): Promise<{ ok: boolean; message?: string }> => {
    if (hasGuardrailError) {
      return {
        ok: false,
        message: [...recon.calibrationErrors, ...recon.boundsErrors][0],
      };
    }
    const worstVariancePct = recon.tanks.reduce((max, r) => {
      if (r.varianceL === null || r.theoreticalL <= 0) return max;
      return Math.max(max, Math.abs((r.varianceL / r.theoreticalL) * 100));
    }, 0);

    const outcome = await runGovernedGate(
      "CLEAR_WETSTOCK_VARIANCE",
      {
        siteCode: settings.siteCode,
        country: settings.country,
        actorId: form.supervisorId,
        shiftId: current.id,
        variancePct: worstVariancePct,
        statutoryThresholdPct: settings.volumetricTolPct,
        documentedInvestigation: openVariance
          ? Boolean(form.preliminaryCause && form.preliminaryNote.trim())
          : true,
        rootCause: form.preliminaryCause ?? undefined,
        investigationNote: form.preliminaryNote.trim() || undefined,
        supervisorAttested: form.attested,
        supervisorId: form.supervisorId,
        reviewDwellMs: form.dwellMs,
        humanAttested: form.attested,
      },
      {
        customSummary: openVariance
          ? `Shift ${current.id} handover approved by ${form.supervisorId}; variance remains VARIANCE_OPEN_INVESTIGATION (owner: ${form.assignedOwner}). This is NOT a variance resolution.`
          : undefined,
        assignedOwner: form.assignedOwner,
      }
    );

    if (!outcome.gateResult.allowed) {
      return {
        ok: false,
        message: `${outcome.receipt.verdict} (${outcome.receipt.receiptId}): ${outcome.gateResult.blockingReasons.join(" ")}`,
      };
    }

    mutate((s) => {
      const liveShift = s.shifts.find((x) => x.id === current.id) ?? current;
      // Guard against a double submit sealing the same shift twice.
      if (isShiftSealed(liveShift)) return s;
      // Re-derive the reconciliation from live state so the sealed record matches what is stored.
      const liveRecon = computeShiftRecon(liveShift, s.tanks, s.settings, s.shifts, s.dips);
      const res = closeShiftHandover({
        siteCode: s.settings.siteCode,
        stationName: s.settings.stationName,
        shift: liveShift,
        recon: liveRecon,
        handoverClosedBy: form.name,
        handoverSupervisorId: form.supervisorId,
        handoverRole: form.role,
        assignedOwner: form.assignedOwner,
        preliminaryCause: form.preliminaryCause ?? undefined,
        preliminaryNote: form.preliminaryNote,
        governanceReceiptId: outcome.receipt.receiptId,
        ledger: s.ledger,
      });
      return {
        ...s,
        shifts: s.shifts.map((x) => (x.id === current.id ? res.closedShift : x)),
        ledger: res.nextLedger,
        varianceInvestigations: [res.auditRecord, ...(s.varianceInvestigations ?? [])],
      };
    });
    return { ok: true };
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("shiftTitle")}
        sub={`${settings.siteCode} · ${settings.stationName} (${settings.brandNetwork}) · ${current.id} · ${new Date(current.openedAt).toLocaleString()}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className={hasGuardrailError || openVariance ? "badge-locked" : "badge-open"}>
            {hasGuardrailError
              ? "DATA GUARDRAIL BLOCK"
              : openVariance
                ? "VARIANCE UNDER REVIEW"
                : t("statusOpen")}
          </span>
          <span className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-300">
            {t("role")}: {role}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setHubOpen((v) => !v)}
          className="btn-ghost min-h-[44px] px-3 py-1.5 text-sm"
        >
          <Cable size={16} aria-hidden="true" className="text-amber-400" />
          {hubOpen ? "Hide IT & ERP Connectors" : "IT & ERP Connectors"}
        </button>
      </div>

      {hubOpen ? <IntegrationHubPanel compact /> : null}

      {/* Adaptive Gauging Mode Switcher */}
      <section className="card border-slate-700 bg-slate-900/95">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-extrabold uppercase tracking-wide text-amber-400">
            {t("gaugingModeLabel")}
          </span>
          <span className="font-mono text-xs text-slate-400">Active: {gaugingMode}</span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="group" aria-label={t("gaugingModeLabel")}>
          {GAUGING_MODES.map((m) => {
            const active = gaugingMode === m.id;
            const Icon = m.id === "MANUAL" ? Ruler : m.id === "HYBRID" ? Activity : Cpu;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMode(m.id)}
                className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                  active
                    ? "border-amber-400 bg-amber-500 text-slate-950"
                    : "border-slate-700 bg-slate-950/70 text-slate-200 hover:border-slate-500"
                }`}
              >
                <span className="flex items-center gap-1.5 text-sm font-extrabold">
                  <Icon size={16} aria-hidden="true" />
                  {t(m.labelKey)}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-slate-300">{GAUGING_MODES.find((x) => x.id === gaugingMode)?.desc}</p>
      </section>

      {/* Voice briefing docked in normal flow (no fixed/absolute overlap) */}
      <VoiceBriefingBar shiftId={current.id} stationName={settings.stationName} recon={recon} />

      {/* Guided 3-Step Shift Closure Stepper */}
      <section
        data-testid="guided-shift-closure-flow"
        className="card border-sky-500/40 bg-slate-900/95"
        aria-label="Guided 3-step shift closure"
      >
        <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-sky-300">
          Guided Shift Closure · Follow Steps 1 → 3
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {(
            [
              { id: 1 as const, title: "1. Verify Opening & Closing Dips / Pump Meters", badge: step1Badge },
              { id: 2 as const, title: "2. Confirm Deliveries (Waybills) & POS Sales", badge: step2Badge },
              { id: 3 as const, title: "3. Review Variance Status & Sign Off Handover", badge: step3Badge },
            ]
          ).map((s) => {
            const active = step === s.id;
            return (
              <button
                key={s.id}
                type="button"
                data-testid={`shift-step-${s.id}`}
                aria-current={active ? "step" : undefined}
                onClick={() => setStep(s.id)}
                className={`flex min-h-[72px] min-w-0 flex-col items-start justify-between gap-1.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                  active
                    ? "border-sky-400 bg-sky-950/70 text-white shadow"
                    : "border-slate-700 bg-slate-950/70 text-slate-200 hover:border-slate-500"
                }`}
              >
                <span className="text-sm font-extrabold leading-tight">{s.title}</span>
                <span
                  data-testid={`shift-step-${s.id}-badge`}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-black ${badgeTone(s.badge)}`}
                >
                  {s.badge}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {hasGuardrailError ? (
        <div data-testid="shift-guardrail-errors">
          <Alert tone="danger">
            <strong>Data guardrail block — variance calculations suspended for affected tanks.</strong>
            <ul className="mt-2 list-disc pl-6 text-sm">
              {[...recon.calibrationErrors, ...recon.boundsErrors].map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Alert>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="space-y-4" data-testid="shift-step-1-panel">
          <Card title="Opening Stock (L)">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {tanks.map((tk) => (
                <BoundedVolumeField
                  key={`${current.id}-open-${tk.id}`}
                  tank={tk}
                  label={`${tk.name} — ${t("openingL")}`}
                  value={current.openingL[tk.id] ?? 0}
                  testId={`opening-input-${tk.id}`}
                  field="openingL"
                  onCommit={(v) => patch((sh) => ({ ...sh, openingL: { ...sh.openingL, [tk.id]: v } }))}
                />
              ))}
            </div>
          </Card>

          <Card title="Pump Meter Totalizers">
            <div className="space-y-3">
              {current.meters.map((m) => (
                <div
                  key={m.id}
                  className="space-y-2 rounded-xl border border-slate-700 bg-slate-950/60 p-3 sm:grid sm:grid-cols-3 sm:items-end sm:gap-2 sm:space-y-0"
                >
                  <div className="min-w-0">
                    <p className="text-base font-extrabold text-ink sm:text-lg">{m.name}</p>
                    <p className="text-xs text-muted">
                      Dispensed: {fmt(Math.max(0, m.close - m.open), 0)} L
                      {m.close < m.open ? " · reads backwards" : ""}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-2 min-[340px]:grid-cols-2 sm:contents">
                    <NumberField
                      label={t("meterOpen")}
                      value={m.open}
                      step="1"
                      onChange={(v) =>
                        patch((sh) => ({
                          ...sh,
                          meters: sh.meters.map((x) => (x.id === m.id ? { ...x, open: v } : x)),
                        }))
                      }
                    />
                    <NumberField
                      label={t("meterClose")}
                      value={m.close}
                      step="1"
                      onChange={(v) =>
                        patch((sh) => ({
                          ...sh,
                          meters: sh.meters.map((x) => (x.id === m.id ? { ...x, close: v } : x)),
                        }))
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card title={gaugingMode === "ATG" ? "Closing Volumes (ATG)" : "Closing Dips (Physical Dipstick)"}>
            {gaugingMode === "ATG" ? (
              <div className="mb-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-accent min-h-[44px] px-3 text-xs sm:text-sm"
                  onClick={() => simulateAtg("normal")}
                >
                  <Cpu size={16} aria-hidden="true" />
                  Simulate Live ATG Telemetry
                </button>
                <button
                  type="button"
                  className="btn-ghost min-h-[44px] border-red-500/60 px-3 text-xs text-red-200 hover:border-red-400 sm:text-sm"
                  onClick={() => simulateAtg("alert")}
                >
                  <ShieldAlert size={16} aria-hidden="true" className="text-red-400" />
                  Simulate Variance &amp; Water Alert
                </button>
              </div>
            ) : null}
            <div className="space-y-4">
              {tanks.map((tk) =>
                gaugingMode === "ATG" ? (
                  <AtgClosingRow
                    key={`${current.id}-atg-${tk.id}`}
                    tank={tk}
                    shift={current}
                    waterThresholdMm={settings.waterThresholdMm ?? 15}
                    patch={patch}
                  />
                ) : (
                  <ClosingDipRow
                    key={`${current.id}-dip-${tk.id}`}
                    tank={tk}
                    shift={current}
                    waterThresholdMm={settings.waterThresholdMm ?? 15}
                    onWaterChange={(mm) =>
                      patch((sh) => ({ ...sh, waterMm: { ...(sh.waterMm ?? {}), [tk.id]: mm } }))
                    }
                    onLock={(L, atg, waterMm) =>
                      patch((sh) => ({
                        ...sh,
                        closingL: { ...sh.closingL, [tk.id]: L },
                        atgL: atg === null ? sh.atgL : { ...sh.atgL, [tk.id]: atg },
                        waterMm: { ...(sh.waterMm ?? {}), [tk.id]: waterMm },
                      }))
                    }
                  />
                )
              )}
            </div>
          </Card>

          <div className="flex justify-end">
            <button type="button" className="btn w-full sm:w-auto" onClick={() => setStep(2)} data-testid="step1-next-btn">
              Next: Confirm Deliveries &amp; POS Sales
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="space-y-4" data-testid="shift-step-2-panel">
          <DeliveriesCard
            current={current}
            tanks={tanks}
            deliveryTolPct={settings.deliveryTolPct}
            onGuardrailError={setStep2Error}
          />

          <ShiftImportBox current={current} tanks={tanks} onGuardrailError={setStep2Error} />

          <Card title="Pump Prices & Tender Confirmation">
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {tanks.map((tk) => (
                  <NumberField
                    key={tk.id}
                    label={`${tk.name} — ${t("price")}`}
                    value={current.prices[tk.id] ?? 0}
                    step="0.01"
                    onChange={(v) => patch((sh) => ({ ...sh, prices: { ...sh.prices, [tk.id]: nonNeg(v) } }))}
                  />
                ))}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <NumberField
                  label={`${t("cash")} (${settings.currency})`}
                  value={current.cash.cash}
                  step="1"
                  onChange={(v) => patch((sh) => ({ ...sh, cash: { ...sh.cash, cash: nonNeg(v) } }))}
                />
                <NumberField
                  label={`${t("mobileMoney")} (${settings.currency})`}
                  value={current.cash.mobileMoney}
                  step="1"
                  onChange={(v) => patch((sh) => ({ ...sh, cash: { ...sh.cash, mobileMoney: nonNeg(v) } }))}
                />
                <NumberField
                  label={`${t("card")} (${settings.currency})`}
                  value={current.cash.card}
                  step="1"
                  onChange={(v) => patch((sh) => ({ ...sh, cash: { ...sh.cash, card: nonNeg(v) } }))}
                />
              </div>
            </div>
          </Card>

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
            <button type="button" className="btn-ghost w-full sm:w-auto" onClick={() => setStep(1)}>
              <ArrowLeft size={18} aria-hidden="true" />
              Back to Step 1
            </button>
            <button type="button" className="btn w-full sm:w-auto" onClick={() => setStep(3)} data-testid="step2-next-btn">
              Next: Review Variance &amp; Sign Off
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="space-y-4" data-testid="shift-step-3-panel">
          <ReconSummaryCard recon={recon} currency={settings.currency} />

          <FiveTriggerMonitorCard
            triggers={recon.triggers}
            volumetricTolPct={settings.volumetricTolPct}
            waterThresholdMm={settings.waterThresholdMm ?? 15}
          />

          {recon.reasons.length > 0 ? (
            <Alert tone={hasGuardrailError ? "danger" : "warn"}>
              <strong>{hasGuardrailError ? "Handover blocked:" : "Open discrepancies (will be logged as VARIANCE_OPEN_INVESTIGATION):"}</strong>
              <ul className="mt-2 list-disc pl-6 text-sm sm:text-base">
                {recon.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </Alert>
          ) : null}

          <HybridAiDiagnosticCard
            shiftId={current.id}
            stationName={settings.stationName}
            country={settings.country}
            role={role}
            recon={recon}
            tanks={tanks}
          />

          <Card title="Shift Handover Sign-Off & SHA-256 Seal">
            <HandoverForm
              key={current.id}
              role={role}
              openVariance={openVariance}
              blockedReason={
                hasGuardrailError
                  ? [...recon.calibrationErrors, ...recon.boundsErrors][0]
                  : !recon.allClosingEntered
                    ? t("cannotClose")
                    : ""
              }
              defaultOwner={settings.section162Manager}
              onSign={closeShift}
              nameLabel={t("signOffName")}
              idLabel={t("signOffId")}
              roleGateText={t("roleGate")}
            />
          </Card>

          <VarianceResolutionQueue />

          <PostSealAdjustmentsCard />

          <div className="flex justify-start">
            <button type="button" className="btn-ghost w-full sm:w-auto" onClick={() => setStep(2)}>
              <ArrowLeft size={18} aria-hidden="true" />
              Back to Step 2
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function BoundedVolumeField({
  tank,
  label,
  value,
  onCommit,
  testId,
  field,
}: {
  tank: Tank;
  label: string;
  value: number;
  onCommit: (v: number) => void;
  testId: string;
  field: "openingL" | "atgL";
}) {
  const [draft, setDraft] = useState<string>(String(value));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  return (
    <label className="block min-w-0">
      <span className="label">{label}</span>
      <input
        className={`field ${error ? "border-red-500" : ""}`}
        type="number"
        inputMode="decimal"
        step="1"
        data-testid={testId}
        value={draft}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          if (raw === "" || raw === "-") {
            setError(
              raw === "-"
                ? `INVALID_TANK_BOUNDS: ${tank.name} (${tank.id}) manual volume cannot be negative.`
                : null
            );
            return;
          }
          const v = Number(raw);
          const check = validateManualTankReading(tank, { volumeL: v });
          if (!check.ok) {
            setError(check.errors[0]);
            return;
          }
          setError(null);
          onCommit(v);
        }}
      />
      <span className="mt-1 block text-xs text-muted">0 – {fmt(tank.capacityL, 0)} L</span>
      {error ? (
        <span className="mt-1 block text-sm font-bold text-red-300" data-testid={`${testId}-error`}>
          {error}
        </span>
      ) : null}
    </label>
  );
}

function ShiftImportBox({
  current,
  tanks,
  onGuardrailError,
}: {
  current: Shift;
  tanks: Tank[];
  onGuardrailError: (msg: string | null) => void;
}) {
  const { mutate, state } = useStore();
  const siteCode = state.settings.siteCode;
  const [raw, setRaw] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const applyImport = (text: string) => {
    if (!text.trim()) {
      setMsg({ ok: false, text: "Nothing to import — paste a POS or ATG payload or upload a file first." });
      return;
    }
    const res = parseInboundPayload(text, tanks, current, {
      expectedSiteCode: siteCode,
      recordedWaybills: state.recordedWaybills,
      ingestedAtgImports: state.ingestedAtgImports,
    });
    if (!res.ok) {
      const errText = res.errors.join(" · ");
      setMsg({ ok: false, text: errText });
      onGuardrailError(errText);
      mutate((s) => ({
        ...s,
        ledger: appendLedger(
          s.ledger,
          s.settings.role,
          "IMPORT_REJECTED",
          `${res.code ?? "INVALID_PAYLOAD"}: shift import rejected for ${current.id}`,
          { shiftId: current.id, code: res.code, errors: res.errors }
        ),
      }));
      return;
    }
    mutate((s) => ({
      ...s,
      shifts: s.shifts.map((x) =>
        x.id === current.id && !isShiftSealed(x) ? mergeShiftImportPatch(x, res.patch) : x
      ),
      recordedWaybills: mergeRecordedWaybills(s.recordedWaybills, res.newWaybills),
      ingestedAtgImports: mergeIngestedAtgImports(
        s.ingestedAtgImports,
        res.atgImportRecord ? [res.atgImportRecord] : []
      ),
      ledger: appendLedger(
        s.ledger,
        s.settings.role,
        "PAYLOAD_IMPORTED",
        `Imported ${res.detectedMode} data into shift ${current.id} (order-independent merge)`,
        {
          shiftId: current.id,
          detectedMode: res.detectedMode,
          summary: res.summary,
          atgFingerprint: res.atgImportRecord?.fingerprint,
        }
      ),
    }));
    onGuardrailError(null);
    setMsg({ ok: true, text: `Applied (${res.detectedMode}): ${res.summary.join(" · ")}` });
  };

  const posLine = tanks
    .filter((tk) => typeof current.posSalesL?.[tk.id] === "number" && (current.posSalesL?.[tk.id] ?? 0) > 0)
    .map((tk) => `${tk.name}: ${fmt(current.posSalesL?.[tk.id], 0)} L`)
    .join(" · ");
  const atgLine = tanks
    .filter((tk) => typeof current.atgL?.[tk.id] === "number")
    .map((tk) => `${tk.name}: ${fmt(current.atgL?.[tk.id], 0)} L`)
    .join(" · ");

  return (
    <Card title="POS Sales & Late ATG Import (any order)">
      <p className="mb-2 text-xs text-slate-300">
        Import POS and ATG files in either order — late ATG imports never overwrite POS pump sales. Files tagged for a
        different station ({siteCode} active) are rejected with STATION_ID_MISMATCH.
      </p>
      <div className="mb-2 flex flex-wrap gap-1.5">
        <button
          type="button"
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-200 hover:border-amber-400"
          onClick={() => setRaw(buildSamplePosJson(siteCode))}
        >
          Load Sample POS JSON
        </button>
        <button
          type="button"
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-200 hover:border-amber-400"
          onClick={() => setRaw(buildSampleAtgJson(siteCode))}
        >
          Load Sample ATG JSON
        </button>
      </div>
      <textarea
        className="field min-h-[110px] font-mono text-xs"
        data-testid="shift-import-textarea"
        aria-label="POS or ATG JSON/CSV payload"
        placeholder="Paste POS or ATG JSON / CSV (e.g. station_id,tank_id,closing_l,pos_sales_l)…"
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
      />
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button type="button" className="btn-accent text-sm" data-testid="shift-import-apply-btn" onClick={() => applyImport(raw)}>
          Apply Import to Shift
        </button>
        <label className="btn-ghost cursor-pointer text-sm">
          <FileUp size={16} aria-hidden="true" />
          Upload .CSV / .JSON
          <input
            type="file"
            accept=".csv,.json,text/csv,application/json"
            className="sr-only"
            onChange={async (e) => {
              const input = e.currentTarget;
              const file = input.files?.[0];
              if (!file) return;
              const txt = await file.text();
              input.value = ""; // allow re-uploading the same file after a fix
              setRaw(txt);
              applyImport(txt);
            }}
          />
        </label>
      </div>
      {posLine || atgLine ? (
        <div className="mt-2 space-y-1 text-xs" data-testid="shift-import-status">
          {posLine ? <p className="text-emerald-300">POS sales preserved: {posLine}</p> : null}
          {atgLine ? <p className="text-sky-300">ATG closing: {atgLine}</p> : null}
        </div>
      ) : null}
      {msg ? (
        <div className="mt-2" data-testid={msg.ok ? "shift-import-ok" : "shift-import-error"}>
          <Alert tone={msg.ok ? "ok" : "danger"}>{msg.text}</Alert>
        </div>
      ) : null}
    </Card>
  );
}

function DeliveriesCard({
  current,
  tanks,
  deliveryTolPct,
  onGuardrailError,
}: {
  current: Shift;
  tanks: Tank[];
  deliveryTolPct: number;
  onGuardrailError: (msg: string | null) => void;
}) {
  const { t } = useT();
  const { state, mutate } = useStore();
  const [tankId, setTankId] = useState(tanks[0]?.id ?? "");
  const [pre, setPre] = useState(0);
  const [post, setPost] = useState(0);
  const [omni, setOmni] = useState<string>("");
  const [waybill, setWaybill] = useState("");
  const [error, setError] = useState<string | null>(null);

  const effectiveTankId = tanks.some((tk) => tk.id === tankId) ? tankId : (tanks[0]?.id ?? "");
  const selectedTank = tanks.find((tk) => tk.id === effectiveTankId);
  const gain = post - pre;
  const noteParsed = omni === "" ? null : Number(omni);
  const noteVal = noteParsed !== null && Number.isFinite(noteParsed) ? noteParsed : null;
  const diffPct = noteVal && noteVal > 0 ? (Math.abs(gain - noteVal) / noteVal) * 100 : null;

  const preBounds = selectedTank ? validateManualTankReading(selectedTank, { volumeL: pre }) : null;
  const postBounds = selectedTank ? validateManualTankReading(selectedTank, { volumeL: post }) : null;
  const liveDeliveryBoundsErr =
    preBounds && !preBounds.ok
      ? preBounds.errors[0]
      : postBounds && !postBounds.ok
        ? postBounds.errors[0]
        : null;

  const add = () => {
    if (!selectedTank) return;
    const fail = (msg: string) => {
      setError(msg);
      onGuardrailError(msg);
    };
    if (isShiftSealed(current)) {
      fail(
        `SHIFT_SEALED_IMMUTABLE: Shift ${current.id} is sealed and cannot accept new deliveries directly.`
      );
      return;
    }
    if (!waybill.trim()) {
      fail("WAYBILL_REQUIRED: A waybill / delivery note number is required so each offload can only be applied once.");
      return;
    }
    if (liveDeliveryBoundsErr) {
      fail(liveDeliveryBoundsErr);
      return;
    }
    const bounds = validateTankReadingBounds(selectedTank, { preDropL: pre, postDropL: post });
    if (!bounds.ok) {
      fail(bounds.errors[0]);
      return;
    }
    if (post < pre) {
      fail(`INVALID_TANK_BOUNDS: Post-drop (${post} L) cannot be lower than pre-drop (${pre} L).`);
      return;
    }
    if (gain <= 0) {
      fail(`INVALID_TANK_BOUNDS: Post-drop (${post} L) must be higher than pre-drop (${pre} L) to record an offload.`);
      return;
    }
    const dup = validateWaybillUniqueness({
      siteCode: state.settings.siteCode,
      shiftId: current.id,
      waybillNo: waybill,
      tankId: effectiveTankId,
      preDropL: pre,
      postDropL: post,
      existingShiftDeliveries: current.deliveries,
      recordedWaybills: state.recordedWaybills,
    });
    if (!dup.ok) {
      fail(dup.error);
      mutate((s) => ({
        ...s,
        ledger: appendLedger(s.ledger, s.settings.role, "DELIVERY_REJECTED", dup.error, {
          shiftId: current.id,
          code: dup.code,
          waybillNo: waybill.trim(),
        }),
      }));
      return;
    }

    const d: Delivery = {
      tankId: effectiveTankId,
      preDropL: pre,
      postDropL: post,
      omnicommL: noteVal,
      deliveryNoteL: noteVal,
      waybillNo: waybill.trim(),
      gpsArrivalIso: null,
    };
    const entry = createRecordedWaybillEntry({
      siteCode: state.settings.siteCode,
      shiftId: current.id,
      waybillNo: waybill,
      tankId: effectiveTankId,
      deliveredL: gain,
    });
    mutate((s) => ({
      ...s,
      shifts: s.shifts.map((x) =>
        x.id === current.id && !isShiftSealed(x)
          ? { ...x, deliveries: [...x.deliveries, d] }
          : x
      ),
      recordedWaybills: mergeRecordedWaybills(s.recordedWaybills, [entry]),
      ledger: appendLedger(
        s.ledger,
        s.settings.role,
        "DELIVERY_RECORDED",
        `Waybill ${d.waybillNo} · ${d.tankId} +${gain} L recorded on shift ${current.id}`,
        { shiftId: current.id, ...d, waybillKey: entry.key }
      ),
    }));
    setError(null);
    onGuardrailError(null);
    setPre(0);
    setPost(0);
    setOmni("");
    setWaybill("");
  };

  return (
    <Card title={t("stepDelivery")}>
      <div className="space-y-3">
        {current.deliveries.map((d, i) => {
          const dGain = d.postDropL - d.preDropL;
          const expected = d.deliveryNoteL ?? d.omnicommL;
          return (
            <p
              key={`${d.waybillNo}-${i}`}
              className="break-words rounded-xl border border-slate-700 bg-slate-950/70 p-2.5 text-sm text-slate-100 sm:text-base"
            >
              <strong>{d.waybillNo || "Waybill —"}</strong> · {d.tankId} · Gain:{" "}
              <span className="font-mono font-bold text-emerald-300">+{fmt(dGain)} L</span>
              {expected ? ` (Delivery Note / Omnicomm: ${fmt(expected)} L)` : ""}
            </p>
          );
        })}
        <label className="block">
          <span className="label">Tank (Ullage Cap: {fmt(selectedTank?.capacityL ?? 0, 0)} L)</span>
          <select className="field" value={effectiveTankId} onChange={(e) => setTankId(e.target.value)}>
            {tanks.map((tk) => (
              <option key={tk.id} value={tk.id}>
                {tk.name} ({fmt(tk.capacityL, 0)} L)
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <NumberField label={t("preDrop")} value={pre} step="1" onChange={setPre} />
          <NumberField label={t("postDrop")} value={post} step="1" onChange={setPost} />
          <NumberField label={t("omnicommL")} value={omni} step="1" onChange={(v) => setOmni(String(v))} />
          <label className="block">
            <span className="label">{t("waybill")}</span>
            <input
              className="field"
              data-testid="delivery-waybill-input"
              value={waybill}
              onChange={(e) => setWaybill(e.target.value)}
            />
          </label>
        </div>

        {diffPct !== null && diffPct > deliveryTolPct ? (
          <Alert tone="warn">
            Trigger 4 Alert: Gain ({fmt(gain)} L) differs from Delivery Note ({fmt(noteVal)} L) by {diffPct.toFixed(2)}%
            (&gt; ±{deliveryTolPct}%).
          </Alert>
        ) : null}
        {error || liveDeliveryBoundsErr ? (
          <div data-testid="delivery-guardrail-error">
            <Alert tone="danger">{error ?? liveDeliveryBoundsErr}</Alert>
          </div>
        ) : null}

        <button
          type="button"
          className="btn-ghost w-full"
          data-testid="add-delivery-btn"
          disabled={Boolean(liveDeliveryBoundsErr)}
          onClick={add}
        >
          <Plus size={20} aria-hidden="true" />
          {t("addDelivery")}
        </button>
      </div>
    </Card>
  );
}

function ClosingDipRow({
  tank,
  shift,
  waterThresholdMm,
  onWaterChange,
  onLock,
}: {
  tank: Tank;
  shift: Shift;
  waterThresholdMm: number;
  onWaterChange: (mm: number) => void;
  onLock: (litres: number, atg: number | null, waterMm: number) => void;
}) {
  const { t } = useT();
  const { mutate, state } = useStore();
  const [unit, setUnit] = useState<"cm" | "mm" | "litres">("cm");
  const [cm, setCm] = useState<number>(0);
  const [mm, setMm] = useState<number>(0);
  const [manualVolumeL, setManualVolumeL] = useState<number>(0);
  const [atg, setAtg] = useState<string>("");
  const [waterMm, setWaterMm] = useState<number>(shift.waterMm?.[tank.id] ?? 0);
  const [dipstickType, setDipstickType] = useState<DipstickType>("wooden");

  const dip =
    unit === "cm"
      ? safeLitresFromCm(tank, cm)
      : unit === "mm"
        ? safeLitresFromMm(tank, mm)
        : null;
  const manualBounds =
    unit === "cm"
      ? validateManualTankReading(tank, { dipCm: cm })
      : unit === "mm"
        ? validateManualTankReading(tank, { dipMm: mm })
        : validateManualTankReading(tank, { volumeL: manualVolumeL });
  const litres =
    unit === "litres"
      ? manualBounds.ok
        ? Math.round(manualVolumeL * 10) / 10
        : 0
      : dip && dip.ok
        ? dip.litres
        : 0;

  const atgParsed = atg === "" ? null : Number(atg);
  const atgNum = atgParsed !== null && Number.isFinite(atgParsed) ? atgParsed : null;
  const atgCheck = atgNum === null ? null : validateManualTankReading(tank, { volumeL: atgNum });
  const waterCheck = validateManualTankReading(tank, { waterMm });
  const error = !manualBounds.ok
    ? manualBounds.errors[0]
    : dip && !dip.ok
      ? dip.error
      : atgCheck && !atgCheck.ok
        ? atgCheck.errors[0]
        : !waterCheck.ok
          ? waterCheck.errors[0]
          : null;
  const locked = typeof shift.closingL[tank.id] === "number" || isShiftSealed(shift);

  const lock = () => {
    if (error || locked) return;
    const effectiveCm =
      unit === "cm" ? cm : unit === "mm" ? Math.round((mm / 10) * 100) / 100 : 0;
    onLock(litres, atgNum, waterMm);
    mutate((s) => ({
      ...s,
      dips: [
        ...s.dips,
        {
          id: `D-${Date.now()}`,
          ts: new Date().toISOString(),
          tankId: tank.id,
          cm: effectiveCm,
          litres,
          waterCm: waterMm > 0 ? Math.round((waterMm / 10) * 100) / 100 : 0,
          waterLitres: null,
          kind: "CLOSING",
          dipstickType,
          role: state.settings.role,
        },
      ],
      ledger: appendLedger(
        s.ledger,
        state.settings.role,
        "DIP_RECORDED",
        `${tank.name} closing ${
          unit === "litres"
            ? `${litres} L (manual)`
            : unit === "mm"
              ? `${mm} mm = ${litres} L`
              : `${cm} cm = ${litres} L`
        } | water ${waterMm} mm [${dipstickType}]`,
        { tankId: tank.id, cm: effectiveCm, litres, waterMm, dipstickType, shiftId: shift.id }
      ),
    }));
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 font-extrabold text-ink">
          {tank.name} · {t("closingL")}:{" "}
          <span className="font-mono text-emerald-300">
            {locked
              ? `${fmt(shift.closingL[tank.id])} L ✓`
              : !error
                ? `${fmt(litres)} L`
                : "—"}
          </span>
        </p>
        {waterMm > waterThresholdMm ? <span className="badge-locked">WATER INGRESS {waterMm} MM</span> : null}
      </div>

      <DipstickField value={dipstickType} onChange={setDipstickType} disabled={locked} />

      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={`Closing input unit for ${tank.name}`}>
        {(
          [
            { id: "cm" as const, label: "Dip (cm)" },
            { id: "mm" as const, label: "Dip (mm)" },
            { id: "litres" as const, label: "Volume (L)" },
          ]
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            disabled={locked}
            onClick={() => setUnit(opt.id)}
            className={`rounded-lg border px-2 py-1.5 text-xs font-extrabold transition-colors ${
              unit === opt.id
                ? "border-amber-400 bg-amber-500 text-slate-950"
                : "border-slate-700 bg-slate-950 text-slate-200 hover:border-slate-500"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {unit === "cm" ? (
          <label className="block">
            <span className="label">Closing dip (cm · max {maxCm(tank)})</span>
            <input
              className={`field ${error ? "border-red-500" : ""}`}
              type="number"
              inputMode="decimal"
              step="0.1"
              data-testid={`closing-dip-input-${tank.id}`}
              disabled={locked}
              value={cm}
              onChange={(e) => setCm(e.target.value === "" ? 0 : Number(e.target.value))}
            />
          </label>
        ) : unit === "mm" ? (
          <label className="block">
            <span className="label">Closing dip (mm · max {maxDipMm(tank)})</span>
            <input
              className={`field ${error ? "border-red-500" : ""}`}
              type="number"
              inputMode="decimal"
              step="1"
              data-testid={`closing-dip-mm-input-${tank.id}`}
              disabled={locked}
              value={mm}
              onChange={(e) => setMm(e.target.value === "" ? 0 : Number(e.target.value))}
            />
          </label>
        ) : (
          <label className="block">
            <span className="label">Closing volume (L · max {fmt(tank.capacityL, 0)})</span>
            <input
              className={`field ${error ? "border-red-500" : ""}`}
              type="number"
              inputMode="decimal"
              step="1"
              data-testid={`closing-volume-input-${tank.id}`}
              disabled={locked}
              value={manualVolumeL}
              onChange={(e) => setManualVolumeL(e.target.value === "" ? 0 : Number(e.target.value))}
            />
          </label>
        )}
        <NumberField
          label={t("waterMm")}
          value={waterMm}
          step="0.5"
          min={0}
          hint={`Alert > ${waterThresholdMm} mm`}
          onChange={(v) => {
            // A locked dip is part of the audit trail — never patch it afterwards.
            if (locked) return;
            setWaterMm(v);
            if (Number.isFinite(v) && v >= 0 && v <= maxDipMm(tank)) onWaterChange(v);
          }}
        />
        <NumberField
          label={t("atgClosing")}
          value={atg}
          step="1"
          onChange={(v) => {
            if (!locked) setAtg(String(v));
          }}
        />
      </div>

      {error ? (
        <div data-testid={`closing-dip-error-${tank.id}`}>
          <Alert tone="danger">{error}</Alert>
        </div>
      ) : null}

      <button type="button" className="btn-ghost w-full" onClick={lock} disabled={locked || Boolean(error)}>
        <Lock size={18} aria-hidden="true" />
        {locked ? `${t("recordDip")} ✓` : t("recordDip")}
      </button>
    </div>
  );
}

function AtgClosingRow({
  tank,
  shift,
  waterThresholdMm,
  patch,
}: {
  tank: Tank;
  shift: Shift;
  waterThresholdMm: number;
  patch: (fn: (sh: Shift) => Shift) => void;
}) {
  const atgVal = shift.atgL?.[tank.id];
  const waterVal = shift.waterMm?.[tank.id] ?? 0;
  const [waterErr, setWaterErr] = useState<string | null>(null);

  return (
    <div className="space-y-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 font-extrabold text-ink">
          <Droplets size={18} aria-hidden="true" className="shrink-0 text-amber-400" />
          <span className="truncate">
            {tank.name} — {tank.product}
          </span>
        </p>
        <span className="font-mono text-sm font-bold text-emerald-300">
          {typeof atgVal === "number" ? `${fmt(atgVal)} L (ATG)` : "Awaiting ATG"}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <BoundedVolumeField
          tank={tank}
          label="ATG Closing Volume (L)"
          value={typeof atgVal === "number" ? atgVal : 0}
          testId={`atg-closing-input-${tank.id}`}
          field="atgL"
          onCommit={(v) =>
            patch((sh) => ({
              ...sh,
              atgL: { ...sh.atgL, [tank.id]: v },
              closingL: { ...sh.closingL, [tank.id]: v },
            }))
          }
        />
        <div>
          <NumberField
            label="ATG Water Level (mm)"
            value={waterVal}
            step="0.5"
            hint={`Threshold > ${waterThresholdMm} mm`}
            onChange={(v) => {
              const check = validateTankReadingBounds(tank, { waterMm: v });
              if (!check.ok) {
                setWaterErr(check.errors[0]);
                return;
              }
              setWaterErr(null);
              patch((sh) => ({ ...sh, waterMm: { ...(sh.waterMm ?? {}), [tank.id]: v } }));
            }}
          />
          {waterErr ? <p className="mt-1 text-sm font-bold text-red-300">{waterErr}</p> : null}
        </div>
      </div>
    </div>
  );
}

function ReconSummaryCard({ recon, currency }: { recon: ShiftRecon; currency: string }) {
  const { t } = useT();
  return (
    <Card title="Reconciliation Summary">
      <div className="space-y-2 sm:hidden">
        {recon.tanks.map((r) => (
          <div
            key={r.tankId}
            className={`rounded-xl border p-3 ${r.locked ? "border-red-500/60 bg-red-950/40" : "border-slate-700 bg-slate-950/60"}`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-base font-extrabold text-ink">{r.product.split(" ")[0]}</p>
              <span className="font-mono text-xs text-slate-400">{r.closingSource}</span>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted">{t("dispensed")}</dt>
              <dd className="text-right font-semibold">{fmt(r.dispensedL)} L</dd>
              <dt className="text-muted">{t("theoretical")}</dt>
              <dd className="text-right font-semibold">{fmt(r.theoreticalL)} L</dd>
              <dt className="text-muted">{t("closingL")}</dt>
              <dd className="text-right font-semibold">{r.closingL === null ? "—" : `${fmt(r.closingL)} L`}</dd>
              <dt className="text-muted">{t("variance")}</dt>
              <dd className={`text-right font-extrabold ${r.locked ? "text-red-300" : "text-emerald-300"}`}>
                {r.varianceL === null ? "—" : `${fmt(r.varianceL)} L (${r.variancePct?.toFixed(2)}%)`}
              </dd>
              <dt className="text-muted">Water (mm)</dt>
              <dd className="text-right font-semibold">{r.waterMm === null ? "—" : `${r.waterMm.toFixed(1)} mm`}</dd>
            </dl>
          </div>
        ))}
      </div>

      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[640px] text-left text-base">
          <thead>
            <tr className="border-b border-slate-700 text-slate-300">
              <th className="py-2">Tank</th>
              <th>{t("dispensed")}</th>
              <th>{t("theoretical")}</th>
              <th>{t("closingL")}</th>
              <th>{t("variance")}</th>
              <th>{t("tolerance")}</th>
              <th>Water</th>
            </tr>
          </thead>
          <tbody>
            {recon.tanks.map((r) => (
              <tr key={r.tankId} className={`border-b border-slate-800 ${r.locked ? "bg-red-950/35 text-red-100" : ""}`}>
                <td className="py-2 font-bold">
                  {r.product.split(" ")[0]} <span className="font-mono text-xs text-slate-400">[{r.closingSource}]</span>
                </td>
                <td>{fmt(r.dispensedL)} L</td>
                <td>{fmt(r.theoreticalL)} L</td>
                <td>{r.closingL === null ? "—" : `${fmt(r.closingL)} L`}</td>
                <td className={`font-bold ${r.locked ? "text-red-300" : "text-emerald-300"}`}>
                  {r.varianceL === null
                    ? "—"
                    : `${r.varianceL >= 0 ? "+" : ""}${fmt(r.varianceL)} L (${r.variancePct?.toFixed(2)}%)`}
                </td>
                <td>
                  ±{fmt(r.tolL)} L (±{r.tolPct.toFixed(2)}%)
                </td>
                <td>{r.waterMm === null ? "—" : `${r.waterMm.toFixed(1)} mm`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 rounded-xl border border-slate-700 bg-slate-950/60 p-3 text-base sm:grid-cols-3">
        <p>
          <span className="font-bold text-slate-300">{t("expectedRevenue")}:</span>{" "}
          <span className="font-mono font-bold text-ink" data-testid="recon-expected-revenue">
            {currency} {fmt(recon.expectedRevenue, 0)}
          </span>
        </p>
        <p>
          <span className="font-bold text-slate-300">{t("collected")}:</span>{" "}
          <span className="font-mono font-bold text-emerald-300">
            {currency} {fmt(recon.collected, 0)}
          </span>
        </p>
        <p>
          <span className="font-bold text-slate-300">{t("shortfall")}:</span>{" "}
          <span
            className={`font-mono font-bold ${Math.abs(recon.shortfall) > recon.cashThreshold ? "text-red-300" : "text-slate-100"}`}
          >
            {currency} {fmt(recon.shortfall, 0)}
          </span>
        </p>
      </div>
    </Card>
  );
}

interface HandoverFormValues {
  name: string;
  supervisorId: string;
  role: Role;
  dwellMs: number;
  attested: boolean;
  assignedOwner: string;
  preliminaryCause: InvestigationCause | null;
  preliminaryNote: string;
}

/** Milliseconds the reviewer has spent on the current item. Restarts whenever `resetKey` changes. */
function useDwell(resetKey: string | number = "") {
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const now = Date.now();
    setStartedAt(now);
    setNowMs(now);
  }, [resetKey]);
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);
  return Math.max(0, nowMs - startedAt);
}

function HandoverForm({
  role,
  openVariance,
  blockedReason,
  defaultOwner,
  onSign,
  nameLabel,
  idLabel,
  roleGateText,
}: {
  role: Role;
  openVariance: boolean;
  blockedReason: string;
  defaultOwner: string;
  onSign: (form: HandoverFormValues) => Promise<{ ok: boolean; message?: string }>;
  nameLabel: string;
  idLabel: string;
  roleGateText: string;
}) {
  const { t } = useT();
  const [name, setName] = useState("");
  const [supervisorId, setSupervisorId] = useState("");
  const [attested, setAttested] = useState(false);
  const [owner, setOwner] = useState(defaultOwner);
  const [cause, setCause] = useState<InvestigationCause>("CALIBRATION_DRIFT");
  const [note, setNote] = useState("");
  const [gateMsg, setGateMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dwellMs = useDwell();
  const dwellReady = dwellMs >= MIN_REVIEW_DWELL_MS;

  const allowed = SIGN_ROLES.includes(role);
  const varianceFieldsOk = !openVariance || (owner.trim() !== "" && note.trim() !== "");
  const ready =
    !blockedReason &&
    allowed &&
    name.trim() !== "" &&
    supervisorId.trim() !== "" &&
    attested &&
    dwellReady &&
    varianceFieldsOk &&
    !busy;

  const missing: string[] = [];
  if (openVariance && !owner.trim()) missing.push("investigation owner");
  if (openVariance && !note.trim()) missing.push("handover note");
  if (!name.trim()) missing.push("supervisor name");
  if (!supervisorId.trim()) missing.push("supervisor ID");
  if (!attested) missing.push("attestation tick");
  if (!dwellReady) missing.push(`${DWELL_SECONDS}s review`);

  const submit = async () => {
    setGateMsg(null);
    setBusy(true);
    const res = await onSign({
      name: name.trim(),
      supervisorId: supervisorId.trim(),
      role,
      dwellMs,
      attested,
      assignedOwner: owner.trim(),
      preliminaryCause: openVariance ? cause : null,
      preliminaryNote: openVariance ? note.trim() : "",
    });
    setBusy(false);
    if (!res.ok && res.message) setGateMsg(res.message);
  };

  return (
    <div className="space-y-3">
      <div data-testid="handover-outcome-preview">
        {openVariance ? (
          <Alert tone="warn">
            This handover will be recorded as <strong className="font-mono">VARIANCE_OPEN_INVESTIGATION</strong>{" "}
            (followUpStatus: OPEN_INVESTIGATION). Closing the shift does <strong>not</strong> resolve the variance — an
            authorized supervisor must sign off the investigation separately.
          </Alert>
        ) : (
          <Alert tone="ok">
            All measured tanks and cash-up are within tolerance. Handover will be recorded as{" "}
            <strong className="font-mono">SHIFT_HANDOVER_CLOSED_CLEAN</strong>.
          </Alert>
        )}
      </div>

      {openVariance ? (
        <div className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-950/20 p-3">
          <label className="block">
            <span className="label">Assigned Investigation Owner</span>
            <input
              className="field"
              data-testid="assigned-owner-input"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="label">Preliminary cause (not a final resolution)</span>
            <select
              className="field"
              value={cause}
              onChange={(e) => setCause(e.target.value as InvestigationCause)}
            >
              {CAUSES.map((c) => (
                <option key={c} value={c}>
                  {t(`cause${c}` as Parameters<typeof t>[0])}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Handover note for the investigator</span>
            <textarea
              className="field min-h-[80px]"
              data-testid="handover-note-input"
              placeholder="What was checked at handover (dip re-check, meter photos, tanker paperwork)…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">{nameLabel}</span>
          <input
            className="field"
            data-testid="handover-name-input"
            placeholder="Supervisor Full Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="label">{idLabel}</span>
          <input
            className="field font-mono"
            data-testid="handover-id-input"
            placeholder="e.g. SUP-042"
            value={supervisorId}
            onChange={(e) => setSupervisorId(e.target.value)}
          />
        </label>
      </div>
      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs text-slate-200">
        <input
          type="checkbox"
          data-testid="handover-attest-checkbox"
          checked={attested}
          onChange={(e) => setAttested(e.target.checked)}
          className="mt-0.5 h-5 w-5 min-h-0 shrink-0 accent-amber-400"
        />
        <span>
          Human Vigilance Attestation (Dwell {(dwellMs / 1000).toFixed(1)}s / {DWELL_SECONDS}s {dwellReady ? "OK" : "wait"}): I
          personally verified dips, meters, deliveries and cash-up for this handover.
        </span>
      </label>
      {!allowed ? <Alert tone="danger">{roleGateText}</Alert> : null}
      {blockedReason ? <Alert tone="danger">{blockedReason}</Alert> : null}
      {gateMsg ? <Alert tone="danger">{gateMsg}</Alert> : null}
      {!blockedReason && allowed && !busy && missing.length > 0 ? (
        <p className="text-xs text-slate-400" data-testid="handover-missing">
          Still needed: {missing.join(" · ")}
        </p>
      ) : null}
      <button
        type="button"
        className="btn-accent w-full"
        data-testid="close-shift-handover-btn"
        disabled={!ready}
        onClick={() => void submit()}
      >
        <CheckCircle2 size={20} aria-hidden="true" />
        {openVariance ? "Close Shift Handover (Variance stays OPEN)" : "Close & Seal Shift Handover"}
      </button>
    </div>
  );
}

function VarianceResolutionQueue() {
  const { state, mutate } = useStore();
  const { runGovernedGate } = useGovernance();
  const { t } = useT();
  const role = state.settings.role;
  const records = state.varianceInvestigations ?? [];
  const open = records.filter((r) => r.followUpStatus === "OPEN_INVESTIGATION");
  const resolved = records.filter((r) => r.followUpStatus === "RESOLVED").slice(0, 3);

  const [selectedId, setSelectedId] = useState<string>("");
  const [supName, setSupName] = useState("");
  const [supId, setSupId] = useState("");
  const [rootCause, setRootCause] = useState<InvestigationCause>("CALIBRATION_DRIFT");
  const [corrective, setCorrective] = useState("");
  const [attested, setAttested] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const activeRecordId = (open.find((r) => r.id === selectedId) ?? open[0])?.id ?? "";
  const dwellMs = useDwell(activeRecordId);

  if (open.length === 0 && resolved.length === 0) return null;

  const selected: VarianceAuditRecord | undefined = open.find((r) => r.id === selectedId) ?? open[0];
  const authorized = SIGN_ROLES.includes(role);

  const resolve = async () => {
    if (!selected) return;
    setMsg(null);
    if (!authorized) {
      setMsg({ ok: false, text: "UNAUTHORIZED_ROLE: Only a Supervisor or Station Manager can resolve a variance." });
      return;
    }
    if (!attested || dwellMs < MIN_REVIEW_DWELL_MS) {
      setMsg({ ok: false, text: `Complete the ${DWELL_SECONDS}-second review and tick the attestation before signing off.` });
      return;
    }
    try {
      // Pre-validate inputs (throws on missing name/ID/corrective action or already resolved)
      resolveVarianceInvestigation({
        record: selected,
        supervisorName: supName,
        supervisorId: supId,
        supervisorRole: role,
        rootCause,
        correctiveAction: corrective,
        ledger: state.ledger,
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Variance resolution rejected." });
      return;
    }

    setBusy(true);
    const outcome = await runGovernedGate(
      "CLEAR_WETSTOCK_VARIANCE",
      {
        siteCode: state.settings.siteCode,
        country: state.settings.country,
        actorId: supId.trim(),
        shiftId: selected.shiftId,
        varianceLitres: selected.varianceLitres,
        documentedInvestigation: true,
        rootCause,
        investigationNote: corrective.trim(),
        supervisorAttested: attested,
        supervisorId: supId.trim(),
        reviewDwellMs: dwellMs,
        humanAttested: attested,
      },
      {
        customSummary: `Supervisor ${supName.trim()} (${supId.trim()}) resolved variance investigation ${selected.id} for shift ${selected.shiftId}: ${rootCause}.`,
      }
    );
    setBusy(false);
    if (!outcome.gateResult.allowed) {
      setMsg({ ok: false, text: `${outcome.receipt.verdict}: ${outcome.gateResult.blockingReasons.join(" ")}` });
      return;
    }

    mutate((s) => {
      const live = (s.varianceInvestigations ?? []).find((r) => r.id === selected.id);
      if (!live || live.followUpStatus !== "OPEN_INVESTIGATION") return s;
      const res = resolveVarianceInvestigation({
        record: live,
        supervisorName: supName,
        supervisorId: supId,
        supervisorRole: role,
        rootCause,
        correctiveAction: corrective,
        ledger: s.ledger,
      });
      return {
        ...s,
        ledger: res.nextLedger,
        varianceInvestigations: (s.varianceInvestigations ?? []).map((r) =>
          r.id === live.id ? res.resolvedRecord : r
        ),
      };
    });
    setMsg({ ok: true, text: `VARIANCE_RESOLVED recorded for shift ${selected.shiftId}.` });
    setCorrective("");
    setAttested(false);
    setSelectedId(""); // move to the next open record (restarts the review dwell)
  };

  return (
    <Card title="Variance Investigation Sign-Off (Authorized Supervisor)">
      <div className="space-y-3" data-testid="variance-resolution-queue">
        {open.length === 0 ? (
          <Alert tone="ok">No open variance investigations.</Alert>
        ) : (
          <ul className="space-y-2">
            {open.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(r.id)}
                  data-testid="open-investigation-record"
                  className={`w-full rounded-xl border p-3 text-left text-sm ${
                    selected?.id === r.id ? "border-amber-400 bg-amber-950/40" : "border-slate-700 bg-slate-950/70"
                  }`}
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-ink">{r.shiftId}</span>
                    <span className="rounded-full border border-amber-500/60 bg-amber-950/60 px-2 py-0.5 font-mono text-[11px] font-black text-amber-200">
                      {r.eventType} · {r.followUpStatus}
                    </span>
                  </span>
                  <span className="mt-1 block text-xs text-slate-300">
                    Owner: {r.assignedOwner} · Variance {fmt(r.varianceLitres)} L · {r.currency} {fmt(r.varianceValue, 2)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {selected ? (
          <div className="space-y-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="label">Supervisor Name</span>
                <input
                  className="field"
                  data-testid="supervisor-name-input"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                />
              </label>
              <label className="block">
                <span className="label">Supervisor Badge ID</span>
                <input
                  className="field font-mono"
                  data-testid="supervisor-id-input"
                  value={supId}
                  onChange={(e) => setSupId(e.target.value)}
                />
              </label>
            </div>
            <label className="block">
              <span className="label">{t("cause")} (final)</span>
              <select
                className="field"
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value as InvestigationCause)}
              >
                {CAUSES.map((c) => (
                  <option key={c} value={c}>
                    {t(`cause${c}` as Parameters<typeof t>[0])}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="label">Corrective action &amp; findings</span>
              <textarea
                className="field min-h-[80px]"
                data-testid="supervisor-corrective-input"
                value={corrective}
                onChange={(e) => setCorrective(e.target.value)}
              />
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={attested}
                onChange={(e) => setAttested(e.target.checked)}
                className="mt-0.5 h-5 w-5 min-h-0 shrink-0 accent-amber-400"
              />
              <span>
                I reviewed the investigation evidence (dwell {(dwellMs / 1000).toFixed(1)}s / {DWELL_SECONDS}s) and authorize
                closing it.
              </span>
            </label>
            {!authorized ? (
              <Alert tone="danger">Only a Supervisor or Station Manager can resolve a variance investigation.</Alert>
            ) : null}
            <button
              type="button"
              className="btn w-full"
              data-testid="supervisor-resolve-variance-btn"
              disabled={busy || !authorized}
              onClick={() => void resolve()}
            >
              <ShieldCheck size={18} aria-hidden="true" />
              Authorize &amp; Mark VARIANCE_RESOLVED
            </button>
          </div>
        ) : null}

        {msg ? (
          <div data-testid="variance-resolution-status">
            <Alert tone={msg.ok ? "ok" : "danger"}>{msg.text}</Alert>
          </div>
        ) : null}

        {resolved.length > 0 ? (
          <div className="space-y-1">
            <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-300">Recently resolved</p>
            {resolved.map((r) => (
              <p key={r.id} className="break-words text-xs text-slate-300">
                {r.shiftId} · VARIANCE_RESOLVED by {r.resolvedBySupervisor} ({r.resolvedSupervisorId}) ·{" "}
                {r.resolutionRootCause}
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function PostSealAdjustmentsCard() {
  const { state, mutate } = useStore();
  const { tanks, shifts, settings } = state;
  const role = settings.role;
  const sealedShifts = [...shifts].reverse().filter((s) => isShiftSealed(s));
  const openShift = shifts.find((s) => !isShiftSealed(s)) ?? null;
  const adjustments = state.postSealAdjustments ?? [];
  const pending = adjustments.filter((a) => a.status === "PENDING_APPROVAL");
  const approved = adjustments.filter((a) => a.status === "APPROVED").slice(0, 4);

  const [targetShiftId, setTargetShiftId] = useState<string>(sealedShifts[0]?.id ?? "");
  const effectiveTarget = sealedShifts.find((s) => s.id === targetShiftId) ?? sealedShifts[0] ?? null;

  const [proposedByTank, setProposedByTank] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [sourceAtgHash, setSourceAtgHash] = useState("");
  const [createMsg, setCreateMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [supName, setSupName] = useState("");
  const [supId, setSupId] = useState("");
  const [approvalMsg, setApprovalMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (sealedShifts.length === 0 && adjustments.length === 0) return null;

  const authorized = SIGN_ROLES.includes(role);

  const submitAdjustment = () => {
    if (!effectiveTarget) return;
    setCreateMsg(null);
    const proposedClosingL: Record<string, number> = {};
    for (const tk of tanks) {
      const raw = proposedByTank[tk.id];
      if (raw !== undefined && raw.trim() !== "") {
        const val = Number(raw);
        const check = validateManualTankReading(tk, { volumeL: val });
        if (!check.ok) {
          setCreateMsg({ ok: false, text: check.errors[0] });
          return;
        }
        proposedClosingL[tk.id] = val;
      }
    }
    try {
      const created = createPostSealAdjustment({
        siteCode: settings.siteCode,
        originalShift: effectiveTarget,
        tanks,
        proposedClosingL,
        reason,
        sourceAtgHash,
        requestedByRole: role,
        ledger: state.ledger,
      });
      mutate((s) => ({
        ...s,
        postSealAdjustments: [created.adjustment, ...(s.postSealAdjustments ?? [])],
        ledger: created.nextLedger,
      }));
      setCreateMsg({
        ok: true,
        text: `Logged POST_SEAL_ADJUSTMENT ${created.adjustment.id} (PENDING_APPROVAL) — sealed shift ${effectiveTarget.id} remains 100% untouched.`,
      });
      setProposedByTank({});
      setReason("");
      setSourceAtgHash("");
    } catch (err) {
      setCreateMsg({
        ok: false,
        text: err instanceof Error ? err.message : "Failed to log post-seal adjustment.",
      });
    }
  };

  const approveAdjustment = (adj: PostSealAdjustment) => {
    setApprovalMsg(null);
    try {
      // Pre-validate before mutating state
      approvePostSealAdjustment({
        adjustment: adj,
        supervisorName: supName,
        supervisorId: supId,
        supervisorRole: role,
        nextOpenShift: openShift,
        tanks,
        ledger: state.ledger,
      });
      mutate((s) => {
        const liveAdj = (s.postSealAdjustments ?? []).find((a) => a.id === adj.id);
        if (!liveAdj || liveAdj.status !== "PENDING_APPROVAL") return s;
        const liveOpen = s.shifts.find((sh) => !isShiftSealed(sh)) ?? null;
        const res = approvePostSealAdjustment({
          adjustment: liveAdj,
          supervisorName: supName,
          supervisorId: supId,
          supervisorRole: role,
          nextOpenShift: liveOpen,
          tanks: s.tanks,
          ledger: s.ledger,
        });
        return {
          ...s,
          postSealAdjustments: (s.postSealAdjustments ?? []).map((a) =>
            a.id === liveAdj.id ? res.approvedAdjustment : a
          ),
          shifts: res.updatedNextOpenShift
            ? s.shifts.map((sh) =>
                sh.id === res.updatedNextOpenShift!.id ? res.updatedNextOpenShift! : sh
              )
            : s.shifts,
          ledger: res.nextLedger,
        };
      });
      setApprovalMsg({
        ok: true,
        text: `APPROVE_ADJUSTMENT recorded for ${adj.id}. ${
          openShift
            ? `Delta applied to open shift ${openShift.id} opening reconciliation.`
            : "Delta queued for next shift opening reconciliation."
        }`,
      });
    } catch (err) {
      setApprovalMsg({
        ok: false,
        text: err instanceof Error ? err.message : "Approval failed.",
      });
    }
  };

  return (
    <Card title="Post-Seal Corrections & Approved Adjustments (Immutable Seal Preserved)">
      <div className="space-y-4" data-testid="post-seal-adjustments-card">
        <p className="text-xs text-slate-300">
          Sealed shifts are cryptographically immutable. Late ATG readings or corrections are logged as separate{" "}
          <span className="font-mono text-amber-300">POST_SEAL_ADJUSTMENT</span> entries in{" "}
          <span className="font-mono">PENDING_APPROVAL</span> state and require separate supervisor approval before
          carrying forward into the next open shift.
        </p>

        {effectiveTarget ? (
          <div className="space-y-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3">
            <label className="block">
              <span className="label">Target Sealed Shift (Read-Only Reference)</span>
              <select
                className="field"
                value={effectiveTarget.id}
                onChange={(e) => setTargetShiftId(e.target.value)}
              >
                {sealedShifts.map((sh) => (
                  <option key={sh.id} value={sh.id}>
                    {sh.id} · {sh.status} · Closed {sh.closedAt ? new Date(sh.closedAt).toLocaleString() : "—"}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {tanks.map((tk) => {
                const orig = effectiveTarget.closingL?.[tk.id] ?? effectiveTarget.atgL?.[tk.id] ?? 0;
                const rawVal = proposedByTank[tk.id] ?? "";
                const numVal = rawVal.trim() === "" ? null : Number(rawVal);
                const check = numVal !== null ? validateManualTankReading(tk, { volumeL: numVal }) : null;
                return (
                  <label key={tk.id} className="block">
                    <span className="label">
                      {tk.name} (Sealed: {fmt(orig, 0)} L)
                    </span>
                    <input
                      className={`field ${check && !check.ok ? "border-red-500" : ""}`}
                      type="number"
                      inputMode="decimal"
                      placeholder={String(orig)}
                      value={rawVal}
                      onChange={(e) =>
                        setProposedByTank((prev) => ({ ...prev, [tk.id]: e.target.value }))
                      }
                    />
                    {check && !check.ok ? (
                      <span className="mt-1 block text-xs font-bold text-red-300">{check.errors[0]}</span>
                    ) : null}
                  </label>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block">
                <span className="label">Correction Reason (mandatory)</span>
                <input
                  className="field"
                  data-testid="post-seal-reason-input"
                  placeholder="e.g. Delayed ATG probe sync after shift handover"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <label className="block">
                <span className="label">Source ATG Hash / Reference (optional)</span>
                <input
                  className="field font-mono"
                  placeholder="Auto-computed if blank"
                  value={sourceAtgHash}
                  onChange={(e) => setSourceAtgHash(e.target.value)}
                />
              </label>
            </div>

            <button
              type="button"
              className="btn-ghost w-full"
              data-testid="create-post-seal-adj-btn"
              onClick={submitAdjustment}
            >
              Log Separate POST_SEAL_ADJUSTMENT (PENDING_APPROVAL)
            </button>
            {createMsg ? <Alert tone={createMsg.ok ? "ok" : "danger"}>{createMsg.text}</Alert> : null}
          </div>
        ) : null}

        {pending.length > 0 ? (
          <div className="space-y-3 rounded-xl border border-amber-500/50 bg-amber-950/20 p-3">
            <p className="text-xs font-extrabold uppercase tracking-wide text-amber-200">
              Pending Post-Seal Adjustments ({pending.length})
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                className="field text-sm"
                placeholder="Approving Supervisor Name"
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
              />
              <input
                className="field font-mono text-sm"
                placeholder="Supervisor Badge ID"
                value={supId}
                onChange={(e) => setSupId(e.target.value)}
              />
            </div>
            {pending.map((adj) => (
              <div key={adj.id} className="space-y-2 rounded-xl border border-slate-700 bg-slate-950/70 p-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-amber-300">
                    {adj.id} · Shift {adj.originalShiftId} · {adj.status}
                  </span>
                  <span className="font-mono text-slate-300">
                    Delta: {adj.totalDeltaL >= 0 ? "+" : ""}
                    {fmt(adj.totalDeltaL)} L
                  </span>
                </div>
                <p className="text-slate-200">Reason: {adj.reason}</p>
                <p className="font-mono text-[11px] text-slate-400">
                  {Object.entries(adj.deltaL)
                    .map(([k, d]) => `${k}: ${d >= 0 ? "+" : ""}${d} L`)
                    .join(" · ")}{" "}
                  · sourceAtgHash: {adj.sourceAtgHash.slice(0, 12)}…
                </p>
                <button
                  type="button"
                  className="btn-accent w-full text-xs"
                  disabled={!authorized}
                  onClick={() => approveAdjustment(adj)}
                >
                  <ShieldCheck size={16} aria-hidden="true" />
                  APPROVE_ADJUSTMENT (Apply to Next Open Shift)
                </button>
              </div>
            ))}
            {!authorized ? (
              <Alert tone="danger">Only a Supervisor or Station Manager can approve post-seal adjustments.</Alert>
            ) : null}
            {approvalMsg ? <Alert tone={approvalMsg.ok ? "ok" : "danger"}>{approvalMsg.text}</Alert> : null}
          </div>
        ) : null}

        {approved.length > 0 ? (
          <div className="space-y-1">
            <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-300">
              Approved Post-Seal Adjustments
            </p>
            {approved.map((a) => (
              <p key={a.id} className="break-words font-mono text-xs text-slate-300">
                {a.id} · {a.approvalRef} · Shift {a.originalShiftId} ({a.totalDeltaL >= 0 ? "+" : ""}
                {a.totalDeltaL} L) · Approved by {a.approvedBy} ({a.approvedById}) · Applied to{" "}
                {a.appliedToShiftId ?? "Pending next shift"}
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
