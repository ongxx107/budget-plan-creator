import {
  INSIGHT_TIMEFRAME_LABELS,
  money,
  type AdvisorInsights,
  type AdvisorRecommendation,
  type BudgetPlan,
  type Recommendation,
} from '@budget-plan/shared';
import { PriorityTag, SourceTag } from '../components/badges.tsx';

const GROUPS = [
  { key: 'investments', title: 'Investments', empty: 'No new investment recommended this year.' },
  { key: 'savings', title: 'Savings', empty: 'Nothing to set aside this year.' },
  {
    key: 'cutbacks',
    title: 'Cutbacks',
    empty: 'No cutbacks needed: no budget is far above its range.',
  },
] as const;

interface RecommendationsProps {
  plan: BudgetPlan;
  /** The advisor's recommendations replace the rule-based ones once they are in. */
  insights: AdvisorInsights | null;
}

export function Recommendations({ plan, insights }: RecommendationsProps) {
  const fmt = (amount: number) => money(amount, plan.business.currency);

  return (
    <>
      <div className="recommendation-groups">
        {GROUPS.map((group) => {
          const count = (insights ?? plan).recommendations[group.key].length;
          return (
            <section key={group.key} className="card" aria-labelledby={`rec-${group.key}`}>
              <div className="card-head">
                <h3 id={`rec-${group.key}`}>{group.title}</h3>
                <SourceTag source={insights ? 'ai' : 'rules'} />
              </div>
              {count === 0 && <p className="muted">{group.empty}</p>}
              <ul className="recommendations">
                {insights
                  ? insights.recommendations[group.key].map((item) => (
                      <AdvisorItem key={item.title} item={item} fmt={fmt} />
                    ))
                  : plan.recommendations[group.key].map((item) => (
                      <RuleItem key={item.id} item={item} fmt={fmt} />
                    ))}
              </ul>
            </section>
          );
        })}
      </div>

      {insights && insights.advisorInsights.length > 0 && (
        <section className="card" aria-labelledby="insights-title">
          <div className="card-head">
            <h3 id="insights-title">What an advisor would add</h3>
            <SourceTag source="ai" />
          </div>
          <ul className="bullets">
            {insights.advisorInsights.map((insight) => (
              <li key={insight}>{insight}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function RuleItem({ item, fmt }: { item: Recommendation; fmt: (amount: number) => string }) {
  return (
    <li>
      <h4>{item.title}</h4>
      <p className="recommendation-meta">
        <PriorityTag priority={item.priority} />
        {item.amount !== null && <span>{fmt(item.amount)} a year</span>}
      </p>
      <p>{item.detail}</p>
    </li>
  );
}

function AdvisorItem({
  item,
  fmt,
}: {
  item: AdvisorRecommendation;
  fmt: (amount: number) => string;
}) {
  return (
    <li>
      <h4>{item.title}</h4>
      <p className="recommendation-meta">
        <PriorityTag priority={item.priority} />
        <span>{INSIGHT_TIMEFRAME_LABELS[item.timeframe]}</span>
        {item.estimatedAnnualImpact !== null && (
          <span>About {fmt(item.estimatedAnnualImpact)} a year</span>
        )}
      </p>
      <p>{item.rationale}</p>
      <p>
        <span className="lead-in">First step:</span> {item.action}
      </p>
    </li>
  );
}
