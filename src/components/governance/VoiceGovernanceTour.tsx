"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Globe2,
  MessageSquare,
  Pause,
  Play,
  Send,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  PRESET_EXECUTIVE_QUESTIONS,
  VOICE_TOUR_CHAPTERS,
  answerNellyGovernanceQuestion,
  type NellyGovernanceAnswer,
} from "@/lib/governance/nelly-governance-brain";
import type { GovernanceCountryCode } from "@/lib/governance/standards-authority";
import {
  COUNTRY_ACCENT_PROFILES,
  DEFAULT_EXECUTIVE_RATE,
  EXECUTIVE_SPEED_PRESETS,
  getNeuralVoiceDisplay,
  pauseNarration,
  resolveCountryAccentLocale,
  resumeNarration,
  speakWithCountryAccent,
  stopNarration,
} from "@/lib/governance/voice-narrator";
import { useStore } from "@/lib/store";
import type { Lang } from "@/lib/types";
import { NellySafetyHelmetAvatar } from "./NellySafetyHelmetAvatar";

interface Props {
  countryCode: GovernanceCountryCode;
  onCountryChange: (code: GovernanceCountryCode) => void;
  onChapterTrigger: (chapter: 1 | 2 | 3 | 4 | 5) => Promise<void> | void;
}

export function VoiceGovernanceTour({
  countryCode,
  onCountryChange,
  onChapterTrigger,
}: Props) {
  const { state: appState, mutate } = useStore();
  const activeLang = appState.settings.lang;

  const setActiveLang = (nextLang: Lang) => {
    mutate((s) => ({
      ...s,
      settings: { ...s.settings, lang: nextLang },
    }));
  };

  const [collapsed, setCollapsed] = useState(false);
  const [activeChapter, setActiveChapter] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speechRate, setSpeechRate] = useState<number>(DEFAULT_EXECUTIVE_RATE);
  const [caption, setCaption] = useState<string>(
    VOICE_TOUR_CHAPTERS[0].buildNarration(countryCode)
  );
  const [matchedVoiceLabel, setMatchedVoiceLabel] = useState<string>(() =>
    getNeuralVoiceDisplay(countryCode, activeLang)
  );

  // Live Q&A state
  const [questionInput, setQuestionInput] = useState("");
  const [qaAnswer, setQaAnswer] = useState<NellyGovernanceAnswer | null>(null);

  const profile = COUNTRY_ACCENT_PROFILES[countryCode];
  const targetLocale = resolveCountryAccentLocale(countryCode, activeLang);

  useEffect(() => {
    setMatchedVoiceLabel(getNeuralVoiceDisplay(countryCode, activeLang));
  }, [countryCode, activeLang]);

  useEffect(() => {
    return () => {
      stopNarration();
    };
  }, []);

  const currentChapterObj = useMemo(
    () => VOICE_TOUR_CHAPTERS.find((c) => c.chapter === activeChapter) ?? VOICE_TOUR_CHAPTERS[0],
    [activeChapter]
  );

  const narrateText = async (text: string) => {
    setCaption(text);
    setIsPaused(false);
    setIsSpeaking(!muted);
    const match = await speakWithCountryAccent({
      text,
      countryCode,
      lang: activeLang,
      rate: speechRate,
      muted,
      onStart: (m) => {
        setMatchedVoiceLabel(m.voiceName);
        setIsSpeaking(!muted);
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
    setMatchedVoiceLabel(match.voiceName);
  };

  const runChapter = async (chapterNum: 1 | 2 | 3 | 4 | 5) => {
    setActiveChapter(chapterNum);
    const ch = VOICE_TOUR_CHAPTERS.find((c) => c.chapter === chapterNum) ?? VOICE_TOUR_CHAPTERS[0];
    await onChapterTrigger(chapterNum);
    await narrateText(ch.buildNarration(countryCode));
  };

  const handlePlayCurrent = async () => {
    if (isPaused) {
      resumeNarration();
      setIsPaused(false);
      setIsSpeaking(true);
      return;
    }
    await runChapter(activeChapter);
  };

  const handlePause = () => {
    pauseNarration();
    setIsPaused(true);
    setIsSpeaking(false);
  };

  const handleStop = () => {
    stopNarration();
    setIsSpeaking(false);
    setIsPaused(false);
  };

  const askNelly = async (qText: string) => {
    const clean = qText.trim();
    if (!clean) return;
    const ans = answerNellyGovernanceQuestion(clean, countryCode, activeLang);
    setQaAnswer(ans);
    setQuestionInput(clean);
    await narrateText(ans.spokenScript);
  };

  return (
    <section
      aria-label="Executive Governance Tour Safety Helmet Voice Narrator"
      className="card border-sky-400/50 bg-[#041428]/95 shadow-lg"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <NellySafetyHelmetAvatar size="md" isSpeaking={isSpeaking} />
          <div className="min-w-0">
            <p className="truncate font-mono text-xs font-black uppercase tracking-wide text-amber-300 sm:text-sm">
              Executive Governance Tour · Safety Helmet Voice Narrator
            </p>
            <p className="truncate text-xs text-sky-200">
              Google Meet Audio Ready · Locale: <code className="font-bold">{targetLocale}</code> ·{" "}
              {matchedVoiceLabel || profile.badgeText}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handlePlayCurrent()}
            className="btn-accent min-h-[40px] px-3 py-1 text-xs"
            title="Play active tour chapter"
          >
            <Play size={14} aria-hidden="true" />
            {isPaused ? "Resume" : "Play"}
          </button>
          <button
            type="button"
            onClick={handlePause}
            disabled={!isSpeaking}
            className="btn-ghost min-h-[40px] px-2.5 py-1 text-xs"
            title="Pause narration"
          >
            <Pause size={14} aria-hidden="true" />
            Pause
          </button>
          <button
            type="button"
            onClick={handleStop}
            className="btn-ghost min-h-[40px] px-2.5 py-1 text-xs"
            title="Stop narration"
          >
            <Square size={14} aria-hidden="true" />
            Stop
          </button>
          <button
            type="button"
            aria-pressed={muted}
            onClick={() => {
              const next = !muted;
              setMuted(next);
              if (next) handleStop();
            }}
            className={`btn-ghost min-h-[40px] px-2.5 py-1 text-xs ${muted ? "border-red-400/60 text-red-200" : ""
              }`}
            title={muted ? "Unmute voice" : "Mute voice"}
          >
            {muted ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
            {muted ? "Muted" : "Voice On"}
          </button>
          <div
            className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-950/90 p-0.5"
            role="group"
            aria-label="Narration speed selector"
          >
            {EXECUTIVE_SPEED_PRESETS.map((preset) => {
              const selected = speechRate === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setSpeechRate(preset.value)}
                  className={`min-h-[34px] rounded-lg px-2 py-1 text-[11px] font-black transition-colors cursor-pointer ${selected
                    ? "bg-amber-500 text-slate-950"
                    : "text-slate-300 hover:text-white"
                    }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="btn-ghost min-h-[40px] px-2.5 py-1 text-xs"
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            {collapsed ? "Expand" : "Collapse"}
          </button>
        </div>
      </div>

      {!collapsed ? (
        <div className="mt-3 space-y-3 border-t border-slate-800 pt-3">
          {/* Active Country & Accent Selector Badge Strip */}
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-sky-300">
                <Globe2 size={14} aria-hidden="true" />
                Country Accent &amp; Statutory Preset:
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Country accent selector">
                {(Object.keys(COUNTRY_ACCENT_PROFILES) as GovernanceCountryCode[]).map((code) => {
                  const p = COUNTRY_ACCENT_PROFILES[code];
                  const selected = code === countryCode;
                  return (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        stopNarration();
                        setIsSpeaking(false);
                        setIsPaused(false);
                        if (!p.supportedLangs.some((item) => item.lang === activeLang)) {
                          setActiveLang(p.supportedLangs[0].lang);
                        }
                        setCaption(currentChapterObj.buildNarration(code));
                        onCountryChange(code);
                      }}
                      className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-black transition-colors ${
                        selected
                          ? "border-amber-400 bg-amber-500 text-slate-950"
                          : "border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400"
                      }`}
                    >
                      {p.badgeText}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2" role="group" aria-label="Voice language selector">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                Language / Accent:
              </span>
              {profile.supportedLangs.map((item) => {
                const selected = item.lang === activeLang;
                return (
                  <button
                    key={item.locale}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      stopNarration();
                      setIsSpeaking(false);
                      setIsPaused(false);
                      setActiveLang(item.lang);
                    }}
                    className={`min-h-[32px] rounded-md border px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                      selected
                        ? "border-sky-400 bg-[#006097] text-white"
                        : "border-slate-700 bg-slate-900/90 text-slate-300 hover:border-sky-400"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5-Chapter Interactive Walkthrough Strip */}
          <div>
            <p className="mb-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-300">
              5-Chapter Live Governance Walkthrough (Drives Live UI State + Voice)
            </p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-5">
              {VOICE_TOUR_CHAPTERS.map((ch) => {
                const active = ch.chapter === activeChapter;
                return (
                  <button
                    key={ch.chapter}
                    type="button"
                    onClick={() => void runChapter(ch.chapter)}
                    className={`min-h-[44px] rounded-xl border px-2.5 py-2 text-left text-xs font-extrabold transition-colors ${active
                      ? "border-sky-400 bg-[#006097] text-white shadow"
                      : "border-slate-700 bg-slate-950/80 text-slate-200 hover:border-sky-400"
                      }`}
                  >
                    {ch.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Synchronized On-Screen Executive Captions */}
          <div className="rounded-xl border border-amber-500/40 bg-slate-950/90 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-amber-300">
              <span>CAPTION · {currentChapterObj.title}</span>
              <span>{isSpeaking ? "SPEAKING LIVE" : "READY"}</span>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-slate-100">{caption}</p>
          </div>

          {/* Live "Ask Nelly (Global OHS & AI Governance Q&A)" Panel */}
          <div className="space-y-2 rounded-xl border border-sky-500/40 bg-slate-950/80 p-3">
            <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-sky-300">
              <MessageSquare size={14} aria-hidden="true" />
              Ask Nelly · Global OHS &amp; AI Governance Q&amp;A (Grounded Citations + Voice)
            </p>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {PRESET_EXECUTIVE_QUESTIONS.map((pq) => (
                <button
                  key={pq.id}
                  type="button"
                  onClick={() => void askNelly(pq.question)}
                  className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-left text-xs font-bold text-slate-200 hover:border-amber-400"
                >
                  {pq.question}
                </button>
              ))}
            </div>

            <form
              className="flex flex-col gap-2 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                void askNelly(questionInput);
              }}
            >
              <input
                className="field flex-1 text-xs sm:text-sm"
                placeholder="Ask about OHSA 85/1993, SANS 10089, SANS 10087-1:2026, ISO 45001, ISO 42001, SWA..."
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
              />
              <button type="submit" className="btn min-h-[44px] px-4 text-xs sm:text-sm">
                <Send size={14} aria-hidden="true" />
                Ask &amp; Speak
              </button>
            </form>

            {qaAnswer ? (
              <div className="space-y-2 rounded-xl border border-slate-700 bg-[#002E4E]/45 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md border border-amber-500/50 bg-amber-950/70 px-2 py-0.5 font-mono text-[10px] font-black text-amber-200">
                    {qaAnswer.authority.badgeLabel} (signoff=false)
                  </span>
                  <span className="rounded-md border border-sky-500/50 bg-sky-950/70 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-200">
                    {qaAnswer.crosswalk.iso45001Clause}
                  </span>
                  <span className="rounded-md border border-emerald-500/40 bg-emerald-950/60 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                    {qaAnswer.crosswalk.iso42001Control}
                  </span>
                </div>
                <div className="whitespace-pre-line text-xs leading-relaxed text-slate-100 sm:text-sm">
                  {qaAnswer.answer}
                </div>
                <p className="font-mono text-[11px] text-slate-300">
                  Citations: {qaAnswer.citations.join(" · ")}
                </p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}

