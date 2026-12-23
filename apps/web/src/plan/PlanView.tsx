import {
  INDUSTRY_LABELS,
  PRIMARY_GOAL_LABELS,
  RISK_TOLERANCE_LABELS,
  STAGE_LABELS,
  type BudgetInput,
  type BudgetPlan,
} from '@budget-plan/shared';
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../components/Icon.tsx';
import type { AdvisorState } from './advisor.ts';
import { AdvisorPanel } from './AdvisorPanel.tsx';
import { Allocation } from './Allocation.tsx';
import { Overview } from './Overview.tsx';
import { Recommendations } from './Recommendations.tsx';
import { ReportDownloads } from './ReportDownloads.tsx';
import { Reserves } from './Reserves.tsx';
import { Review } from './Review.tsx';
import { Risks } from './Risks.tsx';

const SECTIONS = [
  { id: 'overview', title: 'Overview' },
  { id: 'allocation', title: 'Budget allocation' },
  { id: 'recommendations', title: 'Recommendations' },
  { id: 'emergency-fund', title: 'Emergency fund' },
  { id: 'risks', title: 'Risks and contingency' },
  { id: 'review', title: 'Review and adjustment' },
] as const;

interface PlanViewProps {
  input: BudgetInput;
  plan: BudgetPlan;
  advisor: AdvisorState;
  onRetryAdvisor: () => void;
  onEdit: () => void;
}

/** The plan as a dashboard: the same sections, in the same order, as the downloadable report. */
export function PlanView({ input, plan, advisor, onRetryAdvisor, onEdit }: PlanViewProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { business } = plan;
  const insights = advisor.status === 'ready' ? advisor.response.insights : null;

  // The form was replaced by the plan: start at its top, and tell screen readers where they are.
  useEffect(() => {
    window.scrollTo(0, 0);
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  const employees = `${business.employees} ${business.employees === 1 ? 'employee' : 'employees'}`;

  return (
    <div className="plan-page">
      <header className="plan-head">
        <div>
          <p className="eyebrow">Budget plan</p>
          <h1 ref={titleRef} tabIndex={-1}>
            {business.name}
          </h1>
          <p className="plan-meta">
            {INDUSTRY_LABELS[business.industry]} · {STAGE_LABELS[business.stage]} · {employees} ·
            Goal: {PRIMARY_GOAL_LABELS[business.primaryGoal].toLowerCase()} ·{' '}
            {RISK_TOLERANCE_LABELS[business.riskTolerance]} risk tolerance
          </p>
        </div>
        <div className="plan-actions">
          <button type="button" className="button" onClick={onEdit}>
            <Icon name="back" />
            Edit inputs
          </button>
          <ReportDownloads
            input={input}
            insights={insights}
            advisorPending={advisor.status === 'loading'}
          />
        </div>
      </header>

      <nav className="section-nav" aria-label="Plan sections">
        <ul>
          {SECTIONS.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`}>{section.title}</a>
            </li>
          ))}
        </ul>
      </nav>

      <Section id="overview">
        <Overview plan={plan} />
        <AdvisorPanel advisor={advisor} onRetry={onRetryAdvisor} />
      </Section>
      <Section id="allocation">
        <Allocation plan={plan} />
      </Section>
      <Section id="recommendations">
        <Recommendations plan={plan} insights={insights} />
      </Section>
      <Section id="emergency-fund">
        <Reserves plan={plan} />
      </Section>
      <Section id="risks">
        <Risks plan={plan} insights={insights} />
      </Section>
      <Section id="review">
        <Review plan={plan} insights={insights} />
      </Section>
    </div>
  );
}

function Section({ id, children }: { id: (typeof SECTIONS)[number]['id']; children: ReactNode }) {
  const title = SECTIONS.find((section) => section.id === id)?.title;
  return (
    <section id={id} className="plan-section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}
