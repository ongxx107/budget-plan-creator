import { getReport } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { PlanForm } from '../form/PlanForm.tsx';
import { PlanView } from '../plan/PlanView.tsx';
import { ReportDownloads } from '../plan/ReportDownloads.tsx';
import { SaveBar } from '../plan/SaveBar.tsx';
import { usePlanner } from '../planner/planner.ts';
import { useSession } from '../session/session.ts';

/** The form, and then the plan computed from it. */
export function PlannerPage() {
  const { meta } = useSession();
  const planner = usePlanner();
  const { session, advisor, target } = planner;

  if (!session) {
    return (
      <>
        {target && (
          <div className="editing-note">
            <p>
              You are editing <strong>{target.name}</strong>. Saving the plan you create adds
              version {target.versionCount + 1} to it.
            </p>
            <button type="button" className="button button-quiet" onClick={planner.detach}>
              Save as a separate plan instead
            </button>
          </div>
        )}
        <PlanForm
          values={planner.values}
          onChange={planner.change}
          onSubmit={(input) => void planner.submit(input)}
          submitting={planner.submitting}
          submitError={planner.submitError}
          aiEnabled={meta?.aiEnabled ?? null}
        />
      </>
    );
  }

  const insights = advisor.status === 'ready' ? advisor.response.insights : null;
  return (
    <PlanView
      plan={session.plan}
      advisor={advisor}
      onAskAdvisor={planner.retryAdvisor}
      banner={meta?.accountsEnabled ? <SaveBar /> : undefined}
      actions={
        <>
          <button type="button" className="button" onClick={planner.edit}>
            <Icon name="back" />
            Edit inputs
          </button>
          <ReportDownloads
            getFile={(format) => getReport(format, session.input, insights)}
            advisorPending={advisor.status === 'loading'}
          />
        </>
      }
    />
  );
}
