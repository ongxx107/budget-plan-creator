import type { BudgetInput } from './input.js';

/** A fictional business for trying the app and for tests. Amounts are per month. */
export const SAMPLE_INPUT: BudgetInput = {
  business: {
    name: 'Harbor Street Coffee Roasters',
    industry: 'ecommerce',
    stage: 'growth',
    employees: 9,
    currency: 'USD',
  },
  financials: {
    period: 'monthly',
    revenue: 82_000,
    expenses: {
      payroll: 13_800,
      cogs: 33_000,
      rent: 2_400,
      marketing: 9_800,
      technology: 5_200,
      operations: 2_900,
      professional_fees: 1_100,
      insurance: 900,
      debt_service: 1_800,
      rnd: 0,
      other: 6_400,
    },
    cashReserves: 120_000,
    debtBalance: 58_000,
    expectedGrowthPct: 18,
    revenueStability: 'seasonal',
  },
  goals: {
    primaryGoal: 'grow_revenue',
    riskTolerance: 'balanced',
    notes:
      'Launch a wholesale subscription line for offices and cafes in the second half of the year. We want to hire one more roaster without stretching cash before the holiday season.',
  },
  market: {
    outlook: 'uncertain',
    inflationPct: 3.5,
    notes:
      'Green coffee prices have been volatile and shipping costs are rising. Two new online competitors entered our region last year, and paid ads are getting more expensive.',
  },
};
