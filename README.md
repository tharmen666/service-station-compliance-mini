# Service Station Compliance Mini (`FORECOURT SENTINEL · MINI`)

Wetstock reconciliation, dipstick calibration, guided 3-step shift handover, emergency & 3D forecourt drills, white-label 23-section OHS compliance, executable 5-pillar OHS & AI governance, and hybrid on-device + cloud diagnostics for African fuel forecourts.

- **Live deployment:** https://service-station-compliance-mini.vercel.app
- **Repository:** https://github.com/tharmen666/service-station-compliance-mini
- **Active development branch:** `feat/global-ohs-ai-governance-helmet` (ahead of `main`)
- **License:** [Apache-2.0](./LICENSE)

---

## Project Status Summary

| Area | Status | Key Modules |
| --- | --- | --- |
| **Deterministic Wetstock & Volumetric Engine** | Implemented + Guardrails | `src/lib/calc.ts`, `src/lib/wetstockAudit.ts`, `src/lib/integrationPayloads.ts` |
| **5-Pillar Executable OHS & AI Governance** | Implemented | `src/lib/governance/*`, `src/components/GovernanceAssuranceConsole.tsx` |
| **Hybrid On-Device + Cloud AI Diagnostics** | Implemented | `src/lib/hybridAiDiagnostics.ts`, `src/components/HybridAiDiagnosticCard.tsx` |
| **Nelly Safety Helmet Voice Tour & Edge Neural TTS** | Implemented | `src/components/governance/NellySafetyHelmetAvatar.tsx`, `src/lib/tts/neural-voices.ts`, `src/app/api/tts/route.ts` |
| **White-Label 23-Section OHS Template & Multi-Site Switcher** | Implemented | `src/data/genericOhsMasterTemplate.ts`, `src/lib/sitePlugin.ts`, `src/components/SiteSetupBulkImportPanel.tsx` |
| **Gated Statutory Training & 3D Forecourt Drills** | Implemented | `src/components/training/GovernanceTrainingSuite.tsx`, `src/components/Forecourt3DCanvas.tsx` |
| **External ATG / Telemetry / OMIS Connectors** | Implemented | `src/lib/connectors.ts`, `src/app/api/v1/connectors/*`, `src/components/IntegrationHubPanel.tsx` |
| **Neon Postgres Assurance Ledger Persistence** | Implemented (Fail-Safe) | `src/lib/governance/neon-persistence.ts`, `src/app/api/v1/governance/ledger/route.ts` |
| **Multilingual UI & Regional Statutory Mapping** | Implemented | `src/lib/i18n.ts`, `src/lib/statutory.ts` |
| **TypeScript Typecheck (`tsc --noEmit`)** | Passing (0 errors) | `package.json` |
| **Wetstock Guardrails Verification** | 5/5 IT/OT guardrails verified | `scripts/verify-wetstock-guardrails.mjs` |

---

## Architecture & Core Capabilities

### 1. Deterministic Volumetric & Wetstock Engine (`src/lib/calc.ts`, `src/lib/wetstockAudit.ts`)
Safety-critical forecourt math never depends on an LLM:
- **Tank Strapping & Geometry:** Horizontal cylindrical tank volume calculation (`geometryLitres`) and deterministic strapping-table linear interpolation (`cm` → `litres`), with capacity cross-checks (`>1%` geometry mismatch warning) and bounds/calibration validation.
- **Dipstick Material Advisory (SANS 10089-3):** Supports **Calibrated Wooden Dipstick (UST Safe)** and **Aluminium / Metal Dipstick (Legacy Transition Mode)** with non-blocking UST pitting/puncture advisories and audit ledger tagging.
- **Wetstock Guardrails & Audit Trail:**
  - Enforces tank bounds and calibration guardrails plus order-independent POS/ATG import merging (`src/lib/integrationPayloads.ts`).
  - Enforces waybill uniqueness (`DUPLICATE_WAYBILL`) and required waybill checks (`WAYBILL_REQUIRED`), blocks zero-gain offloads, rejects negative cash or prices, freezes locked dips, and blocks double-sealing.
  - Guided 3-step shift closure with governed handover sign-off, mandatory root-cause classification (`CALIBRATION_DRIFT`, `SUSPECTED_UNDERGROUND_LEAK`, `DELIVERY_SHORT_DROP`, `METER_ERROR`, `THEFT_UNACCOUNTED`, etc.), and variance investigation resolution.
- **Tamper-Evident Shift Ledger (`src/lib/ledger.ts`, `src/lib/sha256.ts`):** SHA-256 hash-chained entries with Web Crypto (`crypto.subtle`) and a synchronous pure-JS fallback for insecure HTTP LAN origins.

### 2. 5-Pillar Executable OHS & AI Governance (`src/lib/governance/*`)
- **Pillar 1 — Decision Authority & Global Standards Crosswalk (`standards-authority.ts`):** Separates `AI_ADVISORY_ONLY` (Nelly / Hybrid AI) from `DETERMINISTIC_POLICY_GATE` (G.E.A.R. Logic) and `HUMAN_STATUTORY_AUTHORITY`. Crosswalked to ISO 45001:2018 (+ Amd 1:2024 / 2027-ready), ISO/IEC 42001:2023, NIST AI RMF 1.0, EU AI Act high-risk controls, SA OHSA 85 of 1993, Reg R638, SANS 10049 / 10087-1:2026 / 10089, and regional African petroleum regulations.
- **Pillar 2 — Asymmetric Irreversibility G.E.A.R. Pre-Execution Gates (`gear-pre-execution-gate.ts`):** Fail-closed pre-execution locks:
  - *Irreversible Physical Hazard (Zero-Override `FAIL_CLOSED` Lock):* `APPROVE_PRESHIFT_FORECOURT_CHECK`, `AUTHORIZE_PERMIT_TO_WORK` (LOTO, gas-free test, contractor competence/medicals — ISO 45001 Cl. 8.1.4), `CLEAR_CRITICAL_WETSTOCK_OR_LEAK` / `CLEAR_WETSTOCK_VARIANCE`, and `CLOSE_HAZARD_OR_INCIDENT`.
  - *Reversible Administrative (Conditional CAPA Hold):* `ISSUE_TRAINING_CERTIFICATE`.
- **Pillar 3 — Stop-Work Authority & 4-Tier Escalation Ladder (`stop-work-authority.ts`, `escalation-engine.ts`):**
  - Frontline Worker Stop-Work Authority (ISO 45001 Cl. 5.4 & OHSA Sec. 14) with an **Anti-Suppression Lock** preventing solo supervisor dismissal (requires dual sign-off from H&S Representative + Section 16.2 Appointee).
  - Time-bound escalation SLAs: Tier 1 (Attendant/Operator) → Tier 2 (Shift Supervisor, 15 min) → Tier 3 (Section 16.2 Appointee / H&S Officer, 30 min) → Tier 4 (Executive HES / HQ, 60 min).
- **Pillar 4 — Anti-Automation-Bias Human Vigilance Gate (`human-vigilance.ts`):** Enforces minimum review dwell time (`MIN_REVIEW_DWELL_MS = 3000`), explicit human attestation, and mandatory statutory reason codes to prevent rubber-stamping.
- **Pillar 5 — Closed-Loop CAPA & Neon Postgres Persistence (`assurance-ledger.ts`, `neon-persistence.ts`):** Persists `governance_receipts`, `governance_escalations`, `governance_capas`, and `governance_swa_orders` to Neon Postgres when `DATABASE_URL` is set, with an automatic in-memory fail-safe when `DATABASE_URL` is absent.

### 3. Hybrid On-Device + Cloud AI Diagnostics (`src/lib/hybridAiDiagnostics.ts`)
- Built on the official **`firebase/ai`** SDK (`getAI`, `getGenerativeModel`, `GoogleAIBackend`, `InferenceMode.PREFER_ON_DEVICE`).
- **On-Device First:** Uses Chrome built-in Gemini Nano locally when available (zero network latency, forecourt data privacy).
- **Cloud Fallback:** Automatically falls back to **`gemini-2.5-flash`** (optionally protected by Firebase App Check via `ReCaptchaEnterpriseProvider` or debug token).
- **Offline Deterministic Fallback:** Generates a structured local supervisor handover diagnostic if Firebase keys are unconfigured or the forecourt is offline.

### 4. Nelly Safety Helmet Voice Tour & Male-Only Edge Neural TTS
- **Interactive Helmet Tour (`src/components/governance/NellySafetyHelmetAvatar.tsx`, `VoiceGovernanceTour.tsx`):** Guided safety & AI governance briefing powered by a deterministic zero-hallucination statutory Q&A engine (`nelly-governance-brain.ts`).
- **Live Edge Neural TTS (`/api/tts`, `src/lib/tts/neural-voices.ts`):** Uses `@andresaya/edge-tts` locked to male neural voices (`en-ZA-LukeNeural` default), adapting accent/locale across South Africa (`en-ZA`, `zu-ZA`, `af-ZA`), Kenya/Uganda/Rwanda (`en-KE`, `sw-KE`), Tanzania (`en-TZ`, `sw-TZ`), Ghana/West Africa (`en-NG-AbeoNeural`), and international languages (`fr-FR`, `de-DE`, `zh-CN`, `en-GB`, `en-US`).
- **Offline Pre-Recorded Clip Pipeline:** `make-nelly-voice.bat`, `scripts/build-nelly-voice-manifest.ts`, and `scripts/generate_nelly_voice.py` support pre-generating static MP3 clips aligned with the embedded 2-minute executive demo (`public/demo/service-station-2min-demo.mp4`).

### 5. Multi-Site Network, White-Label OHS & Gated Training
- **Multi-Site Plugin & Switcher (`src/lib/sitePlugin.ts`, `src/components/SiteSetupBulkImportPanel.tsx`):** Preloaded 5-site demo network (`KE-NBO-01` Kenya, `TZ-DAR-02` Tanzania, `GH-ACC-03` Ghana, `ZA-JHB-04` & `ZA-CPT-05` South Africa), header site switcher, and bulk site setup import.
- **23-Section White-Label OHS File (`src/data/genericOhsMasterTemplate.ts`, `/ohs`):** Dynamic hydration of `{{SITE_NAME}}`, `{{BRAND_NETWORK}}`, `{{SITE_CODE}}`, `{{PHYSICAL_ADDRESS}}`, `{{REGION_COUNTRY}}`, `{{SECTION_16_2_MANAGER}}`, `{{EMERGENCY_CONTACT}}`, `{{TANK_COUNT}}`, and `{{DISPENSER_COUNT}}`.
- **Gated Statutory Training & 3D Drills (`/training`, `/training-3d`, `/drills`):**
  - 4 mandatory modules (`OHSA 85/1993`, `SANS 10089, SANS 10087-1:2026 & Reg R638`, `Fire Marshal, ESD & HIRA`, `AI Governance, Human Oversight & POPIA Sec. 71`) with quiz gating, minimum dwell/duration enforcement, and supervisor verification (`AwarenessCertificateCard.tsx`).
  - Interactive Three.js 3D forecourt drills (`src/components/Forecourt3DCanvas.tsx`) for PASS fire extinguisher operation, hydrocarbon spill containment, and emergency first aid.

### 6. External Connectors & Regional Statutory Matrix
- **Connectors (`src/lib/connectors.ts`, `/connectors`):** Deterministic schema & bounds validation (`STATION_ID_MISMATCH`, `DUPLICATE_WAYBILL`, `INVALID_TANK_BOUNDS`, `INVALID_STRAPPING_TABLE`, `INVALID_PAYLOAD`) for:
  - **Titan Cloud** (ATG daily closing & water levels)
  - **Omnicomm** (fuel delivery telemetry)
  - **OMIS 4.0** (outbound escalation webhook via `OMIS_WEBHOOK_URL` or `local_only` mode)
- **Languages & Statutory Bodies (`src/lib/i18n.ts`, `src/lib/statutory.ts`):**
  - UI languages: English (`en`), Kiswahili (`sw`), Ikinyarwanda (`rw`), plus regional overrides for South Africa, Kenya, Tanzania, and Ghana.
  - Statutory mapping for **Kenya** (EPRA / NEMA / DOSHS / KEBS), **Tanzania** (EWURA / NEMC / OSHA / TBS), **Ghana** (NPA / EPA / GSA), **South Africa** (DMRE / DFFE / OHSA 85 of 1993 / SANS 10089-3), **Uganda** (MEMD / NEMA / UNBS), and **Rwanda** (RURA / REMA / RSB).

---

## Application Routes

| Route | Purpose |
| --- | --- |
| `/` | Station status dashboard, tank levels, 5-trigger monitor, ledger integrity & quick briefings |
| `/guide` | Multilingual Executive & Operations Guide + 2-minute narrated demo |
| `/tanks` | Tank registry, strapping curves, wooden vs. aluminium dipstick capture & water-ingress tracking |
| `/shift` | Guided 3-step shift wetstock reconciliation, deliveries, meters, cash-up, Hybrid AI diagnostic & SHA-256 sign-off |
| `/drills` | Pocket emergency drills (spill, fire, evacuation, tanker offload, customer & first-aid checklists) |
| `/ohs` | White-label 23-section OHS Compliance File with live site-profile hydration |
| `/training` | Gated 4-module Statutory & AI Governance Training LMS + awareness certificate issuance |
| `/training-3d` | Interactive Three.js 3D Forecourt Staff Training (PASS extinguisher, spill kit, first aid) |
| `/connectors` | Integration Hub for Titan Cloud ATG, Omnicomm telemetry & OMIS 4.0 escalation payloads |
| `/governance` | 5-Pillar G.E.A.R. Governance & Assurance Console, Stop-Work Authority, Escalations & CAPA |
| `/ledger` | Tamper-evident SHA-256 hash-chained audit ledger & CSV export |
| `/settings` | Site profile, multi-site network bulk import, tenant palette, language & regulatory region |

---

## API Endpoints

| Method & Path | Description |
| --- | --- |
| `GET /api/tts` | Lists supported male Edge Neural TTS voices and default (`en-ZA-LukeNeural`) |
| `POST /api/tts` | Synthesizes speech (`audio/mpeg`) via `@andresaya/edge-tts` with country/language accent resolution |
| `GET /api/v1/governance/ledger` | Loads governance receipts, escalations, CAPAs & SWA orders (Neon Postgres or local failsafe) |
| `POST /api/v1/governance/ledger` | Persists governance receipts, escalations, CAPAs & SWA orders |
| `POST /api/v1/connectors/titan-cloud` | Validates and ingests Titan Cloud ATG readings |
| `POST /api/v1/connectors/omnicomm` | Validates and ingests Omnicomm delivery telemetry |
| `POST /api/v1/connectors/omis-4` | Validates and forwards OMIS 4.0 escalation tickets (or returns `local_only` when webhook unset) |

---

## Tech Stack

- **Framework:** Next.js `^15.5.29` (App Router), React `^19.0.0`, TypeScript `5.6.3`
- **Styling & UI:** Tailwind CSS `3.4.14`, `lucide-react` `0.460.0`
- **3D Visualization:** Three.js `^0.187.0`
- **Hybrid AI:** Firebase `^13.4.0` (`firebase/ai` with `InferenceMode.PREFER_ON_DEVICE` & `gemini-2.5-flash`)
- **Database:** `@neondatabase/serverless` `^1.2.2` (optional; zero-error in-memory fallback when `DATABASE_URL` is unset)
- **Voice Synthesis:** `@andresaya/edge-tts` `^1.9.1`

---

## Project Structure

```text
├── public/
│   ├── demo/service-station-2min-demo.mp4   # 2-minute narrated executive demo video
│   ├── icon.svg
│   └── manifest.json
├── scripts/
│   ├── build-nelly-voice-manifest.ts        # Manifest generator for offline Nelly voice clips
│   ├── generate_nelly_voice.py              # Python edge-tts batch clip generator
│   ├── nelly-voice-manifest.json
│   └── verify-wetstock-guardrails.mjs       # Node verification suite for all 5 IT/OT wetstock guardrails
├── src/
│   ├── app/                                 # 12 App Router pages + 5 API routes
│   ├── components/                          # UI shell, 3D canvas, Hybrid AI card, Hub & Governance UI
│   ├── data/genericOhsMasterTemplate.ts     # 23-section white-label OHS master template
│   └── lib/
│       ├── calc.ts                          # Tank geometry, strapping interpolation & recon math
│       ├── connectors.ts                    # Deterministic connector validators
│       ├── hybridAiDiagnostics.ts           # Firebase AI Logic (on-device + cloud + offline fallback)
│       ├── i18n.ts                          # EN / SW / RW translations + regional overrides
│       ├── integrationPayloads.ts           # Order-independent POS/ATG import merge
│       ├── ledger.ts                        # SHA-256 hash-chained audit ledger
│       ├── sitePlugin.ts                    # Multi-site network presets & template hydration
│       ├── statutory.ts                     # Regional petroleum/OHS statutory lookup
│       ├── store.tsx                        # Client state store
│       ├── wetstockAudit.ts                 # Waybill uniqueness, handover & investigation audit trail
│       ├── governance/                      # 5-pillar G.E.A.R. governance, SWA, CAPA, Neon & Nelly brain
│       └── tts/neural-voices.ts             # Male-only Edge Neural TTS voice resolver
├── .env.example
├── make-nelly-voice.bat
├── next.config.mjs
└── package.json
```

---

## Getting Started

### Prerequisites
- Node.js 20+
- npm

### Installation & Local Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Environment Variables

All environment variables are optional — leaving them unset activates deterministic offline/local fallbacks with zero runtime errors. (`next.config.mjs` also maps `NEXT_PUBLIC_FIREBASE_*` to `VITE_FIREBASE_*` automatically.)

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | Optional | Firebase Web API key for `firebase/ai` cloud fallback |
| `VITE_FIREBASE_AUTH_DOMAIN` | Optional | Firebase Auth domain (`<project>.firebaseapp.com`) |
| `VITE_FIREBASE_PROJECT_ID` | Optional | Firebase / Google Cloud project ID |
| `VITE_FIREBASE_APP_ID` | Optional | Firebase Web App ID |
| `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN` | Optional | App Check debug token (`true` or UUID for local dev) |
| `VITE_FIREBASE_RECAPTCHA_ENTERPRISE_SITE_KEY` | Optional | reCAPTCHA Enterprise site key for production App Check |
| `DATABASE_URL` | Optional | Neon Postgres connection string for Governance & Assurance Ledger persistence |
| `OMIS_WEBHOOK_URL` | Optional | Upstream webhook URL for outbound OMIS 4.0 escalation forwarding |

### Available Scripts

```bash
npm run dev        # Start Next.js development server
npm run typecheck  # Run TypeScript type checking (tsc --noEmit)
npm run build      # Build production Next.js bundle
npm run start      # Start production server
node scripts/verify-wetstock-guardrails.mjs  # Verify all 5 IT/OT wetstock guardrails
```

To regenerate pre-recorded Nelly voice clips on Windows:

```bat
make-nelly-voice.bat
```

---

## Disclaimer & License

> **Operational Support Notice:** Service Station Compliance Mini is an operational wetstock reconciliation, safety governance, and environmental early-warning support tool. It provides audit-ready shift logs and escalation workflows to support regulatory compliance and does not replace certified statutory tank-tightness testing or official regulatory inspections.

Copyright 2026 Desigan Tharmen. Licensed under the [Apache License, Version 2.0](./LICENSE).
