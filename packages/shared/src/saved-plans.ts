import { z } from 'zod';
import { InsightsResponseSchema, type InsightsResponse } from './api.js';
import {
  BudgetInputSchema,
  type BudgetInput,
  type Currency,
  type Industry,
  type Stage,
} from './input.js';
import type { BudgetPlan, HealthLabel } from './plan.js';

export const MAX_SAVED_PLANS = 100;
export const MAX_PLAN_VERSIONS = 100;
export const MAX_VERSION_NOTE_LENGTH = 200;

/**
 * POST /api/saved-plans and POST /api/saved-plans/:id/versions. As with reports, the client
 * sends the input and the server computes the plan it stores.
 */
export const SavePlanRequestSchema = z.object({
  input: BudgetInputSchema,
  /** The advisor's answer for this input, when the client already has it. */
  insights: InsightsResponseSchema.nullish(),
  /** What changed in this version, in the user's words. */
  note: z
    .string()
    .trim()
    .max(MAX_VERSION_NOTE_LENGTH, `Keep this under ${MAX_VERSION_NOTE_LENGTH} characters`)
    .nullish(),
});
export type SavePlanRequest = z.infer<typeof SavePlanRequestSchema>;

/** The few facts and figures of a version that lists show, so they need not load the plan. */
export interface PlanVersionFigures {
  industry: Industry;
  stage: Stage;
  currency: Currency;
  healthScore: number;
  healthLabel: HealthLabel;
  projectedRevenue: number;
  plannedSpending: number;
  /** Projected revenue minus planned spending; negative when the plan has a shortfall. */
  plannedResult: number;
  cashCoverMonths: number;
}

export function planFigures(plan: BudgetPlan): PlanVersionFigures {
  const { business, health, allocation, snapshot } = plan;
  return {
    industry: business.industry,
    stage: business.stage,
    currency: business.currency,
    healthScore: health.score,
    healthLabel: health.label,
    projectedRevenue: allocation.projectedRevenue,
    plannedSpending: allocation.totals.proposed,
    plannedResult: allocation.projectedRevenue - allocation.totals.proposed,
    cashCoverMonths: snapshot.cashCoverMonths,
  };
}

export interface PlanVersionSummary {
  /** Versions of a plan are numbered from 1. */
  number: number;
  createdAt: string;
  note: string | null;
  hasInsights: boolean;
  figures: PlanVersionFigures;
}

export interface SavedPlanSummary {
  id: string;
  /** The business name of the latest version. */
  name: string;
  versionCount: number;
  createdAt: string;
  updatedAt: string;
  latest: PlanVersionSummary;
}

/** GET /api/saved-plans */
export interface SavedPlansResponse {
  plans: SavedPlanSummary[];
}

/** GET /api/saved-plans/:id */
export interface SavedPlanDetail extends SavedPlanSummary {
  /** Newest first. */
  versions: PlanVersionSummary[];
}

/** GET /api/saved-plans/:id/versions/:number */
export interface PlanVersionDetail extends PlanVersionSummary {
  planId: string;
  input: BudgetInput;
  /** The plan as it was computed when the version was saved. */
  plan: BudgetPlan;
  insights: InsightsResponse | null;
}
