import {
  INDUSTRY_LABELS,
  PRIMARY_GOAL_LABELS,
  RISK_TOLERANCE_LABELS,
  STAGE_LABELS,
  type BudgetPlan,
} from '@budget-plan/shared';
import { useEffect, useRef, type ReactNode } from 'react';
import { useScrollEdges } from '../components/useScrollEdges.ts';
import type { AdvisorState } from './advisor.ts';
import { AdvisorPanel } from './AdvisorPanel.tsx';
import { Allocation } from './Allocation.tsx';
import { Overview } from './Overview.tsx';
import { Recommendations } from './Recommendations.tsx';
import { Reserves } from './Reserves.tsx';
import { Review } from './Review.tsx';
import { Risks } from './Risks.tsx';

interface PlanViewProps {
  plan: BudgetPlan;
  advisor: AdvisorState;
  /** Asks the advisor (again): after an error, or for a saved version without advice. */
  onAskAdvisor: () => void;
  /** The line above the title. */
  eyebrow?: string;
  /** The buttons beside the title. */
  actions: ReactNode;
  /** A strip under the title: where the plan is saved, or which version this is. */
  banner?: ReactNode;
  /** One more section after the plan's own, such as the history of a saved plan. */
  extra?: { id: string; title: string; content: ReactNode };
}

/** The plan as a dashboard: the same sections, in the same order, as the downloadable report. */
export function PlanView({
  plan,
  advisor,
  onAskAdvisor,
  eyebrow = 'Budget plan',
  actions,
  banner,
  extra,
}: PlanViewProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sectionLinks = useScrollEdges<HTMLUListElement>();
  const { business } = plan;
  const insights = advisor.status === 'ready' ? advisor.response.insights : null;

  // Another page was replaced by the plan: start at its top, and tell screen readers where they are.
  useEffect(() => {
    window.scrollTo(0, 0);
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  const employees = `${business.employees} ${business.employees === 1 ? 'employee' : 'employees'}`;
  const sections = [
    { id: 'overview', title: 'Overview' },
    { id: 'allocation', title: 'Budget allocation' },
    { id: 'recommendations', title: 'Recommendations' },
    { id: 'emergency-fund', title: 'Emergency fund' },
    { id: 'risks', title: 'Risks and contingency' },
    { id: 'review', title: 'Review and adjustment' },
    ...(extra ? [{ id: extra.id, title: extra.title }] : []),
  ];

  return (
    <div className="plan-page">
      <header className="plan-head">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h1 ref={titleRef} tabIndex={-1}>
            {business.name}
          </h1>
          <p className="plan-meta">
            {INDUSTRY_LABELS[business.industry]} · {STAGE_LABELS[business.stage]} · {employees} ·
            Goal: {PRIMARY_GOAL_LABELS[business.primaryGoal].toLowerCase()} ·{' '}
            {RISK_TOLERANCE_LABELS[business.riskTolerance]} risk tolerance
          </p>
        </div>
        <div className="plan-actions">{actions}</div>
      </header>

      {banner}

      <nav className="section-nav" aria-label="Plan sections">
        <ul ref={sectionLinks}>
          {sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`}>{section.title}</a>
            </li>
          ))}
        </ul>
      </nav>

      <Section id="overview" title="Overview">
        <Overview plan={plan} />
        <AdvisorPanel advisor={advisor} onRetry={onAskAdvisor} />
      </Section>
      <Section id="allocation" title="Budget allocation">
        <Allocation plan={plan} />
      </Section>
      <Section id="recommendations" title="Recommendations">
        <Recommendations plan={plan} insights={insights} />
      </Section>
      <Section id="emergency-fund" title="Emergency fund">
        <Reserves plan={plan} />
      </Section>
      <Section id="risks" title="Risks and contingency">
        <Risks plan={plan} insights={insights} />
      </Section>
      <Section id="review" title="Review and adjustment">
        <Review plan={plan} insights={insights} />
      </Section>
      {extra && (
        <Section id={extra.id} title={extra.title}>
          {extra.content}
        </Section>
      )}
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="plan-section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}
