import {
  money,
  pct,
  signedMoney,
  signedPct,
  type AllocationLine,
  type BudgetPlan,
} from '@budget-plan/shared';
import { Status } from '../components/badges.tsx';
import { Icon } from '../components/Icon.tsx';
import { SplitBar, type SplitPart } from '../components/SplitBar.tsx';
import { TableScroll } from '../components/TableScroll.tsx';

/** Where the money goes next year: the split of revenue, then every budget line. */
export function Allocation({ plan }: { plan: BudgetPlan }) {
  const { allocation, business } = plan;
  const { uses, totals, lines, projectedRevenue } = allocation;
  const fmt = (amount: number) => money(amount, business.currency);

  const parts: SplitPart[] = [
    {
      slot: 1,
      label: 'Operating costs',
      amount: uses.operatingCosts,
      display: fmt(uses.operatingCosts),
    },
    {
      slot: 2,
      label: 'Growth investment',
      amount: uses.growthInvestment,
      display: fmt(uses.growthInvestment),
    },
    {
      slot: 3,
      label: 'Emergency fund',
      amount: uses.emergencyFund,
      display: fmt(uses.emergencyFund),
    },
    {
      slot: 4,
      label: 'Extra debt payments',
      amount: uses.debtPaydown,
      display: fmt(uses.debtPaydown),
    },
    {
      slot: 5,
      label: 'Retained profit',
      amount: uses.retainedProfit,
      display: fmt(uses.retainedProfit),
    },
  ];

  return (
    <>
      <div className="card">
        {uses.shortfall > 0 ? (
          <p className="callout callout-critical">
            <Icon name="critical" />
            <span>
              Planned costs of {fmt(totals.proposed)} exceed projected revenue of{' '}
              {fmt(projectedRevenue)} by <strong>{fmt(uses.shortfall)}</strong>, after the cutbacks
              below. There is no surplus to invest or save until the budget breaks even.
            </span>
          </p>
        ) : (
          <SplitBar
            title={`How ${fmt(projectedRevenue)} of projected revenue is used`}
            parts={parts}
          />
        )}
      </div>

      <div className="card card-flush">
        <TableScroll label="Budget by category">
          <table className="data-table">
            <caption className="visually-hidden">
              Budget by category: this year, next year, and where next year sits against the
              reference range for the industry
            </caption>
            <thead>
              <tr>
                <th scope="col">Category</th>
                <th scope="col" className="num">
                  This year
                </th>
                <th scope="col" className="num">
                  Next year
                </th>
                <th scope="col" className="num">
                  Change
                </th>
                <th scope="col" className="num">
                  % of revenue
                </th>
                <th scope="col">Against reference range</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.category}>
                  <th scope="row">
                    <span className="line-label">{line.label}</span>
                    <span className="line-note">{line.note}</span>
                  </th>
                  <td className="num">{fmt(line.current)}</td>
                  <td className="num strong">{fmt(line.proposed)}</td>
                  <td className="num">
                    {signedMoney(line.change, business.currency)}
                    {line.changePct !== null && (
                      <span className="cell-note">{signedPct(line.changePct)}</span>
                    )}
                  </td>
                  <td className="num">{pct(line.shareOfRevenuePct)}</td>
                  <td>
                    <RangePosition line={line} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td className="num">{fmt(totals.current)}</td>
                <td className="num">{fmt(totals.proposed)}</td>
                <td className="num">{signedMoney(totals.change, business.currency)}</td>
                <td className="num">{pct((totals.proposed / projectedRevenue) * 100)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </TableScroll>
        <p className="fine-print card-foot">
          Reference ranges are rules of thumb for{' '}
          {plan.business.industry === 'other' ? 'small businesses' : 'the industry'}, as a share of
          revenue. They are not audited benchmarks.
        </p>
      </div>
    </>
  );
}

/**
 * Where a budget sits against its reference range. The range always fills the middle half of
 * the track, so the dot reads the same way on every row whatever the range is.
 */
function RangePosition({ line }: { line: AllocationLine }) {
  const share = line.shareOfRevenuePct;
  const { lowPct: low, highPct: high } = line.benchmark;
  const range = `${pct(low).replace('%', '')}–${pct(high)}`;

  let position: number;
  if (share < low) position = 25 * (share / low);
  else if (share <= high) position = high > low ? 25 + 50 * ((share - low) / (high - low)) : 50;
  else position = 75 + 25 * Math.min(1, (share - high) / high);
  position = Math.min(96, Math.max(4, position));

  return (
    <span className="range">
      <span className="range-track" aria-hidden="true">
        <span className="range-band" />
        <span className="range-dot" style={{ left: `${position}%` }} />
      </span>
      <span className="range-text">
        {share > high ? (
          <Status tone="warning">Above</Status>
        ) : (
          <span>{share < low ? 'Below' : 'Within'}</span>
        )}{' '}
        <span className="cell-note-inline">{range}</span>
      </span>
    </span>
  );
}
