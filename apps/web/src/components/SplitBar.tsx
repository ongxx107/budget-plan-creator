import { pct } from '@budget-plan/shared';

export interface SplitPart {
  /** Which palette slot the part wears. Fixed per part, so a part keeps its colour when others drop out. */
  slot: 1 | 2 | 3 | 4 | 5;
  label: string;
  amount: number;
  /** The amount, formatted. */
  display: string;
}

interface SplitBarProps {
  title: string;
  parts: SplitPart[];
}

/**
 * One whole split into a few parts: a tall segmented bar with a legend that doubles as the
 * table of exact values. Parts of zero are left out.
 */
export function SplitBar({ title, parts }: SplitBarProps) {
  const shown = parts.filter((part) => part.amount > 0);
  const total = shown.reduce((sum, part) => sum + part.amount, 0);
  if (total <= 0) return null;

  const segments = shown.map((part, index) => {
    const before = shown.slice(0, index).reduce((sum, earlier) => sum + earlier.amount, 0);
    const share = (part.amount / total) * 100;
    // Where the segment's centre sits along the bar, so its tooltip can open towards the middle.
    const middle = (before / total) * 100 + share / 2;
    return { ...part, share, middle };
  });
  const summary = segments.map((part) => `${part.label} ${pct(part.share)}`).join(', ');

  return (
    <figure className="split">
      <figcaption className="split-title">{title}</figcaption>
      <div className="split-bar" role="img" aria-label={`${title}: ${summary}`}>
        {segments.map((part) => (
          <div
            key={part.label}
            className={`split-segment series-${part.slot}`}
            style={{ flexGrow: part.amount }}
          >
            {/* A label only where the segment is wide enough to hold it. */}
            {part.share >= 8 && <span className="split-segment-label">{pct(part.share)}</span>}
            <span className={`tooltip ${part.middle > 50 ? 'tooltip-end' : 'tooltip-start'}`}>
              <strong>{part.label}</strong>
              {part.display} · {pct(part.share)}
            </span>
          </div>
        ))}
      </div>
      <ul className="split-legend">
        {segments.map((part) => (
          <li key={part.label}>
            <span className={`swatch series-${part.slot}`} aria-hidden="true" />
            <span className="split-legend-label">{part.label}</span>
            <span className="split-legend-figures">
              <span className="split-legend-amount">{part.display}</span>
              <span className="split-legend-share">{pct(part.share)}</span>
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
