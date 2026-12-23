import type { BudgetInput, BudgetPlan, InsightsResponse, MetaResponse } from '@budget-plan/shared';
import { useEffect, useRef, useState } from 'react';
import { ApiError, createPlan, getInsights, getMeta, isAbort } from './api.ts';
import { Icon } from './components/Icon.tsx';
import { PlanForm } from './form/PlanForm.tsx';
import { clearDraft, EMPTY_VALUES, loadDraft, saveDraft, type FormValues } from './form/values.ts';
import { advisorFailure, type AdvisorState } from './plan/advisor.ts';
import { PlanView } from './plan/PlanView.tsx';

export default function App() {
  const [values, setValues] = useState<FormValues>(loadDraft);
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [session, setSession] = useState<{ input: BudgetInput; plan: BudgetPlan } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [advisor, setAdvisor] = useState<AdvisorState>({ status: 'off' });

  // Advice already written in this visit, by input: going back to the form and returning
  // without changes must not pay for the same answer twice.
  const insightsCache = useRef(new Map<string, InsightsResponse>());
  const advisorRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    getMeta().then(
      (response) => {
        if (!cancelled) setMeta(response);
      },
      () => {
        // The header simply shows no AI status; creating a plan reports a server that is down.
      },
    );
    return () => {
      cancelled = true;
      advisorRequest.current?.abort();
    };
  }, []);

  function handleChange(next: FormValues): void {
    setValues(next);
    if (next === EMPTY_VALUES) clearDraft();
    else saveDraft(next);
  }

  async function handleSubmit(input: BudgetInput): Promise<void> {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const plan = await createPlan(input);
      // The first check may have failed while the server was still starting.
      const current = meta ?? (await getMeta().catch(() => null));
      if (current) setMeta(current);
      setSession({ input, plan });
      askAdvisor(input, current?.aiEnabled ?? false);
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
    advisorRequest.current?.abort();
    advisorRequest.current = null;
    if (!enabled) return setAdvisor({ status: 'off' });

    const key = JSON.stringify(input);
    const cached = insightsCache.current.get(key);
    if (cached) return setAdvisor({ status: 'ready', response: cached });

    const controller = new AbortController();
    advisorRequest.current = controller;
    setAdvisor({ status: 'loading' });
    getInsights(input, controller.signal).then(
      (response) => {
        if (controller.signal.aborted) return;
        insightsCache.current.set(key, response);
        setAdvisor({ status: 'ready', response });
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbort(error)) return;
        setAdvisor(advisorFailure(error));
      },
    );
  }

  function handleEdit(): void {
    // Nobody will read the pending answer, so stop paying for it.
    advisorRequest.current?.abort();
    advisorRequest.current = null;
    setSession(null);
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header-inner">
          <span className="brand">
            <svg
              className="brand-mark"
              viewBox="0 0 32 32"
              width="26"
              height="26"
              aria-hidden="true"
            >
              <rect width="32" height="32" rx="7" />
              <rect x="7" y="17" width="4.5" height="8" rx="1.2" />
              <rect x="13.75" y="12" width="4.5" height="13" rx="1.2" />
              <rect x="20.5" y="7" width="4.5" height="18" rx="1.2" />
            </svg>
            Budget Plan Creator
          </span>
          {meta &&
            (meta.aiEnabled ? (
              <span className="tag tag-ai">
                <Icon name="ai" />
                AI advisor on
              </span>
            ) : (
              <span className="tag">Rule-based mode</span>
            ))}
        </div>
      </header>

      <main className="app-main">
        {session ? (
          <PlanView
            input={session.input}
            plan={session.plan}
            advisor={advisor}
            onRetryAdvisor={() => askAdvisor(session.input, true)}
            onEdit={handleEdit}
          />
        ) : (
          <PlanForm
            values={values}
            onChange={handleChange}
            onSubmit={(input) => void handleSubmit(input)}
            submitting={submitting}
            submitError={submitError}
            aiEnabled={meta?.aiEnabled ?? null}
          />
        )}
      </main>

      <footer className="app-footer">
        Budget Plan Creator computes every figure from your inputs. It supports planning and is not
        regulated financial, tax or legal advice.
      </footer>
    </div>
  );
}
