import {
  money,
  months,
  pct,
  signedPct,
  type AdvisorInsights,
  type BudgetPlan,
} from '@budget-plan/shared';
import { SeverityStatus, SourceTag } from '../components/badges.tsx';
import { TableScroll } from '../components/TableScroll.tsx';

interface RisksProps {
  plan: BudgetPlan;
  insights: AdvisorInsights | null;
}

/** What could go wrong, what it would cost, and what to do at each level of trouble. */
export function Risks({ plan, insights }: RisksProps) {
  const fmt = (amount: number) => money(amount, plan.business.currency);

  return (
    <>
      {plan.risks.length === 0 ? (
        <p className="card muted">No material risks stand out from the figures you entered.</p>
      ) : (
        <ul className="risk-list">
          {plan.risks.map((risk) => (
            <li key={risk.id} className="card">
              <h3>{risk.title}</h3>
              <SeverityStatus severity={risk.severity} />
              <p>{risk.description}</p>
              <p>
                <span className="lead-in">Mitigation:</span> {risk.mitigation}
              </p>
            </li>
          ))}
        </ul>
      )}

      {insights && insights.riskCommentary.length > 0 && (
        <section className="card" aria-labelledby="risk-commentary-title">
          <div className="card-head">
            <h3 id="risk-commentary-title">What the advisor would watch</h3>
            <SourceTag source="ai" />
          </div>
          <ul className="commentary">
            {insights.riskCommentary.map((item) => (
              <li key={item.risk}>
                <h4>{item.risk}</h4>
                <p>{item.insight}</p>
                <p>
                  <span className="lead-in">If it happens:</span> {item.contingency}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card card-flush" aria-labelledby="scenarios-title">
        <div className="card-pad">
          <h3 id="scenarios-title">Scenarios</h3>
          <p className="muted">
            What the planned budget earns or loses if revenue lands above or below plan. Direct
            costs move with revenue; every other budget is held as planned.
          </p>
        </div>
        <TableScroll label="Scenarios">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Scenario</th>
                <th scope="col" className="num">
                  Revenue vs plan
                </th>
                <th scope="col" className="num">
                  Revenue
                </th>
                <th scope="col" className="num">
                  Costs
                </th>
                <th scope="col" className="num">
                  Net result
                </th>
                <th scope="col" className="num">
                  Margin
                </th>
                <th scope="col" className="num">
                  Cash lasts
                </th>
              </tr>
            </thead>
            <tbody>
              {plan.scenarios.map((scenario) => (
                <tr
                  key={scenario.id}
                  className={scenario.id === 'plan' ? 'is-reference' : undefined}
                >
                  <th scope="row">{scenario.label}</th>
                  <td className="num">
                    {scenario.revenueChangePct === 0
                      ? 'On plan'
                      : signedPct(scenario.revenueChangePct)}
                  </td>
                  <td className="num">{fmt(scenario.revenue)}</td>
                  <td className="num">{fmt(scenario.costs)}</td>
                  <td className="num strong">{fmt(scenario.netResult)}</td>
                  <td className="num">{pct(scenario.marginPct)}</td>
                  <td className="num">
                    {scenario.runwayMonths === null ? 'No loss' : months(scenario.runwayMonths)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </section>

      <section aria-labelledby="contingency-title">
        <h3 id="contingency-title" className="subsection-title">
          Contingency tiers
        </h3>
        <ol className="tier-list">
          {plan.contingency.map((tier) => (
            <li key={tier.tier} className="card">
              <p className="eyebrow">Tier {tier.tier}</p>
              <p className="tier-amount">Up to {fmt(tier.amount)}</p>
              <p className="tier-trigger">
                <span className="lead-in">When:</span> {tier.trigger}
              </p>
              <ul className="bullets">
                {tier.actions.map((action) => (
                  <li key={action}>{action}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
