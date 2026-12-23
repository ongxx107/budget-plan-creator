export { money, months, pct, round1, signedMoney, signedPct } from '@budget-plan/shared';

export function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
