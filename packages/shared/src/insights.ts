import { z } from 'zod';

export const INSIGHT_PRIORITIES = ['high', 'medium', 'low'] as const;
export const INSIGHT_TIMEFRAMES = ['immediate', 'this_quarter', 'this_year'] as const;
export type InsightTimeframe = (typeof INSIGHT_TIMEFRAMES)[number];

export const INSIGHT_TIMEFRAME_LABELS: Record<InsightTimeframe, string> = {
  immediate: 'Next 30 days',
  this_quarter: 'This quarter',
  this_year: 'This year',
};

// Generous upper bounds. The model is told to be far shorter; these only stop a client from
// posting megabytes of text to the report endpoint.
const MAX_TEXT = 6000;
const MAX_ITEMS = 20;

const text = (description: string) => z.string().max(MAX_TEXT).describe(description);

export const AdvisorRecommendationSchema = z.object({
  title: text('Short imperative title, at most 8 words.'),
  rationale: text(
    'Why this matters for this specific business, in 1-2 sentences that cite figures from the plan.',
  ),
  action: text('The concrete first step to take, in one sentence.'),
  estimatedAnnualImpact: z
    .number()
    .nullable()
    .describe(
      'Estimated annual effect in the plan currency as a positive number, derived from figures in the plan. Null when the data does not support an estimate.',
    ),
  priority: z.enum(INSIGHT_PRIORITIES),
  timeframe: z.enum(INSIGHT_TIMEFRAMES),
});
export type AdvisorRecommendation = z.infer<typeof AdvisorRecommendationSchema>;

const recommendations = (description: string) =>
  z.array(AdvisorRecommendationSchema).max(MAX_ITEMS).describe(description);

/**
 * What the AI advisor writes on top of the computed plan. The same schema constrains the model's
 * output and validates insights a client sends back when it asks for a report.
 */
export const AdvisorInsightsSchema = z.object({
  executiveSummary: text(
    'The state of the business and the core of the plan in 3-5 sentences, for the owner. Plain prose, no lists.',
  ),
  strategicAlignment: text(
    'How this budget allocation serves the stated primary goal and risk tolerance, and the main trade-off it makes. 2-4 sentences.',
  ),
  marketOutlook: text(
    'What the stated market conditions mean for this budget and what to watch. 2-4 sentences.',
  ),
  recommendations: z.object({
    investments: recommendations('2-4 places to invest for growth, most important first.'),
    savings: recommendations(
      '2-4 ways to build reserves or reduce financing costs, most important first.',
    ),
    cutbacks: recommendations(
      '2-4 costs to cut or renegotiate, most important first. Empty when nothing should be cut.',
    ),
  }),
  riskCommentary: z
    .array(
      z.object({
        risk: text('Name of the risk, a few words.'),
        insight: text('What makes it matter for this business, 1-2 sentences.'),
        contingency: text('What to do if it materializes, one sentence.'),
      }),
    )
    .max(MAX_ITEMS)
    .describe('The 2-4 most important risks, most severe first.'),
  advisorInsights: z
    .array(text('One insight, 1-2 sentences.'))
    .max(MAX_ITEMS)
    .describe(
      '3-5 pieces of advice an experienced advisor would add that the numbers alone do not show.',
    ),
  reviewGuidelines: z
    .array(text('One guideline, one sentence.'))
    .max(MAX_ITEMS)
    .describe(
      '3-5 guidelines for reviewing and adjusting this budget during the year, with thresholds where the plan gives them.',
    ),
});
export type AdvisorInsights = z.infer<typeof AdvisorInsightsSchema>;
