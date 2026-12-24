import { SAMPLE_INPUT } from '@budget-plan/shared';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_VALUES,
  fromInput,
  loadDraft,
  parseNumber,
  saveDraft,
  summarize,
  validateForm,
} from './values.ts';

const SAMPLE_VALUES = fromInput(SAMPLE_INPUT);

describe('parseNumber', () => {
  it.each([
    ['82000', 82_000],
    ['82,000', 82_000],
    ['$82 000', 82_000],
    ['€1,250.50', 1250.5],
    ['18%', 18],
    ['-5', -5],
    ['.5', 0.5],
    ['3.', 3],
  ])('reads %s as %d', (text, expected) => {
    expect(parseNumber(text)).toBe(expected);
  });

  it('reads empty text as nothing entered', () => {
    expect(parseNumber('')).toBeUndefined();
    expect(parseNumber('  ')).toBeUndefined();
  });

  it.each(['abc', '12abc', '1e5', '1.2.3', '--5', 'Infinity'])('rejects %s', (text) => {
    expect(parseNumber(text)).toBeNaN();
  });
});

describe('validateForm', () => {
  it('turns the form of the sample business back into the sample input', () => {
    expect(validateForm(SAMPLE_VALUES)).toEqual({ ok: true, input: SAMPLE_INPUT });
  });

  it('treats empty expense and debt fields as zero', () => {
    const result = validateForm({
      ...SAMPLE_VALUES,
      financials: { ...SAMPLE_VALUES.financials, debtBalance: '' },
    });

    expect(result.ok && result.input.financials.debtBalance).toBe(0);
    expect(result.ok && result.input.financials.expenses.rnd).toBe(0);
  });

  it('says what to enter in each empty required field, in the order of the form', () => {
    const result = validateForm(EMPTY_VALUES);

    expect(result).toEqual({
      ok: false,
      errors: {
        'business.name': 'Enter the business name',
        'business.employees': 'Enter the number of employees (0 if it is just you)',
        'financials.revenue': 'Enter your revenue',
        'financials.expenses': 'Enter at least one expense',
        'financials.cashReserves': 'Enter your cash reserves (0 if none)',
        'financials.expectedGrowthPct': 'Enter the change you expect (0 for no change)',
      },
    });
    expect(Object.keys(result.ok ? {} : result.errors)[0]).toBe('business.name');
  });

  it('reports text that is not a number and values out of range', () => {
    const result = validateForm({
      ...SAMPLE_VALUES,
      business: { ...SAMPLE_VALUES.business, employees: '2.5' },
      financials: {
        ...SAMPLE_VALUES.financials,
        revenue: 'lots',
        expectedGrowthPct: '900',
        expenses: { ...SAMPLE_VALUES.financials.expenses, rent: '-100' },
      },
    });

    expect(result).toEqual({
      ok: false,
      errors: {
        'business.employees': 'Enter a whole number',
        'financials.revenue': 'Enter a number',
        'financials.expenses.rent': 'Cannot be negative',
        'financials.expectedGrowthPct': 'Must be 500% or less',
      },
    });
  });

  it('asks for amounts of 1 or more where smaller ones would round to nothing', () => {
    const result = validateForm({
      ...SAMPLE_VALUES,
      financials: {
        ...SAMPLE_VALUES.financials,
        revenue: '0.4',
        expenses: { ...EMPTY_VALUES.financials.expenses, payroll: '.5', rent: '0.25' },
      },
    });

    expect(result).toEqual({
      ok: false,
      errors: {
        'financials.revenue': 'Enter a revenue of 1 or more',
        'financials.expenses': 'Enter at least one expense of 1 or more',
      },
    });
  });

  it('points at the expected change when it would leave no revenue next year', () => {
    const financials = {
      ...SAMPLE_VALUES.financials,
      period: 'annual' as const,
      revenue: '4',
      expectedGrowthPct: '-90',
    };

    expect(validateForm({ ...SAMPLE_VALUES, financials })).toEqual({
      ok: false,
      errors: {
        'financials.expectedGrowthPct':
          "Next year's revenue would round to zero. Enter a smaller fall.",
      },
    });
    // The same figures per month are 48 a year, which leaves 5.
    expect(
      validateForm({ ...SAMPLE_VALUES, financials: { ...financials, period: 'monthly' } }).ok,
    ).toBe(true);
  });
});

describe('summarize', () => {
  it('adds up what has been typed so far', () => {
    expect(summarize(SAMPLE_VALUES)).toEqual({
      revenue: 82_000,
      expenses: 77_300,
      profit: 4_700,
      marginPct: (4_700 / 82_000) * 100,
    });
  });

  it('ignores fields that are empty or not numbers yet', () => {
    const half = {
      ...EMPTY_VALUES,
      financials: {
        ...EMPTY_VALUES.financials,
        expenses: {
          ...EMPTY_VALUES.financials.expenses,
          payroll: '1,000',
          rent: 'abc',
          other: '-',
        },
      },
    };

    expect(summarize(half)).toEqual({ revenue: 0, expenses: 1000, profit: -1000, marginPct: null });
  });
});

describe('draft', () => {
  it('starts empty', () => {
    expect(loadDraft()).toEqual(EMPTY_VALUES);
  });

  it('restores what was saved', () => {
    saveDraft(SAMPLE_VALUES);

    expect(loadDraft()).toEqual(SAMPLE_VALUES);
  });

  it('keeps the usable parts of stored data it does not recognise', () => {
    window.localStorage.setItem(
      'budget-plan-creator:draft:v1',
      JSON.stringify({
        business: { name: 'Corner Shop', industry: 'space-mining', employees: 4 },
        financials: { revenue: '5000', expenses: 'none' },
        goals: null,
      }),
    );

    const draft = loadDraft();

    expect(draft.business.name).toBe('Corner Shop');
    expect(draft.business.industry).toBe(EMPTY_VALUES.business.industry);
    expect(draft.business.employees).toBe('');
    expect(draft.financials.revenue).toBe('5000');
    expect(draft.financials.expenses).toEqual(EMPTY_VALUES.financials.expenses);
    expect(draft.goals).toEqual(EMPTY_VALUES.goals);
  });

  it('falls back to an empty form when the stored data is not JSON', () => {
    window.localStorage.setItem('budget-plan-creator:draft:v1', '{not json');

    expect(loadDraft()).toEqual(EMPTY_VALUES);
  });
});
