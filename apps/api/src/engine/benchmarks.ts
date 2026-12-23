import type { ExpenseCategory, Industry } from '@budget-plan/shared';

/**
 * Reference ranges for each expense category as a share of revenue, in percent.
 *
 * These are rules of thumb for small businesses, not audited industry statistics. The engine
 * uses them only to decide where to look for cutbacks, and the reports say so. Replace them
 * with sourced benchmarks before relying on the ranges for real advice.
 */
export type Band = readonly [lowPct: number, highPct: number];

const DEFAULT_BANDS: Record<ExpenseCategory, Band> = {
  payroll: [20, 35],
  cogs: [20, 40],
  rent: [3, 8],
  marketing: [4, 10],
  technology: [2, 6],
  operations: [3, 8],
  professional_fees: [1, 3],
  insurance: [1, 3],
  debt_service: [0, 8],
  rnd: [0, 5],
  other: [0, 5],
};

const INDUSTRY_BANDS: Record<Industry, Partial<Record<ExpenseCategory, Band>>> = {
  retail: { cogs: [50, 65], payroll: [10, 18], rent: [5, 10], marketing: [2, 6] },
  ecommerce: {
    cogs: [40, 60],
    payroll: [8, 18],
    rent: [1, 4],
    marketing: [8, 18],
    technology: [3, 8],
  },
  saas: {
    cogs: [10, 25],
    payroll: [35, 55],
    rent: [2, 5],
    marketing: [15, 30],
    technology: [4, 10],
    rnd: [15, 25],
  },
  professional_services: { cogs: [0, 10], payroll: [45, 60], rent: [4, 8], marketing: [2, 6] },
  restaurant: { cogs: [28, 35], payroll: [28, 35], rent: [6, 10], marketing: [2, 5] },
  manufacturing: {
    cogs: [45, 65],
    payroll: [12, 22],
    rent: [3, 7],
    marketing: [2, 5],
    rnd: [2, 6],
  },
  construction: {
    cogs: [55, 70],
    payroll: [15, 25],
    rent: [1, 4],
    marketing: [1, 3],
    insurance: [2, 5],
  },
  healthcare: {
    cogs: [10, 20],
    payroll: [40, 55],
    rent: [5, 9],
    marketing: [2, 5],
    technology: [3, 6],
    insurance: [2, 5],
  },
  logistics: {
    cogs: [35, 55],
    payroll: [25, 35],
    rent: [3, 7],
    marketing: [1, 4],
    technology: [2, 5],
    insurance: [3, 6],
  },
  other: {},
};

export function benchmarkFor(industry: Industry, category: ExpenseCategory): Band {
  return INDUSTRY_BANDS[industry][category] ?? DEFAULT_BANDS[category];
}

/** The net margin a healthy small business in the industry typically aims for, in percent. */
export const TARGET_MARGIN_PCT: Record<Industry, number> = {
  retail: 5,
  ecommerce: 8,
  saas: 15,
  professional_services: 15,
  restaurant: 6,
  manufacturing: 8,
  construction: 6,
  healthcare: 10,
  logistics: 6,
  other: 8,
};
