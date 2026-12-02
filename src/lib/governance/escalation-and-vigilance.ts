/**
 * Pillar 4: Unified 4-Tier Statutory Escalation & Anti-Automation-Bias Human Vigilance Gate
 */
export * from "./escalation-engine";
export * from "./human-vigilance";

import {
  ESCALATION_LADDER_TIERS,
  getTierMeta,
  type EscalationSeverity,
  type EscalationTier,
} from "./escalation-engine";
import { evaluateHumanVigilance, type VigilanceEvaluation, type VigilanceInput } from "./human-vigilance";

export function evaluateEscalationAndVigilance(params: {
  severity: EscalationSeverity;
  vigilance: VigilanceInput;
}): {
  vigilanceResult: VigilanceEvaluation;
  recommendedTier: EscalationTier;
  tierRole: string;
  slaMinutes: number;
} {
  const vigilanceResult = evaluateHumanVigilance(params.vigilance);
  const recommendedTier: EscalationTier =
    params.severity === "CRITICAL" ? 3 : params.severity === "HIGH" ? 2 : 1;
  const meta = getTierMeta(recommendedTier);
  return {
    vigilanceResult,
    recommendedTier,
    tierRole: meta.roleTitle,
    slaMinutes: meta.slaMinutes || ESCALATION_LADDER_TIERS[0].slaMinutes,
  };
}

