import type {
  Currency,
  FinancialSnapshot,
  HealthComponent,
  HealthLabel,
  HealthScore,
} from '@budget-plan/shared';
import { clamp, money, months, pct, round1, sum } from '../common/format.js';
import type { Model } from './model.js';

export function buildSnapshot(model: Model): FinancialSnapshot {
  const netProfit = model.revenue - model.expenses;
  const monthlyExpenses = Math.round(model.expenses / 12);
  const debtPayments = model.categories.find((line) => line.category === 'debt_service')!.current;
  return {
    revenue: model.revenue,
    expenses: model.expenses,
    netProfit,
    marginPct: round1((netProfit / model.revenue) * 100),
    monthlyExpenses,
    cashReserves: model.cashReserves,
    cashCoverMonths: round1(model.cashReserves / (model.runningCosts / 12)),
    debtBalance: model.debtBalance,
    debtServicePctOfRevenue: round1((debtPayments / model.revenue) * 100),
  };
}

/**
 * A 0-100 score of where the business stands today, from four equally weighted parts.
 * It is a reading aid for the plan, not a credit rating.
 */
export function buildHealth(
  model: Model,
  snapshot: FinancialSnapshot,
  currency: Currency,
): HealthScore {
  const target = model.targetMarginPct;

  // A margin at the industry target scores full marks; a loss of the same size scores zero.
  const profitability = 25 * clamp((snapshot.marginPct + target) / (2 * target), 0, 1);

  const liquidity = 25 * clamp(snapshot.cashCoverMonths / model.emergencyTargetMonths, 0, 1);

  // Debt payments at 20% of revenue, or debt equal to a year of revenue, score zero.
  const debtToRevenue = model.debtBalance / model.revenue;
  const leverage =
    25 *
    (0.6 * (1 - clamp(snapshot.debtServicePctOfRevenue / 20, 0, 1)) +
      0.4 * (1 - clamp(debtToRevenue, 0, 1)));

  // Spend above the reference ranges worth 10% of revenue scores zero.
  const above = model.categories.filter(
    (line) => line.current > (line.band[1] / 100) * model.revenue,
  );
  const excess = sum(above.map((line) => line.current - (line.band[1] / 100) * model.revenue));
  const costStructure = 25 * (1 - clamp(excess / (0.1 * model.revenue), 0, 1));

  const tracked = model.categories.filter((line) => line.current > 0).length;
  const components: HealthComponent[] = [
    {
      id: 'profitability',
      label: 'Profitability',
      score: Math.round(profitability),
      max: 25,
      note: `Net margin of ${pct(snapshot.marginPct)} against an industry target of ${pct(target)}.`,
    },
    {
      id: 'liquidity',
      label: 'Liquidity',
      score: Math.round(liquidity),
      max: 25,
      note: `Cash covers ${months(snapshot.cashCoverMonths)} of running costs; the target is ${months(model.emergencyTargetMonths)}.`,
    },
    {
      id: 'leverage',
      label: 'Debt load',
      score: Math.round(leverage),
      max: 25,
      note:
        model.debtBalance === 0 && snapshot.debtServicePctOfRevenue === 0
          ? 'No debt.'
          : `Debt of ${money(model.debtBalance, currency)} (${pct(debtToRevenue * 100)} of annual revenue); payments take ${pct(snapshot.debtServicePctOfRevenue)} of revenue.`,
    },
    {
      id: 'cost_structure',
      label: 'Cost structure',
      score: Math.round(costStructure),
      max: 25,
      note:
        above.length === 0
          ? 'Every cost category is within or below its reference range.'
          : `${above.length} of ${tracked} cost categories ${above.length === 1 ? 'is above its' : 'are above their'} reference range.`,
    },
  ];

  const score = sum(components.map((component) => component.score));
  return { score, label: labelFor(score), components };
}

function labelFor(score: number): HealthLabel {
  if (score >= 75) return 'strong';
  if (score >= 55) return 'stable';
  if (score >= 35) return 'watch';
  return 'critical';
}
