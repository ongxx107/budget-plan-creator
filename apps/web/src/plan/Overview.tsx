import { money, months, pct, signedMoney, signedPct, type BudgetPlan } from '@budget-plan/shared';
import { HealthStatus, SourceTag } from '../components/badges.tsx';
import { Meter } from '../components/Meter.tsx';

/** The headline of the plan: health score, the four figures that matter most, key findings. */
export function Overview({ plan }: { plan: BudgetPlan }) {
  const { health, allocation, snapshot, assumptions, emergencyFund, business } = plan;
  const fmt = (amount: number) => money(amount, business.currency);
  const plannedResult = allocation.projectedRevenue - allocation.totals.proposed;

  return (
    <>
      <div className="overview-grid">
        <section className="card health-card" aria-labelledby="health-title">
          <h3 id="health-title">Financial health</h3>
          <p className="hero-figure">
            <span className="hero-number">{health.score}</span>
            <span className="hero-unit"> / 100</span>
          </p>
          <HealthStatus label={health.label} />
          <ul className="health-parts">
            {health.components.map((part) => (
              <li key={part.id}>
                <div className="health-part-head">
                  <span>{part.label}</span>
                  <span className="health-part-score">
                    {part.score} / {part.max}
                  </span>
                </div>
                <Meter
                  label={part.label}
                  value={part.score}
                  max={part.max}
                  valueText={`${part.score} of ${part.max}`}
                />
                <p className="health-part-note">{part.note}</p>
              </li>
            ))}
          </ul>
        </section>

        <div className="overview-side">
          <dl className="kpi-grid">
            <Kpi
              label="Projected revenue"
              value={fmt(allocation.projectedRevenue)}
              detail={`${signedPct(assumptions.growthPct)} on ${fmt(snapshot.revenue)} this year`}
            />
            <Kpi
              label="Planned spending"
              value={fmt(allocation.totals.proposed)}
              detail={`${signedMoney(allocation.totals.change, business.currency)} on this year`}
            />
            <Kpi
              label={plannedResult < 0 ? 'Planned shortfall' : 'Planned result'}
              value={fmt(Math.abs(plannedResult))}
              detail={`${pct(Math.abs(plannedResult / allocation.projectedRevenue) * 100)} of revenue, before reserves and debt`}
            />
            <Kpi
              label="Cash cover"
              value={months(snapshot.cashCoverMonths)}
              detail={`Target ${months(emergencyFund.targetMonths)} of running costs`}
            />
          </dl>

          <section className="card" aria-labelledby="findings-title">
            <div className="card-head">
              <h3 id="findings-title">Key findings</h3>
              <SourceTag source="rules" />
            </div>
            <ul className="bullets">
              {plan.highlights.map((highlight) => (
                <li key={highlight}>{highlight}</li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

function Kpi({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="card kpi">
      <dt>{label}</dt>
      <dd>
        <span className="kpi-value">{value}</span>
        <span className="kpi-detail">{detail}</span>
      </dd>
    </div>
  );
}
