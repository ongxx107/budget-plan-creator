import {
  PRIMARY_GOALS,
  RISK_TOLERANCES,
  SAMPLE_INPUT,
  type BudgetInput,
  type BudgetPlan,
  type ExpenseCategory,
} from '@budget-plan/shared';
import { describe, expect, it } from 'vitest';
import { buildPlan } from './engine.js';

type Overrides = {
  [Section in keyof BudgetInput]?: Partial<BudgetInput[Section]>;
};

/** The sample business with some fields changed. */
function inputWith(overrides: Overrides = {}): BudgetInput {
  return {
    business: { ...SAMPLE_INPUT.business, ...overrides.business },
    financials: { ...SAMPLE_INPUT.financials, ...overrides.financials },
    goals: { ...SAMPLE_INPUT.goals, ...overrides.goals },
    market: { ...SAMPLE_INPUT.market, ...overrides.market },
  };
}

const NO_EXPENSES: Record<ExpenseCategory, number> = {
  payroll: 0,
  cogs: 0,
  rent: 0,
  marketing: 0,
  technology: 0,
  operations: 0,
  professional_fees: 0,
  insurance: 0,
  debt_service: 0,
  rnd: 0,
  other: 0,
};

/** A business that spends more than it earns, with thin reserves. */
const LOSS_MAKING = inputWith({
  business: { industry: 'restaurant', stage: 'turnaround' },
  financials: {
    period: 'annual',
    revenue: 600_000,
    expenses: {
      ...NO_EXPENSES,
      payroll: 250_000,
      cogs: 230_000,
      rent: 70_000,
      marketing: 30_000,
      operations: 40_000,
      debt_service: 36_000,
      other: 20_000,
    },
    cashReserves: 15_000,
    debtBalance: 180_000,
    expectedGrowthPct: 0,
    revenueStability: 'volatile',
  },
  market: { outlook: 'contracting', inflationPct: 4 },
});

const line = (plan: BudgetPlan, category: ExpenseCategory) => {
  const found = plan.allocation.lines.find((candidate) => candidate.category === category);
  if (!found) throw new Error(`No line for ${category}`);
  return found;
};

function expectBooksToBalance(plan: BudgetPlan): void {
  const { uses, totals, lines, projectedRevenue } = plan.allocation;

  // Every unit of projected revenue is assigned exactly once.
  expect(
    uses.operatingCosts +
      uses.growthInvestment +
      uses.emergencyFund +
      uses.debtPaydown +
      uses.retainedProfit -
      uses.shortfall,
  ).toBe(projectedRevenue);

  expect(totals.proposed).toBe(uses.operatingCosts + uses.growthInvestment);
  expect(lines.reduce((total, each) => total + each.proposed, 0)).toBe(totals.proposed);
  expect(lines.reduce((total, each) => total + each.current, 0)).toBe(totals.current);
  expect(lines.reduce((total, each) => total + each.investment, 0)).toBe(uses.growthInvestment);
  for (const each of lines) {
    expect(Number.isInteger(each.proposed)).toBe(true);
    expect(each.proposed).toBeGreaterThanOrEqual(0);
    expect(each.change).toBe(each.proposed - each.current);
  }
}

describe('buildPlan', () => {
  it('is deterministic', () => {
    expect(buildPlan(SAMPLE_INPUT)).toEqual(buildPlan(SAMPLE_INPUT));
  });

  it('assigns every unit of projected revenue exactly once, for every goal and risk tolerance', () => {
    for (const primaryGoal of PRIMARY_GOALS) {
      for (const riskTolerance of RISK_TOLERANCES) {
        expectBooksToBalance(buildPlan(inputWith({ goals: { primaryGoal, riskTolerance } })));
      }
    }
    expectBooksToBalance(buildPlan(LOSS_MAKING));
  });

  it('gives the same plan for monthly figures and the same figures entered per year', () => {
    const { financials } = SAMPLE_INPUT;
    const expenses = { ...financials.expenses };
    for (const category of Object.keys(expenses) as ExpenseCategory[]) expenses[category] *= 12;
    const annual = inputWith({
      financials: { period: 'annual', revenue: financials.revenue * 12, expenses },
    });

    expect(buildPlan(annual)).toEqual(buildPlan(SAMPLE_INPUT));
  });

  it('projects revenue with the growth the user entered', () => {
    const plan = buildPlan(SAMPLE_INPUT);

    expect(plan.snapshot.revenue).toBe(984_000);
    expect(plan.assumptions.projectedRevenue).toBe(1_161_120);
    expect(plan.snapshot.netProfit).toBe(plan.snapshot.revenue - plan.snapshot.expenses);
  });
});

describe('cutbacks and investments', () => {
  const plan = buildPlan(SAMPLE_INPUT);

  it('cuts only the budget that is above its reference range when margins are healthy', () => {
    const cut = plan.allocation.lines.filter((each) => each.cutback > 0);

    expect(cut.map((each) => each.category)).toEqual(['other']);
    expect(plan.recommendations.cutbacks).toHaveLength(1);
    expect(plan.recommendations.cutbacks[0].amount).toBe(line(plan, 'other').cutback);
  });

  it('never adds growth money to a budget it is cutting', () => {
    for (const each of plan.allocation.lines) {
      expect(each.cutback > 0 && each.investment > 0).toBe(false);
    }
  });

  it('never lifts a budget above the top of its reference range with growth money', () => {
    for (const primaryGoal of PRIMARY_GOALS) {
      const { lines, projectedRevenue } = buildPlan(
        inputWith({ goals: { primaryGoal, riskTolerance: 'aggressive' } }),
      ).allocation;
      for (const each of lines.filter((candidate) => candidate.investment > 0)) {
        expect(each.proposed).toBeLessThanOrEqual(
          (each.benchmark.highPct / 100) * projectedRevenue,
        );
      }
    }
  });

  it('puts most growth money into marketing when the goal is to grow revenue', () => {
    const investments = plan.allocation.lines
      .filter((each) => each.investment > 0)
      .sort((a, b) => b.investment - a.investment);

    expect(investments[0].category).toBe('marketing');
    expect(plan.recommendations.investments[0].title).toContain('marketing');
  });

  it('holds debt payments flat', () => {
    expect(line(plan, 'debt_service').proposed).toBe(line(plan, 'debt_service').current);
  });

  it('scales direct costs with revenue', () => {
    expect(line(plan, 'cogs').proposed).toBe(Math.round(396_000 * 1.18));
  });
});

describe('a business that loses money', () => {
  const plan = buildPlan(LOSS_MAKING);

  it('cuts across the budget instead of investing', () => {
    const { uses, lines } = plan.allocation;

    expect(lines.filter((each) => each.cutback > 0).length).toBeGreaterThan(1);
    expect(uses.growthInvestment).toBe(0);
    expect(plan.recommendations.investments.map((each) => each.id)).toEqual(['invest_hold']);
  });

  it('reports the shortfall the cutbacks cannot close', () => {
    const { uses, totals, projectedRevenue } = plan.allocation;

    expect(uses.shortfall).toBeGreaterThan(0);
    expect(uses.shortfall).toBe(totals.proposed - projectedRevenue);
    expect(uses.emergencyFund).toBe(0);
    expect(uses.debtPaydown).toBe(0);
    expect(uses.retainedProfit).toBe(0);
  });

  it('never cuts contractual debt payments', () => {
    expect(line(plan, 'debt_service').cutback).toBe(0);
  });

  it('flags the loss and the thin reserves as the top risks', () => {
    const ids = plan.risks.map((risk) => risk.id);

    expect(ids).toContain('no_break_even');
    expect(ids).toContain('low_liquidity');
    expect(plan.risks[0].severity).toBe('high');
    expect(plan.health.label).toBe('critical');
  });

  it('closes a small deficit completely with cutbacks', () => {
    const { financials } = LOSS_MAKING;
    const almostBreakEven = buildPlan({
      ...LOSS_MAKING,
      financials: { ...financials, revenue: 670_000 },
    });

    expect(almostBreakEven.allocation.lines.some((each) => each.cutback > 0)).toBe(true);
    expect(almostBreakEven.allocation.uses.shortfall).toBe(0);
  });
});

describe('emergency fund', () => {
  it('sets the target from risk tolerance, revenue stability, market and stage', () => {
    const cautious = buildPlan(
      inputWith({
        business: { stage: 'startup' },
        financials: { revenueStability: 'volatile' },
        goals: { riskTolerance: 'conservative' },
        market: { outlook: 'contracting' },
      }),
    );
    const bold = buildPlan(
      inputWith({
        business: { stage: 'established' },
        financials: { revenueStability: 'stable' },
        goals: { riskTolerance: 'aggressive' },
        market: { outlook: 'expanding' },
      }),
    );

    // 6 + 2 + 1 + 1 = 10, capped at 9.
    expect(cautious.emergencyFund.targetMonths).toBe(9);
    expect(bold.emergencyFund.targetMonths).toBe(3);
    // Balanced 4 + seasonal 1 + uncertain market 1.
    expect(buildPlan(SAMPLE_INPUT).emergencyFund.targetMonths).toBe(6);
  });

  it('measures the target in months of running costs, leaving direct costs out', () => {
    const plan = buildPlan(SAMPLE_INPUT);
    const { uses } = plan.allocation;
    const runningCosts = uses.operatingCosts - line(plan, 'cogs').proposed;

    expect(plan.emergencyFund.targetAmount).toBe(Math.round((runningCosts / 12) * 6));
    expect(plan.emergencyFund.gap).toBe(plan.emergencyFund.targetAmount - 120_000);
    expect(plan.snapshot.cashCoverMonths).toBeCloseTo((120_000 / runningCosts) * 12, 1);
  });

  it('stops contributing once the fund is full', () => {
    const plan = buildPlan(inputWith({ financials: { cashReserves: 2_000_000 } }));

    expect(plan.emergencyFund.gap).toBe(0);
    expect(plan.emergencyFund.fundedPct).toBe(100);
    expect(plan.allocation.uses.emergencyFund).toBe(0);
    expect(plan.risks.map((risk) => risk.id)).not.toContain('low_liquidity');
  });

  it('never contributes more than the gap', () => {
    const plan = buildPlan(inputWith({ financials: { cashReserves: 275_000 } }));

    expect(plan.emergencyFund.gap).toBeGreaterThan(0);
    expect(plan.allocation.uses.emergencyFund).toBe(plan.emergencyFund.gap);
  });

  it('puts reserves first when cash covers less than a month', () => {
    const thin = buildPlan(inputWith({ financials: { cashReserves: 10_000 } }));
    const { uses } = thin.allocation;

    expect(uses.emergencyFund).toBeGreaterThan(uses.growthInvestment);
    expect(thin.risks[0].id).toBe('low_liquidity');
    expect(thin.risks[0].severity).toBe('high');
  });
});

describe('debt', () => {
  it('plans no extra payments when there is no debt', () => {
    const plan = buildPlan(inputWith({ financials: { debtBalance: 0 } }));

    expect(plan.allocation.uses.debtPaydown).toBe(0);
  });

  it('never pays more than is owed', () => {
    const plan = buildPlan(
      inputWith({ financials: { debtBalance: 1_500 }, goals: { primaryGoal: 'reduce_debt' } }),
    );

    expect(plan.allocation.uses.debtPaydown).toBe(1_500);
  });

  it('pays debt down faster when that is the goal', () => {
    const growing = buildPlan(SAMPLE_INPUT).allocation.uses.debtPaydown;
    const reducing = buildPlan(inputWith({ goals: { primaryGoal: 'reduce_debt' } })).allocation.uses
      .debtPaydown;

    expect(reducing).toBeGreaterThan(growing);
  });
});

describe('risk view', () => {
  const plan = buildPlan(SAMPLE_INPUT);

  it('scores health as the sum of four parts', () => {
    const { score, components } = plan.health;

    expect(components).toHaveLength(4);
    expect(score).toBe(components.reduce((total, part) => total + part.score, 0));
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it('prices four scenarios, with the plan scenario matching the budget', () => {
    const byId = Object.fromEntries(plan.scenarios.map((scenario) => [scenario.id, scenario]));
    const { totals, projectedRevenue } = plan.allocation;

    expect(plan.scenarios.map((scenario) => scenario.id)).toEqual([
      'upside',
      'plan',
      'downside',
      'severe',
    ]);
    expect(byId.plan.revenue).toBe(projectedRevenue);
    expect(byId.plan.costs).toBe(totals.proposed);
    expect(byId.plan.netResult).toBe(projectedRevenue - totals.proposed);
    expect(byId.upside.netResult).toBeGreaterThan(byId.plan.netResult);
    expect(byId.downside.netResult).toBeLessThan(byId.plan.netResult);
    expect(byId.severe.netResult).toBeLessThan(byId.downside.netResult);
    // A loss has a runway; a profit does not need one.
    expect(byId.severe.runwayMonths).toBeGreaterThan(0);
    expect(byId.plan.runwayMonths).toBeNull();
  });

  it('builds three contingency tiers of growing size', () => {
    expect(plan.contingency.map((tier) => tier.tier)).toEqual([1, 2, 3]);
    expect(plan.contingency[0].amount).toBe(plan.allocation.uses.growthInvestment);
    for (const tier of plan.contingency) expect(tier.actions.length).toBeGreaterThan(0);
  });

  it('flags an aggressive growth assumption', () => {
    const optimistic = buildPlan(inputWith({ financials: { expectedGrowthPct: 60 } }));

    expect(optimistic.risks.map((risk) => risk.id)).toContain('growth_assumption');
    expect(plan.risks.map((risk) => risk.id)).not.toContain('growth_assumption');
  });

  it('schedules monthly, quarterly and annual reviews', () => {
    expect(plan.reviewSchedule.map((item) => item.cadence)).toEqual([
      'monthly',
      'quarterly',
      'annually',
    ]);
  });
});
