import {
  comparePlans,
  money,
  months,
  signedMoney,
  type ComparisonUnit,
  type Currency,
  type PlanVersionDetail,
  type SavedPlanDetail,
} from '@budget-plan/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { HealthStatus } from '../components/badges.tsx';
import { Icon } from '../components/Icon.tsx';
import { TableScroll } from '../components/TableScroll.tsx';
import { formatDate, formatDateTime } from '../format.ts';

function formatValue(unit: ComparisonUnit, value: number, currency: Currency): string {
  if (unit === 'money') return money(value, currency);
  return unit === 'months' ? months(value) : String(value);
}

function formatChange(unit: ComparisonUnit, change: number, currency: Currency): string {
  if (unit === 'money') return signedMoney(change, currency);
  const sign = change > 0 ? '+' : '';
  if (unit === 'months') return sign + months(change);
  return `${sign}${change} ${Math.abs(change) === 1 ? 'point' : 'points'}`;
}

function Change({
  unit,
  change,
  currency,
}: {
  unit: ComparisonUnit;
  change: number;
  currency: Currency;
}) {
  // Rounded as it is shown, so a change too small to show does not read as "+$0".
  const shown = unit === 'money' ? Math.round(change) : change;
  if (shown === 0) return <span className="cell-note-inline">No change</span>;
  return formatChange(unit, change, currency);
}

/** What moved between a version and the one saved before it. */
export function Comparison({
  previous,
  current,
}: {
  previous: PlanVersionDetail;
  current: PlanVersionDetail;
}) {
  const { sameCurrency, headline, categories } = comparePlans(previous.plan, current.plan);
  const { currency } = current.plan.business;
  const before = `Version ${previous.number}`;
  const after = `Version ${current.number}`;
  const moved =
    headline.some((row) => row.change !== 0) || categories.some((row) => row.change !== 0);

  return (
    <section className="card card-flush" aria-labelledby="comparison-title">
      <div className="card-pad">
        <h3 id="comparison-title">What changed since version {previous.number}</h3>
        <p className="muted">
          Version {previous.number} was saved on {formatDate(previous.createdAt)}. Amounts are for
          the year being planned.
        </p>
        {!sameCurrency && (
          <p className="callout callout-warning">
            <Icon name="alert" />
            Version {previous.number} is in {previous.plan.business.currency} and version{' '}
            {current.number} is in {currency}, so their amounts cannot be compared. Only the figures
            without a currency are shown.
          </p>
        )}
        {!moved && sameCurrency && (
          <p>
            None of the figures moved. The versions differ only in details that do not change the
            numbers, such as notes.
          </p>
        )}
      </div>

      {(moved || !sameCurrency) && (
        <TableScroll>
          <table className="data-table data-table-compact">
            <caption className="visually-hidden">
              Headline figures of version {previous.number} and version {current.number}
            </caption>
            <thead>
              <tr>
                <th scope="col">Figure</th>
                <th scope="col" className="num earlier">
                  {before}
                </th>
                <th scope="col" className="num">
                  {after}
                </th>
                <th scope="col" className="num">
                  Change
                </th>
              </tr>
            </thead>
            <tbody>
              {headline.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.label}</th>
                  <td className="num earlier">{formatValue(row.unit, row.previous, currency)}</td>
                  <td className="num">{formatValue(row.unit, row.current, currency)}</td>
                  <td className="num strong">
                    <Change unit={row.unit} change={row.change} currency={currency} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}

      {moved && categories.length > 0 && (
        <>
          <h4 className="subsection-title table-title">Budget by category</h4>
          <TableScroll>
            <table className="data-table data-table-compact">
              <caption className="visually-hidden">
                Budget by category in version {previous.number} and version {current.number}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col" className="num earlier">
                    {before}
                  </th>
                  <th scope="col" className="num">
                    {after}
                  </th>
                  <th scope="col" className="num">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody>
                {categories.map((row) => (
                  <tr key={row.category}>
                    <th scope="row">{row.label}</th>
                    <td className="num earlier">{money(row.previous, currency)}</td>
                    <td className="num">{money(row.current, currency)}</td>
                    <td className="num strong">
                      <Change unit="money" change={row.change} currency={currency} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </>
      )}
    </section>
  );
}

/** Every saved version of the plan, newest first, with a way to open each. */
export function Versions({
  plan,
  viewing,
  viewingHasAdvice,
}: {
  plan: SavedPlanDetail;
  /** The number of the version on screen. */
  viewing: number;
  /** Advice may have been added to the version on screen after the list was loaded. */
  viewingHasAdvice: boolean;
}) {
  return (
    <section className="card card-flush" aria-labelledby="versions-title">
      <div className="card-pad">
        <h3 id="versions-title">All versions</h3>
      </div>
      <TableScroll>
        <table className="data-table">
          <caption className="visually-hidden">Saved versions of this plan, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Version</th>
              <th scope="col">Saved</th>
              <th scope="col">Note</th>
              <th scope="col">Financial health</th>
              <th scope="col" className="num">
                Projected revenue
              </th>
              <th scope="col" className="num">
                Planned result
              </th>
              <th scope="col">AI advice</th>
            </tr>
          </thead>
          <tbody>
            {plan.versions.map((version) => {
              const { figures, number } = version;
              const current = number === viewing;
              const hasAdvice = current ? viewingHasAdvice : version.hasInsights;
              return (
                <tr key={number} className={current ? 'is-reference' : undefined}>
                  <th scope="row">
                    {current ? (
                      <>
                        <span aria-current="true">Version {number}</span>
                        <span className="cell-note">On screen</span>
                      </>
                    ) : (
                      <Link to={`/plans/${plan.id}/versions/${number}`}>Version {number}</Link>
                    )}
                  </th>
                  <td>{formatDateTime(version.createdAt)}</td>
                  <td>{version.note ?? <span className="cell-note-inline">None</span>}</td>
                  <td>
                    <span className="score">{figures.healthScore}</span>
                    <HealthStatus label={figures.healthLabel} />
                  </td>
                  <td className="num">{money(figures.projectedRevenue, figures.currency)}</td>
                  <td className="num">
                    {money(figures.plannedResult, figures.currency)}
                    {figures.plannedResult < 0 && <span className="cell-note">Shortfall</span>}
                  </td>
                  <td>{hasAdvice ? 'Included' : 'Not included'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableScroll>
    </section>
  );
}

/** Deleting takes the plan and its whole history, so it asks first. */
export function DeletePlan({
  name,
  versionCount,
  onDelete,
}: {
  name: string;
  versionCount: number;
  /** Resolves with a message when the plan could not be deleted. */
  onDelete: () => Promise<string | null>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  if (!confirming) {
    return (
      <div className="delete-plan">
        <button type="button" className="button button-danger" onClick={() => setConfirming(true)}>
          Delete this plan
        </button>
      </div>
    );
  }

  async function confirm(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const message = await onDelete();
    // Without a message the plan is gone, and this page with it.
    if (message === null) return;
    setFailure(message);
    setBusy(false);
  }

  return (
    <div className="delete-plan delete-plan-confirm" role="group" aria-label="Delete this plan">
      <p>
        Delete <strong>{name}</strong> and{' '}
        {versionCount === 1 ? 'its saved version' : `all ${versionCount} of its saved versions`}?
        This cannot be undone.
      </p>
      <div className="delete-plan-actions">
        <button
          type="button"
          className="button button-danger-solid"
          aria-disabled={busy}
          onClick={() => void confirm()}
        >
          {busy ? 'Deleting…' : 'Delete plan'}
        </button>
        {/* Focus lands on the way out, so a stray Enter does not delete. */}
        <button type="button" className="button" autoFocus onClick={() => setConfirming(false)}>
          Cancel
        </button>
      </div>
      {failure && (
        <p className="plan-bar-error" role="alert">
          <Icon name="alert" />
          {failure}
        </p>
      )}
    </div>
  );
}
