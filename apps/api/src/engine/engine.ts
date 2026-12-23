import type { BudgetInput, BudgetPlan } from '@budget-plan/shared';
import { buildHealth, buildSnapshot } from './health.js';
import { buildModel } from './model.js';
import {
  buildAllocation,
  buildAssumptions,
  buildEmergencyFund,
  buildHighlights,
  buildRecommendations,
  buildReviewSchedule,
} from './narrative.js';
import { buildContingency, buildRisks, buildScenarios } from './risks.js';

/**
 * Computes the whole budget plan from the input. Pure and deterministic: no clock, no
 * randomness, no I/O. That is what lets the report endpoint recompute a plan instead of
 * trusting numbers sent by a client, and what keeps every figure unit-testable.
 */
export function buildPlan(input: BudgetInput): BudgetPlan {
  const { business, goals } = input;
  const model = buildModel(input);
  const snapshot = buildSnapshot(model);
  const emergencyFund = buildEmergencyFund(model);

  return {
    business: {
      name: business.name,
      industry: business.industry,
      stage: business.stage,
      employees: business.employees,
      currency: business.currency,
      primaryGoal: goals.primaryGoal,
      riskTolerance: goals.riskTolerance,
    },
    assumptions: buildAssumptions(input, model),
    snapshot,
    health: buildHealth(model, snapshot, business.currency),
    highlights: buildHighlights(input, model, snapshot),
    allocation: buildAllocation(input, model),
    emergencyFund,
    recommendations: buildRecommendations(input, model, snapshot, emergencyFund),
    risks: buildRisks(input, model, snapshot),
    scenarios: buildScenarios(model),
    contingency: buildContingency(model, business.currency),
    reviewSchedule: buildReviewSchedule(model, emergencyFund, business.currency),
  };
}
