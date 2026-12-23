import {
  AMOUNT_PERIODS,
  CURRENCIES,
  EXPENSE_CATEGORIES,
  INDUSTRIES,
  MARKET_OUTLOOKS,
  PRIMARY_GOALS,
  REVENUE_STABILITIES,
  RISK_TOLERANCES,
  STAGES,
  validateBudgetInput,
  type AmountPeriod,
  type BudgetInput,
  type Currency,
  type ExpenseCategory,
  type Industry,
  type MarketOutlook,
  type PrimaryGoal,
  type RevenueStability,
  type RiskTolerance,
  type Stage,
} from '@budget-plan/shared';

/**
 * What the form holds. Numbers stay as the text the user typed, so a field can be empty or
 * half-typed; they become numbers only when the form is validated.
 */
export interface FormValues {
  business: {
    name: string;
    industry: Industry;
    stage: Stage;
    employees: string;
    currency: Currency;
  };
  financials: {
    period: AmountPeriod;
    revenue: string;
    expenses: Record<ExpenseCategory, string>;
    cashReserves: string;
    debtBalance: string;
    expectedGrowthPct: string;
    revenueStability: RevenueStability;
  };
  goals: {
    primaryGoal: PrimaryGoal;
    riskTolerance: RiskTolerance;
    notes: string;
  };
  market: {
    outlook: MarketOutlook;
    inflationPct: string;
    notes: string;
  };
}

const NO_EXPENSES = Object.fromEntries(
  EXPENSE_CATEGORIES.map((category) => [category, '']),
) as Record<ExpenseCategory, string>;

export const EMPTY_VALUES: FormValues = {
  business: { name: '', industry: 'retail', stage: 'established', employees: '', currency: 'USD' },
  financials: {
    period: 'monthly',
    revenue: '',
    expenses: NO_EXPENSES,
    cashReserves: '',
    debtBalance: '',
    expectedGrowthPct: '',
    revenueStability: 'stable',
  },
  goals: { primaryGoal: 'grow_revenue', riskTolerance: 'balanced', notes: '' },
  market: { outlook: 'stable', inflationPct: '3', notes: '' },
};

export function fromInput(input: BudgetInput): FormValues {
  const { business, financials, goals, market } = input;
  return {
    business: { ...business, employees: String(business.employees) },
    financials: {
      ...financials,
      revenue: String(financials.revenue),
      expenses: Object.fromEntries(
        // A zero expense reads better as an empty field than as "0".
        EXPENSE_CATEGORIES.map((category) => [
          category,
          financials.expenses[category] === 0 ? '' : String(financials.expenses[category]),
        ]),
      ) as Record<ExpenseCategory, string>,
      cashReserves: String(financials.cashReserves),
      debtBalance: String(financials.debtBalance),
      expectedGrowthPct: String(financials.expectedGrowthPct),
    },
    goals: { ...goals },
    market: { ...market, inflationPct: String(market.inflationPct) },
  };
}

/**
 * Reads a number the way people type amounts: `82,000`, `$82 000`, `18%`.
 * Empty text is `undefined`; text that is not a number is `NaN`.
 */
export function parseNumber(text: string): number | undefined {
  const cleaned = text.replace(/[\s,$€£%]/g, '');
  if (cleaned === '') return undefined;
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned) ? Number(cleaned) : Number.NaN;
}

/** Required number fields, with what to say when one is left empty. */
const REQUIRED: [path: string, read: (values: FormValues) => string, message: string][] = [
  [
    'business.employees',
    (v) => v.business.employees,
    'Enter the number of employees (0 if it is just you)',
  ],
  ['financials.revenue', (v) => v.financials.revenue, 'Enter your revenue'],
  [
    'financials.cashReserves',
    (v) => v.financials.cashReserves,
    'Enter your cash reserves (0 if none)',
  ],
  [
    'financials.expectedGrowthPct',
    (v) => v.financials.expectedGrowthPct,
    'Enter the change you expect (0 for no change)',
  ],
  ['market.inflationPct', (v) => v.market.inflationPct, 'Enter the cost inflation you expect'],
];

function toCandidate(values: FormValues): unknown {
  const { business, financials, goals, market } = values;
  return {
    business: { ...business, employees: parseNumber(business.employees) },
    financials: {
      ...financials,
      revenue: parseNumber(financials.revenue),
      // Expense fields and debt are optional: left empty they count as zero.
      expenses: Object.fromEntries(
        EXPENSE_CATEGORIES.map((category) => [
          category,
          parseNumber(financials.expenses[category]) ?? 0,
        ]),
      ),
      cashReserves: parseNumber(financials.cashReserves),
      debtBalance: parseNumber(financials.debtBalance) ?? 0,
      expectedGrowthPct: parseNumber(financials.expectedGrowthPct),
    },
    goals,
    market: { ...market, inflationPct: parseNumber(market.inflationPct) },
  };
}

/** One message per invalid field, keyed by the field's dotted path. */
export type FieldErrors = Record<string, string>;

/**
 * Validates the form with the same schema the API uses, so the two can never disagree
 * about what a valid budget input is.
 */
export function validateForm(
  values: FormValues,
): { ok: true; input: BudgetInput } | { ok: false; errors: FieldErrors } {
  const result = validateBudgetInput(toCandidate(values));
  if (result.ok) return result;

  // An empty required field gets a message that says what to enter; everything else keeps the
  // schema's message. Issues arrive in field order, which is the order errors are shown in.
  const whenEmpty = new Map<string, string>();
  for (const [path, read, message] of REQUIRED) {
    if (read(values).trim() === '') whenEmpty.set(path, message);
  }
  const errors: FieldErrors = {};
  for (const issue of result.issues)
    errors[issue.path] ??= whenEmpty.get(issue.path) ?? issue.message;
  return { ok: false, errors };
}

/** What the figures typed so far add up to, for the running total under the expense fields. */
export function summarize(values: FormValues): {
  revenue: number;
  expenses: number;
  profit: number;
  marginPct: number | null;
} {
  const positive = (text: string) => {
    const value = parseNumber(text);
    return value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;
  };
  const revenue = positive(values.financials.revenue);
  const expenses = EXPENSE_CATEGORIES.reduce(
    (total, category) => total + positive(values.financials.expenses[category]),
    0,
  );
  const profit = revenue - expenses;
  return { revenue, expenses, profit, marginPct: revenue > 0 ? (profit / revenue) * 100 : null };
}

// --- Draft in localStorage ---------------------------------------------------

const DRAFT_KEY = 'budget-plan-creator:draft:v1';

export function saveDraft(values: FormValues): void {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(values));
  } catch {
    // Storage is full or blocked (private mode): the form still works, it just isn't kept.
  }
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to clear.
  }
}

export function loadDraft(): FormValues {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    return raw ? restore(JSON.parse(raw)) : EMPTY_VALUES;
  } catch {
    return EMPTY_VALUES;
  }
}

/**
 * Rebuilds form values from stored data field by field. The data comes from an older version
 * of the app or from anything else that wrote to localStorage, so nothing in it is trusted.
 */
function restore(data: unknown): FormValues {
  const section = (name: string): Record<string, unknown> => {
    const value = isRecord(data) ? data[name] : undefined;
    return isRecord(value) ? value : {};
  };
  const text = (value: unknown, fallback: string) =>
    typeof value === 'string' ? value.slice(0, 2000) : fallback;
  const choice = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
    options.includes(value as T) ? (value as T) : fallback;

  const business = section('business');
  const financials = section('financials');
  const goals = section('goals');
  const market = section('market');
  const expenses = isRecord(financials.expenses) ? financials.expenses : {};
  const empty = EMPTY_VALUES;

  return {
    business: {
      name: text(business.name, ''),
      industry: choice(business.industry, INDUSTRIES, empty.business.industry),
      stage: choice(business.stage, STAGES, empty.business.stage),
      employees: text(business.employees, ''),
      currency: choice(business.currency, CURRENCIES, empty.business.currency),
    },
    financials: {
      period: choice(financials.period, AMOUNT_PERIODS, empty.financials.period),
      revenue: text(financials.revenue, ''),
      expenses: Object.fromEntries(
        EXPENSE_CATEGORIES.map((category) => [category, text(expenses[category], '')]),
      ) as Record<ExpenseCategory, string>,
      cashReserves: text(financials.cashReserves, ''),
      debtBalance: text(financials.debtBalance, ''),
      expectedGrowthPct: text(financials.expectedGrowthPct, ''),
      revenueStability: choice(
        financials.revenueStability,
        REVENUE_STABILITIES,
        empty.financials.revenueStability,
      ),
    },
    goals: {
      primaryGoal: choice(goals.primaryGoal, PRIMARY_GOALS, empty.goals.primaryGoal),
      riskTolerance: choice(goals.riskTolerance, RISK_TOLERANCES, empty.goals.riskTolerance),
      notes: text(goals.notes, ''),
    },
    market: {
      outlook: choice(market.outlook, MARKET_OUTLOOKS, empty.market.outlook),
      inflationPct: text(market.inflationPct, empty.market.inflationPct),
      notes: text(market.notes, ''),
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
