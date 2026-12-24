import type {
  Currency,
  ExpenseCategory,
  Industry,
  PrimaryGoal,
  RiskTolerance,
  Stage,
} from './input.js';

/**
 * The budget plan the engine computes from a BudgetInput. Every amount is annual and in the
 * business's currency unless the field name says otherwise. The engine is deterministic: the same
 * input always gives the same plan, so the plan never has to be stored or trusted from a client.
 */
export interface BudgetPlan {
  business: {
    name: string;
    industry: Industry;
    stage: Stage;
    employees: number;
    currency: Currency;
    primaryGoal: PrimaryGoal;
    riskTolerance: RiskTolerance;
  };
  assumptions: PlanAssumptions;
  snapshot: FinancialSnapshot;
  health: HealthScore;
  /** Key findings in plain sentences; the summary shown when no AI summary is available. */
  highlights: string[];
  allocation: Allocation;
  emergencyFund: EmergencyFund;
  recommendations: Recommendations;
  risks: Risk[];
  scenarios: Scenario[];
  contingency: ContingencyTier[];
  reviewSchedule: ReviewItem[];
}

export interface PlanAssumptions {
  growthPct: number;
  inflationPct: number;
  projectedRevenue: number;
  /** The net margin a healthy business in this industry typically aims for, in percent. */
  targetMarginPct: number;
  /** How the projection was built, in plain sentences. */
  notes: string[];
}

/** Where the business stands today, annualized. */
export interface FinancialSnapshot {
  revenue: number;
  expenses: number;
  netProfit: number;
  marginPct: number;
  monthlyExpenses: number;
  cashReserves: number;
  /**
   * Months of next year's running costs (all costs except direct costs) the reserves would
   * cover. Equal to the emergency fund's target months when there are no running costs.
   */
  cashCoverMonths: number;
  debtBalance: number;
  debtServicePctOfRevenue: number;
}

export type HealthLabel = 'strong' | 'stable' | 'watch' | 'critical';

export interface HealthScore {
  /** 0 to 100. */
  score: number;
  label: HealthLabel;
  components: HealthComponent[];
}

export interface HealthComponent {
  id: 'profitability' | 'liquidity' | 'leverage' | 'cost_structure';
  label: string;
  score: number;
  max: number;
  note: string;
}

export type BenchmarkStatus = 'below' | 'within' | 'above';

export interface AllocationLine {
  category: ExpenseCategory;
  label: string;
  /** This year's spend. */
  current: number;
  /** Next year's budget. */
  proposed: number;
  change: number;
  /** Null when there is no current spend to compare against. */
  changePct: number | null;
  /** Proposed budget as a share of projected revenue, in percent. */
  shareOfRevenuePct: number;
  /** Rule-of-thumb range for this category in this industry, as a share of revenue in percent. */
  benchmark: { lowPct: number; highPct: number };
  /** Where the current spend sits against the benchmark range. */
  status: BenchmarkStatus;
  /** Part of the change that is a recommended cutback (a positive amount). */
  cutback: number;
  /** Part of the change that is a recommended growth investment (a positive amount). */
  investment: number;
  /** Why the budget moves, in one sentence. */
  note: string;
}

export interface Allocation {
  projectedRevenue: number;
  lines: AllocationLine[];
  totals: { current: number; proposed: number; change: number };
  /**
   * How each unit of projected revenue is used. The five uses add up to projected revenue;
   * when costs exceed revenue the gap is reported as `shortfall` and the other uses of
   * surplus are zero.
   */
  uses: {
    operatingCosts: number;
    growthInvestment: number;
    emergencyFund: number;
    debtPaydown: number;
    retainedProfit: number;
    shortfall: number;
  };
}

export interface EmergencyFund {
  targetMonths: number;
  targetAmount: number;
  currentAmount: number;
  gap: number;
  fundedPct: number;
  annualContribution: number;
  monthlyContribution: number;
  /** Null when the fund is already full or nothing can be contributed this year. */
  monthsToTarget: number | null;
  /** Why the target is this many months. */
  rationale: string[];
}

export type Priority = 'high' | 'medium' | 'low';

export interface Recommendation {
  id: string;
  title: string;
  detail: string;
  /** Annual amount involved; null when the recommendation is not about a specific amount. */
  amount: number | null;
  priority: Priority;
}

export interface Recommendations {
  investments: Recommendation[];
  savings: Recommendation[];
  cutbacks: Recommendation[];
}

export type Severity = 'high' | 'medium' | 'low';

export interface Risk {
  id: string;
  title: string;
  severity: Severity;
  description: string;
  mitigation: string;
}

export interface Scenario {
  id: 'upside' | 'plan' | 'downside' | 'severe';
  label: string;
  /** Revenue against the plan, in percent (-15 means 15% below plan). */
  revenueChangePct: number;
  revenue: number;
  costs: number;
  netResult: number;
  marginPct: number;
  /** Months until cash reserves run out at this loss rate; null when the scenario is not loss-making. */
  runwayMonths: number | null;
}

export interface ContingencyTier {
  tier: 1 | 2 | 3;
  trigger: string;
  actions: string[];
  /** Annual cash the actions free up or make available. */
  amount: number;
}

export interface ReviewItem {
  cadence: 'monthly' | 'quarterly' | 'annually';
  title: string;
  checks: string[];
}
