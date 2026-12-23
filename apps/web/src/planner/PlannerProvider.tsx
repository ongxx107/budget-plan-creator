import type {
  BudgetInput,
  InsightsResponse,
  PlanVersionDetail,
  SavedPlanSummary,
} from '@budget-plan/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  addPlanVersion,
  ApiError,
  attachInsights,
  createPlan,
  createSavedPlan,
  getInsights,
  isAbort,
} from '../api.ts';
import { inputKey } from '../format.ts';
import {
  clearDraft,
  EMPTY_VALUES,
  fromInput,
  loadDraft,
  saveDraft,
  type FormValues,
} from '../form/values.ts';
import { advisorFailure, type AdvisorState } from '../plan/advisor.ts';
import { useSession } from '../session/session.ts';
import {
  PlannerContext,
  type PlannerValue,
  type SavedRef,
  type SaveState,
  type SaveTarget,
} from './planner.ts';

/** The saved plan the planner is working on. */
interface SaveLink {
  /** The account it belongs to. For any other account the link does not exist. */
  owner: string;
  target: SaveTarget;
  /** The version that was last saved or opened, and the input it holds. */
  version: SavedRef;
  versionKey: string;
}

/**
 * The plan being worked on: the form, the computed plan, the advisor's answer and where it is
 * saved. It sits above the pages, so signing in or looking at saved plans does not lose it.
 */
export function PlannerProvider({ children }: { children: ReactNode }) {
  const { meta, user, refresh, expire } = useSession();
  const [values, setValues] = useState<FormValues>(loadDraft);
  const [session, setSession] = useState<PlannerValue['session']>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [advisor, setAdvisor] = useState<AdvisorState>({ status: 'off' });
  const [link, setLinkState] = useState<SaveLink | null>(null);
  const [saveState, setSaveState] = useState<SaveState>({ status: 'idle' });

  // Advice already written, by input: going back to the form and returning without changes
  // must not pay for the same answer twice.
  const insightsCache = useRef(new Map<string, InsightsResponse>());
  const advisorRequest = useRef<AbortController | null>(null);
  // The link as it is now, for answers that arrive after the render that asked for them.
  const linkNow = useRef<SaveLink | null>(null);
  // Two clicks in a row must not save twice, and the second comes before the next render.
  const saving = useRef(false);

  useEffect(() => () => advisorRequest.current?.abort(), []);

  function setLink(next: SaveLink | null): void {
    linkNow.current = next;
    setLinkState(next);
  }

  function stopAdvisor(): void {
    // Nobody will read the pending answer, so stop paying for it.
    advisorRequest.current?.abort();
    advisorRequest.current = null;
  }

  function change(next: FormValues): void {
    setValues(next);
    if (next !== EMPTY_VALUES) return saveDraft(next);
    clearDraft();
    // An emptied form is a new plan, not the next version of the one that was open.
    setLink(null);
  }

  async function submit(input: BudgetInput): Promise<void> {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const plan = await createPlan(input);
      // The first check may have failed while the server was still starting.
      const server = meta ?? (await refresh());
      setSession({ input, plan });
      setSaveState({ status: 'idle' });
      askAdvisor(input, server?.aiEnabled ?? false);
    } catch (error) {
      setSubmitError(
        error instanceof ApiError ? error.message : 'The plan could not be created. Try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  /** The plan is on screen already; the advisor's text arrives when it is ready. */
  function askAdvisor(input: BudgetInput, enabled: boolean): void {
    stopAdvisor();
    const key = inputKey(input);
    const known = insightsCache.current.get(key);
    if (known) return setAdvisor({ status: 'ready', response: known });
    if (!enabled) return setAdvisor({ status: 'off' });

    const controller = new AbortController();
    advisorRequest.current = controller;
    setAdvisor({ status: 'loading' });
    getInsights(input, controller.signal).then(
      (response) => {
        if (controller.signal.aborted) return;
        insightsCache.current.set(key, response);
        setAdvisor({ status: 'ready', response });
        keepInsightsWithSavedVersion(key, response);
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbort(error)) return;
        setAdvisor(advisorFailure(error));
      },
    );
  }

  /** The plan was saved before the advisor answered: add the answer to the saved version. */
  function keepInsightsWithSavedVersion(key: string, response: InsightsResponse): void {
    const linked = linkNow.current;
    if (!linked || linked.versionKey !== key || linked.version.hasInsights) return;

    const { planId, number } = linked.version;
    attachInsights(planId, number, response).then(
      () => {
        const now = linkNow.current;
        if (now?.version.planId !== planId || now.version.number !== number) return;
        setLink({ ...now, version: { ...now.version, hasInsights: true } });
      },
      () => {
        setSaveState({
          status: 'error',
          message: 'The plan is saved, but the AI advice could not be added to it.',
        });
      },
    );
  }

  function edit(): void {
    stopAdvisor();
    setSession(null);
  }

  // A link made by one account means nothing to the next one that signs in on this browser.
  const own = link && user?.id === link.owner ? link : null;
  const saved = own && session && inputKey(session.input) === own.versionKey ? own.version : null;

  async function save(note?: string): Promise<void> {
    if (!session || !user || saved || saving.current) return;
    const { input } = session;
    const key = inputKey(input);
    const insights = advisor.status === 'ready' ? advisor.response : null;
    saving.current = true;
    setSaveState({ status: 'saving' });
    try {
      const body = { input, insights, note: note?.trim() || null };
      const summary = own
        ? await addPlanVersion(own.target.planId, body)
        : await createSavedPlan(body);
      setLink({
        owner: user.id,
        target: { planId: summary.id, name: summary.name, versionCount: summary.versionCount },
        version: {
          planId: summary.id,
          number: summary.latest.number,
          name: summary.name,
          hasInsights: summary.latest.hasInsights,
        },
        versionKey: key,
      });
      setSaveState({ status: 'idle' });
      // The advisor may have answered while the save was on its way.
      const answered = insightsCache.current.get(key);
      if (!insights && answered) keepInsightsWithSavedVersion(key, answered);
    } catch (error) {
      setSaveState({ status: 'error', message: saveFailure(error) });
      if (error instanceof ApiError && error.status === 401) expire();
      // The plan it was a version of is gone: the next save starts a new one.
      if (error instanceof ApiError && error.code === 'PLAN_NOT_FOUND') setLink(null);
    } finally {
      saving.current = false;
    }
  }

  function editSaved(plan: SavedPlanSummary, version: PlanVersionDetail): void {
    if (!user) return;
    stopAdvisor();
    const key = inputKey(version.input);
    // Advice that is already paid for is not asked for again if nothing changes.
    if (version.insights) insightsCache.current.set(key, version.insights);
    setLink({
      owner: user.id,
      target: { planId: plan.id, name: plan.name, versionCount: plan.versionCount },
      version: {
        planId: plan.id,
        number: version.number,
        name: plan.name,
        hasInsights: version.hasInsights,
      },
      versionKey: key,
    });
    const next = fromInput(version.input);
    setValues(next);
    saveDraft(next);
    setSession(null);
    setSubmitError(null);
    setSaveState({ status: 'idle' });
  }

  function detach(): void {
    setLink(null);
    setSaveState({ status: 'idle' });
  }

  function startNew(): void {
    stopAdvisor();
    setValues(EMPTY_VALUES);
    clearDraft();
    setSession(null);
    setSubmitError(null);
    setAdvisor({ status: 'off' });
    detach();
  }

  function forgetPlan(planId: string): void {
    if (linkNow.current?.target.planId === planId) detach();
  }

  const value: PlannerValue = {
    values,
    session,
    submitting,
    submitError,
    advisor,
    target: own?.target ?? null,
    saved,
    saveState,
    change,
    submit,
    edit,
    retryAdvisor: () => {
      if (session) askAdvisor(session.input, true);
    },
    save,
    editSaved,
    detach,
    startNew,
    forgetPlan,
  };

  return <PlannerContext value={value}>{children}</PlannerContext>;
}

function saveFailure(error: unknown): string {
  if (!(error instanceof ApiError)) return 'The plan could not be saved. Try again.';
  if (error.status === 401) return 'Your session has ended. Sign in again to save this plan.';
  if (error.code === 'PLAN_NOT_FOUND') {
    return 'The saved plan this was a version of no longer exists. Save it as a new plan.';
  }
  return error.message;
}
