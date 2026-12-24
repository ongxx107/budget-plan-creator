import { z } from 'zod';

// --- Choices -----------------------------------------------------------------
// Each list is the single source of truth for the API validation, the engine and the form.

export const INDUSTRIES = [
  'retail',
  'ecommerce',
  'saas',
  'professional_services',
  'restaurant',
  'manufacturing',
  'construction',
  'healthcare',
  'logistics',
  'other',
] as const;
export type Industry = (typeof INDUSTRIES)[number];

export const INDUSTRY_LABELS: Record<Industry, string> = {
  retail: 'Retail',
  ecommerce: 'E-commerce',
  saas: 'Software / SaaS',
  professional_services: 'Professional services',
  restaurant: 'Restaurant & hospitality',
  manufacturing: 'Manufacturing',
  construction: 'Construction & trades',
  healthcare: 'Healthcare practice',
  logistics: 'Logistics & transport',
  other: 'Other',
};

export const STAGES = ['startup', 'growth', 'established', 'turnaround'] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  startup: 'Startup (first 2 years)',
  growth: 'Growth',
  established: 'Established',
  turnaround: 'Turnaround',
};

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CHF', 'CAD', 'AUD'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const AMOUNT_PERIODS = ['monthly', 'annual'] as const;
export type AmountPeriod = (typeof AMOUNT_PERIODS)[number];

export const EXPENSE_CATEGORIES = [
  'payroll',
  'cogs',
  'rent',
  'marketing',
  'technology',
  'operations',
  'professional_fees',
  'insurance',
  'debt_service',
  'rnd',
  'other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  payroll: 'Payroll & benefits',
  cogs: 'Cost of goods / direct costs',
  rent: 'Rent & facilities',
  marketing: 'Marketing & sales',
  technology: 'Software & technology',
  operations: 'Operations & admin',
  professional_fees: 'Professional fees',
  insurance: 'Insurance',
  debt_service: 'Debt payments',
  rnd: 'Product development / R&D',
  other: 'Other expenses',
};

export const EXPENSE_CATEGORY_HINTS: Record<ExpenseCategory, string> = {
  payroll: 'Salaries, wages, payroll taxes, benefits',
  cogs: 'Materials, inventory, subcontractors, shipping',
  rent: 'Rent, utilities, maintenance',
  marketing: 'Ads, agencies, events, sales tools',
  technology: 'Subscriptions, hosting, hardware, IT support',
  operations: 'Office costs, supplies, travel, admin',
  professional_fees: 'Accounting, legal, consulting',
  insurance: 'Liability, property, vehicle, other cover',
  debt_service: 'Loan and lease repayments including interest',
  rnd: 'New products, prototypes, research',
  other: 'Anything that fits nowhere else',
};

export const REVENUE_STABILITIES = ['stable', 'seasonal', 'volatile'] as const;
export type RevenueStability = (typeof REVENUE_STABILITIES)[number];

export const REVENUE_STABILITY_LABELS: Record<RevenueStability, string> = {
  stable: 'Stable month to month',
  seasonal: 'Seasonal',
  volatile: 'Volatile / project-based',
};

export const PRIMARY_GOALS = [
  'grow_revenue',
  'expand_market',
  'improve_profitability',
  'build_reserves',
  'reduce_debt',
  'stabilize',
] as const;
export type PrimaryGoal = (typeof PRIMARY_GOALS)[number];

export const PRIMARY_GOAL_LABELS: Record<PrimaryGoal, string> = {
  grow_revenue: 'Grow revenue',
  expand_market: 'Expand into new markets or products',
  improve_profitability: 'Improve profitability',
  build_reserves: 'Build cash reserves',
  reduce_debt: 'Pay down debt',
  stabilize: 'Stabilize operations',
};

export const RISK_TOLERANCES = ['conservative', 'balanced', 'aggressive'] as const;
export type RiskTolerance = (typeof RISK_TOLERANCES)[number];

export const RISK_TOLERANCE_LABELS: Record<RiskTolerance, string> = {
  conservative: 'Conservative',
  balanced: 'Balanced',
  aggressive: 'Aggressive',
};

export const RISK_TOLERANCE_HINTS: Record<RiskTolerance, string> = {
  conservative: 'Protect cash first, invest slowly',
  balanced: 'Split surplus between safety and growth',
  aggressive: 'Put most surplus into growth',
};

export const MARKET_OUTLOOKS = ['contracting', 'uncertain', 'stable', 'expanding'] as const;
export type MarketOutlook = (typeof MARKET_OUTLOOKS)[number];

export const MARKET_OUTLOOK_LABELS: Record<MarketOutlook, string> = {
  contracting: 'Contracting',
  uncertain: 'Uncertain',
  stable: 'Stable',
  expanding: 'Expanding',
};

// --- Schema ------------------------------------------------------------------

export const MAX_AMOUNT = 1_000_000_000_000;
export const MAX_NOTES_LENGTH = 1500;

const amount = z
  .number('Enter a number')
  .min(0, 'Cannot be negative')
  .max(MAX_AMOUNT, 'That amount is too large');

const notes = z
  .string()
  .trim()
  .max(MAX_NOTES_LENGTH, `Keep this under ${MAX_NOTES_LENGTH} characters`);

// The plan is computed in whole currency units per year. The two functions below are that
// rounding for revenue, shared so that the validation and the engine cannot disagree about
// which figures round to nothing. A plan cannot be built on revenue of zero.

interface RevenueFigures {
  period: AmountPeriod;
  revenue: number;
  expectedGrowthPct: number;
}

/** Last year's revenue, per year, in whole units. */
export function annualRevenue({
  period,
  revenue,
}: Omit<RevenueFigures, 'expectedGrowthPct'>): number {
  return Math.round(revenue * (period === 'monthly' ? 12 : 1));
}

/** Next year's revenue after the expected change, in whole units. */
export function projectedAnnualRevenue(figures: RevenueFigures): number {
  return Math.round(annualRevenue(figures) * (1 + figures.expectedGrowthPct / 100));
}

export const BudgetInputSchema = z.object({
  business: z.object({
    name: z
      .string()
      .trim()
      .min(1, 'Enter the business name')
      .max(80, 'Keep this under 80 characters'),
    industry: z.enum(INDUSTRIES, 'Choose an industry'),
    stage: z.enum(STAGES, 'Choose a stage'),
    employees: z
      .number('Enter a number')
      .int('Enter a whole number')
      .min(0, 'Cannot be negative')
      .max(100_000, 'That is too many employees for this tool'),
    currency: z.enum(CURRENCIES, 'Choose a currency'),
  }),
  financials: z
    .object({
      /** Whether revenue and expenses below are per month or per year. */
      period: z.enum(AMOUNT_PERIODS),
      // Amounts under 1 would round to nothing, so revenue and one expense must reach 1.
      revenue: amount.min(1, {
        error: (issue) =>
          issue.input === 0 ? 'Enter your revenue' : 'Enter a revenue of 1 or more',
      }),
      expenses: z
        .object({
          payroll: amount,
          cogs: amount,
          rent: amount,
          marketing: amount,
          technology: amount,
          operations: amount,
          professional_fees: amount,
          insurance: amount,
          debt_service: amount,
          rnd: amount,
          other: amount,
        })
        .refine((expenses) => Object.values(expenses).some((value) => value >= 1), {
          error: (issue) =>
            Object.values(issue.input as Record<string, number>).some((value) => value > 0)
              ? 'Enter at least one expense of 1 or more'
              : 'Enter at least one expense',
        }),
      /** Cash the business could use in an emergency, today. */
      cashReserves: amount,
      /** Outstanding loans and credit lines, today. */
      debtBalance: amount,
      /** Expected revenue change over the next 12 months, in percent. */
      expectedGrowthPct: z
        .number('Enter a number')
        .min(-90, 'Must be -90% or more')
        .max(500, 'Must be 500% or less'),
      revenueStability: z.enum(REVENUE_STABILITIES),
    })
    .refine(
      // Only for figures that are valid on their own, so no field is reported twice.
      (financials) =>
        financials.revenue < 1 ||
        financials.expectedGrowthPct < -90 ||
        projectedAnnualRevenue(financials) >= 1,
      {
        path: ['expectedGrowthPct'],
        message: "Next year's revenue would round to zero. Enter a smaller fall.",
      },
    ),
  goals: z.object({
    primaryGoal: z.enum(PRIMARY_GOALS),
    riskTolerance: z.enum(RISK_TOLERANCES),
    notes,
  }),
  market: z.object({
    outlook: z.enum(MARKET_OUTLOOKS),
    /** Expected cost inflation over the next 12 months, in percent. */
    inflationPct: z
      .number('Enter a number')
      .min(-5, 'Must be -5% or more')
      .max(50, 'Must be 50% or less'),
    notes,
  }),
});

export type BudgetInput = z.infer<typeof BudgetInputSchema>;

/** One validation problem, addressed by its dotted path in the input (`financials.revenue`). */
export interface ValidationIssue {
  path: string;
  message: string;
}

/** Validates unknown data as a {@link BudgetInput}. Used by the API pipe and by the form. */
export function validateBudgetInput(
  data: unknown,
): { ok: true; input: BudgetInput } | { ok: false; issues: ValidationIssue[] } {
  const result = BudgetInputSchema.safeParse(data);
  if (result.success) return { ok: true, input: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  };
}
