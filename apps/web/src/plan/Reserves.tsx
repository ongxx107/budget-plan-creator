import { money, months, pct, type BudgetPlan } from '@budget-plan/shared';
import { Meter } from '../components/Meter.tsx';

/** The emergency fund: how full it is, what the plan adds, and why the target is what it is. */
export function Reserves({ plan }: { plan: BudgetPlan }) {
  const fund = plan.emergencyFund;
  const fmt = (amount: number) => money(amount, plan.business.currency);

  const pace =
    fund.gap === 0
      ? 'The fund is full'
      : fund.monthsToTarget === null
        ? 'No surplus to transfer this year'
        : `Full in about ${months(fund.monthsToTarget)}`;

  return (
    <div className="card reserves">
      <div className="reserves-main">
        <div className="meter-block">
          <div className="meter-head">
            <span>Funded</span>
            <span className="meter-value">{pct(fund.fundedPct)}</span>
          </div>
          <Meter
            label="Emergency fund funded"
            value={fund.fundedPct}
            max={100}
            valueText={`${pct(fund.fundedPct)}: ${fmt(fund.currentAmount)} of ${fmt(fund.targetAmount)}`}
          />
          <p className="meter-caption">
            {fmt(fund.currentAmount)} of {fmt(fund.targetAmount)}
          </p>
        </div>
        <dl className="stat-row">
          <div>
            <dt>Target</dt>
            <dd>{fmt(fund.targetAmount)}</dd>
            <dd className="stat-detail">{months(fund.targetMonths)} of running costs</dd>
          </div>
          <div>
            <dt>Reserves today</dt>
            <dd>{fmt(fund.currentAmount)}</dd>
          </div>
          <div>
            <dt>Gap</dt>
            <dd>{fmt(fund.gap)}</dd>
          </div>
          <div>
            <dt>Monthly transfer</dt>
            <dd>{fmt(fund.monthlyContribution)}</dd>
            <dd className="stat-detail">{pace}</dd>
          </div>
        </dl>
      </div>
      <div className="reserves-why">
        <h3>How the target is set</h3>
        <ul className="bullets">
          {fund.rationale.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
