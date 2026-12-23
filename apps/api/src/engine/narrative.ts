import {
  EXPENSE_CATEGORY_LABELS,
  INDUSTRY_LABELS,
  PRIMARY_GOAL_LABELS,
  type Allocation,
  type AllocationLine,
  type BenchmarkStatus,
  type BudgetInput,
  type Currency,
  type EmergencyFund,
  type ExpenseCategory,
  type FinancialSnapshot,
  type PlanAssumptions,
  type Recommendation,
  type Recommendations,
  type ReviewItem,
} from '@budget-plan/shared';
import { money, months, pct, round1, sum } from '../common/format.js';
import { CATEGORY_RULES, type CategoryFigures, type Model } from './model.js';

/** Turns the numeric model into the lines, sentences and lists of the plan. */

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function buildAssumptions(input: BudgetInput, model: Model): PlanAssumptions {
  const growthPct = input.financials.expectedGrowthPct;
  return {
    growthPct,
    inflationPct: input.market.inflationPct,
    projectedRevenue: model.projectedRevenue,
    targetMarginPct: model.targetMarginPct,
    notes: [
      `Revenue ${growthPct < 0 ? 'falls' : 'grows'} ${pct(Math.abs(growthPct))} over the next 12 months, as you entered.`,
      'Direct costs move in step with revenue.',
      `Other costs rise with ${pct(input.market.inflationPct)} inflation; payroll, operations and technology also grow with part of any revenue growth. Debt payments stay flat.`,
      'Reference ranges are rules of thumb for the industry, not audited benchmarks.',
      "Running costs are all costs except direct costs, which fall away with the sales they belong to. Reserves are measured in months of next year's running costs.",
      'Cash reserves are treated as the emergency fund. Taxes are not modelled.',
    ],
  };
}

export function buildAllocation(input: BudgetInput, model: Model): Allocation {
  const lines = model.categories.map((figures) => toLine(input, model, figures));
  const current = sum(lines.map((line) => line.current));
  const proposed = sum(lines.map((line) => line.proposed));
  return {
    projectedRevenue: model.projectedRevenue,
    lines,
    totals: { current, proposed, change: proposed - current },
    uses: {
      operatingCosts: model.coreCosts,
      growthInvestment: model.growthInvestment,
      emergencyFund: model.emergencyContribution,
      debtPaydown: model.debtPaydown,
      retainedProfit: model.retainedProfit,
      shortfall: model.shortfall,
    },
  };
}

function toLine(input: BudgetInput, model: Model, figures: CategoryFigures): AllocationLine {
  const { category, band, current, proposed, cutback, investment } = figures;
  const currentSharePct = (current / model.revenue) * 100;
  const status: BenchmarkStatus =
    currentSharePct > band[1] ? 'above' : currentSharePct < band[0] ? 'below' : 'within';
  return {
    category,
    label: EXPENSE_CATEGORY_LABELS[category],
    current,
    proposed,
    change: proposed - current,
    changePct: current > 0 ? round1(((proposed - current) / current) * 100) : null,
    shareOfRevenuePct: round1((proposed / model.projectedRevenue) * 100),
    benchmark: { lowPct: band[0], highPct: band[1] },
    status,
    cutback,
    investment,
    note: lineNote(input, model, figures, status),
  };
}

function lineNote(
  input: BudgetInput,
  model: Model,
  figures: CategoryFigures,
  status: BenchmarkStatus,
): string {
  const { category, band, baseline, cutback, investment, aboveBand } = figures;
  const currency = input.business.currency;
  const range = `${band[0]}–${band[1]}%`;

  if (cutback > 0) {
    const cutPct = pct((cutback / baseline) * 100);
    return aboveBand
      ? `Heading for ${pct((baseline / model.projectedRevenue) * 100)} of revenue, above the ${range} reference range; trimmed by ${cutPct}.`
      : `Trimmed by ${cutPct} to help close the budget gap.`;
  }
  if (investment > 0) {
    return `Includes ${money(investment, currency)} of growth investment toward the goal to ${lower(PRIMARY_GOAL_LABELS[input.goals.primaryGoal])}.`;
  }
  if (figures.current === 0) return 'No spend planned.';
  if (category === 'debt_service') return 'Contractual payments, held flat.';
  if (category === 'cogs') {
    return `Moves with revenue (${pct(input.financials.expectedGrowthPct)}).`;
  }
  if (status === 'above') {
    return `Above the ${range} reference range; held flat in real terms rather than cut.`;
  }
  const followsVolume = CATEGORY_RULES[category].elasticity > 0 && model.growth > 0;
  return `Adjusted for ${pct(input.market.inflationPct)} inflation${followsVolume ? ' and higher volume' : ''}.`;
}

export function buildEmergencyFund(model: Model): EmergencyFund {
  const monthlyContribution = Math.round(model.emergencyContribution / 12);
  return {
    targetMonths: model.emergencyTargetMonths,
    targetAmount: model.emergencyTarget,
    currentAmount: model.cashReserves,
    gap: model.emergencyGap,
    fundedPct:
      model.emergencyTarget > 0
        ? Math.min(100, round1((model.cashReserves / model.emergencyTarget) * 100))
        : 100,
    annualContribution: model.emergencyContribution,
    monthlyContribution,
    monthsToTarget:
      model.emergencyGap > 0 && model.emergencyContribution > 0
        ? Math.ceil(model.emergencyGap / (model.emergencyContribution / 12))
        : null,
    rationale: model.emergencyTargetReasons,
  };
}

const INVESTMENT_ADVICE: Partial<Record<ExpenseCategory, string>> = {
  marketing:
    'Put it into the channels that already bring in customers at a known cost, and track cost per new customer every month.',
  payroll:
    'Budget for hires that add sales or delivery capacity, and stage each hire behind a revenue milestone.',
  technology: 'Automate manual work and improve reporting, so margins hold as volume grows.',
  rnd: 'Fund the products or services the growth plan depends on in stages, with a go or no-go check at each one.',
  operations:
    'Add delivery and support capacity ahead of demand, so growth does not cost service quality.',
};

export function buildRecommendations(
  input: BudgetInput,
  model: Model,
  snapshot: FinancialSnapshot,
  emergencyFund: EmergencyFund,
): Recommendations {
  const currency = input.business.currency;

  // --- Investments ---
  const invested = model.categories
    .filter((line) => line.investment > 0)
    .sort((a, b) => b.investment - a.investment);
  const investments: Recommendation[] = invested.map((line, i) => ({
    id: `invest_${line.category}`,
    title: `Invest ${money(line.investment, currency)} more in ${lower(EXPENSE_CATEGORY_LABELS[line.category])}`,
    detail: `${INVESTMENT_ADVICE[line.category] ?? 'Tie the spend to a measurable result.'} That brings the budget to ${money(line.proposed, currency)}, ${pct((line.proposed / model.projectedRevenue) * 100)} of projected revenue.`,
    amount: line.investment,
    priority: i === 0 ? 'high' : 'medium',
  }));
  if (model.shortfall > 0) {
    investments.push({
      id: 'invest_hold',
      title: 'Hold new investment until the budget breaks even',
      detail: `Planned costs exceed projected revenue by ${money(model.shortfall, currency)}, so there is no surplus to invest yet. Revisit once monthly results are positive.`,
      amount: null,
      priority: 'high',
    });
  }

  // --- Savings ---
  const savings: Recommendation[] = [];
  if (emergencyFund.annualContribution > 0) {
    savings.push({
      id: 'save_emergency_fund',
      title: `Move ${money(emergencyFund.monthlyContribution, currency)} a month into the emergency fund`,
      detail: `Reserves cover ${months(snapshot.cashCoverMonths)} of running costs against a target of ${months(emergencyFund.targetMonths)} (${money(emergencyFund.targetAmount, currency)}).${
        emergencyFund.monthsToTarget === null
          ? ''
          : ` At this pace the fund is full in about ${months(emergencyFund.monthsToTarget)}.`
      }`,
      amount: emergencyFund.annualContribution,
      priority: emergencyFund.fundedPct < 50 ? 'high' : 'medium',
    });
  } else if (emergencyFund.gap > 0) {
    savings.push({
      id: 'save_emergency_fund',
      title: 'Rebuild the emergency fund as soon as there is a surplus',
      detail: `The fund is ${money(emergencyFund.gap, currency)} short of its ${months(emergencyFund.targetMonths)} target, and this budget has no surplus to add to it.`,
      amount: null,
      priority: 'high',
    });
  } else {
    savings.push({
      id: 'save_emergency_fund',
      title: `Keep the emergency fund at ${money(emergencyFund.targetAmount, currency)}`,
      detail: `Reserves of ${money(emergencyFund.currentAmount, currency)} already cover the ${months(emergencyFund.targetMonths)} target. Keep that amount somewhere you can reach within days.`,
      amount: null,
      priority: 'low',
    });
  }
  if (model.debtPaydown > 0) {
    savings.push({
      id: 'save_debt_paydown',
      title: `Pay ${money(model.debtPaydown, currency)} extra toward debt`,
      detail: `Outstanding debt is ${money(model.debtBalance, currency)}. Paying the most expensive loan down first cuts interest and frees up monthly payments sooner.`,
      amount: model.debtPaydown,
      priority: snapshot.debtServicePctOfRevenue > 8 ? 'high' : 'medium',
    });
  }
  if (model.retainedProfit > 0) {
    savings.push({
      id: 'save_retained_profit',
      title: `Keep ${money(model.retainedProfit, currency)} uncommitted`,
      detail: `That is ${pct((model.retainedProfit / model.projectedRevenue) * 100)} of projected revenue held back for taxes, surprises and opportunities.`,
      amount: model.retainedProfit,
      priority: 'medium',
    });
  }

  // --- Cutbacks ---
  const cutbacks: Recommendation[] = model.categories
    .filter((line) => line.cutback > 0)
    .sort((a, b) => b.cutback - a.cutback)
    .map((line) => ({
      id: `cut_${line.category}`,
      title: `Reduce ${lower(EXPENSE_CATEGORY_LABELS[line.category])} by ${money(line.cutback, currency)}`,
      detail: line.aboveBand
        ? `Without a change it would take ${pct((line.baseline / model.projectedRevenue) * 100)} of revenue; the reference range is ${line.band[0]}–${line.band[1]}%. A ${pct((line.cutback / line.baseline) * 100)} cut moves it toward the range without disrupting operations.`
        : `A ${pct((line.cutback / line.baseline) * 100)} cut, shared across all flexible budgets to close the gap between costs and revenue.`,
      amount: line.cutback,
      priority:
        model.pressure === 'high' || line.cutback >= model.projectedRevenue * 0.02
          ? 'high'
          : 'medium',
    }));

  return { investments, savings, cutbacks };
}

export function buildHighlights(
  input: BudgetInput,
  model: Model,
  snapshot: FinancialSnapshot,
): string[] {
  const { name, currency, industry } = input.business;
  const highlights: string[] = [];

  highlights.push(
    snapshot.netProfit >= 0
      ? `${name} earns ${money(model.revenue, currency)} a year and keeps ${pct(snapshot.marginPct)} as profit (${money(snapshot.netProfit, currency)}); a typical target in ${lower(INDUSTRY_LABELS[industry])} is ${pct(model.targetMarginPct)}.`
      : `${name} earns ${money(model.revenue, currency)} a year and spends ${money(model.expenses, currency)}, a loss of ${money(-snapshot.netProfit, currency)}.`,
  );

  const growthPct = input.financials.expectedGrowthPct;
  highlights.push(
    `Next year's revenue is projected at ${money(model.projectedRevenue, currency)} (${growthPct >= 0 ? '+' : ''}${pct(growthPct)}), with ${money(model.coreCosts + model.growthInvestment, currency)} of planned spending.`,
  );

  const cut = model.categories.filter((line) => line.cutback > 0);
  const totalCut = sum(cut.map((line) => line.cutback));
  const heldAbove = model.categories.filter(
    (line) => line.cutback === 0 && line.current > (line.band[1] / 100) * model.revenue,
  );
  if (cut.length > 0) {
    highlights.push(
      `Cutbacks in ${cut.length} ${cut.length === 1 ? 'category' : 'categories'} free up ${money(totalCut, currency)}.`,
    );
  } else if (heldAbove.length > 0) {
    const names = heldAbove.map((line) => lower(EXPENSE_CATEGORY_LABELS[line.category]));
    highlights.push(
      `No cutbacks are proposed. Spending on ${names.join(' and ')} is above its reference range and is held flat rather than cut.`,
    );
  } else {
    highlights.push(
      'No cutbacks are needed: every category is within or below its reference range.',
    );
  }

  if (model.shortfall > 0) {
    highlights.push(
      `Even after cutbacks the budget is ${money(model.shortfall, currency)} short of breaking even, so new investment is on hold.`,
    );
  } else {
    const uses = [
      model.growthInvestment > 0 && `${money(model.growthInvestment, currency)} to growth`,
      model.emergencyContribution > 0 &&
        `${money(model.emergencyContribution, currency)} to the emergency fund`,
      model.debtPaydown > 0 && `${money(model.debtPaydown, currency)} to extra debt payments`,
    ].filter((use): use is string => Boolean(use));
    highlights.push(
      `The ${money(model.surplus, currency)} surplus is split: ${[...uses, `${money(model.retainedProfit, currency)} kept as retained profit`].join(', ')}.`,
    );
  }

  highlights.push(
    `Cash reserves cover ${months(snapshot.cashCoverMonths)} of running costs; the emergency fund target is ${months(model.emergencyTargetMonths)}.`,
  );
  return highlights;
}

export function buildReviewSchedule(
  model: Model,
  emergencyFund: EmergencyFund,
  currency: Currency,
): ReviewItem[] {
  const largest = model.categories.reduce((a, b) => (b.proposed > a.proposed ? b : a));
  const monthly = [
    `Compare actual spend with budget in every category and look into any line more than 10% over. The largest is ${lower(EXPENSE_CATEGORY_LABELS[largest.category])} at ${money(largest.proposed / 12, currency)} a month.`,
    `Check revenue against the plan of ${money(model.projectedRevenue / 12, currency)} a month.`,
    `Check cash against the emergency fund target of ${money(emergencyFund.targetAmount, currency)} (${months(emergencyFund.targetMonths)} of running costs).`,
  ];
  if (emergencyFund.monthlyContribution > 0) {
    monthly.push(
      `Confirm the ${money(emergencyFund.monthlyContribution, currency)} transfer to the emergency fund was made.`,
    );
  }

  return [
    { cadence: 'monthly', title: 'Budget against actuals', checks: monthly },
    {
      cadence: 'quarterly',
      title: 'Reforecast and rebalance',
      checks: [
        'Update the 12-month revenue forecast with actual results.',
        model.growthInvestment > 0
          ? 'If revenue is at or above plan, release the next quarter of growth investment; if it is 10% or more below, apply contingency tier 1.'
          : 'If revenue is 10% or more below plan, apply contingency tier 1.',
        'Go through the risk list and scenarios again with current figures.',
        'Review supplier, software and insurance contracts that renew in the next quarter.',
      ],
    },
    {
      cadence: 'annually',
      title: 'Rebuild the plan',
      checks: [
        "Run this plan again with the year's actual figures.",
        'Reset the emergency fund target, since it follows your costs.',
        'Revisit the primary goal and risk tolerance.',
      ],
    },
  ];
}
