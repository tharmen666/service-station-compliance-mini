"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cpu,
  Database,
  Download,
  FileText,
  Lock,
  OctagonAlert,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Wrench,
} from "lucide-react";
import {
  NellyExecutiveHudBadge,
} from "@/components/governance/NellySafetyHelmetAvatar";
import { VoiceGovernanceTour } from "@/components/governance/VoiceGovernanceTour";
import { Alert, Card, PageHeader } from "@/components/ui";
import {
  buildAssuranceExportPack,
  buildPrintableAuditSummaryHtml,
} from "@/lib/governance/assurance-ledger";
import {
  ESCALATION_LADDER_TIERS,
  computeSlaCountdown,
  getTierMeta,
} from "@/lib/governance/escalation-engine";
import { useGovernance } from "@/lib/governance/governance-store";
import {
  MIN_REVIEW_DWELL_MS,
  OVERRIDE_REASON_CODES,
  computeVigilanceTelemetry,
} from "@/lib/governance/human-vigilance";
import { AUTHORITY_TIER_GUIDE } from "@/lib/governance/standards-authority";
import { SWA_LABELS } from "@/lib/governance/stop-work-authority";
import { STATUTORY } from "@/lib/statutory";
import { useStore } from "@/lib/store";

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function GovernanceAssuranceConsole() {
  const { state: appState } = useStore();
  const {
    state,
    loaded,
    activeCountryCode,
    setActiveCountryCode,
    chainVerification,
    lastOutcome,
    lastSwaNotice,
    runScenarioA,
    runScenarioB,
    runScenarioPtwAndShutoff,
    runRubberStampAttempt,
    triggerSwa,
    attemptSingleSupervisorSwaDismissal,
    releaseSwaWithDualSignoff,
    verifyAndCloseCapa,
    acknowledgeEscalationById,
    escalateToNextTierById,
    verifyChainNow,
    resetGovernanceSeed,
  } = useGovernance();

  const { settings } = appState;
  const statutory = STATUTORY[settings.country];
  const swaCopy = SWA_LABELS[settings.lang] ?? SWA_LABELS["en-ZA"];

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyScenario, setBusyScenario] = useState<string | null>(null);
  const [highlightedSection, setHighlightedSection] = useState<string | null>(null);

  // Worker SWA input + Dual Sign-off release state
  const [swaBay, setSwaBay] = useState("Bay 2 / Dispenser 4");
  const [swaHazard, setSwaHazard] = useState(
    "Fuel vapour smell & loose tanker earthing clamp observed at island."
  );
  const [hsRepId, setHsRepId] = useState("HS-REP-07");
  const [swaSec162Id, setSwaSec162Id] = useState("SEC162-MGR-01");
  const [swaEvidence, setSwaEvidence] = useState(
    "Earthing clamp replaced, vapour sensor calibrated to 0% LEL, and spill kit inspected."
  );
  const [swaAttested, setSwaAttested] = useState(true);

  // Scenario C interactive anti-rubber-stamp state
  const openCapas = useMemo(
    () => state.capas.filter((c) => c.status !== "VERIFIED_CLOSED"),
    [state.capas]
  );
  const [selectedCapaId, setSelectedCapaId] = useState<string>("");
  const [officerId, setOfficerId] = useState("SEC162-OFF-09");
  const [reasonCode, setReasonCode] = useState<string>(OVERRIDE_REASON_CODES[0].code);
  const [evidence, setEvidence] = useState(
    "Physical inspection verified: new tagged DCP 9kg extinguisher installed, 100L spill kit replenished, and Bay 1 E-Stop tested."
  );
  const [attestationChecked, setAttestationChecked] = useState(true);
  const [dwellStartMs, setDwellStartMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!selectedCapaId && openCapas.length > 0) {
      setSelectedCapaId(openCapas[0].capaId);
    } else if (selectedCapaId && !openCapas.some((c) => c.capaId === selectedCapaId)) {
      setSelectedCapaId(openCapas[0]?.capaId ?? "");
    }
  }, [openCapas, selectedCapaId]);

  const activeDwellMs = Math.max(0, nowMs - dwellStartMs);
  const dwellReady = activeDwellMs >= MIN_REVIEW_DWELL_MS;

  const blockedCount = useMemo(
    () => state.receipts.filter((r) => r.verdict === "BLOCKED_PRE_EXECUTION").length,
    [state.receipts]
  );
  const activeEscalations = useMemo(
    () => state.escalations.filter((e) => e.status !== "RESOLVED"),
    [state.escalations]
  );
  const activeSwaOrders = useMemo(
    () => state.swaOrders.filter((s) => s.status === "SWA_ACTIVE_LOCK"),
    [state.swaOrders]
  );
  const closedCapasCount = useMemo(
    () => state.capas.filter((c) => c.status === "VERIFIED_CLOSED").length,
    [state.capas]
  );
  const vigilanceSummary = useMemo(
    () => computeVigilanceTelemetry(state.vigilanceEvents),
    [state.vigilanceEvents]
  );

  const handleTourChapter = async (chapter: 1 | 2 | 3 | 4 | 5) => {
    if (chapter === 1) {
      setHighlightedSection("section-authority");
    } else if (chapter === 2) {
      setHighlightedSection("section-stress-test");
      await runScenarioPtwAndShutoff();
    } else if (chapter === 3) {
      setHighlightedSection("section-swa");
      const order = await triggerSwa({
        bayOrAsset: swaBay,
        hazardDescription: swaHazard,
        triggeredByActorId: "ATTENDANT-SWA-02",
      });
      await attemptSingleSupervisorSwaDismissal(order.swaId, "SUP-OVERRIDE-04");
    } else if (chapter === 4) {
      setHighlightedSection("section-scenario-c");
      setDwellStartMs(Date.now());
      await runRubberStampAttempt();
    } else if (chapter === 5) {
      setHighlightedSection("section-ledger");
      await verifyChainNow();
    }
  };

  const handleScenarioC = async () => {
    setBusyScenario("C");
    try {
      await verifyAndCloseCapa(selectedCapaId || null, {
        actorId: officerId.trim() || "SEC162-OFF-09",
        dwellMs: activeDwellMs,
        attestationChecked,
        reasonCode,
        evidence: evidence.trim(),
      });
    } finally {
      setBusyScenario(null);
    }
  };

  const exportJsonPack = () => {
    const pack = buildAssuranceExportPack(state, chainVerification, {
      stationName: settings.stationName,
      siteCode: settings.siteCode,
      country: settings.country,
      section162Manager: settings.section162Manager,
    });
    downloadBlob(
      `gear-assurance-pack-${settings.siteCode.toLowerCase()}.json`,
      JSON.stringify(pack, null, 2),
      "application/json;charset=utf-8"
    );
  };

  const exportPrintableAudit = () => {
    const html = buildPrintableAuditSummaryHtml(state, chainVerification, {
      stationName: settings.stationName,
      siteCode: settings.siteCode,
      country: settings.country,
      section162Manager: settings.section162Manager,
    });
    downloadBlob(
      `gear-audit-summary-${settings.siteCode.toLowerCase()}.html`,
      html,
      "text/html;charset=utf-8"
    );
  };

  if (!loaded) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Governance & Demonstrable Assurance Console"
          sub="Initializing SHA-256 assurance ledger and G.E.A.R. policy gates..."
        />
      </div>
    );
  }

  const ringClass = (id: string) =>
    highlightedSection === id ? "ring-2 ring-amber-400/90 transition-shadow" : "";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Governance & Demonstrable Assurance Console"
        sub={`ErgoSafe / Forecourt Sentinel · G.E.A.R. Executable Governance · ${settings.siteCode} (${settings.country})`}
      />

      {/* Nelly Executive Dual-Guru HUD (Safety Helmet Emblem ONLY) */}
      <NellyExecutiveHudBadge />

      {/* Google Meet Voice Governance Tour & Live Q&A */}
      <VoiceGovernanceTour
        countryCode={activeCountryCode}
        onCountryChange={setActiveCountryCode}
        onChapterTrigger={handleTourChapter}
      />

      {/* Statutory, Persistence & POPIA Strip */}
      <section className="card border-sky-500/40 bg-slate-900/95">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold">
            <span className="rounded-lg border border-amber-500/50 bg-amber-950/60 px-2.5 py-1 text-amber-200">
              OHSA Act 85 of 1993
            </span>
            <span className="rounded-lg border border-sky-500/40 bg-sky-950/60 px-2.5 py-1 text-sky-200">
              Reg R638 · SANS 10049 · SANS 10087-1:2026 / 10089
            </span>
            <span className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-slate-200">
              {settings.country} ({activeCountryCode}): {statutory.energy} · {statutory.ohs}
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold ${
              state.storageMode === "neon_postgres"
                ? "border-emerald-500/50 bg-emerald-950/60 text-emerald-300"
                : "border-cyan-500/50 bg-cyan-950/60 text-cyan-200"
            }`}
          >
            <Database size={13} aria-hidden="true" />
            {state.storageMode === "neon_postgres"
              ? "NEON POSTGRES CONNECTED"
              : "FAIL-SAFE LOCAL LEDGER ACTIVE"}
          </span>
        </div>
        <p className="mt-2 text-xs text-slate-300">
          <strong>POPIA Section 71 / GDPR Data Minimisation:</strong> Governance receipts record
          role/badge IDs, deterministic gate verdicts, ISO 45001 / ISO/IEC 42001 clauses, and SHA-256
          hashes only — no unconsented PII or raw media is stored.
        </p>
      </section>

      {/* Live Governance Posture Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card pos-card-red">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wide text-red-200">
              Pre-Execution Blocks
            </span>
            <Lock size={16} aria-hidden="true" className="text-red-400" />
          </div>
          <p className="mt-1 font-mono text-3xl font-black text-white">{blockedCount}</p>
          <p className="mt-1 text-xs text-red-200/80">
            FAIL_CLOSED blocks · {activeSwaOrders.length} active SWA freeze
          </p>
        </div>

        <div className="card pos-card-amber">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wide text-amber-200">
              Active Escalations
            </span>
            <ShieldAlert size={16} aria-hidden="true" className="text-amber-400" />
          </div>
          <p className="mt-1 font-mono text-3xl font-black text-white">{activeEscalations.length}</p>
          <p className="mt-1 text-xs text-amber-200/80">
            T2: {activeEscalations.filter((e) => e.currentTier === 2).length} · T3:{" "}
            {activeEscalations.filter((e) => e.currentTier === 3).length} · T4:{" "}
            {activeEscalations.filter((e) => e.currentTier === 4).length}
          </p>
        </div>

        <div className="card pos-card-blue">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wide text-sky-200">
              Human Vigilance Score
            </span>
            <UserCheck size={16} aria-hidden="true" className="text-sky-400" />
          </div>
          <p className="mt-1 font-mono text-3xl font-black text-white">
            {vigilanceSummary.vigilanceScorePct}%
          </p>
          <p className="mt-1 text-xs text-sky-200/80">
            {vigilanceSummary.verifiedActiveReviews} verified vs {vigilanceSummary.blockedRubberStamps}{" "}
            rubber-stamps blocked
          </p>
        </div>

        <div className="card pos-card-green">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wide text-emerald-200">
              CAPA Closure Posture
            </span>
            <ClipboardCheck size={16} aria-hidden="true" className="text-emerald-400" />
          </div>
          <p className="mt-1 font-mono text-3xl font-black text-white">
            {openCapas.length}{" "}
            <span className="text-base font-bold text-slate-300">/ {closedCapasCount} closed</span>
          </p>
          <p className="mt-1 text-xs text-emerald-200/80">ISO 45001 Cl. 10.2 closed-loop tracking</p>
        </div>
      </div>

      {/* Pillar 1: Decision Authority & ISO Crosswalk */}
      <div id="section-authority" className={ringClass("section-authority")}>
        <Card title="Pillar 1 · Separation of Decision Authority & Global Standards Crosswalk">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {AUTHORITY_TIER_GUIDE.map((entry) => {
              const isAi = entry.tier === "AI_ADVISORY_ONLY";
              const isGate = entry.tier === "DETERMINISTIC_POLICY_GATE";
              return (
                <div
                  key={entry.tier}
                  className={`rounded-xl border p-3 ${
                    isAi
                      ? "border-sky-500/40 bg-sky-950/30"
                      : isGate
                      ? "border-amber-500/40 bg-amber-950/30"
                      : "border-emerald-500/40 bg-emerald-950/30"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-black uppercase tracking-wide text-slate-200">
                      {entry.tier}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-black ${
                        entry.canExecuteStatutorySignoff
                          ? "bg-emerald-500 text-slate-950"
                          : "bg-slate-800 text-amber-300"
                      }`}
                    >
                      signoff={String(entry.canExecuteStatutorySignoff)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-extrabold text-white">{entry.title}</p>
                  <p className="text-xs font-semibold text-slate-300">{entry.roleOwner}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{entry.description}</p>
                  <div className="mt-2 space-y-1 border-t border-slate-800 pt-2 font-mono text-[10px] text-sky-200">
                    <p>{entry.crosswalk.iso45001Clause}</p>
                    <p>{entry.crosswalk.iso42001Control}</p>
                    <p className="text-slate-400">{entry.crosswalk.nistAiRmfFunction}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Pillar 3: Frontline Worker Stop-Work Authority (SWA) & Anti-Suppression Lock */}
      <div id="section-swa" className={ringClass("section-swa")}>
        <Card title="Pillar 3 · Frontline Worker Stop-Work Authority (SWA) & Anti-Suppression Lock">
          <div className="space-y-3">
            <p className="text-xs text-slate-300 sm:text-sm">{swaCopy.antiSuppressionNotice}</p>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block">
                <span className="label text-xs">Affected Forecourt Bay / Pump / Asset</span>
                <input
                  className="field text-sm"
                  value={swaBay}
                  onChange={(e) => setSwaBay(e.target.value)}
                />
              </label>
              <label className="block">
                <span className="label text-xs">Observed Unsafe Condition</span>
                <input
                  className="field text-sm"
                  value={swaHazard}
                  onChange={(e) => setSwaHazard(e.target.value)}
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() =>
                void triggerSwa({
                  bayOrAsset: swaBay.trim() || "Bay 2 / Dispenser 4",
                  hazardDescription: swaHazard.trim() || "Unsafe forecourt condition reported.",
                  triggeredByActorId: `${settings.role.toUpperCase()}-SWA`,
                })
              }
              className="btn w-full border-2 border-red-400 bg-red-600 text-sm font-black text-white hover:bg-red-500"
            >
              <OctagonAlert size={18} aria-hidden="true" />
              {swaCopy.buttonLabel}
            </button>

            {lastSwaNotice ? (
              <Alert tone={lastSwaNotice.includes("Released") ? "ok" : "danger"}>
                <p className="text-xs sm:text-sm">{lastSwaNotice}</p>
              </Alert>
            ) : null}

            {state.swaOrders.length > 0 ? (
              <div className="space-y-2">
                {state.swaOrders.map((order) => (
                  <div
                    key={order.swaId}
                    className="rounded-xl border border-slate-700 bg-slate-950/85 p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-xs font-black ${
                          order.status === "SWA_ACTIVE_LOCK"
                            ? "border-red-500/60 bg-red-950/70 text-red-200"
                            : "border-emerald-500/50 bg-emerald-950/60 text-emerald-300"
                        }`}
                      >
                        {order.status === "SWA_ACTIVE_LOCK"
                          ? swaCopy.activeBadge
                          : "DUAL_VERIFIED_RELEASED"}
                      </span>
                      <span className="font-mono text-xs text-slate-400">
                        {order.swaId} · {order.bayOrAsset}
                      </span>
                    </div>
                    <p className="text-xs text-slate-200 sm:text-sm">{order.hazardDescription}</p>
                    <p className="font-mono text-[11px] text-sky-300">
                      {order.crosswalk.iso45001Clause} · {order.crosswalk.iso42001Control}
                    </p>

                    {order.suppressionAttempts.length > 0 ? (
                      <div className="rounded-lg border border-red-500/40 bg-red-950/35 p-2 text-xs text-red-200">
                        {order.suppressionAttempts.map((att, idx) => (
                          <p key={idx}>
                            <strong>BLOCKED SUPPRESSION ({att.actorId}):</strong> {att.reason}
                          </p>
                        ))}
                      </div>
                    ) : null}

                    {order.status === "SWA_ACTIVE_LOCK" ? (
                      <div className="space-y-2 border-t border-slate-800 pt-2">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void attemptSingleSupervisorSwaDismissal(order.swaId, "SUP-SINGLE-04")
                            }
                            className="btn-ghost min-h-[38px] border-red-500/50 px-3 py-1 text-xs text-red-200"
                          >
                            Test Single-Supervisor Dismissal (Anti-Suppression Block)
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <label className="block">
                            <span className="label text-[11px]">H&amp;S Representative ID</span>
                            <input
                              className="field font-mono text-xs"
                              value={hsRepId}
                              onChange={(e) => setHsRepId(e.target.value)}
                            />
                          </label>
                          <label className="block">
                            <span className="label text-[11px]">Section 16.2 Appointee ID</span>
                            <input
                              className="field font-mono text-xs"
                              value={swaSec162Id}
                              onChange={(e) => setSwaSec162Id(e.target.value)}
                            />
                          </label>
                          <label className="block">
                            <span className="label text-[11px]">Verified Abatement Evidence</span>
                            <input
                              className="field text-xs"
                              value={swaEvidence}
                              onChange={(e) => setSwaEvidence(e.target.value)}
                            />
                          </label>
                        </div>

                        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={swaAttested}
                            onChange={(e) => setSwaAttested(e.target.checked)}
                            className="h-4 w-4 min-h-0 accent-emerald-500"
                          />
                          <span>
                            Dual Statutory Attestation (Dwell {(activeDwellMs / 1000).toFixed(1)}s / 3.0s)
                          </span>
                        </label>

                        <button
                          type="button"
                          onClick={() =>
                            void releaseSwaWithDualSignoff(order.swaId, {
                              hsRepId,
                              section162Id: swaSec162Id,
                              evidence: swaEvidence,
                              dwellMs: activeDwellMs,
                              attestationChecked: swaAttested,
                            })
                          }
                          className="btn-accent min-h-[40px] w-full text-xs"
                        >
                          <CheckCircle2 size={15} aria-hidden="true" />
                          Release SWA Lock via Dual H&amp;S Rep + Section 16.2 Sign-Off
                        </button>
                      </div>
                    ) : order.dualSignoff ? (
                      <p className="rounded-lg border border-emerald-500/40 bg-emerald-950/35 p-2 text-xs text-emerald-200">
                        Released by H&amp;S Rep <code>{order.dualSignoff.hsRepId}</code> + Sec 16.2{" "}
                        <code>{order.dualSignoff.section162Id}</code> · Receipt:{" "}
                        <code>{order.dualSignoff.releaseReceiptId}</code>
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </Card>
      </div>

      {/* Pillar 2 & 4: Interactive Governance Stress-Test Demo Triggers */}
      <div id="section-stress-test" className={ringClass("section-stress-test")}>
        <Card title="Pillar 2 & 4 · Asymmetric Irreversibility & Governance Stress-Tests">
          <div className="space-y-3">
            <p className="text-sm text-slate-300">
              Execute live fail-closed governance scenarios to verify zero-override{" "}
              <code>IRREVERSIBLE_PHYSICAL_HAZARD</code> locks, Permit-to-Work (LOTO + gas-free)
              blocking, anti-rubber-stamp dwell enforcement, and SHA-256 proof receipts.
            </p>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                disabled={busyScenario !== null}
                onClick={() => void runScenarioA()}
                className="btn-ghost justify-start border-red-500/40 bg-red-950/30 text-left hover:border-red-400"
              >
                <Play size={18} aria-hidden="true" className="shrink-0 text-red-400" />
                <span className="text-xs sm:text-sm">
                  <strong className="block text-white">Scenario A · Unverified Cert</strong>
                  <span className="text-[11px] font-normal text-slate-300">
                    18s quiz (&lt;60s) + 0.85s dwell → REVERSIBLE_ADMIN block
                  </span>
                </span>
              </button>

              <button
                type="button"
                disabled={busyScenario !== null}
                onClick={() => void runScenarioB()}
                className="btn-ghost justify-start border-amber-500/40 bg-amber-950/30 text-left hover:border-amber-400"
              >
                <AlertTriangle size={18} aria-hidden="true" className="shrink-0 text-amber-400" />
                <span className="text-xs sm:text-sm">
                  <strong className="block text-white">Scenario B · Spill &amp; E-Stop</strong>
                  <span className="text-[11px] font-normal text-slate-300">
                    Zero-override lock + Tier 1→3 escalation + CAPA
                  </span>
                </span>
              </button>

              <button
                type="button"
                disabled={busyScenario !== null}
                onClick={() => void runScenarioPtwAndShutoff()}
                className="btn-ghost justify-start border-sky-500/40 bg-sky-950/30 text-left hover:border-sky-400"
              >
                <Wrench size={18} aria-hidden="true" className="shrink-0 text-sky-400" />
                <span className="text-xs sm:text-sm">
                  <strong className="block text-white">PTW Gate · Missing LOTO / LEL</strong>
                  <span className="text-[11px] font-normal text-slate-300">
                    ISO 45001 Cl. 8.1.4 zero-override physical hazard lock
                  </span>
                </span>
              </button>
            </div>

            {/* Scenario C: Verified Human Sign-Off & Anti-Rubber-Stamp Dwell Gate */}
            <div
              id="section-scenario-c"
              className={`rounded-xl border border-emerald-500/40 bg-slate-950/80 p-3 space-y-3 ${ringClass(
                "section-scenario-c"
              )}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold text-emerald-300">
                    Scenario C · Verified Human Sign-Off &amp; CAPA Closure (Anti-Rubber-Stamp Gate)
                  </p>
                  <p className="text-xs text-slate-300">
                    Requires active review dwell &gt;= 3.0s, statutory reason code, Officer ID, and
                    human attestation. Click Test Sub-3s Rubber-Stamp to prove automation-bias
                    blocking.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-black ${
                      dwellReady
                        ? "border-emerald-500/60 bg-emerald-950/70 text-emerald-300"
                        : "border-amber-500/60 bg-amber-950/70 text-amber-300"
                    }`}
                  >
                    Dwell: {(activeDwellMs / 1000).toFixed(1)}s / 3.0s
                  </span>
                  <button
                    type="button"
                    onClick={() => setDwellStartMs(Date.now())}
                    className="btn-ghost min-h-[38px] px-2.5 py-1 text-xs"
                  >
                    <RefreshCw size={13} aria-hidden="true" />
                    Reset Dwell
                  </button>
                  <button
                    type="button"
                    onClick={() => void runRubberStampAttempt()}
                    className="btn-ghost min-h-[38px] border-red-500/40 px-2.5 py-1 text-xs text-red-200"
                  >
                    Test Sub-3s Rubber-Stamp
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="block">
                  <span className="label text-xs">Target Open CAPA</span>
                  <select
                    className="field text-sm"
                    value={selectedCapaId}
                    onChange={(e) => setSelectedCapaId(e.target.value)}
                  >
                    {openCapas.length === 0 ? (
                      <option value="">All CAPAs closed (Standalone Clearance)</option>
                    ) : (
                      openCapas.map((c) => (
                        <option key={c.capaId} value={c.capaId}>
                          {c.capaId} · {c.severity}
                        </option>
                      ))
                    )}
                  </select>
                </label>

                <label className="block">
                  <span className="label text-xs">Section 16.2 / H&amp;S Officer ID</span>
                  <input
                    className="field font-mono text-sm"
                    value={officerId}
                    onChange={(e) => setOfficerId(e.target.value)}
                  />
                </label>

                <label className="block">
                  <span className="label text-xs">Mandatory Statutory Reason Code</span>
                  <select
                    className="field text-sm"
                    value={reasonCode}
                    onChange={(e) => setReasonCode(e.target.value)}
                  >
                    {OVERRIDE_REASON_CODES.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="label text-xs">Corrective Action Verification Evidence</span>
                <input
                  className="field text-sm"
                  value={evidence}
                  onChange={(e) => setEvidence(e.target.value)}
                />
              </label>

              <label className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={attestationChecked}
                  onChange={(e) => setAttestationChecked(e.target.checked)}
                  className="mt-0.5 h-5 w-5 min-h-0 accent-emerald-500"
                />
                <span>
                  I attest under OHSA Act 85 of 1993 Sec 16.2 &amp; ISO/IEC 42001 A.6.2.6 that I
                  personally reviewed the forecourt evidence above and assume statutory accountability.
                </span>
              </label>

              <button
                type="button"
                disabled={busyScenario !== null}
                onClick={handleScenarioC}
                className="btn-accent w-full text-sm"
              >
                <CheckCircle2 size={18} aria-hidden="true" />
                Verify Human Sign-Off &amp; Seal CAPA Closure (SHA-256)
              </button>
            </div>

            {/* Most Recent Gate Verdict Banner */}
            {lastOutcome ? (
              <Alert tone={lastOutcome.gateResult.allowed ? "ok" : "danger"}>
                <div className="space-y-1 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-black">
                      VERDICT: {lastOutcome.receipt.verdict} · {lastOutcome.receipt.receiptId}
                    </span>
                    <span className="font-mono text-xs">
                      {lastOutcome.receipt.irreversibilityTier} · {lastOutcome.receipt.authorityTier} (signoff=
                      {String(lastOutcome.receipt.canExecuteStatutorySignoff)})
                    </span>
                  </div>
                  <p>{lastOutcome.receipt.summary}</p>
                  <p className="font-mono text-xs opacity-90">
                    {lastOutcome.receipt.iso45001Clause} · {lastOutcome.receipt.iso42001Control} ·{" "}
                    {lastOutcome.receipt.nistAiRmfFunction}
                  </p>
                  <p className="text-xs opacity-90">
                    <strong>Statutory Anchor:</strong> {lastOutcome.receipt.statutoryCitation}
                  </p>
                  {!lastOutcome.gateResult.allowed ? (
                    <p className="text-xs opacity-90">
                      <strong>Mandatory Corrective Action:</strong>{" "}
                      {lastOutcome.gateResult.mandatoryCorrectiveAction}
                    </p>
                  ) : null}
                  <p className="break-all font-mono text-xs opacity-80">
                    recordHash: {lastOutcome.receipt.recordHash}
                  </p>
                </div>
              </Alert>
            ) : null}
          </div>
        </Card>
      </div>

      {/* Pillar 4B: 4-Tier Statutory Escalation Ladder */}
      <Card title="Pillar 4 · 4-Tier Statutory Escalation Ladder & Live SLA Tracker">
        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {ESCALATION_LADDER_TIERS.map((tier) => (
            <div key={tier.tier} className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-black text-amber-300">TIER {tier.tier}</span>
                <span className="font-mono text-[11px] text-slate-400">SLA {tier.slaMinutes}m</span>
              </div>
              <p className="mt-1 text-xs font-extrabold text-white">{tier.roleTitle}</p>
              <p className="mt-1 text-[11px] text-slate-400">{tier.mandate}</p>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          {state.escalations.map((esc) => {
            const sla = computeSlaCountdown(esc, nowMs);
            const tierMeta = getTierMeta(esc.currentTier);
            return (
              <div
                key={esc.id}
                className="rounded-xl border border-slate-700 bg-slate-950/80 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-xs font-black ${
                        esc.status === "RESOLVED"
                          ? "bg-emerald-950 text-emerald-300 border border-emerald-500/40"
                          : esc.severity === "CRITICAL"
                          ? "bg-red-950 text-red-200 border border-red-500/50"
                          : "bg-amber-950 text-amber-200 border border-amber-500/50"
                      }`}
                    >
                      {esc.status} · TIER {esc.currentTier}
                    </span>
                    <span className="font-mono text-xs text-slate-400">{esc.id}</span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 font-mono text-xs font-black ${
                      esc.status === "RESOLVED"
                        ? "text-emerald-300"
                        : sla.isOverdue
                        ? "text-red-400"
                        : "text-amber-300"
                    }`}
                  >
                    <Clock size={13} aria-hidden="true" />
                    {sla.formatted}
                  </span>
                </div>

                <p className="text-sm font-extrabold text-white">{esc.title}</p>
                <p className="text-xs text-slate-300">
                  Owner: <strong>{tierMeta.roleTitle}</strong> · {esc.statutoryReference}
                </p>

                <ul className="space-y-1 border-t border-slate-800 pt-2 text-xs text-slate-400">
                  {esc.history.map((h, i) => (
                    <li key={i}>
                      <span className="font-mono text-slate-500">
                        {new Date(h.ts).toLocaleTimeString()}
                      </span>{" "}
                      · T{h.fromTier}→T{h.toTier} ({h.actorId}): {h.note}
                    </li>
                  ))}
                </ul>

                {esc.status !== "RESOLVED" ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {esc.status !== "ACKNOWLEDGED" ? (
                      <button
                        type="button"
                        onClick={() => acknowledgeEscalationById(esc.id)}
                        className="btn-ghost min-h-[38px] px-3 py-1 text-xs"
                      >
                        Acknowledge SLA
                      </button>
                    ) : null}
                    {esc.currentTier < 4 ? (
                      <button
                        type="button"
                        onClick={() => escalateToNextTierById(esc.id)}
                        className="btn-ghost min-h-[38px] border-amber-500/40 px-3 py-1 text-xs text-amber-200"
                      >
                        <ArrowUpRight size={14} aria-hidden="true" />
                        Escalate to Tier {esc.currentTier + 1}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Pillar 5A: Closed-Loop CAPA Register */}
      <Card title="Pillar 5 · Closed-Loop CAPA Register (ISO 45001 Cl. 10.2)">
        <div className="space-y-2">
          {state.capas.map((c) => (
            <div
              key={c.capaId}
              className="rounded-xl border border-slate-700 bg-slate-950/80 p-3 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-xs font-black ${
                      c.status === "VERIFIED_CLOSED"
                        ? "border-emerald-500/40 bg-emerald-950/60 text-emerald-300"
                        : "border-amber-500/40 bg-amber-950/60 text-amber-200"
                    }`}
                  >
                    {c.status}
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    {c.capaId} · Source {c.sourceReceiptId}
                  </span>
                </div>
                <span className="font-mono text-xs text-slate-400">
                  Target: {new Date(c.targetResolutionAt).toLocaleTimeString()}
                </span>
              </div>
              <p className="text-sm font-extrabold text-white">{c.title}</p>
              <p className="text-xs text-slate-300">
                <strong>Root Cause:</strong> {c.rootCause}
              </p>
              <p className="text-xs text-slate-400">
                <strong>Owner:</strong> {c.assignedOwner} · <strong>Clause:</strong>{" "}
                {c.statutoryReference}
              </p>
              {c.status === "VERIFIED_CLOSED" && c.closureEvidence ? (
                <p className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 p-2 text-xs text-emerald-200">
                  <strong>Verified Closure ({c.closedByActorId}):</strong> {c.closureEvidence} · Reason:{" "}
                  <code>{c.closureReasonCode}</code> · Receipt: <code>{c.closureReceiptId}</code>
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCapaId(c.capaId);
                    setDwellStartMs(Date.now());
                  }}
                  className="btn-ghost min-h-[36px] px-3 py-1 text-xs text-emerald-300"
                >
                  Select for Verified Closure in Scenario C ↑
                </button>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Pillar 5B: Tamper-Evident Audit Chain & 1-Click Assurance Export */}
      <div id="section-ledger" className={ringClass("section-ledger")}>
        <Card title="Tamper-Evident SHA-256 Audit Chain & Demonstrable Assurance Export">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-950/80 p-3">
              <div className="flex items-center gap-2">
                {chainVerification.valid ? (
                  <ShieldCheck size={20} aria-hidden="true" className="text-emerald-400" />
                ) : (
                  <ShieldAlert size={20} aria-hidden="true" className="text-red-400" />
                )}
                <div>
                  <p
                    className={`font-mono text-xs font-black sm:text-sm ${
                      chainVerification.valid ? "text-emerald-300" : "text-red-300"
                    }`}
                  >
                    {chainVerification.valid
                      ? `VERIFIED — 0 TAMPERED RECORDS (${chainVerification.total} RECEIPTS)`
                      : `INTEGRITY BREACH — ${chainVerification.tamperedCount} TAMPERED (${chainVerification.brokenAtReceiptId})`}
                  </p>
                  <p className="text-xs text-slate-400">
                    SHA-256 Web Crypto hash-chained non-execution &amp; execution proof receipts
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void verifyChainNow()}
                  className="btn-ghost min-h-[40px] px-3 py-1 text-xs"
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  Verify Chain Integrity
                </button>
                <button
                  type="button"
                  onClick={() => void resetGovernanceSeed()}
                  className="btn-ghost min-h-[40px] px-3 py-1 text-xs text-slate-300"
                >
                  Reset Baseline Seed
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button type="button" onClick={exportJsonPack} className="btn-accent text-sm">
                <Download size={16} aria-hidden="true" />
                Export Demonstrable Assurance Pack (JSON)
              </button>
              <button type="button" onClick={exportPrintableAudit} className="btn-ghost text-sm">
                <FileText size={16} aria-hidden="true" />
                Export Printable Audit Summary (.HTML)
              </button>
            </div>

            <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
              {[...state.receipts].reverse().map((r) => (
                <div
                  key={r.receiptId}
                  className="rounded-xl border border-slate-800 bg-slate-950/90 p-3 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-black ${
                          r.verdict === "APPROVED"
                            ? "border-emerald-500/50 bg-emerald-950/60 text-emerald-300"
                            : "border-red-500/50 bg-red-950/60 text-red-200"
                        }`}
                      >
                        {r.verdict}
                      </span>
                      <span className="rounded-md border border-amber-500/40 bg-amber-950/40 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                        {r.irreversibilityTier}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-sky-300">
                        <Cpu size={11} aria-hidden="true" />
                        {r.authorityTier}
                      </span>
                      {r.isBaselineSeed ? (
                        <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                          BASELINE SEED
                        </span>
                      ) : null}
                    </div>
                    <span className="font-mono text-xs text-slate-400">
                      #{r.seq} · {r.receiptId} · {r.countryCode} ·{" "}
                      {new Date(r.timestamp).toLocaleString()}
                    </span>
                  </div>

                  <p className="text-sm font-bold text-white">{r.summary}</p>
                  <p className="font-mono text-[11px] text-sky-200">
                    {r.iso45001Clause} · {r.iso42001Control} · {r.nistAiRmfFunction}
                  </p>
                  <p className="text-xs text-slate-300">
                    <strong>Actor:</strong> {r.actorId} · <strong>Statutory:</strong>{" "}
                    {r.statutoryCitation || r.statutoryReference}
                  </p>

                  <div className="flex flex-wrap gap-3 pt-1 font-mono text-[11px] text-slate-400">
                    <span>hash: {r.recordHash.slice(0, 18)}…</span>
                    <span>prev: {r.previousHash.slice(0, 18)}…</span>
                    <span>canAiExecuteSignoff: false</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
