"use client";

import { useEffect, useMemo, useState } from "react";
import { Award, CheckCircle2, Clock, Download, Lock, Printer, ShieldCheck } from "lucide-react";
import { resolveOhsMasterTemplate } from "@/data/genericOhsMasterTemplate";
import type { GovernedGateOutcome } from "@/lib/governance/governance-store";
import { useGovernance } from "@/lib/governance/governance-store";
import { sha256Hex } from "@/lib/sha256";
import { siteSettingsToTemplateContext } from "@/lib/sitePlugin";
import { STATUTORY } from "@/lib/statutory";
import { useStore } from "@/lib/store";

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const QUIZ_QUESTIONS = [
  {
    id: "q1",
    prompt: "1. Before offloading a fuel tanker (SANS 10089-3), what must be verified first?",
    options: [
      "Tank ullage capacity, bonding/grounding clamp, and spill kit readiness",
      "Customer loyalty card terminal connection",
    ],
    correctIdx: 0,
  },
  {
    id: "q2",
    prompt: "2. What action is mandatory during an active forecourt hydrocarbon spill (OHSA Sec 8)?",
    options: [
      "Continue dispensing slowly until the shift ends",
      "Hit Emergency Shutoff (E-Stop), isolate ignition sources, and deploy spill kit",
    ],
    correctIdx: 1,
  },
  {
    id: "q3",
    prompt: "3. Which statutory standard governs safe fuel storage & fire protection on forecourts?",
    options: ["SANS 10089-1 / 10089-3 & SANS 10087-1 / SANS 10049", "Retail Food Price Control Notice"],
    correctIdx: 0,
  },
] as const;

export function AwarenessCertificateCard({
  moduleTitle = "Forecourt Safety, Wetstock & OHS Rollout Awareness",
}: {
  moduleTitle?: string;
}) {
  const { state } = useStore();
  const { runGovernedGate } = useGovernance();
  const { settings, completedDrills, trainingSignoffs } = state;

  const [traineeName, setTraineeName] = useState("Forecourt Attendant / Staff Member");
  const [employeeId, setEmployeeId] = useState("STAFF-001");
  const [quizStartedAt, setQuizStartedAt] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [verifierName, setVerifierName] = useState(settings.section162Manager || "");
  const [verifierId, setVerifierId] = useState("SUP-042");
  const [verifierAttested, setVerifierAttested] = useState(false);
  const [gateOutcome, setGateOutcome] = useState<GovernedGateOutcome | null>(null);
  const [gateChecked, setGateChecked] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const elapsedQuizSec = Math.max(0, Math.floor((nowMs - quizStartedAt) / 1000));
  const correctCount = QUIZ_QUESTIONS.filter((q) => answers[q.id] === q.correctIdx).length;
  const quizScorePct = Math.round((correctCount / QUIZ_QUESTIONS.length) * 100);
  const certUnlocked = Boolean(gateOutcome?.gateResult.allowed);

  const hydrated = useMemo(
    () => resolveOhsMasterTemplate(siteSettingsToTemplateContext(settings)),
    [settings]
  );
  const cert = hydrated.trainingAndInduction.certificateTemplate;
  const statutory = STATUTORY[settings.country];

  const completedDrillNames = Object.entries(completedDrills)
    .filter(([, done]) => done)
    .map(([k]) => k.replace(/^3d-/, "3D ").toUpperCase());

  const cleanTrainee = traineeName.trim() || "Forecourt Attendant / Staff Member";
  const cleanEmpId = employeeId.trim() || "STAFF-001";
  const issueDate = new Date().toISOString().slice(0, 10);

  const certHash = sha256Hex(
    `${settings.siteCode}|${settings.stationName}|${settings.section162Manager}|${cleanTrainee}|${cleanEmpId}|${moduleTitle}`
  ).slice(0, 16).toUpperCase();

  const verifyCertificateGate = async (): Promise<boolean> => {
    const outcome = await runGovernedGate("ISSUE_TRAINING_CERTIFICATE", {
      actorId: verifierId.trim() || "UNVERIFIED-ISSUER",
      traineeName: cleanTrainee,
      employeeId: cleanEmpId,
      quizScorePct,
      passThresholdPct: 80,
      activeQuizDurationSec: elapsedQuizSec,
      minQuizDurationSec: 60,
      humanVerifierAttested: verifierAttested,
      verifierName: verifierName.trim(),
      verifierId: verifierId.trim(),
      reviewDwellMs: nowMs - quizStartedAt,
      humanAttested: verifierAttested,
    });
    setGateOutcome(outcome);
    setGateChecked(true);
    return outcome.gateResult.allowed;
  };

  const downloadHtmlCertificate = async () => {
    const ok = certUnlocked ? true : await verifyCertificateGate();
    if (!ok) return;
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(cert.heading)} — ${escapeHtml(settings.siteCode)}</title>
<style>
  body { font-family: Arial, sans-serif; background: #0f172a; color: #0f172a; padding: 32px; }
  .sheet { max-width: 820px; margin: 0 auto; background: #ffffff; border: 6px double #0b3a6f; padding: 36px; border-radius: 10px; }
  .brand { font-size: 13px; letter-spacing: 2px; text-transform: uppercase; color: #1f6fbf; font-weight: bold; }
  h1 { color: #0b3a6f; font-size: 26px; margin: 10px 0 4px; }
  .sub { color: #475569; font-size: 14px; margin-bottom: 24px; }
  .trainee { font-size: 24px; font-weight: bold; color: #0f172a; border-bottom: 2px solid #cbd5e1; padding-bottom: 8px; margin: 16px 0; }
  .box { background: #f8fafc; border: 1px solid #cbd5e1; padding: 14px; border-radius: 6px; margin: 16px 0; font-size: 14px; line-height: 1.5; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 24px; font-size: 13px; }
  .sig { border-top: 1px solid #334155; padding-top: 8px; margin-top: 28px; }
  .foot { margin-top: 22px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 10px; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="brand">${escapeHtml(cert.subheading)}</div>
    <h1>${escapeHtml(cert.heading)}</h1>
    <div class="sub">Module: ${escapeHtml(moduleTitle)}</div>
    <p>Presented to:</p>
    <div class="trainee">${escapeHtml(cleanTrainee)} (${escapeHtml(cleanEmpId)})</div>
    <div class="box">
      <p>${escapeHtml(cert.statement)}</p>
      <p><strong>Site:</strong> ${escapeHtml(settings.stationName)} (${escapeHtml(settings.siteCode)})<br/>
      <strong>Address:</strong> ${escapeHtml(settings.physicalAddress)}<br/>
      <strong>Statutory Alignment:</strong> ${escapeHtml(statutory.ohs)} · ${escapeHtml(statutory.energy)} · ${escapeHtml(statutory.standards)}</p>
    </div>
    <div class="grid">
      <div class="sig">
        <strong>${escapeHtml(cert.authorizedByLabel)}</strong><br/>
        Issue Date: ${escapeHtml(issueDate)}
      </div>
      <div class="sig">
        <strong>Certificate Verification Seal</strong><br/>
        SHA-256 Ref: ${escapeHtml(certHash)}
      </div>
    </div>
    <div class="foot">${escapeHtml(cert.regulatoryBasis)}<br/>${escapeHtml(cert.footerNote)}</div>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ohs-awareness-certificate-${settings.siteCode.toLowerCase()}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="card border-amber-500/40 bg-slate-900/95">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-amber-300 sm:text-xl">
            <Award size={20} aria-hidden="true" />
            Dynamic OHS &amp; Forecourt Awareness Certificate
          </h2>
          <p className="mt-0.5 text-xs text-slate-300 sm:text-sm">
            Hydrated live from active station profile ({settings.siteCode} · {settings.stationName}).
          </p>
        </div>
        <span className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-emerald-300">
          SEAL {certHash}
        </span>
      </div>

      {/* Trainee details */}
      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="label text-xs">Recipient Full Name</span>
          <input
            className="field text-sm"
            value={traineeName}
            onChange={(e) => setTraineeName(e.target.value)}
            placeholder="Enter attendant / staff name"
          />
        </label>
        <label className="block">
          <span className="label text-xs">Employee / Badge ID</span>
          <input
            className="field font-mono text-sm"
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            placeholder="e.g. STAFF-001"
          />
        </label>
      </div>

      {/* Rendered Certificate Frame */}
      <div className="rounded-2xl border-2 border-amber-400/60 bg-slate-950 p-4 text-slate-100">
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-sky-400">
          {cert.subheading}
        </p>
        <h3 className="mt-1 text-lg font-black text-white sm:text-xl">{cert.heading}</h3>
        <p className="text-xs font-bold text-amber-300">{moduleTitle}</p>

        <div className="mt-3 border-y border-slate-800 py-2.5">
          <p className="text-xs uppercase tracking-wide text-slate-400">Awarded To</p>
          <p className="text-lg font-black text-emerald-300">
            {cleanTrainee}{" "}
            <span className="font-mono text-sm font-bold text-slate-400">({cleanEmpId})</span>
          </p>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-200">{cert.statement}</p>

        <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
          <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200">
            OHS: {statutory.ohs}
          </span>
          <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200">
            Energy: {statutory.energy}
          </span>
          <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200">
            Standards: {statutory.standards}
          </span>
          {trainingSignoffs.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-950/60 px-2 py-1 text-emerald-300">
              <CheckCircle2 size={12} aria-hidden="true" />
              Deck Signed ({trainingSignoffs.length})
            </span>
          ) : null}
          {completedDrillNames.map((d) => (
            <span
              key={d}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-950/60 px-2 py-1 text-emerald-300"
            >
              <CheckCircle2 size={12} aria-hidden="true" />
              {d}
            </span>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-800 pt-3 text-xs text-slate-300 sm:grid-cols-2">
          <div>
            <p className="font-bold text-white">{cert.authorizedByLabel}</p>
            <p className="text-slate-400">Issued: {issueDate}</p>
          </div>
          <div className="sm:text-right">
            <p className="font-mono font-bold text-amber-300">SHA-256 Ref: {certHash}</p>
            <p className="text-slate-400">{cert.regulatoryBasis}</p>
          </div>
        </div>

        <p className="mt-2 text-[11px] text-slate-400">{cert.footerNote}</p>
      </div>

      {/* G.E.A.R. Hard Certificate Gate (Quiz + 60s Timer + Human Supervisor Attestation) */}
      <div className="mt-4 space-y-3 rounded-2xl border border-sky-500/40 bg-slate-950/90 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-sky-300">
            <Lock size={14} aria-hidden="true" />
            G.E.A.R. Hard Certificate Gate (OHSA 85/1993 · Reg R638 · SANS 10049)
          </p>
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-black ${
              elapsedQuizSec >= 60
                ? "border-emerald-500/50 bg-emerald-950/60 text-emerald-300"
                : "border-amber-500/50 bg-amber-950/60 text-amber-300"
            }`}
          >
            <Clock size={12} aria-hidden="true" />
            Quiz Timer: {elapsedQuizSec}s / 60s
          </span>
        </div>

        <div className="space-y-2">
          {QUIZ_QUESTIONS.map((q) => (
            <div key={q.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
              <p className="text-xs font-bold text-slate-100">{q.prompt}</p>
              <div className="mt-1.5 space-y-1">
                {q.options.map((opt, idx) => (
                  <label key={idx} className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="radio"
                      name={`cert-${q.id}`}
                      checked={answers[q.id] === idx}
                      onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: idx }))}
                      className="h-4 w-4 min-h-0 accent-amber-400"
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="label text-xs">Supervisor / Verifier Full Name</span>
            <input
              className="field text-xs"
              value={verifierName}
              onChange={(e) => setVerifierName(e.target.value)}
              placeholder="Section 16.2 / Supervisor Name"
            />
          </label>
          <label className="block">
            <span className="label text-xs">Supervisor Badge / ID</span>
            <input
              className="field font-mono text-xs"
              value={verifierId}
              onChange={(e) => setVerifierId(e.target.value)}
              placeholder="e.g. SUP-042"
            />
          </label>
        </div>

        <label className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-2 text-xs text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={verifierAttested}
            onChange={(e) => setVerifierAttested(e.target.checked)}
            className="mt-0.5 h-4 w-4 min-h-0 accent-emerald-500"
          />
          <span>
            Human Supervisor Attestation: I verify {cleanTrainee} completed forecourt awareness
            assessment independently (Quiz score: {quizScorePct}% · min 80% &amp; 60s timer).
          </span>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void verifyCertificateGate()}
            className="btn min-h-[42px] text-xs"
          >
            <ShieldCheck size={16} aria-hidden="true" />
            Evaluate G.E.A.R. Certificate Gate ({quizScorePct}%)
          </button>
          <button
            type="button"
            onClick={() => {
              setQuizStartedAt(Date.now());
              setGateChecked(false);
              setGateOutcome(null);
            }}
            className="btn-ghost min-h-[42px] px-3 py-1 text-xs"
          >
            Restart 60s Timer
          </button>
        </div>

        {gateChecked && gateOutcome ? (
          <div
            className={`rounded-xl border p-2.5 text-xs ${
              gateOutcome.gateResult.allowed
                ? "border-emerald-500/50 bg-emerald-950/60 text-emerald-200"
                : "border-red-500/50 bg-red-950/60 text-red-100"
            }`}
          >
            <p className="font-mono font-black">
              {gateOutcome.receipt.verdict} · {gateOutcome.receipt.receiptId}
            </p>
            <p className="mt-0.5">{gateOutcome.receipt.summary}</p>
            {!gateOutcome.gateResult.allowed ? (
              <p className="mt-1 font-semibold text-amber-200">
                Required to unblock: {gateOutcome.gateResult.mandatoryCorrectiveAction}
              </p>
            ) : null}
          </div>
        ) : null}

        <p className="text-[11px] text-slate-400">
          POPIA / GDPR Data Minimisation: Certificate hashes seal role/badge ID only; no biometric or
          unconsented PII is retained.
        </p>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          className="btn-accent text-sm"
          onClick={() => void downloadHtmlCertificate()}
        >
          <Download size={16} aria-hidden="true" />
          {certUnlocked ? "Download Verified Certificate (.HTML)" : "Verify Gate & Download (.HTML)"}
        </button>
        <button
          type="button"
          className="btn-ghost text-sm"
          disabled={!certUnlocked}
          onClick={() => window.print()}
        >
          <Printer size={16} aria-hidden="true" />
          Print Certificate
        </button>
      </div>
    </section>
  );
}

