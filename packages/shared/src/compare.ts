import { EXPENSE_CATEGORY_LABELS, type ExpenseCategory } from './input.js';
import type { BudgetPlan } from './plan.js';
import { round1 } from './format.js';

export type ComparisonUnit = 'money' | 'score' | 'months';

export interface ComparisonRow {
  id: string;
  label: string;
  unit: ComparisonUnit;
  previous: number;
  current: number;
  change: number;
}

export interface CategoryComparison {
  category: ExpenseCategory;
  label: string;
  /** Next year's budget in the earlier version. */
  previous: number;
  /** Next year's budget in the later version. */
  current: number;
  change: number;
}

export interface PlanComparison {
  /**
   * False when the two versions are in different currencies. Their amounts cannot be
   * subtracted then, so only the rows without a currency are compared.
   */
  sameCurrency: boolean;
  headline: ComparisonRow[];
  categories: CategoryComparison[];
}

/** What moved between two versions of a plan: the headline figures and each budget. */
export function comparePlans(previous: BudgetPlan, current: BudgetPlan): PlanComparison {
  const sameCurrency = previous.business.currency === current.business.currency;

  const row = (
    id: string,
    label: string,
    unit: ComparisonUnit,
    read: (plan: BudgetPlan) => number,
  ): ComparisonRow => {
    const before = read(previous);
    const after = read(current);
    return { id, label, unit, previous: before, current: after, change: round1(after - before) };
  };

  const headline = [
    row('projected_revenue', 'Projected revenue', 'money', (p) => p.allocation.projectedRevenue),
    row('planned_spending', 'Planned spending', 'money', (p) => p.allocation.totals.proposed),
    row(
      'planned_result',
      'Planned result',
      'money',
      (p) => p.allocation.projectedRevenue - p.allocation.totals.proposed,
    ),
    row(
      'growth_investment',
      'Growth investment',
      'money',
      (p) => p.allocation.uses.growthInvestment,
    ),
    row('cutbacks', 'Cutbacks', 'money', (p) =>
      p.allocation.lines.reduce((total, line) => total + line.cutback, 0),
    ),
    row('emergency_target', 'Emergency fund target', 'money', (p) => p.emergencyFund.targetAmount),
    row(
      'emergency_contribution',
      'Emergency fund contribution',
      'money',
      (p) => p.emergencyFund.annualContribution,
    ),
    row('cash_cover', 'Cash cover', 'months', (p) => p.snapshot.cashCoverMonths),
    row('health', 'Financial health score', 'score', (p) => p.health.score),
  ];

  if (!sameCurrency) {
    return {
      sameCurrency,
      headline: headline.filter((each) => each.unit !== 'money'),
      categories: [],
    };
  }

  const before = new Map(previous.allocation.lines.map((line) => [line.category, line.proposed]));
  const categories = current.allocation.lines.map((line) => {
    const earlier = before.get(line.category) ?? 0;
    return {
      category: line.category,
      label: EXPENSE_CATEGORY_LABELS[line.category],
      previous: earlier,
      current: line.proposed,
      change: line.proposed - earlier,
    };
  });

  return { sameCurrency, headline, categories };
}
