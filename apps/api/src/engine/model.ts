import {
  annualRevenue,
  EXPENSE_CATEGORIES,
  projectedAnnualRevenue,
  type BudgetInput,
  type ExpenseCategory,
  type PrimaryGoal,
} from '@budget-plan/shared';
import { clamp, sum } from '../common/format.js';
import { benchmarkFor, TARGET_MARGIN_PCT, type Band } from './benchmarks.js';

/**
 * The numeric core of the engine: annualizes the input, projects next year's costs, decides
 * cutbacks and splits any surplus. Everything here is whole currency units, so the parts of
 * the plan always add up exactly. The text of the plan is built from this in other files.
 */

/** How hard the budget has to look for savings. */
export type Pressure = 'none' | 'moderate' | 'high';

interface CategoryRule {
  /** Whether the cost rises with general inflation. */
  inflation: boolean;
  /** Share of revenue growth the cost follows: 1 scales fully with revenue, 0 not at all. */
  elasticity: number;
  /** Largest cut the engine proposes in a normal year, as a fraction of the budget. */
  maxCut: number;
  /** Largest cut when margins are under pressure. */
  maxCutUnderPressure: number;
}

export const CATEGORY_RULES: Record<ExpenseCategory, CategoryRule> = {
  payroll: { inflation: true, elasticity: 0.4, maxCut: 0, maxCutUnderPressure: 0.05 },
  cogs: { inflation: false, elasticity: 1, maxCut: 0.03, maxCutUnderPressure: 0.06 },
  rent: { inflation: true, elasticity: 0, maxCut: 0.02, maxCutUnderPressure: 0.06 },
  marketing: { inflation: true, elasticity: 0, maxCut: 0.1, maxCutUnderPressure: 0.2 },
  technology: { inflation: true, elasticity: 0.2, maxCut: 0.1, maxCutUnderPressure: 0.2 },
  operations: { inflation: true, elasticity: 0.3, maxCut: 0.08, maxCutUnderPressure: 0.15 },
  professional_fees: { inflation: true, elasticity: 0, maxCut: 0.1, maxCutUnderPressure: 0.2 },
  insurance: { inflation: true, elasticity: 0.1, maxCut: 0.03, maxCutUnderPressure: 0.06 },
  // Contractual: the plan can pay debt down faster but cannot cut the payments.
  debt_service: { inflation: false, elasticity: 0, maxCut: 0, maxCutUnderPressure: 0 },
  rnd: { inflation: true, elasticity: 0, maxCut: 0.08, maxCutUnderPressure: 0.2 },
  other: { inflation: true, elasticity: 0.2, maxCut: 0.15, maxCutUnderPressure: 0.3 },
};

/** Budgets that can be trimmed quickly in a downturn. */
export const DISCRETIONARY: readonly ExpenseCategory[] = [
  'marketing',
  'technology',
  'operations',
  'professional_fees',
  'rnd',
  'other',
];

/** Where growth investment goes, by goal. Weights of categories that are being cut are dropped. */
const GROWTH_WEIGHTS: Record<PrimaryGoal, Partial<Record<ExpenseCategory, number>>> = {
  grow_revenue: { marketing: 0.5, payroll: 0.2, technology: 0.15, rnd: 0.15 },
  expand_market: { marketing: 0.4, payroll: 0.25, rnd: 0.2, operations: 0.15 },
  improve_profitability: { technology: 0.5, marketing: 0.3, operations: 0.2 },
  build_reserves: { technology: 0.4, marketing: 0.4, operations: 0.2 },
  reduce_debt: { technology: 0.4, marketing: 0.4, operations: 0.2 },
  stabilize: { technology: 0.4, operations: 0.35, marketing: 0.25 },
};

export interface CategoryFigures {
  category: ExpenseCategory;
  band: Band;
  /** This year's spend. */
  current: number;
  /** Next year's cost if nothing is decided: inflation and volume only. */
  baseline: number;
  cutback: number;
  investment: number;
  /** baseline - cutback + investment */
  proposed: number;
  /** Whether the cutback comes from sitting above the reference range (as opposed to closing a deficit). */
  aboveBand: boolean;
}

export interface Model {
  /** Annualized input. */
  revenue: number;
  expenses: number;
  cashReserves: number;
  debtBalance: number;
  growth: number;
  inflation: number;
  targetMarginPct: number;

  projectedRevenue: number;
  pressure: Pressure;
  categories: CategoryFigures[];
  /** Next year's costs after cutbacks, before growth investment. */
  coreCosts: number;
  /**
   * Next year's costs that keep running when sales stop: everything except direct costs.
   * Reserves and cash cover are measured against these.
   */
  runningCosts: number;
  /**
   * Months of running costs the reserves cover today. With no running costs there is nothing
   * to cover, and the business counts as holding its full target.
   */
  cashCoverMonths: number;
  /** projectedRevenue - coreCosts. Negative when the plan cannot break even. */
  surplus: number;

  emergencyTargetMonths: number;
  emergencyTargetReasons: string[];
  emergencyTarget: number;
  emergencyGap: number;

  /** How the surplus is used. All zero when there is none. */
  growthInvestment: number;
  emergencyContribution: number;
  debtPaydown: number;
  retainedProfit: number;
  shortfall: number;
}

export function buildModel(input: BudgetInput): Model {
  const { financials, business, goals, market } = input;
  const perYear = financials.period === 'monthly' ? 12 : 1;

  const revenue = annualRevenue(financials);
  const growth = financials.expectedGrowthPct / 100;
  const inflation = market.inflationPct / 100;
  const projectedRevenue = projectedAnnualRevenue(financials);
  const targetMarginPct = TARGET_MARGIN_PCT[business.industry];

  // 1. Baseline: what each category costs next year if no decision is taken.
  const lines = EXPENSE_CATEGORIES.map((category) => {
    const current = Math.round(financials.expenses[category] * perYear);
    return {
      category,
      band: benchmarkFor(business.industry, category),
      current,
      baseline: Math.round(projectBaseline(category, current, growth, inflation)),
      cut: 0,
      aboveBand: false,
      overCeiling: false,
    };
  });
  const expenses = sum(lines.map((line) => line.current));

  // 2. Cutbacks: first where spend is above its reference range, then, only if the budget
  //    still loses money, across everything that can give.
  const baselineSurplus = projectedRevenue - sum(lines.map((line) => line.baseline));
  const baselineMarginPct = (baselineSurplus / projectedRevenue) * 100;
  const pressure: Pressure =
    baselineSurplus < 0
      ? 'high'
      : baselineMarginPct < targetMarginPct / 2 ||
          goals.primaryGoal === 'improve_profitability' ||
          business.stage === 'turnaround'
        ? 'moderate'
        : 'none';

  for (const line of lines) {
    const rule = CATEGORY_RULES[line.category];
    const ceiling = (line.band[1] / 100) * projectedRevenue;
    line.overCeiling = line.baseline > ceiling;
    const maxCut = line.baseline * (pressure === 'none' ? rule.maxCut : rule.maxCutUnderPressure);
    line.cut = Math.max(0, Math.min(line.baseline - ceiling, maxCut));
    line.aboveBand = line.cut > 0;
  }

  if (pressure === 'high') {
    const deficit = -(baselineSurplus + sum(lines.map((line) => line.cut)));
    if (deficit > 0) {
      const room = lines.map((line) =>
        Math.max(0, line.baseline * CATEGORY_RULES[line.category].maxCutUnderPressure - line.cut),
      );
      const totalRoom = sum(room);
      const scale = totalRoom > 0 ? Math.min(1, deficit / totalRoom) : 0;
      lines.forEach((line, i) => {
        line.cut += room[i] * scale;
      });
    }
  }

  for (const line of lines) {
    // Under high pressure cuts round up, so a deficit that the cuts can close is fully closed.
    const rounded = pressure === 'high' ? Math.ceil(line.cut - 1e-9) : Math.round(line.cut);
    // Math.max also turns the -0 that Math.ceil gives for an uncut line into 0.
    line.cut = Math.max(0, Math.min(line.baseline, rounded));
  }

  const coreCosts = sum(lines.map((line) => line.baseline - line.cut));
  const surplus = projectedRevenue - coreCosts;

  // 3. Emergency fund target, in months of running costs. Direct costs are left out because
  //    they fall away with the sales they belong to.
  const runningCosts = runningCostsOf(
    lines.map((line) => [line.category, line.baseline - line.cut]),
  );
  const emergency = emergencyTargetMonths(input);
  const emergencyTarget = Math.round((runningCosts / 12) * emergency.months);
  const cashReserves = Math.round(financials.cashReserves);
  const debtBalance = Math.round(financials.debtBalance);
  const emergencyGap = Math.max(0, emergencyTarget - cashReserves);
  // Whole-unit rounding and cutbacks can leave a very small business with no running costs.
  const cashCoverMonths = runningCosts > 0 ? cashReserves / (runningCosts / 12) : emergency.months;

  // 4. Split the surplus between reserves, debt, growth and retained profit.
  let emergencyContribution = 0;
  let debtPaydown = 0;
  let growthInvestment = 0;
  const investments = new Map<ExpenseCategory, number>();

  if (surplus > 0) {
    const shares = surplusShares(input, { debtBalance, cashCoverMonths });
    emergencyContribution = Math.min(emergencyGap, Math.floor(surplus * shares.reserve));
    debtPaydown = Math.min(debtBalance, Math.floor(surplus * shares.debt));

    // Growth money never goes to a budget that is being cut or is above its reference range,
    // and never lifts a budget past the top of that range. What cannot be placed stays retained.
    const headroom = new Map<ExpenseCategory, number>();
    for (const line of lines) {
      const aboveToday = line.current > (line.band[1] / 100) * revenue;
      if (line.cut > 0 || line.overCeiling || aboveToday) continue;
      const ceiling = Math.floor((line.band[1] / 100) * projectedRevenue);
      headroom.set(line.category, Math.max(0, ceiling - line.baseline));
    }
    allocateWithin(Math.floor(surplus * shares.growth), growthWeights(input), headroom).forEach(
      (amount, category) => {
        if (amount > 0) investments.set(category, amount);
      },
    );
    growthInvestment = sum([...investments.values()]);
  }

  const categories: CategoryFigures[] = lines.map((line) => {
    const investment = investments.get(line.category) ?? 0;
    return {
      category: line.category,
      band: line.band,
      current: line.current,
      baseline: line.baseline,
      cutback: line.cut,
      investment,
      proposed: line.baseline - line.cut + investment,
      aboveBand: line.aboveBand,
    };
  });

  return {
    revenue,
    expenses,
    cashReserves,
    debtBalance,
    growth,
    inflation,
    targetMarginPct,
    projectedRevenue,
    pressure,
    categories,
    coreCosts,
    runningCosts,
    cashCoverMonths,
    surplus,
    emergencyTargetMonths: emergency.months,
    emergencyTargetReasons: emergency.reasons,
    emergencyTarget,
    emergencyGap,
    growthInvestment,
    emergencyContribution,
    debtPaydown,
    retainedProfit: Math.max(0, surplus - growthInvestment - emergencyContribution - debtPaydown),
    shortfall: Math.max(0, -surplus),
  };
}

/** All costs except direct costs; all costs for a business that has nothing else. */
function runningCostsOf(costs: [ExpenseCategory, number][]): number {
  const total = sum(costs.map(([, cost]) => cost));
  const direct = sum(costs.filter(([category]) => category === 'cogs').map(([, cost]) => cost));
  return total - direct || total;
}

function projectBaseline(
  category: ExpenseCategory,
  current: number,
  growth: number,
  inflation: number,
): number {
  // Direct costs follow revenue in both directions.
  if (category === 'cogs') return current * (1 + growth);
  const rule = CATEGORY_RULES[category];
  const inflated = rule.inflation ? current * (1 + inflation) : current;
  // Overheads grow with volume but do not shrink on their own when revenue falls.
  return inflated * (1 + rule.elasticity * Math.max(growth, 0));
}

function emergencyTargetMonths(input: BudgetInput): { months: number; reasons: string[] } {
  const { goals, financials, market, business } = input;
  const base = { conservative: 6, balanced: 4, aggressive: 3 }[goals.riskTolerance];
  const reasons = [`A ${goals.riskTolerance} risk tolerance sets a base of ${base} months.`];
  let months = base;

  if (financials.revenueStability === 'seasonal') {
    months += 1;
    reasons.push('Seasonal revenue adds 1 month.');
  } else if (financials.revenueStability === 'volatile') {
    months += 2;
    reasons.push('Volatile revenue adds 2 months.');
  }
  if (market.outlook === 'contracting' || market.outlook === 'uncertain') {
    months += 1;
    reasons.push(
      `${market.outlook === 'contracting' ? 'A contracting' : 'An uncertain'} market adds 1 month.`,
    );
  }
  if (business.stage === 'startup' || business.stage === 'turnaround') {
    months += 1;
    reasons.push(`The ${business.stage} stage adds 1 month.`);
  }
  if (months > 9) {
    months = 9;
    reasons.push('The target is capped at 9 months.');
  }
  return { months, reasons };
}

/** Fractions of the surplus for reserves, growth and extra debt payments. The rest is retained. */
export function surplusShares(
  input: BudgetInput,
  position: { debtBalance: number; cashCoverMonths: number },
): { reserve: number; growth: number; debt: number } {
  const { goals, market, business } = input;
  let { reserve, growth, debt } = {
    conservative: { reserve: 0.4, growth: 0.15, debt: 0.1 },
    balanced: { reserve: 0.3, growth: 0.3, debt: 0.05 },
    aggressive: { reserve: 0.15, growth: 0.45, debt: 0 },
  }[goals.riskTolerance];

  switch (goals.primaryGoal) {
    case 'grow_revenue':
      growth += 0.15;
      reserve -= 0.05;
      break;
    case 'expand_market':
      growth += 0.2;
      reserve -= 0.05;
      break;
    case 'improve_profitability':
      growth -= 0.1;
      break;
    case 'build_reserves':
      reserve += 0.2;
      growth -= 0.1;
      break;
    case 'reduce_debt':
      debt += 0.25;
      growth -= 0.1;
      break;
    case 'stabilize':
      reserve += 0.1;
      growth -= 0.1;
      break;
  }

  if (market.outlook === 'contracting') {
    growth -= 0.1;
    reserve += 0.1;
  } else if (market.outlook === 'uncertain') {
    growth -= 0.05;
    reserve += 0.05;
  } else if (market.outlook === 'expanding') {
    growth += 0.05;
  }

  if (business.stage === 'startup') growth += 0.05;
  if (business.stage === 'turnaround') {
    growth -= 0.1;
    reserve += 0.05;
  }

  // With less than a month of cash, safety comes before growth whatever the goal says.
  if (position.cashCoverMonths < 1) {
    reserve = Math.max(reserve, 0.5);
    growth = Math.min(growth, 0.15);
  }

  reserve = clamp(reserve, 0, 1);
  growth = clamp(growth, 0, 1);
  debt = position.debtBalance > 0 ? clamp(debt, 0, 1) : 0;

  // Always leave at least 15% of the surplus uncommitted.
  const total = reserve + growth + debt;
  if (total > 0.85) {
    const scale = 0.85 / total;
    reserve *= scale;
    growth *= scale;
    debt *= scale;
  }
  return { reserve, growth, debt };
}

function growthWeights(input: BudgetInput): [ExpenseCategory, number][] {
  const weights = { ...GROWTH_WEIGHTS[input.goals.primaryGoal] };
  // Product-led industries put part of the marketing money into the product instead.
  const { industry } = input.business;
  if ((industry === 'saas' || industry === 'manufacturing') && (weights.marketing ?? 0) >= 0.1) {
    weights.marketing = (weights.marketing ?? 0) - 0.1;
    weights.rnd = (weights.rnd ?? 0) + 0.1;
  }
  return (Object.entries(weights) as [ExpenseCategory, number][]).filter(
    ([, weight]) => weight > 0,
  );
}

/**
 * Splits a whole amount by weight without giving any entry more than its room. When an entry
 * fills up, what it could not take is shared among the rest; if every entry fills up, part of
 * the amount is left unallocated.
 */
function allocateWithin<K>(
  total: number,
  weights: [K, number][],
  room: Map<K, number>,
): Map<K, number> {
  const parts = new Map<K, number>();
  const roomLeft = (key: K) => (room.get(key) ?? 0) - (parts.get(key) ?? 0);
  let open = weights.filter(([key]) => roomLeft(key) > 0);
  let remaining = total;

  while (remaining > 0 && open.length > 0) {
    const totalWeight = sum(open.map(([, weight]) => weight));
    let assigned = 0;
    for (const [key, weight] of open) {
      const part = Math.min(roomLeft(key), Math.floor((remaining * weight) / totalWeight));
      parts.set(key, (parts.get(key) ?? 0) + part);
      assigned += part;
    }
    if (assigned === 0) {
      // Fewer units left than entries, so whole-unit shares round down to nothing:
      // the heaviest entry takes what is left.
      const [key] = open.reduce((a, b) => (b[1] > a[1] ? b : a));
      parts.set(key, (parts.get(key) ?? 0) + Math.min(roomLeft(key), remaining));
      break;
    }
    remaining -= assigned;
    open = open.filter(([key]) => roomLeft(key) > 0);
  }
  return parts;
}
