import {
  planFigures,
  SAMPLE_INPUT,
  type AccountUser,
  type BudgetPlan,
  type InsightsResponse,
  type PlanVersionDetail,
  type PlanVersionSummary,
  type SavedPlanDetail,
} from '@budget-plan/shared';

/** A small, internally consistent plan. The real engine lives in the API and is tested there. */
export const PLAN: BudgetPlan = {
  business: {
    name: 'Harbor Street Coffee Roasters',
    industry: 'ecommerce',
    stage: 'growth',
    employees: 9,
    currency: 'USD',
    primaryGoal: 'grow_revenue',
    riskTolerance: 'balanced',
  },
  assumptions: {
    growthPct: 18,
    inflationPct: 3.5,
    projectedRevenue: 1_161_120,
    targetMarginPct: 8,
    notes: ['Revenue grows 18% over the next 12 months, as you entered.'],
  },
  snapshot: {
    revenue: 984_000,
    expenses: 927_600,
    netProfit: 56_400,
    marginPct: 5.7,
    monthlyExpenses: 77_300,
    cashReserves: 120_000,
    cashCoverMonths: 2.6,
    debtBalance: 58_000,
    debtServicePctOfRevenue: 2.2,
  },
  health: {
    score: 73,
    label: 'stable',
    components: [
      {
        id: 'profitability',
        label: 'Profitability',
        score: 21,
        max: 25,
        note: 'Net margin of 5.7%.',
      },
      { id: 'liquidity', label: 'Liquidity', score: 11, max: 25, note: 'Cash covers 2.6 months.' },
      { id: 'leverage', label: 'Debt load', score: 23, max: 25, note: 'Debt of $58,000.' },
      {
        id: 'cost_structure',
        label: 'Cost structure',
        score: 18,
        max: 25,
        note: '1 category above range.',
      },
    ],
  },
  highlights: ['Cutbacks in 1 category free up $12,353.'],
  allocation: {
    projectedRevenue: 1_161_120,
    lines: [
      {
        category: 'marketing',
        label: 'Marketing & sales',
        current: 117_600,
        proposed: 149_130,
        change: 31_530,
        changePct: 26.8,
        shareOfRevenuePct: 12.8,
        benchmark: { lowPct: 8, highPct: 18 },
        status: 'within',
        cutback: 0,
        investment: 27_414,
        note: 'Includes $27,414 of growth investment toward the goal to grow revenue.',
      },
      {
        category: 'other',
        label: 'Other expenses',
        current: 76_800,
        proposed: 69_997,
        change: -6_803,
        changePct: -8.9,
        shareOfRevenuePct: 6,
        benchmark: { lowPct: 0, highPct: 5 },
        status: 'above',
        cutback: 12_353,
        investment: 0,
        note: 'Heading for 7.1% of revenue, above the 0–5% reference range; trimmed by 15%.',
      },
    ],
    totals: { current: 927_600, proposed: 1_078_878, change: 151_278 },
    uses: {
      operatingCosts: 1_024_051,
      growthInvestment: 54_827,
      emergencyFund: 41_120,
      debtPaydown: 6_853,
      retainedProfit: 34_269,
      shortfall: 0,
    },
  },
  emergencyFund: {
    targetMonths: 6,
    targetAmount: 278_386,
    currentAmount: 120_000,
    gap: 158_386,
    fundedPct: 43.1,
    annualContribution: 41_120,
    monthlyContribution: 3_427,
    monthsToTarget: 47,
    rationale: ['A balanced risk tolerance sets a base of 4 months.'],
  },
  recommendations: {
    investments: [
      {
        id: 'invest_marketing',
        title: 'Invest $27,414 more in marketing & sales',
        detail: 'Put it into the channels that already bring in customers at a known cost.',
        amount: 27_414,
        priority: 'high',
      },
    ],
    savings: [
      {
        id: 'save_emergency',
        title: 'Move $3,427 a month into the emergency fund',
        detail: 'Reserves cover 2.6 months of running costs against a target of 6 months.',
        amount: 41_120,
        priority: 'high',
      },
    ],
    cutbacks: [],
  },
  risks: [
    {
      id: 'low_liquidity',
      title: 'Thin cash reserves',
      severity: 'medium',
      description: 'Reserves cover 2.6 months of running costs.',
      mitigation: 'Keep the monthly transfer to the emergency fund fixed.',
    },
  ],
  scenarios: [
    {
      id: 'upside',
      label: 'Upside',
      revenueChangePct: 10,
      revenue: 1_277_232,
      costs: 1_125_606,
      netResult: 151_626,
      marginPct: 11.9,
      runwayMonths: null,
    },
    {
      id: 'plan',
      label: 'Plan',
      revenueChangePct: 0,
      revenue: 1_161_120,
      costs: 1_078_878,
      netResult: 82_242,
      marginPct: 7.1,
      runwayMonths: null,
    },
    {
      id: 'downside',
      label: 'Downside',
      revenueChangePct: -15,
      revenue: 986_952,
      costs: 1_008_786,
      netResult: -21_834,
      marginPct: -2.2,
      runwayMonths: 66,
    },
    {
      id: 'severe',
      label: 'Severe downturn',
      revenueChangePct: -30,
      revenue: 812_784,
      costs: 938_694,
      netResult: -125_910,
      marginPct: -15.5,
      runwayMonths: 11.4,
    },
  ],
  contingency: [
    {
      tier: 1,
      trigger: 'Revenue is 10% or more below plan for two months in a row.',
      actions: ['Pause growth investment.'],
      amount: 54_827,
    },
    {
      tier: 2,
      trigger: 'Revenue is 20% or more below plan for a quarter.',
      actions: ['Trim discretionary budgets by 10%.'],
      amount: 78_998,
    },
    {
      tier: 3,
      trigger: 'Revenue is 30% or more below plan.',
      actions: ['Draw on the emergency fund.'],
      amount: 120_000,
    },
  ],
  reviewSchedule: [
    {
      cadence: 'monthly',
      title: 'Budget against actuals',
      checks: ['Compare actual spend with budget.'],
    },
    {
      cadence: 'quarterly',
      title: 'Reforecast and rebalance',
      checks: ['Update the revenue forecast.'],
    },
    { cadence: 'annually', title: 'Rebuild the plan', checks: ['Run this plan again.'] },
  ],
};

export const INSIGHTS: InsightsResponse = {
  model: 'claude-opus-5-5',
  generatedAt: '2026-12-23T10:00:00.000Z',
  insights: {
    executiveSummary: 'The business is profitable but keeps less than a typical online shop.',
    strategicAlignment: 'Half of the growth money goes to marketing, which fits the goal.',
    marketOutlook: 'Volatile green coffee prices put the direct cost line at risk.',
    recommendations: {
      investments: [
        {
          title: 'Fund the wholesale subscription launch',
          rationale: 'Recurring office orders smooth the seasonal swings in revenue.',
          action: 'Pilot the subscription with five local offices.',
          estimatedAnnualImpact: 40_000,
          priority: 'high',
          timeframe: 'this_quarter',
        },
      ],
      savings: [],
      cutbacks: [],
    },
    riskCommentary: [
      {
        risk: 'Green coffee prices',
        insight: 'A price jump lands on margin at once.',
        contingency: 'Agree forward prices with two suppliers.',
      },
    ],
    advisorInsights: ['Hire the second roaster only after the pilot has paid back.'],
    reviewGuidelines: ['Reforecast if revenue is 10% below plan for two months in a row.'],
  },
};

/** The same business in an earlier version: less revenue, a smaller marketing budget. */
export const EARLIER_PLAN: BudgetPlan = {
  ...PLAN,
  snapshot: { ...PLAN.snapshot, cashCoverMonths: 2.1 },
  health: { ...PLAN.health, score: 68 },
  allocation: {
    ...PLAN.allocation,
    projectedRevenue: 1_000_000,
    lines: PLAN.allocation.lines.map((line) =>
      line.category === 'marketing' ? { ...line, proposed: 120_000 } : line,
    ),
    totals: { ...PLAN.allocation.totals, proposed: 1_049_748 },
  },
};

export const USER: AccountUser = {
  id: '0193f3a0-0000-7000-8000-000000000001',
  email: 'ana@example.com',
};

export const PLAN_ID = '0193f3a0-0000-7000-8000-0000000000aa';

export function versionSummary(
  number: number,
  plan: BudgetPlan = PLAN,
  extra: Partial<PlanVersionSummary> = {},
): PlanVersionSummary {
  return {
    number,
    createdAt: `2026-12-${10 + number}T12:00:00.000Z`,
    note: null,
    hasInsights: false,
    figures: planFigures(plan),
    ...extra,
  };
}

/** A saved plan with the given versions, oldest first. */
export function savedPlan(...versions: PlanVersionSummary[]): SavedPlanDetail {
  const first = versions[0]!;
  const latest = versions.at(-1)!;
  return {
    id: PLAN_ID,
    name: PLAN.business.name,
    versionCount: versions.length,
    createdAt: first.createdAt,
    updatedAt: latest.createdAt,
    latest,
    versions: versions.toReversed(),
  };
}

export function versionDetail(
  summary: PlanVersionSummary,
  plan: BudgetPlan = PLAN,
  insights: InsightsResponse | null = null,
): PlanVersionDetail {
  return {
    ...summary,
    hasInsights: insights !== null,
    planId: PLAN_ID,
    input: SAMPLE_INPUT,
    plan,
    insights,
  };
}
