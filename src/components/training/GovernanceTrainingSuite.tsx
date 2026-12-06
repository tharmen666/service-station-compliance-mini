"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  GraduationCap,
  Lock,
  Pause,
  Play,
  Printer,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AwarenessCertificateCard } from "@/components/AwarenessCertificateCard";
import {
  NellyExecutiveHudBadge,
  NellySafetyHelmetAvatar,
} from "@/components/governance/NellySafetyHelmetAvatar";
import { useGovernance, type GovernedGateOutcome } from "@/lib/governance/governance-store";
import type { GovernanceCountryCode } from "@/lib/governance/standards-authority";
import {
  COUNTRY_ACCENT_PROFILES,
  DEFAULT_EXECUTIVE_RATE,
  EXECUTIVE_SPEED_PRESETS,
  getNeuralVoiceDisplay,
  pauseNarration,
  resumeNarration,
  speakWithCountryAccent,
  stopNarration,
} from "@/lib/governance/voice-narrator";
import { useStore } from "@/lib/store";

import { TRAINING_MODULES } from "@/lib/governance/training-modules";

export function GovernanceTrainingSuite() {
  const { state } = useStore();
  const { activeCountryCode, setActiveCountryCode, runGovernedGate } = useGovernance();
  const lang = state.settings.lang;

  const [selectedModId, setSelectedModId] = useState<string>(TRAINING_MODULES[0].id);
  const activeModule = useMemo(
    () => TRAINING_MODULES.find((m) => m.id === selectedModId) ?? TRAINING_MODULES[0],
    [selectedModId]
  );

  // Per-module quiz state
  const [answersByMod, setAnswersByMod] = useState<Record<string, Record<string, number>>>({});
  const [moduleStartedAtMap, setModuleStartedAtMap] = useState<Record<string, number>>(() => ({
    [TRAINING_MODULES[0].id]: Date.now(),
  }));
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [traineeName, setTraineeName] = useState("Forecourt Attendant / Staff Member");
  const [employeeId, setEmployeeId] = useState("STAFF-001");
  const [verifierName, setVerifierName] = useState(state.settings.section162Manager || "");
  const [verifierId, setVerifierId] = useState("SUP-042");
  const [verifierAttested, setVerifierAttested] = useState(false);

  const [outcomesByMod, setOutcomesByMod] = useState<Record<string, GovernedGateOutcome>>({});
  const [certifiedModules, setCertifiedModules] = useState<Record<string, GovernedGateOutcome>>({});

  // Narration controls
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [speechRate, setSpeechRate] = useState<number>(DEFAULT_EXECUTIVE_RATE);
  const [voiceLabel, setVoiceLabel] = useState<string>(() =>
    getNeuralVoiceDisplay(activeCountryCode, lang)
  );

  useEffect(() => {
    setVoiceLabel(getNeuralVoiceDisplay(activeCountryCode, lang));
  }, [activeCountryCode, lang]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => {
      window.clearInterval(id);
      stopNarration();
    };
  }, []);

  const selectModule = (modId: string) => {
    setSelectedModId(modId);
    setModuleStartedAtMap((prev) => (prev[modId] ? prev : { ...prev, [modId]: Date.now() }));
  };

  const moduleStartedAt = moduleStartedAtMap[activeModule.id] ?? nowMs;
  const elapsedSec = Math.max(0, Math.floor((nowMs - moduleStartedAt) / 1000));

  const currentAnswers = answersByMod[activeModule.id] ?? {};
  const correctCount = activeModule.quiz.filter(
    (q) => currentAnswers[q.id] === q.correctIdx
  ).length;
  const quizScorePct = Math.round((correctCount / activeModule.quiz.length) * 100);

  const latestOutcome = outcomesByMod[activeModule.id] ?? null;
  const certifiedOutcome = certifiedModules[activeModule.id] ?? null;
  const certifiedCount = Object.keys(certifiedModules).length;

  const setAnswer = (questionId: string, optionIdx: number) => {
    setAnswersByMod((prev) => ({
      ...prev,
      [activeModule.id]: {
        ...(prev[activeModule.id] ?? {}),
        [questionId]: optionIdx,
      },
    }));
  };

  const narrateCurrentModule = async () => {
    setIsPaused(false);
    setIsSpeaking(true);
    const res = await speakWithCountryAccent({
      text: `${activeModule.title}. ${activeModule.narrationScript}`,
      countryCode: activeCountryCode,
      lang,
      rate: speechRate,
      muted: isMuted,
      onStart: (m) => {
        setVoiceLabel(m.voiceName);
        setIsSpeaking(!isMuted);
      },
      onEnd: () => {
        setIsSpeaking(false);
        setIsPaused(false);
      },
      onError: () => {
        setIsSpeaking(false);
        setIsPaused(false);
      },
    });
    setVoiceLabel(res.voiceName);
  };

  const handleTogglePause = () => {
    if (!isSpeaking) return;
    if (isPaused) {
      resumeNarration();
      setIsPaused(false);
    } else {
      pauseNarration();
      setIsPaused(true);
    }
  };

  const handleStopVoice = () => {
    stopNarration();
    setIsSpeaking(false);
    setIsPaused(false);
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    if (next) handleStopVoice();
  };

  const handleEvaluateGate = async () => {
    const cleanTrainee = traineeName.trim() || "Forecourt Attendant / Staff Member";
    const cleanEmpId = employeeId.trim() || "STAFF-001";
    const outcome = await runGovernedGate(
      "ISSUE_TRAINING_CERTIFICATE",
      {
        actorId: verifierId.trim() || "UNVERIFIED-ISSUER",
        traineeName: cleanTrainee,
        employeeId: cleanEmpId,
        quizScorePct,
        passThresholdPct: 80,
        activeQuizDurationSec: elapsedSec,
        minQuizDurationSec: 60,
        humanVerifierAttested: verifierAttested,
        verifierName: verifierName.trim(),
        verifierId: verifierId.trim(),
        reviewDwellMs: nowMs - moduleStartedAt,
        humanAttested: verifierAttested,
      },
      {
        customSummary: `${activeModule.title}: Quiz ${quizScorePct}% (${correctCount}/5), ${elapsedSec}s elapsed`,
      }
    );

    setOutcomesByMod((prev) => ({ ...prev, [activeModule.id]: outcome }));
    if (outcome.gateResult.allowed) {
      setCertifiedModules((prev) => ({ ...prev, [activeModule.id]: outcome }));
    }
  };

  const downloadVerifiedModuleCertificate = () => {
    if (!certifiedOutcome) return;
    const cleanTrainee = traineeName.trim() || "Forecourt Attendant / Staff Member";
    const cleanEmpId = employeeId.trim() || "STAFF-001";
    const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>${activeModule.title} — Certified Receipt</title>
<style>body{font-family:Arial,sans-serif;background:#0f172a;padding:28px;color:#0f172a}.card{max-width:780px;margin:0 auto;background:#fff;border:6px double #002E4E;padding:32px;border-radius:12px}h1{color:#002E4E}code{background:#f1f5f9;padding:3px 6px;border-radius:4px}</style>
</head>
<body><div class="card">
<p><strong>${state.settings.brandNetwork} · ${state.settings.stationName} (${state.settings.siteCode})</strong></p>
<h1>G.E.A.R. Verified Forecourt &amp; AI Governance Certificate</h1>
<p>Module ${activeModule.number}: <strong>${activeModule.title}</strong> (${activeModule.citationBadge})</p>
<p>Trainee: <strong>${cleanTrainee} (${cleanEmpId})</strong> — Quiz Score: <strong>${quizScorePct}%</strong> (${elapsedSec}s active review)</p>
<p>Supervisor / Section 16.2 Attestor: <strong>${verifierName || "Verified Supervisor"} (${verifierId})</strong></p>
<p>Proof Receipt ID: <code>${certifiedOutcome.receipt.receiptId}</code></p>
<p>SHA-256 Record Hash: <code>${certifiedOutcome.receipt.recordHash}</code></p>
</div></body></html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeModule.id}-verified-cert-${state.settings.siteCode.toLowerCase()}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Executive Nelly HUD */}
      <NellyExecutiveHudBadge isSpeaking={isSpeaking && !isPaused} />

      {/* Curriculum Progress & Country-Accent Audio Bar */}
      <section className="card border-sky-500/40 bg-[#0b1329]/95 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <NellySafetyHelmetAvatar size="md" isSpeaking={isSpeaking && !isPaused} />
            <div>
              <h2 className="flex items-center gap-2 text-lg font-black text-white sm:text-xl">
                <GraduationCap size={20} className="text-amber-400" aria-hidden="true" />
                Statutory Forecourt &amp; AI Governance Training Suite
              </h2>
              <p className="text-xs text-slate-300">
                {state.settings.brandNetwork} · {state.settings.siteCode} ·{" "}
                <span className="font-bold text-emerald-300">{certifiedCount} / 4 Modules SHA-256 Certified</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Country accent selector">
            {(Object.keys(COUNTRY_ACCENT_PROFILES) as GovernanceCountryCode[]).map((code) => {
              const p = COUNTRY_ACCENT_PROFILES[code];
              const active = activeCountryCode === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setActiveCountryCode(code)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-black transition-colors cursor-pointer ${
                    active
                      ? "border-amber-400 bg-amber-500 text-slate-950"
                      : "border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400"
                  }`}
                >
                  {p.flag} {code}
                </button>
              );
            })}
          </div>
        </div>

        {/* Voice Transport Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/90 p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void narrateCurrentModule()}
              className="btn min-h-[38px] px-3 py-1 text-xs"
            >
              <Play size={14} aria-hidden="true" />
              Narrate Module {activeModule.number}
            </button>
            <button
              type="button"
              onClick={handleTogglePause}
              disabled={!isSpeaking}
              className="btn-ghost min-h-[38px] px-2.5 py-1 text-xs disabled:opacity-40"
              aria-label={isPaused ? "Resume narration" : "Pause narration"}
            >
              <Pause size={14} aria-hidden="true" />
              {isPaused ? "Resume" : "Pause"}
            </button>
            <button
              type="button"
              onClick={handleStopVoice}
              className="btn-ghost min-h-[38px] px-2.5 py-1 text-xs"
              aria-label="Stop narration"
            >
              <Square size={14} aria-hidden="true" />
              Stop
            </button>
            <button
              type="button"
              onClick={handleToggleMute}
              className={`btn-ghost min-h-[38px] px-2.5 py-1 text-xs ${isMuted ? "text-red-300 border-red-500/40" : ""}`}
              aria-label={isMuted ? "Unmute" : "Mute"}
            >
              {isMuted ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
              {isMuted ? "Muted" : "Audio On"}
            </button>
            <div
              className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-900/90 p-0.5"
              role="group"
              aria-label="Module narration speed"
            >
              {EXECUTIVE_SPEED_PRESETS.map((preset) => {
                const selected = speechRate === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setSpeechRate(preset.value)}
                    className={`min-h-[32px] rounded-lg px-2 py-1 text-[11px] font-black transition-colors cursor-pointer ${
                      selected
                        ? "bg-amber-500 text-slate-950"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
          <span className="font-mono text-[11px] font-bold text-cyan-300">
            Voice: {voiceLabel}
          </span>
        </div>

        {/* 4 Module Selector Cards */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {TRAINING_MODULES.map((m) => {
            const active = m.id === activeModule.id;
            const isCertified = Boolean(certifiedModules[m.id]);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => selectModule(m.id)}
                className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                  active
                    ? "border-amber-400 bg-amber-500/15 shadow-md"
                    : "border-slate-800 bg-slate-900/70 hover:border-slate-600"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-black uppercase text-amber-300">
                    {m.shortTitle}
                  </span>
                  {isCertified ? (
                    <CheckCircle2 size={14} className="text-emerald-400 shrink-0" aria-hidden="true" />
                  ) : null}
                </div>
                <p className="mt-1 text-xs font-extrabold text-white line-clamp-2">{m.title}</p>
                <p className="mt-1 text-[10px] text-slate-400">{m.durationBadge}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Module Study Brief & 5-Question Gated Quiz */}
      <section className="card border-slate-700 bg-slate-900/95 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <span className="inline-block rounded-md border border-sky-500/40 bg-sky-950/60 px-2 py-0.5 font-mono text-[10px] font-black text-sky-300">
              {activeModule.citationBadge}
            </span>
            <h3 className="mt-1.5 text-lg font-black text-white sm:text-xl">{activeModule.title}</h3>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">{activeModule.overview}</p>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs font-black ${
              elapsedSec >= 60
                ? "border-emerald-500/50 bg-emerald-950/60 text-emerald-300"
                : "border-amber-500/50 bg-amber-950/60 text-amber-300"
            }`}
          >
            <Clock size={13} aria-hidden="true" />
            Module Timer: {elapsedSec}s / 60s min
          </span>
        </div>

        {/* Statutory Control Bullets */}
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {activeModule.keyControls.map((ctrl, i) => (
            <li
              key={i}
              className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-2.5 text-xs text-slate-200"
            >
              <BookOpen size={14} className="mt-0.5 shrink-0 text-amber-400" aria-hidden="true" />
              <span>{ctrl}</span>
            </li>
          ))}
        </ul>

        {/* 5-Question Scenario Quiz */}
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-amber-300">
              <Lock size={14} aria-hidden="true" />
              5-Question Scenario Assessment (Min 80% + 60s Timer + Supervisor Attestation)
            </h4>
            <span className="font-mono text-xs font-bold text-slate-200">
              Current Score: {quizScorePct}% ({correctCount}/5)
            </span>
          </div>

          {activeModule.quiz.map((q) => (
            <div key={q.id} className="rounded-xl border border-slate-800 bg-slate-950/85 p-3">
              <p className="text-xs font-bold text-slate-100 sm:text-sm">{q.prompt}</p>
              <div className="mt-2 space-y-1.5">
                {q.options.map((opt, idx) => (
                  <label
                    key={idx}
                    className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer"
                  >
                    <input
                      type="radio"
                      name={`${activeModule.id}-${q.id}`}
                      checked={currentAnswers[q.id] === idx}
                      onChange={() => setAnswer(q.id, idx)}
                      className="mt-0.5 h-4 w-4 min-h-0 accent-amber-400"
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Trainee & Human Supervisor Attestation Controls */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="label text-xs">Trainee Full Name</span>
            <input
              className="field text-xs"
              value={traineeName}
              onChange={(e) => setTraineeName(e.target.value)}
              placeholder="Staff name"
            />
          </label>
          <label className="block">
            <span className="label text-xs">Employee / Badge ID</span>
            <input
              className="field font-mono text-xs"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              placeholder="STAFF-001"
            />
          </label>
          <label className="block">
            <span className="label text-xs">Supervisor / Section 16.2 Name</span>
            <input
              className="field text-xs"
              value={verifierName}
              onChange={(e) => setVerifierName(e.target.value)}
              placeholder="Verifier full name"
            />
          </label>
          <label className="block">
            <span className="label text-xs">Supervisor Badge ID</span>
            <input
              className="field font-mono text-xs"
              value={verifierId}
              onChange={(e) => setVerifierId(e.target.value)}
              placeholder="SUP-042"
            />
          </label>
        </div>

        <label className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/90 p-2.5 text-xs text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={verifierAttested}
            onChange={(e) => setVerifierAttested(e.target.checked)}
            className="mt-0.5 h-4 w-4 min-h-0 accent-emerald-500"
          />
          <span>
            Human Supervisor Attestation (OHSA Sec. 8 / ISO 45001 Cl. 7.2): I attest{" "}
            <strong>{traineeName || "Trainee"}</strong> completed Module {activeModule.number}{" "}
            independently ({quizScorePct}% · {elapsedSec}s review window).
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleEvaluateGate()}
            className="btn min-h-[42px] text-xs"
          >
            <ShieldCheck size={16} aria-hidden="true" />
            Evaluate G.E.A.R. Gate &amp; Issue Certificate
          </button>
          <button
            type="button"
            onClick={() =>
              setModuleStartedAtMap((prev) => ({ ...prev, [activeModule.id]: Date.now() }))
            }
            className="btn-ghost min-h-[42px] px-3 py-1 text-xs"
          >
            Restart 60s Timer
          </button>
          {certifiedOutcome ? (
            <>
              <button
                type="button"
                onClick={downloadVerifiedModuleCertificate}
                className="btn-accent min-h-[42px] px-3 py-1 text-xs"
              >
                <Download size={14} aria-hidden="true" />
                Download Module Certificate (.HTML)
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-ghost min-h-[42px] px-3 py-1 text-xs"
              >
                <Printer size={14} aria-hidden="true" />
                Print
              </button>
            </>
          ) : null}
        </div>

        {/* Live Gate Outcome & SHA-256 Assurance Receipt */}
        {latestOutcome ? (
          <div
            className={`rounded-xl border p-3 text-xs ${
              latestOutcome.gateResult.allowed
                ? "border-emerald-500/50 bg-emerald-950/60 text-emerald-100"
                : "border-red-500/50 bg-red-950/60 text-red-100"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono font-black flex items-center gap-1.5">
                {latestOutcome.gateResult.allowed ? (
                  <Award size={15} className="text-emerald-300" aria-hidden="true" />
                ) : (
                  <Lock size={15} className="text-red-300" aria-hidden="true" />
                )}
                {latestOutcome.receipt.verdict} · {latestOutcome.receipt.receiptId}
              </p>
              <span className="font-mono text-[10px] opacity-90">
                Hash: {latestOutcome.receipt.recordHash.slice(0, 18)}…
              </span>
            </div>
            <p className="mt-1">{latestOutcome.receipt.summary}</p>
            {!latestOutcome.gateResult.allowed ? (
              <p className="mt-1 font-semibold text-amber-200">
                Action Required: {latestOutcome.gateResult.mandatoryCorrectiveAction}
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Site-Hydrated Awareness Certificate Card */}
      <AwarenessCertificateCard moduleTitle={activeModule.title} />
    </div>
  );
}

export default GovernanceTrainingSuite;

