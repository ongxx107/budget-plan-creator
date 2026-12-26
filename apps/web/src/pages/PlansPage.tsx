import { INDUSTRY_LABELS, money, STAGE_LABELS, type SavedPlanSummary } from '@budget-plan/shared';
import { Link, useNavigate } from 'react-router';
import { listSavedPlans } from '../api.ts';
import { HealthStatus } from '../components/badges.tsx';
import { TableScroll } from '../components/TableScroll.tsx';
import { formatDate } from '../format.ts';
import { usePlanner } from '../planner/planner.ts';
import { PageLoading, PageMessage } from './PageMessage.tsx';
import { useLoad } from './useLoad.ts';

/** The plans saved to the account, latest first. */
export function PlansPage() {
  const plans = useLoad(listSavedPlans);
  const { startNew } = usePlanner();
  const navigate = useNavigate();

  if (plans.status === 'loading') return <PageLoading what="your plans" />;
  if (plans.status === 'error') {
    return <PageMessage title="Your plans could not be loaded">{plans.message}</PageMessage>;
  }

  function newPlan(): void {
    startNew();
    void navigate('/');
  }

  return (
    <div className="plans-page">
      <header className="page-head">
        <div>
          <h1>My plans</h1>
          <p>Each plan keeps every version you save, so you can see what changed and when.</p>
        </div>
        <button type="button" className="button button-primary" onClick={newPlan}>
          New plan
        </button>
      </header>

      {plans.data.length === 0 ? (
        <div className="card empty-state">
          <h2>No saved plans yet</h2>
          <p>Create a budget plan and save it. It will be listed here with its history.</p>
          <Link className="button" to="/">
            Go to the planner
          </Link>
        </div>
      ) : (
        <div className="card card-flush">
          <TableScroll>
            <table className="data-table">
              <caption className="visually-hidden">
                Saved plans, with the figures of each plan’s latest version
              </caption>
              <thead>
                <tr>
                  <th scope="col">Plan</th>
                  <th scope="col">Financial health</th>
                  <th scope="col" className="num">
                    Projected revenue
                  </th>
                  <th scope="col" className="num">
                    Planned result
                  </th>
                  <th scope="col" className="num">
                    Versions
                  </th>
                  <th scope="col">Last saved</th>
                </tr>
              </thead>
              <tbody>
                {plans.data.map((plan) => (
                  <PlanRow key={plan.id} plan={plan} />
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
    </div>
  );
}

function PlanRow({ plan }: { plan: SavedPlanSummary }) {
  const { figures } = plan.latest;
  return (
    <tr>
      <th scope="row">
        <Link to={`/plans/${plan.id}`}>{plan.name}</Link>
        <span className="line-note">
          {INDUSTRY_LABELS[figures.industry]} · {STAGE_LABELS[figures.stage]}
        </span>
      </th>
      <td>
        <span className="score">{figures.healthScore}</span>
        <HealthStatus label={figures.healthLabel} />
      </td>
      <td className="num">{money(figures.projectedRevenue, figures.currency)}</td>
      <td className="num">
        {money(figures.plannedResult, figures.currency)}
        {figures.plannedResult < 0 && <span className="cell-note">Shortfall</span>}
      </td>
      <td className="num">{plan.versionCount}</td>
      <td>{formatDate(plan.updatedAt)}</td>
    </tr>
  );
}
