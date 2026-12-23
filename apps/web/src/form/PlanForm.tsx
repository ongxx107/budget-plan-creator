import {
  AMOUNT_PERIODS,
  CURRENCIES,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_HINTS,
  EXPENSE_CATEGORY_LABELS,
  INDUSTRIES,
  INDUSTRY_LABELS,
  MARKET_OUTLOOKS,
  MARKET_OUTLOOK_LABELS,
  MAX_NOTES_LENGTH,
  PRIMARY_GOALS,
  PRIMARY_GOAL_LABELS,
  REVENUE_STABILITIES,
  REVENUE_STABILITY_LABELS,
  RISK_TOLERANCES,
  RISK_TOLERANCE_HINTS,
  RISK_TOLERANCE_LABELS,
  SAMPLE_INPUT,
  STAGES,
  STAGE_LABELS,
  money,
  pct,
  type AmountPeriod,
  type BudgetInput,
  type Currency,
  type ExpenseCategory,
  type MarketOutlook,
  type PrimaryGoal,
} from '@budget-plan/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon.tsx';
import { ChoiceField, SelectField, TextAreaField, TextField } from './fields.tsx';
import {
  EMPTY_VALUES,
  fromInput,
  summarize,
  validateForm,
  type FieldErrors,
  type FormValues,
} from './values.ts';

const STEPS = [
  {
    id: 'business',
    title: 'Business',
    heading: 'About the business',
    intro: 'The industry and stage set the reference ranges the plan compares your costs with.',
  },
  {
    id: 'financials',
    title: 'Financials',
    heading: 'Revenue, costs and cash',
    intro: 'Round figures are fine. Use your last 12 months or a typical month.',
  },
  {
    id: 'goals',
    title: 'Goals',
    heading: 'Goal and appetite for risk',
    intro: 'These decide how the plan splits any surplus between growth, reserves and debt.',
  },
  {
    id: 'market',
    title: 'Market',
    heading: 'Market conditions',
    intro: 'How you see the next 12 months. The plan gets more cautious as the outlook does.',
  },
] as const;

const CURRENCY_LABELS: Record<Currency, string> = {
  USD: 'USD – US dollar',
  EUR: 'EUR – Euro',
  GBP: 'GBP – British pound',
  CHF: 'CHF – Swiss franc',
  CAD: 'CAD – Canadian dollar',
  AUD: 'AUD – Australian dollar',
};

const CURRENCY_SYMBOLS: Record<Currency, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  CHF: 'CHF',
  CAD: 'CA$',
  AUD: 'A$',
};

const PERIOD_LABELS: Record<AmountPeriod, string> = { monthly: 'Per month', annual: 'Per year' };
const PERIOD_WORDS: Record<AmountPeriod, string> = { monthly: 'per month', annual: 'per year' };

const GOAL_DESCRIPTIONS: Record<PrimaryGoal, string> = {
  grow_revenue: 'More sales in the markets you already serve',
  expand_market: 'New regions, customer groups or product lines',
  improve_profitability: 'Keep more of what you already earn',
  build_reserves: 'A bigger cash cushion for slow months',
  reduce_debt: 'Lower loan balances and interest costs',
  stabilize: 'Steady the business before the next push',
};

const OUTLOOK_DESCRIPTIONS: Record<MarketOutlook, string> = {
  contracting: 'Demand is falling',
  uncertain: 'Hard to call either way',
  stable: 'Much like this year',
  expanding: 'Demand is growing',
};

interface PlanFormProps {
  values: FormValues;
  onChange: (values: FormValues) => void;
  onSubmit: (input: BudgetInput) => void;
  submitting: boolean;
  submitError: string | null;
  /** Whether the server will also ask the AI advisor; null while that is unknown. */
  aiEnabled: boolean | null;
}

export function PlanForm({
  values,
  onChange,
  onSubmit,
  submitting,
  submitError,
  aiEnabled,
}: PlanFormProps) {
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stepperRef = useRef<HTMLElement>(null);
  // Where focus should land after the next render: the step heading, or the first invalid field.
  const pendingFocus = useRef<'heading' | { field: string } | null>(null);

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    if (target === 'heading') {
      // A new step starts at its top, with the progress bar in view.
      stepperRef.current?.scrollIntoView({ block: 'start' });
      headingRef.current?.focus({ preventScroll: true });
    } else formRef.current?.querySelector<HTMLElement>(`[name="${target.field}"]`)?.focus();
  });

  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;
  const { business, financials, goals, market } = values;
  const symbol = CURRENCY_SYMBOLS[business.currency];
  const per = PERIOD_WORDS[financials.period];
  const totals = summarize(values);
  const isEmpty = JSON.stringify(values) === JSON.stringify(EMPTY_VALUES);

  function set<Section extends keyof FormValues>(
    section: Section,
    patch: Partial<FormValues[Section]>,
  ): void {
    onChange({ ...values, [section]: { ...values[section], ...patch } });
    clearErrors(Object.keys(patch).map((key) => `${section}.${key}`));
  }

  function setExpense(category: ExpenseCategory, text: string): void {
    onChange({
      ...values,
      financials: { ...financials, expenses: { ...financials.expenses, [category]: text } },
    });
    clearErrors([`financials.expenses.${category}`, 'financials.expenses']);
  }

  function clearErrors(paths: string[]): void {
    if (!paths.some((path) => path in errors)) return;
    setErrors(Object.fromEntries(Object.entries(errors).filter(([path]) => !paths.includes(path))));
  }

  function goTo(next: number): void {
    setStep(next);
    setErrors({});
    pendingFocus.current = 'heading';
  }

  function replaceValues(next: FormValues): void {
    onChange(next);
    goTo(0);
  }

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    if (submitting) return;
    const result = validateForm(values);

    if (!isLast) {
      // Only this step's fields have to be right to move on.
      const stepErrors = result.ok ? {} : errorsOfStep(result.errors, step);
      if (Object.keys(stepErrors).length === 0) return goTo(step + 1);
      return showErrors(stepErrors);
    }

    if (result.ok) return onSubmit(result.input);
    // A restored draft can have problems on an earlier step: go to the first one that does.
    const firstBad = STEPS.findIndex(
      (_, i) => Object.keys(errorsOfStep(result.errors, i)).length > 0,
    );
    setStep(firstBad);
    showErrors(errorsOfStep(result.errors, firstBad));
  }

  function showErrors(stepErrors: FieldErrors): void {
    setErrors(stepErrors);
    pendingFocus.current = { field: fieldToFocus(Object.keys(stepErrors)[0]) };
  }

  const errorCount = Object.keys(errors).length;

  return (
    <div className="form-page">
      <header className="form-intro">
        <h1>Plan next year&rsquo;s budget</h1>
        <p>
          Enter your figures and get a budget allocation, investment, savings and cutback
          recommendations, an emergency fund target and a risk plan, as a report you can share.
        </p>
        <div className="form-intro-actions">
          <button
            type="button"
            className="button button-quiet"
            onClick={() => replaceValues(fromInput(SAMPLE_INPUT))}
          >
            <Icon name="sample" />
            Load sample business
          </button>
          {!isEmpty && (
            <button
              type="button"
              className="button button-quiet"
              onClick={() => replaceValues(EMPTY_VALUES)}
            >
              Clear form
            </button>
          )}
        </div>
      </header>

      <nav ref={stepperRef} className="stepper-nav" aria-label="Steps">
        <ol className="stepper">
          {STEPS.map((each, i) => (
            <li
              key={each.id}
              className={i === step ? 'is-current' : i < step ? 'is-done' : undefined}
              aria-current={i === step ? 'step' : undefined}
            >
              {i < step ? (
                <button type="button" onClick={() => goTo(i)}>
                  <span className="stepper-mark">
                    <Icon name="check" />
                  </span>
                  <span className="stepper-title">{each.title}</span>
                </button>
              ) : (
                <span className="stepper-item">
                  <span className="stepper-mark">{i + 1}</span>
                  <span className="stepper-title">{each.title}</span>
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>

      <form ref={formRef} className="card form-card" noValidate onSubmit={handleSubmit}>
        <div className="form-card-head">
          <p className="eyebrow">
            Step {step + 1} of {STEPS.length}
          </p>
          <h2 ref={headingRef} tabIndex={-1}>
            {current.heading}
          </h2>
          <p className="form-card-intro">{current.intro}</p>
        </div>

        {errorCount > 0 && (
          <p className="callout callout-error" role="alert">
            <Icon name="alert" />
            {errorCount === 1
              ? 'One field needs another look.'
              : `${errorCount} fields need another look.`}
          </p>
        )}

        {current.id === 'business' && (
          <div className="form-grid">
            <div className="span-2">
              <TextField
                label="Business name"
                name="business.name"
                value={business.name}
                onChange={(name) => set('business', { name })}
                error={errors['business.name']}
                maxLength={80}
                autoComplete="organization"
              />
            </div>
            <SelectField
              label="Industry"
              name="business.industry"
              value={business.industry}
              onChange={(industry) => set('business', { industry })}
              options={INDUSTRIES}
              labels={INDUSTRY_LABELS}
            />
            <SelectField
              label="Stage"
              name="business.stage"
              value={business.stage}
              onChange={(stage) => set('business', { stage })}
              options={STAGES}
              labels={STAGE_LABELS}
            />
            <TextField
              label="Employees"
              name="business.employees"
              hint="Full-time equivalents, including you"
              value={business.employees}
              onChange={(employees) => set('business', { employees })}
              error={errors['business.employees']}
              numeric
            />
            <SelectField
              label="Currency"
              name="business.currency"
              value={business.currency}
              onChange={(currency) => set('business', { currency })}
              options={CURRENCIES}
              labels={CURRENCY_LABELS}
            />
          </div>
        )}

        {current.id === 'financials' && (
          <>
            <ChoiceField
              legend="My revenue and expense figures are"
              name="financials.period"
              variant="segments"
              value={financials.period}
              onChange={(period) => set('financials', { period })}
              options={AMOUNT_PERIODS}
              labels={PERIOD_LABELS}
            />
            <div className="form-grid">
              <TextField
                label={`Revenue ${per}`}
                name="financials.revenue"
                value={financials.revenue}
                onChange={(revenue) => set('financials', { revenue })}
                error={errors['financials.revenue']}
                prefix={symbol}
                numeric
              />
            </div>

            <fieldset className="form-group">
              <legend>Expenses {per}</legend>
              <p className="field-hint">Leave a field empty if you spend nothing there.</p>
              {errors['financials.expenses'] && (
                <p className="field-error">{errors['financials.expenses']}</p>
              )}
              <div className="form-grid">
                {EXPENSE_CATEGORIES.map((category) => (
                  <TextField
                    key={category}
                    label={EXPENSE_CATEGORY_LABELS[category]}
                    name={`financials.expenses.${category}`}
                    hint={EXPENSE_CATEGORY_HINTS[category]}
                    value={financials.expenses[category]}
                    onChange={(text) => setExpense(category, text)}
                    error={errors[`financials.expenses.${category}`]}
                    prefix={symbol}
                    numeric
                  />
                ))}
              </div>
              <dl className="running-total" aria-live="polite">
                <div>
                  <dt>Total expenses {per}</dt>
                  <dd>{money(totals.expenses, business.currency)}</dd>
                </div>
                <div>
                  <dt>
                    {totals.profit < 0 ? 'Loss' : 'Profit'} {per}
                  </dt>
                  <dd>
                    {money(Math.abs(totals.profit), business.currency)}
                    {totals.marginPct !== null && (
                      <span className="running-total-note">
                        {' '}
                        ({pct(totals.marginPct)} of revenue)
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </fieldset>

            <fieldset className="form-group">
              <legend>Cash and debt today</legend>
              <p className="field-hint">Balances as of now, not per month or year.</p>
              <div className="form-grid">
                <TextField
                  label="Cash reserves"
                  name="financials.cashReserves"
                  hint="Cash and savings you could use in an emergency"
                  value={financials.cashReserves}
                  onChange={(cashReserves) => set('financials', { cashReserves })}
                  error={errors['financials.cashReserves']}
                  prefix={symbol}
                  numeric
                />
                <TextField
                  label="Outstanding debt"
                  name="financials.debtBalance"
                  hint="Loans and credit lines still to repay"
                  value={financials.debtBalance}
                  onChange={(debtBalance) => set('financials', { debtBalance })}
                  error={errors['financials.debtBalance']}
                  prefix={symbol}
                  optional
                  numeric
                />
              </div>
            </fieldset>

            <fieldset className="form-group">
              <legend>The next 12 months</legend>
              <div className="form-grid">
                <TextField
                  label="Expected revenue change"
                  name="financials.expectedGrowthPct"
                  hint="Use a minus sign if you expect revenue to fall"
                  value={financials.expectedGrowthPct}
                  onChange={(expectedGrowthPct) => set('financials', { expectedGrowthPct })}
                  error={errors['financials.expectedGrowthPct']}
                  suffix="%"
                  numeric
                />
              </div>
              <ChoiceField
                legend="Revenue pattern"
                name="financials.revenueStability"
                value={financials.revenueStability}
                onChange={(revenueStability) => set('financials', { revenueStability })}
                options={REVENUE_STABILITIES}
                labels={REVENUE_STABILITY_LABELS}
              />
            </fieldset>
          </>
        )}

        {current.id === 'goals' && (
          <>
            <ChoiceField
              legend="Primary goal for the next 12 months"
              name="goals.primaryGoal"
              value={goals.primaryGoal}
              onChange={(primaryGoal) => set('goals', { primaryGoal })}
              options={PRIMARY_GOALS}
              labels={PRIMARY_GOAL_LABELS}
              descriptions={GOAL_DESCRIPTIONS}
            />
            <ChoiceField
              legend="Risk tolerance"
              name="goals.riskTolerance"
              value={goals.riskTolerance}
              onChange={(riskTolerance) => set('goals', { riskTolerance })}
              options={RISK_TOLERANCES}
              labels={RISK_TOLERANCE_LABELS}
              descriptions={RISK_TOLERANCE_HINTS}
            />
            <TextAreaField
              label="What should this budget make possible?"
              name="goals.notes"
              hint="Plans, hires, launches or constraints the advice should take into account."
              value={goals.notes}
              onChange={(notes) => set('goals', { notes })}
              error={errors['goals.notes']}
              maxLength={MAX_NOTES_LENGTH}
              optional
            />
          </>
        )}

        {current.id === 'market' && (
          <>
            <ChoiceField
              legend="Market outlook"
              name="market.outlook"
              value={market.outlook}
              onChange={(outlook) => set('market', { outlook })}
              options={MARKET_OUTLOOKS}
              labels={MARKET_OUTLOOK_LABELS}
              descriptions={OUTLOOK_DESCRIPTIONS}
              columns={4}
            />
            <div className="form-grid">
              <TextField
                label="Expected cost inflation"
                name="market.inflationPct"
                hint="How much you expect your costs to rise over the year"
                value={market.inflationPct}
                onChange={(inflationPct) => set('market', { inflationPct })}
                error={errors['market.inflationPct']}
                suffix="%"
                numeric
              />
            </div>
            <TextAreaField
              label="What is happening in your market?"
              name="market.notes"
              hint="Competitors, prices, regulation, customer demand."
              value={market.notes}
              onChange={(notes) => set('market', { notes })}
              error={errors['market.notes']}
              maxLength={MAX_NOTES_LENGTH}
              optional
            />
            <p className="privacy-note">
              Your figures are sent to this server to compute the plan
              {aiEnabled ? ', and to Anthropic’s Claude API to write the advice' : ''}. The server
              stores them only if you save the plan to an account. This form is kept in your browser
              so you can come back to it.
            </p>
          </>
        )}

        {submitError && (
          <p className="callout callout-error" role="alert">
            <Icon name="alert" />
            {submitError}
          </p>
        )}

        <div className="form-actions">
          {step > 0 && (
            <button
              type="button"
              className="button"
              disabled={submitting}
              onClick={() => goTo(step - 1)}
            >
              Back
            </button>
          )}
          <button type="submit" className="button button-primary" aria-disabled={submitting}>
            {isLast ? (submitting ? 'Building plan…' : 'Create budget plan') : 'Continue'}
          </button>
        </div>
      </form>
    </div>
  );
}

function errorsOfStep(errors: FieldErrors, step: number): FieldErrors {
  const prefix = `${STEPS[step].id}.`;
  return Object.fromEntries(Object.entries(errors).filter(([path]) => path.startsWith(prefix)));
}

/** The group error for expenses has no input of its own; its first field stands in. */
function fieldToFocus(path: string): string {
  return path === 'financials.expenses' ? 'financials.expenses.payroll' : path;
}
