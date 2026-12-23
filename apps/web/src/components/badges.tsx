import type { HealthLabel, Priority, Severity } from '@budget-plan/shared';
import { Icon, type IconName } from './Icon.tsx';

/** A state, always as icon plus words: colour alone never carries it. */
export function Status({
  tone,
  children,
}: {
  tone: 'good' | 'neutral' | 'warning' | 'critical';
  children: string;
}) {
  const icon: Record<typeof tone, IconName> = {
    good: 'good',
    neutral: 'info',
    warning: 'alert',
    critical: 'critical',
  };
  return (
    <span className={`status status-${tone}`}>
      <Icon name={icon[tone]} />
      {children}
    </span>
  );
}

const HEALTH: Record<
  HealthLabel,
  { tone: 'good' | 'neutral' | 'warning' | 'critical'; text: string }
> = {
  strong: { tone: 'good', text: 'Strong' },
  stable: { tone: 'neutral', text: 'Stable' },
  watch: { tone: 'warning', text: 'Needs attention' },
  critical: { tone: 'critical', text: 'Critical' },
};

export function HealthStatus({ label }: { label: HealthLabel }) {
  return <Status tone={HEALTH[label].tone}>{HEALTH[label].text}</Status>;
}

const SEVERITY: Record<Severity, { tone: 'neutral' | 'warning' | 'critical'; text: string }> = {
  high: { tone: 'critical', text: 'High severity' },
  medium: { tone: 'warning', text: 'Medium severity' },
  low: { tone: 'neutral', text: 'Low severity' },
};

export function SeverityStatus({ severity }: { severity: Severity }) {
  return <Status tone={SEVERITY[severity].tone}>{SEVERITY[severity].text}</Status>;
}

const PRIORITY_TEXT: Record<Priority, string> = {
  high: 'High priority',
  medium: 'Medium priority',
  low: 'Low priority',
};

export function PriorityTag({ priority }: { priority: Priority }) {
  return <span className={`tag tag-priority-${priority}`}>{PRIORITY_TEXT[priority]}</span>;
}

/** Says who wrote a block: the AI advisor or the rule-based engine. */
export function SourceTag({ source }: { source: 'ai' | 'rules' }) {
  return source === 'ai' ? (
    <span className="tag tag-ai">
      <Icon name="ai" />
      AI advisor
    </span>
  ) : (
    <span className="tag">Rule-based</span>
  );
}
