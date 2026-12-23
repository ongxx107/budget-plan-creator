import {
  INDUSTRY_LABELS,
  INSIGHT_TIMEFRAME_LABELS,
  PRIMARY_GOAL_LABELS,
  RISK_TOLERANCE_LABELS,
  STAGE_LABELS,
  type AdvisorInsights,
  type AdvisorRecommendation,
  type BudgetPlan,
  type Recommendation,
} from '@budget-plan/shared';
import { money, months, pct, signedMoney, signedPct } from '../common/format.js';

/**
 * A report as a list of format-neutral blocks. The plan is turned into this once, and the
 * Markdown, HTML and PDF renderers each only know how to draw a block, so the three formats
 * cannot drift apart in content.
 */
export interface ReportDocument {
  title: string;
  subtitle: string;
  blocks: Block[];
}

export type Block =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  /** Small print: provenance and caveats. */
  | { type: 'note'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'table'; columns: Column[]; rows: string[][]; footer?: string[] }
  | { type: 'stats'; items: Stat[] }
  /** One whole split into parts, drawn as a segmented bar. */
  | { type: 'split'; title: string; parts: SplitPart[] }
  | { type: 'meter'; label: string; pct: number; caption: string }
  | { type: 'cards'; items: Card[] };

export interface Column {
  header: string;
  align: 'left' | 'right';
  /** Relative width, for renderers that lay columns out themselves. */
  width: number;
}

export interface Stat {
  label: string;
  value: string;
  detail?: string;
}

export interface SplitPart {
  label: string;
  amount: number;
  display: string;
  sharePct: number;
}

export interface Card {
  title: string;
  meta?: string;
  body: string[];
}

const AI_NOTE = 'Written by the AI advisor from the figures in this report.';

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function buildReportDocument(
  plan: BudgetPlan,
  insights: AdvisorInsights | null,
  generatedOn: Date,
): ReportDocument {
  const { business, snapshot, allocation, emergencyFund, health } = plan;
  const currency = business.currency;
  const fmt = (amount: number) => money(amount, currency);
  const blocks: Block[] = [];

  const date = generatedOn.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const plannedSpend = allocation.totals.proposed;
  const plannedResult = allocation.projectedRevenue - plannedSpend;

  // --- Executive summary ---
  blocks.push({ type: 'heading', level: 2, text: 'Executive summary' });
  if (insights) {
    blocks.push({ type: 'paragraph', text: insights.executiveSummary });
    blocks.push({ type: 'note', text: AI_NOTE });
  }
  blocks.push({
    type: 'stats',
    items: [
      {
        label: 'Financial health',
        value: `${health.score} / 100`,
        detail: capitalize(health.label),
      },
      {
        label: 'Projected revenue',
        value: fmt(allocation.projectedRevenue),
        detail: `${signedPct(plan.assumptions.growthPct)} on ${fmt(snapshot.revenue)}`,
      },
      {
        label: 'Planned spending',
        value: fmt(plannedSpend),
        detail: `${signedMoney(allocation.totals.change, currency)} on this year`,
      },
      {
        label: 'Planned result',
        value: fmt(plannedResult),
        detail: `${pct((plannedResult / allocation.projectedRevenue) * 100)} of revenue, before reserves and debt`,
      },
      {
        label: 'Cash cover',
        value: months(snapshot.cashCoverMonths),
        detail: `Target ${months(emergencyFund.targetMonths)}`,
      },
      {
        label: 'Goal',
        value: PRIMARY_GOAL_LABELS[business.primaryGoal],
        detail: `${RISK_TOLERANCE_LABELS[business.riskTolerance]} risk tolerance`,
      },
    ],
  });
  blocks.push({ type: 'heading', level: 3, text: 'Key findings' });
  blocks.push({ type: 'list', items: plan.highlights });

  if (insights) {
    blocks.push({ type: 'heading', level: 3, text: 'How the budget serves your goal' });
    blocks.push({ type: 'paragraph', text: insights.strategicAlignment });
    blocks.push({ type: 'heading', level: 3, text: 'Market outlook' });
    blocks.push({ type: 'paragraph', text: insights.marketOutlook });
    blocks.push({ type: 'note', text: AI_NOTE });
  }

  blocks.push({ type: 'heading', level: 3, text: 'Financial health score' });
  blocks.push({
    type: 'table',
    columns: [
      { header: 'Area', align: 'left', width: 2 },
      { header: 'Score', align: 'right', width: 1 },
      { header: 'Reading', align: 'left', width: 6 },
    ],
    rows: health.components.map((component) => [
      component.label,
      `${component.score} / ${component.max}`,
      component.note,
    ]),
    footer: ['Total', `${health.score} / 100`, capitalize(health.label)],
  });

  // --- Budget allocation ---
  blocks.push({ type: 'heading', level: 2, text: 'Budget allocation' });
  const { uses } = allocation;
  if (uses.shortfall > 0) {
    blocks.push({
      type: 'paragraph',
      text: `Planned costs of ${fmt(uses.operatingCosts)} exceed projected revenue of ${fmt(allocation.projectedRevenue)} by ${fmt(uses.shortfall)}. There is no surplus to allocate to growth, reserves or debt.`,
    });
  } else {
    const share = (amount: number) => (amount / allocation.projectedRevenue) * 100;
    blocks.push({
      type: 'split',
      title: `How ${fmt(allocation.projectedRevenue)} of projected revenue is used`,
      parts: [
        { label: 'Operating costs', amount: uses.operatingCosts },
        { label: 'Growth investment', amount: uses.growthInvestment },
        { label: 'Emergency fund', amount: uses.emergencyFund },
        { label: 'Extra debt payments', amount: uses.debtPaydown },
        { label: 'Retained profit', amount: uses.retainedProfit },
      ].map((part) => ({ ...part, display: fmt(part.amount), sharePct: share(part.amount) })),
    });
  }
  blocks.push({
    type: 'table',
    columns: [
      { header: 'Category', align: 'left', width: 3.2 },
      { header: 'This year', align: 'right', width: 1.5 },
      { header: 'Next year', align: 'right', width: 1.5 },
      { header: 'Change', align: 'right', width: 1.5 },
      { header: '% of revenue', align: 'right', width: 1.2 },
      { header: 'Reference', align: 'right', width: 1.2 },
    ],
    rows: allocation.lines.map((line) => [
      line.label,
      fmt(line.current),
      fmt(line.proposed),
      signedMoney(line.change, currency),
      pct(line.shareOfRevenuePct),
      `${line.benchmark.lowPct}–${line.benchmark.highPct}%`,
    ]),
    footer: [
      'Total',
      fmt(allocation.totals.current),
      fmt(allocation.totals.proposed),
      signedMoney(allocation.totals.change, currency),
      pct((allocation.totals.proposed / allocation.projectedRevenue) * 100),
      '',
    ],
  });
  blocks.push({ type: 'heading', level: 3, text: 'Why each budget moves' });
  blocks.push({
    type: 'list',
    items: allocation.lines
      .filter((line) => line.current > 0 || line.proposed > 0)
      .map((line) => `${line.label}: ${line.note}`),
  });

  // --- Recommendations ---
  blocks.push({ type: 'heading', level: 2, text: 'Recommendations' });
  if (insights) blocks.push({ type: 'note', text: AI_NOTE });
  const groups = [
    ['Investments', 'investments', 'No new investment is recommended this year.'],
    ['Savings', 'savings', 'No savings actions are recommended this year.'],
    [
      'Cutbacks',
      'cutbacks',
      'No cutbacks are recommended: spending is in line with the reference ranges.',
    ],
  ] as const;
  for (const [heading, key, emptyText] of groups) {
    blocks.push({ type: 'heading', level: 3, text: heading });
    const cards = insights
      ? insights.recommendations[key].map((item) => advisorCard(item, fmt))
      : plan.recommendations[key].map((item) => engineCard(item, fmt));
    blocks.push(
      cards.length > 0 ? { type: 'cards', items: cards } : { type: 'paragraph', text: emptyText },
    );
  }

  // --- Emergency fund ---
  blocks.push({ type: 'heading', level: 2, text: 'Emergency fund' });
  blocks.push({
    type: 'meter',
    label: 'Funded',
    pct: emergencyFund.fundedPct,
    caption: `${fmt(emergencyFund.currentAmount)} of ${fmt(emergencyFund.targetAmount)}`,
  });
  blocks.push({
    type: 'stats',
    items: [
      {
        label: 'Target',
        value: fmt(emergencyFund.targetAmount),
        detail: `${months(emergencyFund.targetMonths)} of running costs`,
      },
      { label: 'Reserves today', value: fmt(emergencyFund.currentAmount) },
      { label: 'Gap', value: fmt(emergencyFund.gap) },
      {
        label: 'Monthly transfer',
        value: fmt(emergencyFund.monthlyContribution),
        detail:
          emergencyFund.monthsToTarget === null
            ? undefined
            : `Full in about ${months(emergencyFund.monthsToTarget)}`,
      },
    ],
  });
  blocks.push({ type: 'heading', level: 3, text: 'How the target is set' });
  blocks.push({ type: 'list', items: emergencyFund.rationale });

  // --- Risk ---
  blocks.push({ type: 'heading', level: 2, text: 'Risk assessment and contingency plan' });
  blocks.push({ type: 'heading', level: 3, text: 'Risks' });
  blocks.push(
    plan.risks.length > 0
      ? {
          type: 'cards',
          items: plan.risks.map((risk) => ({
            title: risk.title,
            meta: `${capitalize(risk.severity)} severity`,
            body: [risk.description, `Mitigation: ${risk.mitigation}`],
          })),
        }
      : { type: 'paragraph', text: 'None of the risk checks were triggered by these figures.' },
  );
  if (insights && insights.riskCommentary.length > 0) {
    blocks.push({ type: 'heading', level: 3, text: 'Advisor commentary on risk' });
    blocks.push({
      type: 'cards',
      items: insights.riskCommentary.map((item) => ({
        title: item.risk,
        body: [item.insight, `If it happens: ${item.contingency}`],
      })),
    });
    blocks.push({ type: 'note', text: AI_NOTE });
  }
  blocks.push({ type: 'heading', level: 3, text: 'Scenarios' });
  blocks.push({
    type: 'paragraph',
    text: 'What the planned budget earns or loses if revenue lands above or below plan. Direct costs move with revenue; every other budget is held as planned.',
  });
  blocks.push({
    type: 'table',
    columns: [
      { header: 'Scenario', align: 'left', width: 2.2 },
      { header: 'Revenue vs plan', align: 'right', width: 1.5 },
      { header: 'Revenue', align: 'right', width: 1.6 },
      { header: 'Costs', align: 'right', width: 1.6 },
      { header: 'Net result', align: 'right', width: 1.6 },
      { header: 'Margin', align: 'right', width: 1.1 },
      { header: 'Cash lasts', align: 'right', width: 1.5 },
    ],
    rows: plan.scenarios.map((scenario) => [
      scenario.label,
      scenario.revenueChangePct === 0 ? 'On plan' : signedPct(scenario.revenueChangePct),
      fmt(scenario.revenue),
      fmt(scenario.costs),
      fmt(scenario.netResult),
      pct(scenario.marginPct),
      scenario.runwayMonths === null ? 'No loss' : months(scenario.runwayMonths),
    ]),
  });
  blocks.push({ type: 'heading', level: 3, text: 'Contingency tiers' });
  blocks.push({
    type: 'cards',
    items: plan.contingency.map((tier) => ({
      title: `Tier ${tier.tier}: up to ${fmt(tier.amount)}`,
      meta: `When: ${tier.trigger}`,
      body: tier.actions,
    })),
  });

  // --- Advisor insights ---
  if (insights && insights.advisorInsights.length > 0) {
    blocks.push({ type: 'heading', level: 2, text: 'Advisor insights' });
    blocks.push({ type: 'list', items: insights.advisorInsights });
    blocks.push({ type: 'note', text: AI_NOTE });
  }

  // --- Review ---
  blocks.push({ type: 'heading', level: 2, text: 'Review and adjustment' });
  for (const item of plan.reviewSchedule) {
    blocks.push({ type: 'heading', level: 3, text: `${capitalize(item.cadence)}: ${item.title}` });
    blocks.push({ type: 'list', items: item.checks });
  }
  if (insights && insights.reviewGuidelines.length > 0) {
    blocks.push({ type: 'heading', level: 3, text: 'Advisor guidelines' });
    blocks.push({ type: 'list', items: insights.reviewGuidelines });
    blocks.push({ type: 'note', text: AI_NOTE });
  }

  // --- Method ---
  blocks.push({ type: 'heading', level: 2, text: 'Assumptions and method' });
  blocks.push({ type: 'list', items: plan.assumptions.notes });
  blocks.push({
    type: 'note',
    text: `Every figure in this report is calculated from the inputs you provided.${
      insights
        ? ' Sections marked as written by the AI advisor are generated text and can contain mistakes.'
        : ''
    } This report supports planning; it is not regulated financial, tax or legal advice.`,
  });

  return {
    title: `Budget plan: ${business.name}`,
    subtitle: [
      INDUSTRY_LABELS[business.industry],
      STAGE_LABELS[business.stage],
      `${business.employees} ${business.employees === 1 ? 'employee' : 'employees'}`,
      `Prepared ${date}`,
    ].join(' · '),
    blocks,
  };
}

const PRIORITY_LABELS = { high: 'High priority', medium: 'Medium priority', low: 'Low priority' };

function engineCard(item: Recommendation, fmt: (amount: number) => string): Card {
  const meta = [PRIORITY_LABELS[item.priority]];
  if (item.amount !== null) meta.push(`${fmt(item.amount)} a year`);
  return { title: item.title, meta: meta.join(' · '), body: [item.detail] };
}

function advisorCard(item: AdvisorRecommendation, fmt: (amount: number) => string): Card {
  const meta = [PRIORITY_LABELS[item.priority], INSIGHT_TIMEFRAME_LABELS[item.timeframe]];
  if (item.estimatedAnnualImpact !== null) {
    meta.push(`About ${fmt(item.estimatedAnnualImpact)} a year`);
  }
  return {
    title: item.title,
    meta: meta.join(' · '),
    body: [item.rationale, `First step: ${item.action}`],
  };
}
