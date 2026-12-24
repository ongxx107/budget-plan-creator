import type { AdvisorInsights } from '@budget-plan/shared';
import type { AppConfig } from '../src/config.js';

/** A configuration for tests: AI on, with a limit high enough not to get in the way. */
export function testConfig(ai: Partial<AppConfig['ai']> = {}): AppConfig {
  return {
    port: 0,
    logFormat: 'text',
    trustedProxies: 0,
    ai: {
      enabled: true,
      model: 'claude-opus-5-5',
      effort: 'medium',
      maxTokens: 32_000,
      timeoutMs: 180_000,
      requestsPerHour: 1000,
      ...ai,
    },
    // No database: the suites that need one build their own configuration.
    database: { url: null },
    auth: { attemptsPerHour: 1000, passwordHashCost: 10 },
  };
}

/** What the advisor could have written for the sample business. */
export const SAMPLE_INSIGHTS: AdvisorInsights = {
  executiveSummary:
    'Harbor Street Coffee Roasters is profitable but keeps less than a typical online shop. The plan funds growth while tripling the pace of saving.',
  strategicAlignment:
    'Half of the growth money goes to marketing, which fits the goal to grow revenue. The trade-off is a slower path to a full emergency fund.',
  marketOutlook:
    'Volatile green coffee prices put the direct cost line at risk. Watch gross margin monthly.',
  recommendations: {
    investments: [
      {
        title: 'Fund the wholesale subscription launch',
        rationale: 'Recurring office orders smooth the seasonal swings in revenue.',
        action: 'Pilot the subscription with five local offices before the second half.',
        estimatedAnnualImpact: 40_000,
        priority: 'high',
        timeframe: 'this_quarter',
      },
    ],
    savings: [
      {
        title: 'Automate the reserve transfer',
        rationale: 'Reserves cover less than half of the target.',
        action: 'Set a standing order on the first of each month.',
        estimatedAnnualImpact: null,
        priority: 'high',
        timeframe: 'immediate',
      },
    ],
    cutbacks: [],
  },
  riskCommentary: [
    {
      risk: 'Green coffee prices',
      insight: 'Direct costs are the largest budget, so a price jump lands on margin at once.',
      contingency: 'Agree forward prices with two suppliers.',
    },
  ],
  advisorInsights: ['Hire the second roaster only after the subscription pilot has paid back.'],
  reviewGuidelines: ['Reforecast if revenue is 10% below plan for two months in a row.'],
};
