import type { PlanVersionDetail, SavedPlanDetail } from '@budget-plan/shared';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  ApiError,
  attachInsights,
  deleteSavedPlan,
  getInsights,
  getPlanVersion,
  getSavedPlan,
  getSavedReport,
  isAbort,
} from '../api.ts';
import { Status } from '../components/badges.tsx';
import { Icon } from '../components/Icon.tsx';
import { formatDateTime } from '../format.ts';
import { advisorFailure, type AdvisorState } from '../plan/advisor.ts';
import { PlanView } from '../plan/PlanView.tsx';
import { ReportDownloads } from '../plan/ReportDownloads.tsx';
import { usePlanner } from '../planner/planner.ts';
import { useSession } from '../session/session.ts';
import { Comparison, DeletePlan, Versions } from './History.tsx';
import { PageLoading, PageMessage } from './PageMessage.tsx';
import { useLoad } from './useLoad.ts';

interface SavedVersion {
  plan: SavedPlanDetail;
  version: PlanVersionDetail;
  /** The version saved before it; null for the first. */
  previous: PlanVersionDetail | null;
}

/** `requested` null: the latest version. */
async function loadVersion(
  planId: string,
  requested: number | null,
  signal: AbortSignal,
): Promise<SavedVersion> {
  const plan = await getSavedPlan(planId, signal);
  const number = requested ?? plan.latest.number;
  const [version, previous] = await Promise.all([
    getPlanVersion(planId, number, signal),
    number > 1 ? getPlanVersion(planId, number - 1, signal) : null,
  ]);
  return { plan, version, previous };
}

/** One version of a saved plan, as it was computed when it was saved, with the plan's history. */
export function SavedPlanPage() {
  const { planId = '', number } = useParams();
  // A new key loads again, and starts the page of the other version from scratch.
  return <Loader key={`${planId}/${number ?? 'latest'}`} planId={planId} number={number} />;
}

function Loader({ planId, number }: { planId: string; number: string | undefined }) {
  const loaded = useLoad((signal) => {
    if (number !== undefined && !/^[1-9]\d{0,5}$/.test(number)) {
      return Promise.reject(new ApiError(404, 'VERSION_NOT_FOUND', 'No such version.'));
    }
    return loadVersion(planId, number === undefined ? null : Number(number), signal);
  });

  if (loaded.status === 'loading') return <PageLoading what="the saved plan" />;
  if (loaded.status === 'error') {
    const missing = loaded.code === 'PLAN_NOT_FOUND' || loaded.code === 'VERSION_NOT_FOUND';
    return (
      <PageMessage
        title={missing ? 'Saved plan not found' : 'The saved plan could not be loaded'}
        action={
          <Link className="button" to="/plans">
            Go to my plans
          </Link>
        }
      >
        {missing ? 'It may have been deleted, or it belongs to another account.' : loaded.message}
      </PageMessage>
    );
  }
  return <SavedVersionView {...loaded.data} />;
}

function SavedVersionView({ plan, version, previous }: SavedVersion) {
  const { meta, expire } = useSession();
  const planner = usePlanner();
  const navigate = useNavigate();
  const [advisor, setAdvisor] = useState<AdvisorState>(() => {
    if (version.insights) return { status: 'ready', response: version.insights };
    return meta?.aiEnabled ? { status: 'idle' } : { status: 'off' };
  });
  // Advice written on this page: whether it was also stored with the version.
  const [kept, setKept] = useState<'no' | 'yes' | 'failed'>('no');
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  function askAdvisor(): void {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setAdvisor({ status: 'loading' });
    setKept('no');
    getInsights(version.input, controller.signal).then(
      (response) => {
        if (controller.signal.aborted) return;
        setAdvisor({ status: 'ready', response });
        attachInsights(plan.id, version.number, response).then(
          () => setKept('yes'),
          () => setKept('failed'),
        );
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbort(error)) return;
        setAdvisor(advisorFailure(error));
      },
    );
  }

  function editAsNewVersion(): void {
    planner.editSaved(plan, version);
    void navigate('/');
  }

  async function deletePlan(): Promise<string | null> {
    try {
      await deleteSavedPlan(plan.id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) expire();
      // Already gone is what was asked for.
      else if (!(error instanceof ApiError && error.code === 'PLAN_NOT_FOUND')) {
        return error instanceof ApiError ? error.message : 'The plan could not be deleted.';
      }
    }
    planner.forgetPlan(plan.id);
    void navigate('/plans', { replace: true });
    return null;
  }

  // The planner may still be waiting for the advisor's answer about this very version, saved
  // a moment ago. Show that answer arriving instead of offering to pay for a second one.
  const inPlanner =
    planner.saved?.planId === plan.id && planner.saved.number === version.number ? planner : null;
  const shown =
    advisor.status === 'idle' &&
    (inPlanner?.advisor.status === 'loading' || inPlanner?.advisor.status === 'ready')
      ? inPlanner.advisor
      : advisor;
  const hasAdvice = version.hasInsights || kept === 'yes' || inPlanner?.saved?.hasInsights === true;

  const isLatest = version.number === plan.versionCount;
  return (
    <PlanView
      plan={version.plan}
      advisor={shown}
      onAskAdvisor={askAdvisor}
      eyebrow="Saved budget plan"
      actions={
        <>
          <Link className="button" to="/plans">
            <Icon name="back" />
            My plans
          </Link>
          <button type="button" className="button" onClick={editAsNewVersion}>
            Edit as new version
          </button>
          <ReportDownloads
            getFile={(format) => getSavedReport(plan.id, version.number, format)}
            advisorPending={shown.status === 'loading'}
          />
        </>
      }
      banner={
        <div className="plan-bar">
          <p className="plan-bar-text">
            <strong>
              Version {version.number} of {plan.versionCount}
            </strong>
            , saved {formatDateTime(version.createdAt)}
            {version.note && <>: “{version.note}”</>}
          </p>
          {!isLatest && (
            <>
              <Status tone="neutral">Not the latest version</Status>
              <Link className="button" to={`/plans/${plan.id}`}>
                Go to version {plan.versionCount}
              </Link>
            </>
          )}
          {kept === 'failed' && (
            <p className="plan-bar-error" role="alert">
              <Icon name="alert" />
              The AI advice below could not be stored with this version. It will be gone when you
              leave this page.
            </p>
          )}
        </div>
      }
      extra={{
        id: 'history',
        title: 'History',
        content: (
          <>
            {previous ? (
              <Comparison previous={previous} current={version} />
            ) : (
              <p className="muted">
                This is the first version of the plan. Save another one and this section shows what
                changed between them.
              </p>
            )}
            <Versions plan={plan} viewing={version.number} viewingHasAdvice={hasAdvice} />
            <DeletePlan name={plan.name} versionCount={plan.versionCount} onDelete={deletePlan} />
          </>
        ),
      }}
    />
  );
}
