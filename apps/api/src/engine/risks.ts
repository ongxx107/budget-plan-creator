import {
  EXPENSE_CATEGORY_LABELS,
  type BudgetInput,
  type ContingencyTier,
  type Currency,
  type FinancialSnapshot,
  type Risk,
  type Scenario,
  type Severity,
} from '@budget-plan/shared';
import { money, months, pct, round1, sum } from '../common/format.js';
import { DISCRETIONARY, type Model } from './model.js';

const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

/** Risks the figures point to, most severe first. An empty list means none of the rules fired. */
export function buildRisks(input: BudgetInput, model: Model, snapshot: FinancialSnapshot): Risk[] {
  const currency = input.business.currency;
  const risks: Risk[] = [];
  const growthPct = input.financials.expectedGrowthPct;

  if (snapshot.cashCoverMonths < 1) {
    risks.push({
      id: 'low_liquidity',
      title: 'Very low cash reserves',
      severity: 'high',
      description: `Reserves of ${money(model.cashReserves, currency)} cover ${months(snapshot.cashCoverMonths)} of running costs. One late customer payment or a slow month could force emergency borrowing.`,
      mitigation:
        'Fund the emergency reserve before anything else, shorten customer payment terms and arrange a credit line before it is needed.',
    });
  } else if (snapshot.cashCoverMonths < model.emergencyTargetMonths / 2) {
    risks.push({
      id: 'low_liquidity',
      title: 'Thin cash reserves',
      severity: 'medium',
      description: `Reserves cover ${months(snapshot.cashCoverMonths)} of running costs, less than half the ${months(model.emergencyTargetMonths)} target.`,
      mitigation:
        'Keep the monthly transfer to the emergency fund fixed and treat it like a bill, not an optional extra.',
    });
  }

  if (model.shortfall > 0) {
    risks.push({
      id: 'no_break_even',
      title: 'The budget does not break even',
      severity: 'high',
      description: `Even after cutbacks, planned costs exceed projected revenue by ${money(model.shortfall, currency)}.`,
      mitigation:
        'Treat the cutbacks as a minimum, review pricing, and take on no new commitments until monthly results are positive.',
    });
  } else if (snapshot.netProfit < 0) {
    risks.push({
      id: 'loss_making',
      title: 'Loss-making today',
      severity: 'high',
      description: `The business lost ${money(-snapshot.netProfit, currency)} over the last year (${pct(snapshot.marginPct)} margin). The plan returns it to profit only if the cutbacks and revenue target both hold.`,
      mitigation:
        'Make the cutbacks in the first quarter and check results monthly against the plan.',
    });
  } else if (snapshot.marginPct < model.targetMarginPct / 2) {
    risks.push({
      id: 'thin_margin',
      title: 'Thin profit margin',
      severity: 'medium',
      description: `A net margin of ${pct(snapshot.marginPct)} leaves little room for a bad month; a typical target is ${pct(model.targetMarginPct)}.`,
      mitigation:
        'Review pricing and the highest-cost categories before adding any new fixed costs.',
    });
  }

  if (snapshot.debtServicePctOfRevenue > 8) {
    risks.push({
      id: 'debt_service',
      title: 'Heavy debt payments',
      severity: snapshot.debtServicePctOfRevenue > 15 ? 'high' : 'medium',
      description: `Debt payments take ${pct(snapshot.debtServicePctOfRevenue)} of revenue, which cannot be cut if revenue falls.`,
      mitigation:
        'Ask lenders about refinancing or longer terms, and direct surplus to the most expensive debt first.',
    });
  }

  if (input.financials.revenueStability !== 'stable') {
    const volatile = input.financials.revenueStability === 'volatile';
    risks.push({
      id: 'revenue_swings',
      title: volatile ? 'Volatile revenue' : 'Seasonal revenue',
      severity: volatile ? 'medium' : 'low',
      description: `Revenue is ${input.financials.revenueStability}, so monthly cash flow will swing around the annual figures in this plan.`,
      mitigation:
        'Budget month by month rather than by annual averages, and build reserves in the strong months.',
    });
  }

  if (input.market.outlook === 'contracting' || input.market.outlook === 'uncertain') {
    const contracting = input.market.outlook === 'contracting';
    risks.push({
      id: 'market',
      title: contracting ? 'Contracting market' : 'Uncertain market',
      severity: contracting ? 'high' : 'medium',
      description: `The plan assumes ${pct(growthPct)} revenue growth in ${contracting ? 'a contracting' : 'an uncertain'} market.`,
      mitigation:
        'Release spending in stages as revenue arrives, and keep the contingency tiers ready to apply.',
    });
  }

  if (growthPct >= 25) {
    risks.push({
      id: 'growth_assumption',
      title: 'Ambitious growth assumption',
      severity: growthPct >= 50 ? 'high' : 'medium',
      description: `Costs are budgeted for ${pct(growthPct)} revenue growth. If growth arrives late, most costs will not shrink on their own.`,
      mitigation: 'Tie hiring and growth spending to revenue milestones instead of the calendar.',
    });
  }

  const largest = model.categories.reduce((a, b) => (b.current > a.current ? b : a));
  const largestShare = (largest.current / model.expenses) * 100;
  if (largestShare >= 50) {
    risks.push({
      id: 'cost_concentration',
      title: 'Costs concentrated in one category',
      severity: 'medium',
      description: `${EXPENSE_CATEGORY_LABELS[largest.category]} makes up ${pct(largestShare)} of all costs, so a price or wage change there moves the whole budget.`,
      mitigation:
        largest.category === 'cogs'
          ? 'Negotiate longer supplier contracts and qualify a second source for the main inputs.'
          : largest.category === 'payroll'
            ? 'Plan hiring against revenue milestones and cross-train staff to keep capacity flexible.'
            : 'Renegotiate the largest contracts in this category and look for alternatives before renewal.',
    });
  }

  if (input.market.inflationPct >= 5) {
    risks.push({
      id: 'inflation',
      title: 'High cost inflation',
      severity: 'medium',
      description: `Costs are assumed to rise ${pct(input.market.inflationPct)} this year, faster than prices usually follow.`,
      mitigation:
        'Review prices at least twice a year and lock in supplier and lease terms where you can.',
    });
  }

  // sort() is stable, so risks of equal severity keep the order above.
  return risks.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

const SCENARIOS: { id: Scenario['id']; label: string; revenueChangePct: number }[] = [
  { id: 'upside', label: 'Upside', revenueChangePct: 10 },
  { id: 'plan', label: 'Plan', revenueChangePct: 0 },
  { id: 'downside', label: 'Downside', revenueChangePct: -15 },
  { id: 'severe', label: 'Severe downturn', revenueChangePct: -30 },
];

/**
 * What the budgeted costs earn or lose if revenue lands above or below plan. Direct costs
 * move with revenue; every other budget is held as planned, which is the point of the test.
 */
export function buildScenarios(model: Model): Scenario[] {
  const directCosts = model.categories.find((line) => line.category === 'cogs')!.proposed;
  const otherCosts = sum(model.categories.map((line) => line.proposed)) - directCosts;

  return SCENARIOS.map(({ id, label, revenueChangePct }) => {
    const factor = 1 + revenueChangePct / 100;
    const revenue = Math.round(model.projectedRevenue * factor);
    const costs = Math.round(directCosts * factor) + otherCosts;
    const netResult = revenue - costs;
    return {
      id,
      label,
      revenueChangePct,
      revenue,
      costs,
      netResult,
      marginPct: round1((netResult / revenue) * 100),
      runwayMonths: netResult < 0 ? round1(model.cashReserves / (-netResult / 12)) : null,
    };
  });
}

/** Pre-agreed steps for when revenue falls short, mildest first. */
export function buildContingency(model: Model, currency: Currency): ContingencyTier[] {
  const monthlyPlanRevenue = model.projectedRevenue / 12;
  const discretionaryTrim = Math.round(
    sum(
      model.categories
        .filter((line) => DISCRETIONARY.includes(line.category))
        .map((line) => line.proposed - line.investment),
    ) * 0.1,
  );
  const pausedTransfers = model.emergencyContribution + model.debtPaydown;
  const halfTargetMonths = Math.max(1, Math.round(model.emergencyTargetMonths / 2));

  const tierOneActions =
    model.growthInvestment > 0
      ? [
          `Pause growth investment that is not yet committed (up to ${money(model.growthInvestment, currency)}).`,
          'Freeze new hires and non-essential purchases.',
        ]
      : [
          'Freeze new hires and non-essential purchases.',
          'Review every renewal before it is paid.',
        ];

  const tierTwoActions = [
    `Trim marketing, technology, operations and other discretionary budgets by 10% (${money(discretionaryTrim, currency)}).`,
  ];
  if (pausedTransfers > 0) {
    tierTwoActions.push(
      `Pause emergency fund transfers and extra debt payments (${money(pausedTransfers, currency)}).`,
    );
  }

  return [
    {
      tier: 1,
      trigger: `Revenue is 10% or more below plan for two months in a row (under ${money(monthlyPlanRevenue * 0.9, currency)} a month).`,
      actions: tierOneActions,
      amount: model.growthInvestment,
    },
    {
      tier: 2,
      trigger: `Revenue is 20% or more below plan for a quarter${cashTrigger(model, halfTargetMonths, currency)}`,
      actions: tierTwoActions,
      amount: discretionaryTrim + pausedTransfers,
    },
    {
      tier: 3,
      trigger: `Revenue is 30% or more below plan${cashTrigger(model, 1, currency)}`,
      actions: [
        `Draw on the emergency fund: ${money(model.cashReserves, currency)} covers ${months(model.cashCoverMonths)} of running costs.`,
        'Renegotiate rent, supplier and loan terms.',
        'Reduce hours before reducing headcount.',
      ],
      amount: model.cashReserves,
    },
  ];
}

/**
 * The cash half of a tier's trigger, which ends the sentence the revenue half began. Cash can
 * only fall below a level it stands at or above today. A business that starts under the level
 * would otherwise meet the trigger on day one, so its tier reacts to revenue alone and says so.
 */
function cashTrigger(model: Model, coverMonths: number, currency: Currency): string {
  const level = Math.round((model.runningCosts / 12) * coverMonths);
  if (level === 0) return '.';
  const cover = `${months(coverMonths)} of running costs (${money(level, currency)})`;
  return model.cashReserves >= level
    ? `, or cash falls below ${cover}.`
    : `. Cash is already below ${cover}, so only a fall in revenue triggers this tier.`;
}
