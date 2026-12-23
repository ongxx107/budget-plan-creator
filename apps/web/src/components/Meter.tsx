interface MeterProps {
  /** What is being measured, for screen readers. */
  label: string;
  value: number;
  max: number;
  /** How a screen reader should say the value, e.g. "21 of 25". */
  valueText: string;
}

/** A thin bar showing how much of a whole has been reached. */
export function Meter({ label, value, max, valueText }: MeterProps) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div
      className="meter"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(max, Math.max(0, value))}
      aria-valuetext={valueText}
    >
      <div className="meter-fill" style={{ width: `${share * 100}%` }} />
    </div>
  );
}
