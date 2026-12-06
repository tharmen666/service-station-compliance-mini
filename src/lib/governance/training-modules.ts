/** Forecourt governance training modules (shared by the Training UI and the Nelly voice clip manifest). */

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: readonly string[];
  correctIdx: number;
  explanation: string;
}

export interface ForecourtTrainingModule {
  id: string;
  number: number;
  shortTitle: string;
  title: string;
  citationBadge: string;
  durationBadge: string;
  overview: string;
  keyControls: string[];
  narrationScript: string;
  quiz: QuizQuestion[];
}

export const TRAINING_MODULES: ForecourtTrainingModule[] = [
  {
    id: "ohsa-accountability",
    number: 1,
    shortTitle: "Module 1 · OHSA 85/1993",
    title: "SA OHSA 85 of 1993 Statutory Accountability",
    citationBadge: "OHSA Sec. 8, 14, 16.1, 16.2, 37 & 38",
    durationBadge: "15 min · Mandatory",
    overview:
      "Statutory duties of employers, forecourt attendants, CEO/Section 16.1 & 16.2 appointees, contractor vicarious liability (Sec. 37), and criminal accountability (Sec. 38).",
    keyControls: [
      "Section 8: Maintain safe systems of work, hydrocarbon spill controls, training & competent supervision.",
      "Section 14 & ISO 45001 Cl. 5.4: Worker duty to report hazards immediately and exercise Stop-Work Authority (SWA) without retaliation.",
      "Section 16.1 & 16.2: CEO cannot abdicate statutory accountability; written Section 16.2 delegation requires real authority & budget.",
      "Section 37 & 38: Mandatory Section 37(2) contractor indemnity/mandate agreements and statutory penalties for reckless non-compliance.",
    ],
    narrationScript:
      "Module 1 covers South African OHSA 85 of 1993 accountability for forecourt teams. Under Section 8, employers must keep fuel offloading and dispensing safe every day. Under Section 14, every attendant holds protected Stop-Work Authority. No one can punish a worker for pausing an unsafe task. Statutory responsibility flows from the C-E-O under Section 16 point 1 to site leaders under Section 16 point 2. Before outside contractors start pump work, Section 37 requires a signed mandate.",
    quiz: [
      {
        id: "m1-q1",
        prompt: "1. Under OHSA Section 8, who holds the primary duty to ensure a safe, hazard-free forecourt system of work?",
        options: [
          "The fuel delivery driver alone",
          "The Employer (with Section 16.1 / 16.2 statutory accountability)",
          "Customers using self-service air pumps",
        ],
        correctIdx: 1,
        explanation: "Section 8 places non-delegable duty-of-care obligations on the employer.",
      },
      {
        id: "m1-q2",
        prompt: "2. What protects a forecourt worker who invokes Stop-Work Authority (SWA) under Section 14 & ISO 45001 Cl. 5.4?",
        options: [
          "A single shift supervisor can silently dismiss it",
          "Anti-suppression lock: no solo supervisor dismissal; dual H&S Rep + Section 16.2 verification required",
          "Worker must wait until end-of-month stock take",
        ],
        correctIdx: 1,
        explanation: "Anti-suppression rules forbid single-supervisor override of worker safety vetoes.",
      },
      {
        id: "m1-q3",
        prompt: "3. Which OHSA section allows written delegation of day-to-day compliance duties while retaining oversight?",
        options: [
          "Section 16.2 written appointment under CEO Section 16.1 oversight",
          "Regulation R638 catering annex",
          "Unrecorded verbal shift handover",
        ],
        correctIdx: 0,
        explanation: "Written Section 16.2 appointments formalize management responsibility alongside CEO Section 16.1 duty.",
      },
      {
        id: "m1-q4",
        prompt: "4. Why must outside pump/tank technicians sign a Section 37(2) written agreement before work?",
        options: [
          "To override emergency shutoff tests",
          "To prevent Section 37 vicarious employer liability and verify contractor OHS competence",
          "To waive LEL gas-free testing",
        ],
        correctIdx: 1,
        explanation: "Section 37(2) formalizes contractor OHS compliance prior to site work.",
      },
      {
        id: "m1-q5",
        prompt: "5. What does OHSA Section 38 establish for willful contravention or forged statutory records?",
        options: [
          "Automatic bonus points",
          "Statutory offences, fines, and criminal liability exposure",
          "Exemption from CAPA closure",
        ],
        correctIdx: 1,
        explanation: "Section 38 criminalizes willful breach or falsification of required safety controls.",
      },
    ],
  },
  {
    id: "sans-forecourt-lpg",
    number: 2,
    shortTitle: "Module 2 · SANS & R638",
    title: "SANS 10089, SANS 10087-1:2026 & Regulation R638 Forecourt & LPG Safety",
    citationBadge: "SANS 10089-1/3 • SANS 10087-1:2026 • Reg R638",
    durationBadge: "20 min · Mandatory",
    overview:
      "Bulk tanker offload earthing/bonding, vapour recovery, ullage verification, SANS 10087-1:2026 LPG handling distances, and Regulation R638 shop/forecourt hygiene controls.",
    keyControls: [
      "SANS 10089-3 Bulk Offload: Connect static earthing/bonding clamp, verify tank ullage space, wheel chocks, and vapour recovery hose BEFORE opening valves.",
      "Aging UST Protection: Use calibrated wooden dipsticks (Transition Advisory for metal dipsticks) to avoid pitting 15-20 year steel tank bottoms.",
      "SANS 10087-1:2026 LPG Control: Enforce ignition-source exclusion zones, cage ventilation, leak soap-testing, and maximum manifold storage limits.",
      "Regulation R638 Hygiene: Strict separation between hydrocarbon/spill waste handling and forecourt food/catering prep zones.",
    ],
    narrationScript:
      "Module 2 covers SANS 10089, SANS 10087 part 1 for L-P-G safety, and Regulation R 6 3 8 hygiene. Before a tanker offload starts, always confirm free tank ullage capacity. Connect the earthing and bonding clamp first, then lock the vapour recovery hose. Stage spill kits near the fill point before opening any valve. Under SANS 10087 part 1, keep L-P-G cages ventilated and clear of ignition sources. Under Regulation R 6 3 8, keep fuel handling strictly separate from forecourt food prep.",
    quiz: [
      {
        id: "m2-q1",
        prompt: "1. What is the mandatory sequence before starting a bulk tanker fuel drop under SANS 10089-3?",
        options: [
          "Open delivery manifold first, then check ullage later",
          "Attach earthing/bonding clamp, confirm positive ullage space, verify vapour recovery & stage spill kit",
          "Use an uncalibrated aluminium rod during lightning",
        ],
        correctIdx: 1,
        explanation: "Static earthing/bonding and ullage checks prevent overfills and static ignition.",
      },
      {
        id: "m2-q2",
        prompt: "2. Under SANS 10087-1:2026, how must forecourt LPG cylinder storage cages be managed?",
        options: [
          "Stored next to hot compressor exhausts",
          "Maintained upright in ventilated locked cages respecting ignition exclusion distances",
          "Stacked inside the shop storeroom",
        ],
        correctIdx: 1,
        explanation: "SANS 10087-1:2026 mandates ventilation, upright valves, and ignition separation.",
      },
      {
        id: "m2-q3",
        prompt: "3. Why does SANS 10089-3 recommend calibrated wooden dipsticks on aging 15-20 year steel USTs?",
        options: [
          "To prevent internal strike-plate pitting, corrosion acceleration, and tank-bottom puncture",
          "Because wooden sticks absorb diesel faster",
          "To bypass wetstock variance thresholds",
        ],
        correctIdx: 0,
        explanation: "Repeated metal drops accelerate bottom wear on aging steel underground tanks.",
      },
      {
        id: "m2-q4",
        prompt: "4. How does Regulation R638 apply on integrated service station convenience forecourts?",
        options: [
          "Food handlers may handle hydrocarbon absorbents before food prep without PPE change",
          "Requires strict cross-contamination separation, hygiene wash controls & temperature records",
          "Only applies to tank trucks",
        ],
        correctIdx: 1,
        explanation: "Regulation R638 protects food safety from chemical and hydrocarbon contamination.",
      },
      {
        id: "m2-q5",
        prompt: "5. What happens when vapour recovery / leak alert or >0.5% wetstock variance occurs?",
        options: [
          "FAIL_CLOSED G.E.A.R. lock blocks clearance until root cause & Section 16.2 sign-off",
          "Auto-cleared overnight",
          "Hidden from regulatory audit export",
        ],
        correctIdx: 0,
        explanation: "Irreversible hydrocarbon leak alerts trigger a zero-override pre-execution lock.",
      },
    ],
  },
  {
    id: "fire-esd-hira",
    number: 3,
    shortTitle: "Module 3 · Fire, ESD & HIRA",
    title: "Fire Marshal, Emergency Shut-Off (ESD) & HIRA Risk Control",
    citationBadge: "ISO 45001 Cl. 8.1.4 & Cl. 10.2 • API RP 754 • DSEAR",
    durationBadge: "20 min · Mandatory",
    overview:
      "Pre-shift critical safety checks, Emergency Shut-Off (ESD) actuation, non-routine Permit-to-Work (LOTO + LEL <10% gas-free testing), and closed-loop CAPA verification.",
    keyControls: [
      "ESD Mastery: All attendants must locate red Forecourt E-Stop mushrooms and hit ESD immediately upon vapour cloud, vehicle drive-away pull-off, or fire.",
      "Permit-to-Work (ISO 45001 Cl. 8.1.4): Non-routine dispenser/electrical/confined-space work is FAIL_CLOSED without LOTO, calibrated LEL (<10%) clearance, and contractor medicals.",
      "HIRA Pre-Shift Gate: Missing fire extinguisher service tags, damaged spill kits, or blocked E-Stops forbid shift release.",
      "Closed-Loop CAPA (Cl. 10.2): Hazards require documented physical rectification evidence + Section 16.2 verification (>=3s dwell).",
    ],
    narrationScript:
      "Module 3 trains forecourt crews in Fire Marshal response, Emergency Shut-Off action, and HIRA hazard control. If a vehicle pulls away with a nozzle attached, hit the red Emergency Shut-Off immediately. Clear customers upwind and isolate every ignition source right away. Under I-S-O 45001 Clause 8 point 1 point 4, maintenance permits stay fail-closed until three checks pass. You need physical Lock-Out Tag-Out, a gas-free reading below 10 percent L-E-L, and valid contractor medicals.",
    quiz: [
      {
        id: "m3-q1",
        prompt: "1. What is the immediate first action if a customer drives away with a nozzle still latched?",
        options: [
          "Hit the Emergency Shut-Off (ESD) button immediately and clear customers upwind",
          "Run to reattach the hose while pumps stay energized",
          "Wait for shift close dip",
        ],
        correctIdx: 0,
        explanation: "ESD cuts electrical power to submersible pumps/dispensers immediately.",
      },
      {
        id: "m3-q2",
        prompt: "2. Under ISO 45001 Clause 8.1.4, which 3 controls are mandatory before authorizing forecourt Permit-to-Work?",
        options: [
          "Social media announcement, fuel discount, verbal OK",
          "Physical LOTO isolation, calibrated LEL (<10%) gas-free test, and verified contractor competence/medicals",
          "Only an AI chat approval",
        ],
        correctIdx: 1,
        explanation: "Missing LOTO, LEL, or contractor medicals automatically block PTW authorization.",
      },
      {
        id: "m3-q3",
        prompt: "3. If a pre-shift check reveals an unserviceable dry-chemical fire extinguisher, what does G.E.A.R. enforce?",
        options: [
          "Fail-Closed shift clearance block + automatic CAPA & Tier 3 escalation",
          "Approve shift and fix next quarter",
          "Hide warning banner",
        ],
        correctIdx: 0,
        explanation: "Critical fire protection failures are irreversible hazards blocking shift clearance.",
      },
      {
        id: "m3-q4",
        prompt: "4. What is the maximum permitted LEL (% Lower Explosive Limit) threshold before hot/spark-potential pit work?",
        options: [
          "50% LEL",
          "Zero-energy LOTO verified & calibrated LEL < 10% gas-free reading",
          "90% LEL if fan is blowing",
        ],
        correctIdx: 1,
        explanation: "Calibrated LEL verification prevents vapour ignition in pump sumps and manholes.",
      },
      {
        id: "m3-q5",
        prompt: "5. To close a critical hazard CAPA under ISO 45001 Clause 10.2, what is required?",
        options: [
          "Substantive corrective evidence (>=12 chars), reason code, Section 16.2 ID & >=3s active review",
          "Clicking close in <1 second without evidence",
          "Nelly AI closing it automatically",
        ],
        correctIdx: 0,
        explanation: "Human statutory closure requires verified evidence and non-rushed attestation.",
      },
    ],
  },
  {
    id: "ai-governance-popia",
    number: 4,
    shortTitle: "Module 4 · AI & POPIA 71",
    title: "AI Governance, Human Oversight & POPIA Section 71",
    citationBadge: "ISO/IEC 42001:2023 • NIST AI RMF 1.0 • POPIA Sec 71",
    durationBadge: "15 min · Mandatory",
    overview:
      "Decoupling probabilistic Nelly AI advisory from deterministic G.E.A.R. gates, stopping automation-bias rubber-stamping, enforcing attenuated agent scopes, and verifying SHA-256 receipts.",
    keyControls: [
      "Pillar 1 Separation: AI advisory envelopes carry canExecuteStatutorySignoff = false and are blocked from executing permits or statutory sign-offs.",
      "Anti-Automation-Bias: Any human sign-off submitted faster than 3.0 seconds triggers an automatic rubber-stamp block and lowers Human Vigilance telemetry.",
      "POPIA Section 71: Guarantees meaningful human intervention, right to representation, and zero unconsented biometric retention on safety records.",
      "Tamper-Evident Proof Receipts (ISO/IEC 42001): Every gate verdict mints a SHA-256 hash-chained receipt exportable to regulators and insurers.",
    ],
    narrationScript:
      "Module 4 covers AI Governance and POPIA Section 71 human oversight rules. Under I-S-O 42001, Nelly gives helpful advice, yet AI never signs off a safety permit. Deterministic GEAR gates stay fail-closed whenever critical physical checks are incomplete. If someone clicks approve in under 3 seconds, our gate blocks the rubber stamp. Every decision mints a tamper-evident SHA-256 receipt for your audit ledger.",
    quiz: [
      {
        id: "m4-q1",
        prompt: "1. Can Nelly AI independently approve a Permit-to-Work or clear an active hydrocarbon leak?",
        options: [
          "Yes, when confidence > 90%",
          "No — AI outputs carry authorityTier=AI_ADVISORY_ONLY and canExecuteStatutorySignoff=false (FAIL-CLOSED)",
          "Yes, after midnight",
        ],
        correctIdx: 1,
        explanation: "Probabilistic AI is strictly decoupled from deterministic and statutory execution authority.",
      },
      {
        id: "m4-q2",
        prompt: "2. What happens when a supervisor attempts to rubber-stamp a critical sign-off in under 3.0 seconds?",
        options: [
          "The Anti-Automation-Bias gate blocks approval, raises a vigilance warning, and logs a ledger receipt",
          "Approval speeds up by 2x",
          "Receipt hash is skipped",
        ],
        correctIdx: 0,
        explanation: "Sub-3-second dwell blocks rubber-stamping and enforces meaningful human review (ISO 42001 A.6.2.6).",
      },
      {
        id: "m4-q3",
        prompt: "3. How does POPIA Section 71 protect staff against purely automated workplace decisions?",
        options: [
          "Allows black-box automated disciplinary dismissals",
          "Requires meaningful human intervention, clear rationale, and verifiable accountability trail",
          "Forbids written audit logs",
        ],
        correctIdx: 1,
        explanation: "POPIA Sec 71 mandates substantive human review of significant automated assessments.",
      },
      {
        id: "m4-q4",
        prompt: "4. How does the Assurance Ledger prove that safety and training records have not been altered?",
        options: [
          "Editable plain text file",
          "SHA-256 hash chaining (previousHash -> recordHash) with tamper verification",
          "Random numbers",
        ],
        correctIdx: 1,
        explanation: "Modifying any historical receipt breaks every downstream SHA-256 chain link immediately.",
      },
      {
        id: "m4-q5",
        prompt: "5. Under Multi-Agent Attenuated Delegation, what happens if an AI helper requests STATUTORY_SIGNOFF scope?",
        options: [
          "Scope is stripped into deniedScopes — privileges can never expand beyond advisory boundaries",
          "Scope is automatically elevated to Admin",
          "Stop-Work Authority is disabled",
        ],
        correctIdx: 0,
        explanation: "Attenuated delegation strictly narrows permissions and strips restricted statutory actions.",
      },
    ],
  },
];
