import { useId, type CSSProperties } from 'react';

interface FieldShellProps {
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
}

/** Label, hint and error around one control, wired up for screen readers. */
function useFieldIds(hint?: string, error?: string) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return {
    id,
    hintId,
    errorId,
    describedBy: [hintId, errorId].filter(Boolean).join(' ') || undefined,
  };
}

function FieldLabel({
  htmlFor,
  label,
  optional,
}: {
  htmlFor: string;
  label: string;
  optional?: boolean;
}) {
  return (
    <label className="field-label" htmlFor={htmlFor}>
      {label}
      {optional && <span className="field-optional"> (optional)</span>}
    </label>
  );
}

function FieldNotes({
  hint,
  hintId,
  error,
  errorId,
}: {
  hint?: string;
  hintId?: string;
  error?: string;
  errorId?: string;
}) {
  return (
    <>
      {hint && (
        <p className="field-hint" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field-error" id={errorId}>
          {error}
        </p>
      )}
    </>
  );
}

interface TextFieldProps extends FieldShellProps {
  value: string;
  onChange: (value: string) => void;
  /** The dotted path of the field, so an error summary can move focus here. */
  name: string;
  /** Text shown inside the box before or after the value, such as "$" or "%". */
  prefix?: string;
  suffix?: string;
  numeric?: boolean;
  placeholder?: string;
  maxLength?: number;
  autoComplete?: string;
  type?: 'text' | 'email' | 'password';
}

export function TextField({
  label,
  hint,
  error,
  optional,
  value,
  onChange,
  name,
  prefix,
  suffix,
  numeric,
  placeholder,
  maxLength,
  autoComplete = 'off',
  type = 'text',
}: TextFieldProps) {
  const { id, hintId, errorId, describedBy } = useFieldIds(hint, error);
  return (
    <div className="field">
      <FieldLabel htmlFor={id} label={label} optional={optional} />
      <div className={`input-box${error ? ' is-invalid' : ''}`}>
        {prefix && (
          <span className="input-affix" aria-hidden="true">
            {prefix}
          </span>
        )}
        <input
          id={id}
          name={name}
          type={type}
          inputMode={numeric ? 'decimal' : undefined}
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          autoComplete={autoComplete}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
        {suffix && (
          <span className="input-affix" aria-hidden="true">
            {suffix}
          </span>
        )}
      </div>
      <FieldNotes hint={hint} hintId={hintId} error={error} errorId={errorId} />
    </div>
  );
}

interface SelectFieldProps<T extends string> extends FieldShellProps {
  value: T;
  onChange: (value: T) => void;
  name: string;
  options: readonly T[];
  labels: Record<T, string>;
}

export function SelectField<T extends string>({
  label,
  hint,
  error,
  value,
  onChange,
  name,
  options,
  labels,
}: SelectFieldProps<T>) {
  const { id, hintId, errorId, describedBy } = useFieldIds(hint, error);
  return (
    <div className="field">
      <FieldLabel htmlFor={id} label={label} />
      <div className={`input-box${error ? ' is-invalid' : ''}`}>
        <select
          id={id}
          name={name}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value as T)}
        >
          {options.map((option) => (
            <option key={option} value={option}>
              {labels[option]}
            </option>
          ))}
        </select>
      </div>
      <FieldNotes hint={hint} hintId={hintId} error={error} errorId={errorId} />
    </div>
  );
}

interface TextAreaFieldProps extends FieldShellProps {
  value: string;
  onChange: (value: string) => void;
  name: string;
  maxLength: number;
  placeholder?: string;
}

export function TextAreaField({
  label,
  hint,
  error,
  optional,
  value,
  onChange,
  name,
  maxLength,
  placeholder,
}: TextAreaFieldProps) {
  const { id, hintId, errorId, describedBy } = useFieldIds(hint, error);
  const remaining = maxLength - value.length;
  return (
    <div className="field">
      <FieldLabel htmlFor={id} label={label} optional={optional} />
      <textarea
        id={id}
        name={name}
        className={error ? 'is-invalid' : undefined}
        rows={4}
        value={value}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="field-foot">
        <FieldNotes hint={hint} hintId={hintId} error={error} errorId={errorId} />
        {/* Only worth showing once the limit is in sight. */}
        {remaining <= 200 && (
          <p className={`field-count${remaining < 0 ? ' is-over' : ''}`}>
            {remaining >= 0 ? `${remaining} characters left` : `${-remaining} characters over`}
          </p>
        )}
      </div>
    </div>
  );
}

interface ChoiceFieldProps<T extends string> {
  legend: string;
  hint?: string;
  name: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly T[];
  labels: Record<T, string>;
  /** A second line under each label. */
  descriptions?: Record<T, string>;
  /** `cards` for a few weighty choices; `segments` for a compact either-or. */
  variant?: 'cards' | 'segments';
  /** How many cards sit side by side on a wide screen. */
  columns?: number;
}

/** A radio group drawn as cards or as a segmented control. */
export function ChoiceField<T extends string>({
  legend,
  hint,
  name,
  value,
  onChange,
  options,
  labels,
  descriptions,
  variant = 'cards',
  columns = 3,
}: ChoiceFieldProps<T>) {
  const hintId = useId();
  return (
    <fieldset className="field choice-field" aria-describedby={hint ? hintId : undefined}>
      <legend className="field-label">{legend}</legend>
      {hint && (
        <p className="field-hint" id={hintId}>
          {hint}
        </p>
      )}
      <div
        className={variant === 'cards' ? 'choice-cards' : 'choice-segments'}
        style={variant === 'cards' ? ({ '--columns': columns } as CSSProperties) : undefined}
      >
        {options.map((option) => (
          <label key={option} className="choice">
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            <span className="choice-body">
              <span className="choice-label">{labels[option]}</span>
              {descriptions && <span className="choice-description">{descriptions[option]}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
