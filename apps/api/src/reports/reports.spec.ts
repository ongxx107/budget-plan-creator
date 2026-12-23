import { SAMPLE_INPUT, type BudgetInput } from '@budget-plan/shared';
import { describe, expect, it } from 'vitest';
import { SAMPLE_INSIGHTS } from '../../test/fixtures.js';
import { buildPlan } from '../engine/engine.js';
import { buildReportDocument, type Block } from './document.js';
import { renderHtml } from './html.js';
import { renderMarkdown } from './markdown.js';
import { pdfSafe, renderPdf } from './pdf.js';
import { fileName } from './reports.controller.js';

const DATE = new Date('2026-12-23T10:00:00Z');
const AI_NOTE = 'Written by the AI advisor from the figures in this report.';

const headings = (blocks: Block[]) =>
  blocks.flatMap((block) => (block.type === 'heading' && block.level === 2 ? [block.text] : []));

function named(name: string): BudgetInput {
  return { ...SAMPLE_INPUT, business: { ...SAMPLE_INPUT.business, name } };
}

describe('buildReportDocument', () => {
  const plan = buildPlan(SAMPLE_INPUT);

  it('lays out the rule-based report', () => {
    const document = buildReportDocument(plan, null, DATE);

    expect(document.title).toBe('Budget plan: Harbor Street Coffee Roasters');
    expect(document.subtitle).toBe(
      'E-commerce · Growth · 9 employees · Prepared December 23, 2026',
    );
    expect(headings(document.blocks)).toEqual([
      'Executive summary',
      'Budget allocation',
      'Recommendations',
      'Emergency fund',
      'Risk assessment and contingency plan',
      'Review and adjustment',
      'Assumptions and method',
    ]);
    expect(JSON.stringify(document)).not.toContain(AI_NOTE);
  });

  it('adds the advisor sections and marks them as AI-written', () => {
    const document = buildReportDocument(plan, SAMPLE_INSIGHTS, DATE);
    const text = JSON.stringify(document);

    expect(headings(document.blocks)).toContain('Advisor insights');
    expect(text).toContain(SAMPLE_INSIGHTS.executiveSummary);
    expect(text).toContain('Fund the wholesale subscription launch');
    expect(text).toContain('About $40,000 a year');
    expect(text).toContain(AI_NOTE);
  });

  it('shows how the whole of projected revenue is used', () => {
    const split = buildReportDocument(plan, null, DATE).blocks.find(
      (block) => block.type === 'split',
    );

    expect(split?.parts.reduce((total, part) => total + part.amount, 0)).toBe(
      plan.allocation.projectedRevenue,
    );
  });

  it('explains a shortfall instead of drawing a split', () => {
    const losing = buildPlan({
      ...SAMPLE_INPUT,
      financials: { ...SAMPLE_INPUT.financials, revenue: 40_000, expectedGrowthPct: 0 },
    });
    const document = buildReportDocument(losing, null, DATE);

    expect(losing.allocation.uses.shortfall).toBeGreaterThan(0);
    expect(document.blocks.some((block) => block.type === 'split')).toBe(false);
    expect(JSON.stringify(document)).toContain('short');
  });
});

describe('renderMarkdown', () => {
  it('renders headings, tables and lists', () => {
    const markdown = renderMarkdown(buildReportDocument(buildPlan(SAMPLE_INPUT), null, DATE));

    expect(markdown).toMatch(/^# Budget plan: Harbor Street Coffee Roasters\n/);
    expect(markdown).toContain('## Budget allocation');
    expect(markdown).toContain(
      '| Category | This year | Next year | Change | % of revenue | Reference |',
    );
    expect(markdown).toContain('| :--- | ---: | ---: | ---: | ---: | ---: |');
    expect(markdown).toContain('- **Reduce other expenses by $12,353**');
  });

  it('escapes characters that Markdown would interpret', () => {
    const plan = buildPlan(named('A*B | <C> _D_'));
    const markdown = renderMarkdown(buildReportDocument(plan, null, DATE));

    expect(markdown).toContain('# Budget plan: A\\*B \\| \\<C\\> \\_D\\_');
  });
});

describe('renderHtml', () => {
  it('renders one self-contained document', () => {
    const html = renderHtml(buildReportDocument(buildPlan(SAMPLE_INPUT), SAMPLE_INSIGHTS, DATE));

    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain('<h1>Budget plan: Harbor Street Coffee Roasters</h1>');
    expect(html).toContain('<table');
    expect(html).not.toMatch(/<script|<link|src=|url\(/);
  });

  it('escapes user text', () => {
    const plan = buildPlan(named('<img src=x onerror=alert(1)> & "Sons"'));
    const html = renderHtml(buildReportDocument(plan, null, DATE));

    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;Sons&quot;');
  });
});

describe('renderPdf', () => {
  it('renders a PDF', async () => {
    const pdf = await renderPdf(
      buildReportDocument(buildPlan(SAMPLE_INPUT), SAMPLE_INSIGHTS, DATE),
    );

    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdf.subarray(-6).toString('latin1')).toContain('%%EOF');
    expect(pdf.length).toBeGreaterThan(5_000);
  });

  it('renders text the built-in fonts cannot draw without failing', async () => {
    const plan = buildPlan(named('Кофе 珈琲 ☕ Roasters'));

    await expect(renderPdf(buildReportDocument(plan, null, DATE))).resolves.toBeInstanceOf(Buffer);
  });
});

describe('pdfSafe', () => {
  it('keeps Western European text and typographic punctuation', () => {
    expect(pdfSafe('Café Zürich – “très bien” · €5')).toBe('Café Zürich – “très bien” · €5');
  });

  it('swaps common symbols for ASCII', () => {
    expect(pdfSafe('a → b, x ≥ 2, 5 − 3')).toBe('a -> b, x >= 2, 5 - 3');
  });

  it('replaces anything else with a question mark', () => {
    expect(pdfSafe('Кофе ☕')).toBe('???? ?');
  });
});

describe('fileName', () => {
  it('builds an ASCII file name from the business name and date', () => {
    expect(fileName('Harbor Street Coffee Roasters', DATE, 'pdf')).toBe(
      'budget-plan-harbor-street-coffee-roasters-2026-12-23.pdf',
    );
    expect(fileName('Café "Zürich" & Söhne', DATE, 'md')).toBe(
      'budget-plan-cafe-zurich-sohne-2026-12-23.md',
    );
  });

  it('falls back when nothing usable is left, and keeps long names short', () => {
    expect(fileName('珈琲', DATE, 'html')).toBe('budget-plan-business-2026-12-23.html');
    expect(fileName('a'.repeat(80), DATE, 'pdf')).toBe(
      `budget-plan-${'a'.repeat(40)}-2026-12-23.pdf`,
    );
  });
});
