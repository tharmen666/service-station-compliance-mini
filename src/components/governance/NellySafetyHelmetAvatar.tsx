"use client";

import { NELLY_HUD_IDENTITY } from "@/lib/governance/nelly-governance-brain";

interface AvatarProps {
  size?: "sm" | "md" | "lg";
  isSpeaking?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 24,
  md: 42,
  lg: 56,
} as const;

/**
 * STRICT VISUAL RULE: Protective Safety Helmet / Hard-Hat SVG Emblem ONLY.
 * Deep navy (#002E4E), tech blue (#006097), safety amber (#F59E0B), white visor accent.
 * Never renders any human face, portrait, cartoon character, or skin tone.
 */
export function NellySafetyHelmetAvatar({
  size = "md",
  isSpeaking = false,
  className = "",
}: AvatarProps) {
  const px = SIZE_MAP[size];

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${className}`}
      style={{ width: px, height: px }}
      aria-label="Nelly Protective Safety Helmet Emblem"
    >
      {isSpeaking ? (
        <span
          aria-hidden="true"
          className="absolute -inset-1 animate-ping rounded-full border-2 border-amber-400/75"
        />
      ) : null}
      <span
        aria-hidden="true"
        className={`absolute inset-0 rounded-full border ${
          isSpeaking ? "border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.55)]" : "border-sky-400/50"
        }`}
        style={{ background: "radial-gradient(circle at 30% 25%, #006097 0%, #002E4E 80%)" }}
      />
      <svg
        viewBox="0 0 64 64"
        width={px}
        height={px}
        className="relative z-10"
        role="img"
        aria-label="Safety Helmet Emblem"
      >
        {/* Helmet Dome (#002E4E navy base + #006097 tech-blue highlight) */}
        <path
          d="M12 37 C12 22 21 13 32 13 C43 13 52 22 52 37 Z"
          fill="#002E4E"
          stroke="#F8FAFC"
          strokeWidth="2"
        />
        <path
          d="M16 36 C16 24 23 16 32 16 C40 16 47 23 48 36 Z"
          fill="#006097"
        />
        {/* Center Protective Crown Ridge */}
        <path
          d="M28 12 L36 12 L37.5 34 L26.5 34 Z"
          fill="#002E4E"
          stroke="#F59E0B"
          strokeWidth="1.6"
        />
        {/* Reflective White Visor Accent */}
        <path
          d="M21 26 C24 22 28 20 32 20"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* High-Visibility Safety Amber Brim */}
        <path
          d="M8 38 C16 35 48 35 56 38 L55 42 C46 40 18 40 9 42 Z"
          fill="#F59E0B"
          stroke="#FFFFFF"
          strokeWidth="1.4"
        />
        {/* Crisp White Safety Visor Shield Bar */}
        <rect
          x="18"
          y="42.5"
          width="28"
          height="5.5"
          rx="2.5"
          fill="#FFFFFF"
          fillOpacity="0.92"
          stroke="#006097"
          strokeWidth="1.2"
        />
        <line
          x1="23"
          y1="45.2"
          x2="41"
          y2="45.2"
          stroke="#002E4E"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export function NellyExecutiveHudBadge({
  isSpeaking = false,
  className = "",
}: {
  isSpeaking?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-sky-500/45 bg-[#002E4E]/75 p-3 text-slate-100 ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <NellySafetyHelmetAvatar size="md" isSpeaking={isSpeaking} />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs font-black tracking-wide text-amber-300 sm:text-sm">
            {NELLY_HUD_IDENTITY.title}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {NELLY_HUD_IDENTITY.badges.map((badge) => (
              <span
                key={badge}
                className="rounded-md border border-sky-400/40 bg-[#006097]/40 px-2 py-0.5 font-mono text-[10px] font-extrabold text-white"
              >
                {badge}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

