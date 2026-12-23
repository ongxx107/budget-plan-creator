import type { AdvisorInsights, BudgetPlan, ReviewItem } from '@budget-plan/shared';
import { SourceTag } from '../components/badges.tsx';

const CADENCE: Record<ReviewItem['cadence'], string> = {
  monthly: 'Every month',
  quarterly: 'Every quarter',
  annually: 'Every year',
};

interface ReviewProps {
  plan: BudgetPlan;
  insights: AdvisorInsights | null;
}

/** How to keep the plan honest during the year, and what it assumes. */
export function Review({ plan, insights }: ReviewProps) {
  return (
    <>
      <ul className="review-list">
        {plan.reviewSchedule.map((item) => (
          <li key={item.cadence} className="card">
            <p className="eyebrow">{CADENCE[item.cadence]}</p>
            <h3>{item.title}</h3>
            <ul className="bullets">
              {item.checks.map((check) => (
                <li key={check}>{check}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      {insights && insights.reviewGuidelines.length > 0 && (
        <section className="card" aria-labelledby="guidelines-title">
          <div className="card-head">
            <h3 id="guidelines-title">When to adjust the plan</h3>
            <SourceTag source="ai" />
          </div>
          <ul className="bullets">
            {insights.reviewGuidelines.map((guideline) => (
              <li key={guideline}>{guideline}</li>
            ))}
          </ul>
        </section>
      )}

      <details className="card assumptions">
        <summary>Assumptions and method</summary>
        <ul className="bullets">
          {plan.assumptions.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </details>
    </>
  );
}
