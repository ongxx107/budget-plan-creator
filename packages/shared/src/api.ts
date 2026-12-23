import { z } from 'zod';
import { BudgetInputSchema, type ValidationIssue } from './input.js';
import { AdvisorInsightsSchema, type AdvisorInsights } from './insights.js';

/** Every error response of the API has this shape. */
export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
  /** Present on VALIDATION_ERROR: one entry per invalid field. */
  issues?: ValidationIssue[];
}

/** GET /api/meta */
export interface MetaResponse {
  /** Whether the server can reach the AI advisor. Without it the app is rule-based only. */
  aiEnabled: boolean;
  /** The model that writes the insights; null when AI is off. */
  aiModel: string | null;
}

/** POST /api/plans/insights */
export interface InsightsResponse {
  insights: AdvisorInsights;
  /** The model that produced the insights. */
  model: string;
  generatedAt: string;
}

export const REPORT_FORMATS = ['pdf', 'html', 'md'] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

export const REPORT_FORMAT_LABELS: Record<ReportFormat, string> = {
  pdf: 'PDF',
  html: 'HTML',
  md: 'Markdown',
};

/**
 * POST /api/reports/:format. The client sends the input, not the plan: the server recomputes
 * every number, so a report can never contain figures the engine did not produce.
 */
export const ReportRequestSchema = z.object({
  input: BudgetInputSchema,
  insights: AdvisorInsightsSchema.nullish(),
});
export type ReportRequest = z.infer<typeof ReportRequestSchema>;
