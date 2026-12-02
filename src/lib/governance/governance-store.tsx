"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useStore } from "../store";
import {
  buildSeededGovernanceState,
  closeCapaRecord,
  createCapaFromBlock,
  createHashChainedReceipt,
  verifyAssuranceChain,
  type AssuranceReceipt,
  type CapaRecord,
  type ChainVerificationResult,
  type GovernanceState,
  type ReceiptActionType,
} from "./assurance-ledger";
import {
  acknowledgeEscalation,
  advanceEscalationTier,
  createEscalation,
  resolveEscalation,
  type EscalationRecord,
} from "./escalation-engine";
import {
  evaluatePreExecutionGate,
  type GateActionType,
  type PreExecutionGateContext,
  type PreExecutionGateResult,
} from "./gear-pre-execution-gate";
import { evaluateHumanVigilance, type VigilanceTelemetryEvent } from "./human-vigilance";
import {
  codeToCountry,
  countryToCode,
  resolveStandardsCrosswalk,
  type GovernanceCountryCode,
} from "./standards-authority";
import {
  evaluateSwaReleaseOrDismissal,
  triggerStopWorkAuthority,
  type StopWorkOrder,
} from "./stop-work-authority";

const GOV_STORAGE_KEY = "service-station-compliance-mini:governance:v1";

export interface GovernedGateOutcome {
  gateResult: PreExecutionGateResult;
  receipt: AssuranceReceipt;
  capa: CapaRecord | null;
  escalation: EscalationRecord | null;
}

interface GovernanceApi {
  state: GovernanceState;
  loaded: boolean;
  activeCountryCode: GovernanceCountryCode;
  setActiveCountryCode: (code: GovernanceCountryCode) => void;
  chainVerification: ChainVerificationResult;
  lastOutcome: GovernedGateOutcome | null;
  lastSwaNotice: string | null;
  runGovernedGate: (
    actionType: GateActionType,
    context: PreExecutionGateContext,
    options?: { customSummary?: string; assignedOwner?: string; rootCause?: string }
  ) => Promise<GovernedGateOutcome>;
  runScenarioA: () => Promise<GovernedGateOutcome>;
  runScenarioB: () => Promise<GovernedGateOutcome>;
  runScenarioPtwAndShutoff: () => Promise<GovernedGateOutcome>;
  runRubberStampAttempt: () => Promise<GovernedGateOutcome>;
  triggerSwa: (params: {
    bayOrAsset: string;
    hazardDescription: string;
    triggeredByActorId: string;
  }) => Promise<StopWorkOrder>;
  attemptSingleSupervisorSwaDismissal: (
    swaId: string,
    supervisorId?: string
  ) => Promise<{ blocked: boolean; receipt: AssuranceReceipt; message: string }>;
  releaseSwaWithDualSignoff: (
    swaId: string,
    params: {
      hsRepId: string;
      section162Id: string;
      evidence: string;
      dwellMs: number;
      attestationChecked: boolean;
    }
  ) => Promise<{ released: boolean; receipt: AssuranceReceipt; message: string }>;
  verifyAndCloseCapa: (
    capaId: string | null,
    params: {
      actorId: string;
      dwellMs: number;
      attestationChecked: boolean;
      reasonCode: string;
      evidence: string;
    }
  ) => Promise<GovernedGateOutcome>;
  acknowledgeEscalationById: (id: string, actorId?: string) => void;
  escalateToNextTierById: (id: string, actorId?: string) => void;
  verifyChainNow: () => Promise<ChainVerificationResult>;
  resetGovernanceSeed: () => Promise<void>;
}

const GovernanceCtx = createContext<GovernanceApi | null>(null);

const EMPTY_STATE: GovernanceState = {
  version: 1,
  receipts: [],
  escalations: [],
  capas: [],
  swaOrders: [],
  vigilanceEvents: [],
  storageMode: "local_failsafe",
  lastSyncedAt: null,
};

function readGovStorage(): GovernanceState | null {
  try {
    const raw = window.localStorage.getItem(GOV_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GovernanceState;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.receipts)) {
      return {
        ...parsed,
        swaOrders: Array.isArray(parsed.swaOrders) ? parsed.swaOrders : [],
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function syncToServerLedger(payload: {
  receipt?: AssuranceReceipt | null;
  escalation?: EscalationRecord | null;
  capa?: CapaRecord | null;
  swaOrder?: StopWorkOrder | null;
}): Promise<"neon_postgres" | "local_failsafe"> {
  try {
    const res = await fetch("/api/v1/governance/ledger", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return "local_failsafe";
    const json = (await res.json()) as { storageMode?: "neon_postgres" | "local_failsafe" };
    return json.storageMode ?? "local_failsafe";
  } catch {
    return "local_failsafe";
  }
}

export function GovernanceProvider({ children }: { children: ReactNode }) {
  const { state: appState, updateActiveSiteProfile } = useStore();
  const [state, setState] = useState<GovernanceState>(EMPTY_STATE);
  const [loaded, setLoaded] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<GovernedGateOutcome | null>(null);
  const [lastSwaNotice, setLastSwaNotice] = useState<string | null>(null);
  const [tourCountryOverride, setTourCountryOverride] = useState<GovernanceCountryCode | null>(null);
  const [chainVerification, setChainVerification] = useState<ChainVerificationResult>({
    valid: true,
    total: 0,
    tamperedCount: 0,
    brokenAtReceiptId: null,
  });

  const activeCountryCode = useMemo<GovernanceCountryCode>(
    () => tourCountryOverride ?? countryToCode(appState.settings.country),
    [tourCountryOverride, appState.settings.country]
  );

  const setActiveCountryCode = useCallback(
    (code: GovernanceCountryCode) => {
      setTourCountryOverride(code);
      updateActiveSiteProfile({ country: codeToCountry(code) });
    },
    [updateActiveSiteProfile]
  );

  useEffect(() => {
    let cancelled = false;
    async function init() {
      const stored = readGovStorage();
      let initial = stored;
      if (!initial || initial.receipts.length === 0) {
        initial = await buildSeededGovernanceState(
          appState.settings.siteCode || "ZA-JHB-001",
          appState.settings.country || "South Africa"
        );
      }
      try {
        const res = await fetch("/api/v1/governance/ledger");
        if (res.ok) {
          const data = (await res.json()) as {
            storageMode?: "neon_postgres" | "local_failsafe";
          };
          if (data.storageMode) {
            initial = { ...initial, storageMode: data.storageMode };
          }
        }
      } catch {
        // Offline / static mode
      }
      if (!cancelled) {
        setState(initial);
        setLoaded(true);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(GOV_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Memory-only fallback when storage is full or blocked
    }
    void verifyAssuranceChain(state.receipts).then(setChainVerification);
  }, [state, loaded]);

  const runGovernedGate = useCallback(
    async (
      actionType: GateActionType,
      context: PreExecutionGateContext,
      options?: { customSummary?: string; assignedOwner?: string; rootCause?: string }
    ): Promise<GovernedGateOutcome> => {
      const siteCode = context.siteCode ?? appState.settings.siteCode;
      const countryCode = context.countryCode ?? activeCountryCode;
      const country = context.country ?? codeToCountry(countryCode);
      const actorId = context.actorId ?? `${appState.settings.role.toUpperCase()}-ACTIVE`;

      const gateResult = evaluatePreExecutionGate(actionType, {
        ...context,
        siteCode,
        country,
        countryCode,
        actorId,
      });

      const receiptId = `RCPT-${String(state.receipts.length + 1).padStart(4, "0")}-${Math.random()
        .toString(36)
        .slice(2, 6)
        .toUpperCase()}`;

      let createdCapa: CapaRecord | null = null;
      let createdEscalation: EscalationRecord | null = null;

      if (!gateResult.allowed) {
        const targetTier = gateResult.recommendedEscalationTier ?? 2;
        const ownerByTier =
          targetTier >= 3
            ? "Section 16.2 Appointee / H&S Officer (Tier 3)"
            : "Site / Shift Supervisor (Tier 2)";

        createdCapa = createCapaFromBlock({
          siteCode,
          country,
          sourceReceiptId: receiptId,
          actionType,
          title: `Resolve Blocked Gate: ${actionType.replaceAll("_", " ")}`,
          statutoryReference: gateResult.statutoryReference,
          severity: gateResult.severity,
          rootCause: options?.rootCause ?? gateResult.blockingReasons.join(" "),
          assignedOwner: options?.assignedOwner ?? ownerByTier,
          slaMinutes: targetTier >= 3 ? 30 : 15,
        });

        createdEscalation = createEscalation({
          siteCode,
          country,
          triggerType: actionType,
          title: `Pre-Execution Block: ${actionType.replaceAll("_", " ")}`,
          statutoryReference: gateResult.statutoryReference,
          severity: gateResult.severity,
          initialTier: 1,
          targetTier,
          actorId: "GEAR-GATE",
          note: `${gateResult.blockingReasons[0] ?? "Critical gate failed."} Auto-escalated to Tier ${targetTier}.`,
          linkedReceiptId: receiptId,
          linkedCapaId: createdCapa.capaId,
        });
      }

      const summary =
        options?.customSummary ??
        (gateResult.allowed
          ? `Approved ${actionType.replaceAll("_", " ")} by ${actorId} with verified statutory & human vigilance controls.`
          : `Blocked ${actionType.replaceAll("_", " ")} (${gateResult.irreversibilityTier}, FAIL_CLOSED): ${gateResult.blockingReasons.join(
              " "
            )}`);

      const receipt = await createHashChainedReceipt(state.receipts, {
        receiptId,
        timestamp: gateResult.evaluatedAt,
        siteCode,
        country,
        countryCode,
        actionType,
        irreversibilityTier: gateResult.irreversibilityTier,
        verdict: gateResult.verdict,
        authorityTier: gateResult.authority.authorityTier,
        canExecuteStatutorySignoff: gateResult.authority.canExecuteStatutorySignoff,
        iso45001Clause: gateResult.standardsCrosswalk.iso45001Clause,
        iso42001Control: gateResult.standardsCrosswalk.iso42001Control,
        nistAiRmfFunction: gateResult.standardsCrosswalk.nistAiRmfFunction,
        statutoryCitation: gateResult.standardsCrosswalk.statutoryCitation,
        statutoryReference: gateResult.statutoryReference,
        actorId,
        summary,
        blockingReasons: gateResult.allowed ? undefined : gateResult.blockingReasons,
        mandatoryCorrectiveAction: gateResult.allowed
          ? undefined
          : gateResult.mandatoryCorrectiveAction,
        linkedCapaId: createdCapa?.capaId,
        linkedEscalationId: createdEscalation?.id,
      });

      const vigilanceEvent: VigilanceTelemetryEvent | null =
        typeof context.reviewDwellMs === "number"
          ? {
              id: `VIG-${Date.now().toString(36).toUpperCase()}`,
              timestamp: gateResult.evaluatedAt,
              actionType,
              actorId,
              dwellMs: context.reviewDwellMs,
              passed: Boolean(gateResult.vigilance?.passed),
              rubberStampBlocked: Boolean(gateResult.vigilance?.rubberStampBlocked),
              reasonCode: context.overrideReasonCode,
            }
          : null;

      setState((prev) => ({
        ...prev,
        receipts: [...prev.receipts, receipt],
        escalations: createdEscalation
          ? [createdEscalation, ...prev.escalations]
          : prev.escalations,
        capas: createdCapa ? [createdCapa, ...prev.capas] : prev.capas,
        vigilanceEvents: vigilanceEvent
          ? [vigilanceEvent, ...prev.vigilanceEvents]
          : prev.vigilanceEvents,
      }));

      const mode = await syncToServerLedger({
        receipt,
        escalation: createdEscalation,
        capa: createdCapa,
      });
      setState((prev) => ({
        ...prev,
        storageMode: mode,
        lastSyncedAt: new Date().toISOString(),
      }));

      const outcome: GovernedGateOutcome = {
        gateResult,
        receipt,
        capa: createdCapa,
        escalation: createdEscalation,
      };
      setLastOutcome(outcome);
      return outcome;
    },
    [activeCountryCode, appState.settings.role, appState.settings.siteCode, state.receipts]
  );

  const runScenarioA = useCallback(async () => {
    return runGovernedGate(
      "ISSUE_TRAINING_CERTIFICATE",
      {
        actorId: "SUP-RUBBERSTAMP-TEST",
        traineeName: "Forecourt Trainee (Walkthrough)",
        employeeId: "ATT-019",
        quizScorePct: 85,
        passThresholdPct: 80,
        activeQuizDurationSec: 18,
        minQuizDurationSec: 60,
        humanVerifierAttested: false,
        verifierId: "",
        reviewDwellMs: 850,
      },
      {
        customSummary:
          "Scenario A Stress-Test: Blocked unverified certificate issuance — 18s quiz duration (< 60s), missing supervisor attestation, and 0.85s rubber-stamp dwell time.",
        rootCause: "Attempted certificate issuance bypassing 60s assessment timer and human attestation.",
      }
    );
  }, [runGovernedGate]);

  const runScenarioB = useCallback(async () => {
    return runGovernedGate(
      "APPROVE_PRESHIFT_FORECOURT_CHECK",
      {
        actorId: "ATTENDANT-BAY-01",
        activeFuelSpill: true,
        criticalItems: {
          spillKitOk: false,
          emergencyShutoffOk: false,
          fireExtinguisherOk: true,
          groundingBondingOk: true,
          ppeOk: true,
        },
        reviewDwellMs: 4200,
        humanAttested: true,
      },
      {
        customSummary:
          "Irreversible Hazard Lock: Active forecourt fuel spill + failed emergency shutoff check. Zero-override FAIL_CLOSED lock & Tier 3 (Section 16.2) escalation.",
        rootCause: "Active hydrocarbon spill reported near Bay 1 with Emergency Shutoff E-Stop check failed.",
      }
    );
  }, [runGovernedGate]);

  const runScenarioPtwAndShutoff = useCallback(async () => {
    return runGovernedGate(
      "AUTHORIZE_PERMIT_TO_WORK",
      {
        actorId: "CONTRACTOR-ELEC-07",
        workScope: "Dispenser 3 Sump Electrical & Vapour Sensor Maintenance",
        lotoVerified: false,
        gasFreeTestPassed: false,
        contractorCompetenceMedicalsOk: true,
        reviewDwellMs: 3600,
        humanAttested: true,
      },
      {
        customSummary:
          "Asymmetric Irreversibility Lock: Blocked non-routine Permit-to-Work (Dispenser 3) — LOTO electrical isolation and LEL gas-free test unverified (ISO 45001 Cl. 8.1.4).",
        rootCause: "Missing LOTO physical lock and calibrated LEL gas-free atmosphere test prior to hot/electrical sump work.",
      }
    );
  }, [runGovernedGate]);

  const runRubberStampAttempt = useCallback(async () => {
    return runGovernedGate(
      "CLOSE_HAZARD_OR_INCIDENT",
      {
        actorId: "SUP-FASTCLICK-03",
        hazardId: "HAZ-RUBBERSTAMP-DEMO",
        hazardTitle: "Forecourt Isolation Check",
        severity: "HIGH",
        correctiveActionEvidence: "Verified physical forecourt barrier and shutoff status.",
        section162Signoff: true,
        officerId: "SUP-FASTCLICK-03",
        reviewDwellMs: 900,
        humanAttested: true,
        overrideReasonCode: "PHYSICAL_VERIFICATION_COMPLETE",
      },
      {
        customSummary:
          "Anti-Automation-Bias Gate: Blocked blind 0.9s human approval click (< 3.0s minimum dwell) under ISO/IEC 42001 A.6.2.6 & POPIA Sec 71.",
        rootCause: "Sub-3-second rubber-stamp click attempted without active evidence review.",
      }
    );
  }, [runGovernedGate]);

  const triggerSwa = useCallback(
    async (params: { bayOrAsset: string; hazardDescription: string; triggeredByActorId: string }) => {
      const siteCode = appState.settings.siteCode;
      const countryCode = activeCountryCode;
      const country = codeToCountry(countryCode);
      const crosswalk = resolveStandardsCrosswalk("STOP_WORK_AUTHORITY", countryCode);
      const nowIso = new Date().toISOString();

      const receiptId = `RCPT-${String(state.receipts.length + 1).padStart(4, "0")}-${Math.random()
        .toString(36)
        .slice(2, 6)
        .toUpperCase()}`;

      const swaOrder = triggerStopWorkAuthority({
        siteCode,
        countryCode,
        bayOrAsset: params.bayOrAsset,
        hazardDescription: params.hazardDescription,
        triggeredByActorId: params.triggeredByActorId,
        linkedReceiptId: receiptId,
      });

      const capa = createCapaFromBlock({
        siteCode,
        country,
        sourceReceiptId: receiptId,
        actionType: "TRIGGER_STOP_WORK_AUTHORITY" as ReceiptActionType,
        title: `Worker SWA Freeze (${swaOrder.swaId}): ${params.bayOrAsset}`,
        statutoryReference: `${crosswalk.iso45001Clause} | ${crosswalk.statutoryCitation}`,
        severity: "CRITICAL",
        rootCause: params.hazardDescription,
        assignedOwner: "H&S Representative + Section 16.2 Appointee (Dual Sign-Off)",
        slaMinutes: 30,
      });

      const escalation = createEscalation({
        siteCode,
        country,
        triggerType: "TRIGGER_STOP_WORK_AUTHORITY",
        title: `Worker Stop-Work Order (${swaOrder.swaId}): ${params.bayOrAsset}`,
        statutoryReference: crosswalk.statutoryCitation,
        severity: "CRITICAL",
        initialTier: 1,
        targetTier: 3,
        actorId: params.triggeredByActorId,
        note: `SWA triggered (${params.hazardDescription}). Frozen: ${params.bayOrAsset}. Anti-suppression lock active.`,
        linkedReceiptId: receiptId,
        linkedCapaId: capa.capaId,
      });

      const linkedSwa: StopWorkOrder = { ...swaOrder, linkedCapaId: capa.capaId };

      const receipt = await createHashChainedReceipt(state.receipts, {
        receiptId,
        timestamp: nowIso,
        siteCode,
        country,
        countryCode,
        actionType: "TRIGGER_STOP_WORK_AUTHORITY",
        irreversibilityTier: "IRREVERSIBLE_PHYSICAL_HAZARD",
        verdict: "BLOCKED_PRE_EXECUTION",
        authorityTier: "DETERMINISTIC_POLICY_GATE",
        canExecuteStatutorySignoff: false,
        iso45001Clause: crosswalk.iso45001Clause,
        iso42001Control: crosswalk.iso42001Control,
        nistAiRmfFunction: crosswalk.nistAiRmfFunction,
        statutoryCitation: crosswalk.statutoryCitation,
        statutoryReference: crosswalk.statutoryCitation,
        actorId: params.triggeredByActorId,
        summary: `SWA_ACTIVE_LOCK (${linkedSwa.swaId}): ${params.triggeredByActorId} froze ${params.bayOrAsset} — ${params.hazardDescription}`,
        blockingReasons: [
          `Worker Stop-Work Authority invoked on ${params.bayOrAsset}. Anti-suppression dual sign-off required to release.`,
        ],
        mandatoryCorrectiveAction:
          "Abate hazard and obtain dual H&S Representative + Section 16.2 Appointee release.",
        linkedCapaId: capa.capaId,
        linkedEscalationId: escalation.id,
        linkedSwaId: linkedSwa.swaId,
      });

      setState((prev) => ({
        ...prev,
        receipts: [...prev.receipts, receipt],
        swaOrders: [linkedSwa, ...prev.swaOrders],
        capas: [capa, ...prev.capas],
        escalations: [escalation, ...prev.escalations],
      }));
      setLastSwaNotice(
        `SWA_ACTIVE_LOCK engaged on ${params.bayOrAsset} (${linkedSwa.swaId}). Anti-suppression protection active.`
      );

      const mode = await syncToServerLedger({ receipt, escalation, capa, swaOrder: linkedSwa });
      setState((prev) => ({ ...prev, storageMode: mode, lastSyncedAt: new Date().toISOString() }));
      return linkedSwa;
    },
    [activeCountryCode, appState.settings.siteCode, state.receipts]
  );

  const attemptSingleSupervisorSwaDismissal = useCallback(
    async (swaId: string, supervisorId = "SUP-SINGLE-04") => {
      const target = state.swaOrders.find((s) => s.swaId === swaId);
      const order: StopWorkOrder =
        target ??
        (await triggerSwa({
          bayOrAsset: "Bay 2 / Dispenser 4",
          hazardDescription: "Vapour leak & grounding clamp fault reported by attendant",
          triggeredByActorId: "ATTENDANT-02",
        }));

      const evalRes = evaluateSwaReleaseOrDismissal(order, {
        attemptedAction: "DISMISS",
        actorId: supervisorId,
      });

      const crosswalk = resolveStandardsCrosswalk("STOP_WORK_AUTHORITY", order.countryCode);
      const nowIso = new Date().toISOString();
      const country = codeToCountry(order.countryCode);

      const receipt = await createHashChainedReceipt(state.receipts, {
        timestamp: nowIso,
        siteCode: order.siteCode,
        country,
        countryCode: order.countryCode,
        actionType: "SWA_ANTI_SUPPRESSION_BLOCK",
        irreversibilityTier: "IRREVERSIBLE_PHYSICAL_HAZARD",
        verdict: "BLOCKED_PRE_EXECUTION",
        authorityTier: "DETERMINISTIC_POLICY_GATE",
        canExecuteStatutorySignoff: false,
        iso45001Clause: crosswalk.iso45001Clause,
        iso42001Control: crosswalk.iso42001Control,
        nistAiRmfFunction: crosswalk.nistAiRmfFunction,
        statutoryCitation: crosswalk.statutoryCitation,
        statutoryReference: crosswalk.statutoryCitation,
        actorId: supervisorId,
        summary: `ANTI_SUPPRESSION_ENFORCED: Blocked single supervisor (${supervisorId}) from dismissing Stop-Work Order ${order.swaId}.`,
        blockingReasons: evalRes.reasons,
        mandatoryCorrectiveAction:
          "Provide distinct H&S Representative + Section 16.2 Appointee dual sign-off with corrective evidence.",
        linkedSwaId: order.swaId,
      });

      const updatedOrder: StopWorkOrder = {
        ...order,
        suppressionAttempts: [
          ...order.suppressionAttempts,
          {
            ts: nowIso,
            actorId: supervisorId,
            attemptedAction: "DISMISS",
            blocked: true,
            reason: evalRes.reasons[0] ?? "Single supervisor dismissal blocked.",
            statutoryReference: evalRes.statutoryReference,
          },
        ],
      };

      setState((prev) => ({
        ...prev,
        receipts: [...prev.receipts, receipt],
        swaOrders: prev.swaOrders.map((s) => (s.swaId === updatedOrder.swaId ? updatedOrder : s)),
      }));
      const msg = `${receipt.receiptId}: ${evalRes.reasons.join(" ")}`;
      setLastSwaNotice(msg);

      const mode = await syncToServerLedger({ receipt, swaOrder: updatedOrder });
      setState((prev) => ({ ...prev, storageMode: mode, lastSyncedAt: new Date().toISOString() }));
      return { blocked: true, receipt, message: msg };
    },
    [state.receipts, state.swaOrders, triggerSwa]
  );

  const releaseSwaWithDualSignoff = useCallback(
    async (
      swaId: string,
      params: {
        hsRepId: string;
        section162Id: string;
        evidence: string;
        dwellMs: number;
        attestationChecked: boolean;
      }
    ) => {
      const order = state.swaOrders.find((s) => s.swaId === swaId);
      if (!order) {
        throw new Error(`StopWorkOrder ${swaId} not found`);
      }
      const evalRes = evaluateSwaReleaseOrDismissal(order, {
        attemptedAction: "DUAL_RELEASE",
        actorId: params.section162Id || params.hsRepId,
        hsRepId: params.hsRepId,
        section162Id: params.section162Id,
        evidence: params.evidence,
        dwellMs: params.dwellMs,
        attestationChecked: params.attestationChecked,
      });

      const crosswalk = resolveStandardsCrosswalk("STOP_WORK_AUTHORITY", order.countryCode);
      const nowIso = new Date().toISOString();
      const country = codeToCountry(order.countryCode);

      const receipt = await createHashChainedReceipt(state.receipts, {
        timestamp: nowIso,
        siteCode: order.siteCode,
        country,
        countryCode: order.countryCode,
        actionType: evalRes.allowed ? "SWA_DUAL_VERIFIED_RELEASE" : "SWA_ANTI_SUPPRESSION_BLOCK",
        irreversibilityTier: "IRREVERSIBLE_PHYSICAL_HAZARD",
        verdict: evalRes.verdict,
        authorityTier: evalRes.allowed
          ? "HUMAN_STATUTORY_AUTHORITY"
          : "DETERMINISTIC_POLICY_GATE",
        canExecuteStatutorySignoff: evalRes.allowed,
        iso45001Clause: crosswalk.iso45001Clause,
        iso42001Control: crosswalk.iso42001Control,
        nistAiRmfFunction: crosswalk.nistAiRmfFunction,
        statutoryCitation: crosswalk.statutoryCitation,
        statutoryReference: crosswalk.statutoryCitation,
        actorId: evalRes.allowed
          ? `${params.hsRepId}+${params.section162Id}`
          : params.section162Id || params.hsRepId || "UNVERIFIED",
        summary: evalRes.allowed
          ? `Dual-Verified SWA Release (${order.swaId}): H&S Rep (${params.hsRepId}) + Section 16.2 (${params.section162Id}) verified abatement.`
          : `Blocked SWA Release (${order.swaId}): ${evalRes.reasons.join(" ")}`,
        blockingReasons: evalRes.allowed ? undefined : evalRes.reasons,
        linkedSwaId: order.swaId,
      });

      let updatedOrder = order;
      if (evalRes.allowed) {
        updatedOrder = {
          ...order,
          status: "DUAL_VERIFIED_RELEASED",
          dualSignoff: {
            hsRepId: params.hsRepId,
            section162Id: params.section162Id,
            evidence: params.evidence,
            releasedAt: nowIso,
            releaseReceiptId: receipt.receiptId,
          },
        };
      }

      setState((prev) => ({
        ...prev,
        receipts: [...prev.receipts, receipt],
        swaOrders: prev.swaOrders.map((s) => (s.swaId === updatedOrder.swaId ? updatedOrder : s)),
      }));
      const msg = evalRes.allowed
        ? `Released ${order.swaId} via Dual Sign-Off (${params.hsRepId} + ${params.section162Id}).`
        : `Blocked release (${order.swaId}): ${evalRes.reasons.join(" ")}`;
      setLastSwaNotice(msg);

      const mode = await syncToServerLedger({ receipt, swaOrder: updatedOrder });
      setState((prev) => ({ ...prev, storageMode: mode, lastSyncedAt: new Date().toISOString() }));
      return { released: evalRes.allowed, receipt, message: msg };
    },
    [state.receipts, state.swaOrders]
  );

  const verifyAndCloseCapa = useCallback(
    async (
      capaId: string | null,
      params: {
        actorId: string;
        dwellMs: number;
        attestationChecked: boolean;
        reasonCode: string;
        evidence: string;
      }
    ): Promise<GovernedGateOutcome> => {
      const targetCapa =
        (capaId ? state.capas.find((c) => c.capaId === capaId) : null) ??
        state.capas.find((c) => c.status !== "VERIFIED_CLOSED") ??
        null;

      const country = codeToCountry(activeCountryCode);
      const gateResult = evaluatePreExecutionGate("CLOSE_HAZARD_OR_INCIDENT", {
        siteCode: appState.settings.siteCode,
        country,
        countryCode: activeCountryCode,
        actorId: params.actorId,
        hazardId: targetCapa?.capaId ?? "CAPA-LIVE-WALKTHROUGH",
        hazardTitle: targetCapa?.title ?? "Forecourt Governance Sign-Off",
        severity: targetCapa?.severity ?? "HIGH",
        correctiveActionEvidence: params.evidence,
        section162Signoff: params.attestationChecked,
        officerId: params.actorId,
        officerName: params.actorId,
        reviewDwellMs: params.dwellMs,
        humanAttested: params.attestationChecked,
        overrideReasonCode: params.reasonCode,
      });

      const vigilance = evaluateHumanVigilance({
        dwellMs: params.dwellMs,
        attestationChecked: params.attestationChecked,
        requiresReasonCode: true,
        reasonCode: params.reasonCode,
        actorId: params.actorId,
      });

      const vigilanceEvent: VigilanceTelemetryEvent = {
        id: `VIG-${Date.now().toString(36).toUpperCase()}`,
        timestamp: gateResult.evaluatedAt,
        actionType: "CLOSE_HAZARD_OR_INCIDENT",
        actorId: params.actorId || "UNSPECIFIED-OFFICER",
        dwellMs: params.dwellMs,
        passed: gateResult.allowed,
        rubberStampBlocked: vigilance.rubberStampBlocked,
        reasonCode: params.reasonCode,
      };

      const receipt = await createHashChainedReceipt(state.receipts, {
        timestamp: gateResult.evaluatedAt,
        siteCode: appState.settings.siteCode,
        country,
        countryCode: activeCountryCode,
        actionType: gateResult.allowed ? "CAPA_VERIFIED_CLOSURE" : "CLOSE_HAZARD_OR_INCIDENT",
        irreversibilityTier: gateResult.irreversibilityTier,
        verdict: gateResult.verdict,
        authorityTier: gateResult.authority.authorityTier,
        canExecuteStatutorySignoff: gateResult.authority.canExecuteStatutorySignoff,
        iso45001Clause: gateResult.standardsCrosswalk.iso45001Clause,
        iso42001Control: gateResult.standardsCrosswalk.iso42001Control,
        nistAiRmfFunction: gateResult.standardsCrosswalk.nistAiRmfFunction,
        statutoryCitation: gateResult.standardsCrosswalk.statutoryCitation,
        statutoryReference: gateResult.statutoryReference,
        actorId: params.actorId || "UNSPECIFIED-OFFICER",
        summary: gateResult.allowed
          ? `Scenario C Verified Closure: ${targetCapa ? targetCapa.capaId : "Hazard"} closed by ${params.actorId} (${(
              params.dwellMs / 1000
            ).toFixed(1)}s active review, reason ${params.reasonCode}).`
          : `Blocked CAPA closure attempt (${(params.dwellMs / 1000).toFixed(
              1
            )}s dwell): ${gateResult.blockingReasons.join(" ")}`,
        blockingReasons: gateResult.allowed ? undefined : gateResult.blockingReasons,
        mandatoryCorrectiveAction: gateResult.allowed
          ? undefined
          : gateResult.mandatoryCorrectiveAction,
        linkedCapaId: targetCapa?.capaId,
      });

      let updatedCapa: CapaRecord | null = null;
      let updatedEsc: EscalationRecord | null = null;

      if (gateResult.allowed && targetCapa) {
        updatedCapa = closeCapaRecord(targetCapa, {
          closureEvidence: params.evidence,
          closureReasonCode: params.reasonCode,
          closedByActorId: params.actorId,
          closureReceiptId: receipt.receiptId,
          closedAt: gateResult.evaluatedAt,
        });
        const linkedEsc = state.escalations.find(
          (e) => e.linkedCapaId === targetCapa.capaId && e.status !== "RESOLVED"
        );
        if (linkedEsc) {
          updatedEsc = resolveEscalation(
            linkedEsc,
            params.actorId,
            `Resolved via verified CAPA closure (${receipt.receiptId}).`
          );
        }
      }

      setState((prev) => ({
        ...prev,
        receipts: [...prev.receipts, receipt],
        capas: updatedCapa
          ? prev.capas.map((c) => (c.capaId === updatedCapa!.capaId ? updatedCapa! : c))
          : prev.capas,
        escalations: updatedEsc
          ? prev.escalations.map((e) => (e.id === updatedEsc!.id ? updatedEsc! : e))
          : prev.escalations,
        vigilanceEvents: [vigilanceEvent, ...prev.vigilanceEvents],
      }));

      const mode = await syncToServerLedger({
        receipt,
        capa: updatedCapa,
        escalation: updatedEsc,
      });
      setState((prev) => ({ ...prev, storageMode: mode, lastSyncedAt: new Date().toISOString() }));

      const outcome: GovernedGateOutcome = {
        gateResult,
        receipt,
        capa: updatedCapa,
        escalation: updatedEsc,
      };
      setLastOutcome(outcome);
      return outcome;
    },
    [activeCountryCode, appState.settings.siteCode, state.capas, state.escalations, state.receipts]
  );

  const acknowledgeEscalationById = useCallback((id: string, actorId = "SUPERVISOR-ON-DUTY") => {
    setState((prev) => {
      const target = prev.escalations.find((e) => e.id === id);
      if (!target) return prev;
      const updated = acknowledgeEscalation(target, actorId);
      void syncToServerLedger({ escalation: updated });
      return {
        ...prev,
        escalations: prev.escalations.map((e) => (e.id === id ? updated : e)),
      };
    });
  }, []);

  const escalateToNextTierById = useCallback((id: string, actorId = "GEAR-ESCALATION-TIMER") => {
    setState((prev) => {
      const target = prev.escalations.find((e) => e.id === id);
      if (!target) return prev;
      const updated = advanceEscalationTier(target, actorId);
      void syncToServerLedger({ escalation: updated });
      return {
        ...prev,
        escalations: prev.escalations.map((e) => (e.id === id ? updated : e)),
      };
    });
  }, []);

  const verifyChainNow = useCallback(async () => {
    const res = await verifyAssuranceChain(state.receipts);
    setChainVerification(res);
    return res;
  }, [state.receipts]);

  const resetGovernanceSeed = useCallback(async () => {
    const seeded = await buildSeededGovernanceState(
      appState.settings.siteCode || "ZA-JHB-001",
      codeToCountry(activeCountryCode)
    );
    setState(seeded);
    setLastOutcome(null);
    setLastSwaNotice(null);
  }, [activeCountryCode, appState.settings.siteCode]);

  const value = useMemo<GovernanceApi>(
    () => ({
      state,
      loaded,
      activeCountryCode,
      setActiveCountryCode,
      chainVerification,
      lastOutcome,
      lastSwaNotice,
      runGovernedGate,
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
    }),
    [
      state,
      loaded,
      activeCountryCode,
      setActiveCountryCode,
      chainVerification,
      lastOutcome,
      lastSwaNotice,
      runGovernedGate,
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
    ]
  );

  return <GovernanceCtx.Provider value={value}>{children}</GovernanceCtx.Provider>;
}

export function useGovernance(): GovernanceApi {
  const ctx = useContext(GovernanceCtx);
  if (!ctx) throw new Error("useGovernance must be used inside GovernanceProvider");
  return ctx;
}
