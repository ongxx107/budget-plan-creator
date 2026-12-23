import type { Currency } from './input.js';

// One set of formatters for the reports and the web app, so a figure reads the same everywhere.

const moneyFormatters = new Map<Currency, Intl.NumberFormat>();

/** A whole-unit amount with its currency symbol: `$12,400`. Budgets don't need cents. */
export function money(amount: number, currency: Currency): string {
  let formatter = moneyFormatters.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    });
    moneyFormatters.set(currency, formatter);
  }
  // Round first so -0.4 prints as "$0", not "-$0".
  return formatter.format(Math.round(amount) || 0);
}

/** A signed amount for changes: `+$1,200`, `-$800`, `$0`. */
export function signedMoney(amount: number, currency: Currency): string {
  const rounded = Math.round(amount) || 0;
  return rounded > 0 ? `+${money(rounded, currency)}` : money(rounded, currency);
}

const numberFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

/** `12.5%`; whole numbers print without a decimal. */
export function pct(value: number): string {
  return `${numberFormatter.format(round1(value))}%`;
}

export function signedPct(value: number): string {
  return value > 0 ? `+${pct(value)}` : pct(value);
}

/** `1 month`, `3.5 months`. */
export function months(value: number): string {
  const rounded = round1(value);
  return `${numberFormatter.format(rounded)} ${rounded === 1 ? 'month' : 'months'}`;
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10 || 0;
}
