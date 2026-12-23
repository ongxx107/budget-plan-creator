import type {
  BudgetInput,
  BudgetPlan,
  PlanVersionDetail,
  SavedPlanSummary,
} from '@budget-plan/shared';
import { createContext, use } from 'react';
import type { FormValues } from '../form/values.ts';
import type { AdvisorState } from '../plan/advisor.ts';

/** The saved plan the next save adds a version to. */
export interface SaveTarget {
  planId: string;
  name: string;
  versionCount: number;
}

/** A version of a saved plan. */
export interface SavedRef {
  planId: string;
  number: number;
  name: string;
  hasInsights: boolean;
}

export type SaveState =
  { status: 'idle' } | { status: 'saving' } | { status: 'error'; message: string };

export interface PlannerValue {
  values: FormValues;
  /** The plan on screen and the input it was computed from; null while the form is shown. */
  session: { input: BudgetInput; plan: BudgetPlan } | null;
  submitting: boolean;
  submitError: string | null;
  advisor: AdvisorState;
  /** Null: the next save creates a new plan. */
  target: SaveTarget | null;
  /** The saved version the plan on screen is; null while it has changes that are not saved. */
  saved: SavedRef | null;
  saveState: SaveState;
  change: (values: FormValues) => void;
  submit: (input: BudgetInput) => Promise<void>;
  /** Back from the plan to the form. */
  edit: () => void;
  retryAdvisor: () => void;
  /** Saves the plan on screen to the account: a new plan, or the next version of the target. */
  save: (note?: string) => Promise<void>;
  /** Puts a saved version into the form, so the next save becomes a new version of its plan. */
  editSaved: (plan: SavedPlanSummary, version: PlanVersionDetail) => void;
  /** Keeps the figures, but the next save creates a new plan. */
  detach: () => void;
  /** An empty form and nothing to add versions to. */
  startNew: () => void;
  /** A saved plan was deleted: stop pointing at it. */
  forgetPlan: (planId: string) => void;
}

export const PlannerContext = createContext<PlannerValue | null>(null);

export function usePlanner(): PlannerValue {
  const value = use(PlannerContext);
  if (!value) throw new Error('usePlanner needs a PlannerProvider above it');
  return value;
}
