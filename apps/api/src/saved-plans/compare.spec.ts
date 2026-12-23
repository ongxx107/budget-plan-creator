import { comparePlans, planFigures, SAMPLE_INPUT, type BudgetInput } from '@budget-plan/shared';
import { describe, expect, it } from 'vitest';
import { buildPlan } from '../engine/engine.js';

function planWith(change: (input: BudgetInput) => void) {
  const input = structuredClone(SAMPLE_INPUT);
  change(input);
  return buildPlan(input);
}

const base = buildPlan(SAMPLE_INPUT);

describe('planFigures', () => {
  it('picks the figures the lists show from a plan', () => {
    expect(planFigures(base)).toEqual({
      industry: 'ecommerce',
      stage: 'growth',
      currency: 'USD',
      healthScore: base.health.score,
      healthLabel: base.health.label,
      projectedRevenue: 1_161_120,
      plannedSpending: base.allocation.totals.proposed,
      plannedResult: 1_161_120 - base.allocation.totals.proposed,
      cashCoverMonths: base.snapshot.cashCoverMonths,
    });
  });

  it('reports a shortfall as a negative planned result', () => {
    const losing = planWith((input) => {
      input.financials.revenue = 40_000;
    });

    expect(planFigures(losing).plannedResult).toBeLessThan(0);
  });
});

describe('comparePlans', () => {
  it('finds no changes between a plan and itself', () => {
    const comparison = comparePlans(base, base);

    expect(comparison.sameCurrency).toBe(true);
    expect(comparison.headline.every((row) => row.change === 0)).toBe(true);
    expect(comparison.categories.every((row) => row.change === 0)).toBe(true);
  });

  it('reports how the headline figures moved', () => {
    const later = planWith((input) => {
      input.financials.revenue = 90_000;
    });

    const comparison = comparePlans(base, later);
    const revenue = comparison.headline.find((row) => row.id === 'projected_revenue');
    const health = comparison.headline.find((row) => row.id === 'health');

    expect(revenue).toEqual({
      id: 'projected_revenue',
      label: 'Projected revenue',
      unit: 'money',
      previous: 1_161_120,
      current: 1_274_400,
      change: 113_280,
    });
    expect(health?.change).toBe(later.health.score - base.health.score);
    for (const row of comparison.headline)
      expect(row.change).toBeCloseTo(row.current - row.previous);
  });

  it('compares every budget, in the order of the later plan', () => {
    const later = planWith((input) => {
      input.financials.expenses.marketing = 12_000;
    });

    const comparison = comparePlans(base, later);
    const marketing = comparison.categories.find((row) => row.category === 'marketing');
    const before = base.allocation.lines.find((line) => line.category === 'marketing');
    const after = later.allocation.lines.find((line) => line.category === 'marketing');

    expect(comparison.categories.map((row) => row.category)).toEqual(
      later.allocation.lines.map((line) => line.category),
    );
    expect(marketing).toEqual({
      category: 'marketing',
      label: 'Marketing & sales',
      previous: before?.proposed,
      current: after?.proposed,
      change: (after?.proposed ?? 0) - (before?.proposed ?? 0),
    });
    expect(marketing?.change).toBeGreaterThan(0);
  });

  it('rounds a change in months to one decimal', () => {
    const later = planWith((input) => {
      input.financials.cashReserves = 150_000;
    });

    const cover = comparePlans(base, later).headline.find((row) => row.id === 'cash_cover');

    expect(cover?.unit).toBe('months');
    expect(cover?.change).toBe(
      Math.round(((cover?.current ?? 0) - (cover?.previous ?? 0)) * 10) / 10,
    );
  });

  it('does not subtract amounts in different currencies', () => {
    const later = planWith((input) => {
      input.business.currency = 'EUR';
    });

    const comparison = comparePlans(base, later);

    expect(comparison.sameCurrency).toBe(false);
    expect(comparison.categories).toEqual([]);
    expect(comparison.headline.map((row) => row.unit)).toEqual(['months', 'score']);
  });
});
