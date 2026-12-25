import { inflateSync } from 'node:zlib';
import { MAX_AMOUNT, SAMPLE_INPUT, type BudgetInput } from '@budget-plan/shared';
import { describe, expect, it } from 'vitest';
import { SAMPLE_INSIGHTS } from '../../test/fixtures.js';
import { buildPlan } from '../engine/engine.js';
import { buildReportDocument, type Block } from './document.js';
import { renderHtml } from './html.js';
import { renderMarkdown } from './markdown.js';
import { pdfSafe, renderPdf } from './pdf.js';
import { fileName } from './render.js';

const DATE = new Date('2026-12-23T10:00:00Z');
const AI_NOTE = 'Written by the AI advisor from the figures in this report.';

const headings = (blocks: Block[]) =>
  blocks.flatMap((block) => (block.type === 'heading' && block.level === 2 ? [block.text] : []));

function named(name: string): BudgetInput {
  return { ...SAMPLE_INPUT, business: { ...SAMPLE_INPUT.business, name } };
}

/** The sample business with the largest amounts the form accepts. */
function largest(): BudgetInput {
  const expenses = { ...SAMPLE_INPUT.financials.expenses };
  for (const category of Object.keys(expenses) as (keyof typeof expenses)[]) {
    expenses[category] = MAX_AMOUNT / 20;
  }
  return {
    ...SAMPLE_INPUT,
    financials: {
      ...SAMPLE_INPUT.financials,
      revenue: MAX_AMOUNT,
      cashReserves: MAX_AMOUNT,
      debtBalance: MAX_AMOUNT,
      expenses,
    },
  };
}

const WINDOWS_1252 = new TextDecoder('windows-1252');

/**
 * The lines of text on each page, read back from the PDF: PDFKit writes one compressed
 * content stream per page, and each line of text as one `[<hex> ...] TJ` operator. The last
 * two lines of a page are its footer.
 */
function pdfPages(pdf: Buffer): string[][] {
  const raw = pdf.toString('latin1');
  const pages: string[][] = [];
  for (const marker of raw.matchAll(/(?<!end)stream\r?\n/g)) {
    const start = marker.index + marker[0].length;
    const content = inflateSync(pdf.subarray(start, raw.indexOf('endstream', start)));
    const lines = content.toString('latin1').matchAll(/\[([^\]]*)\]\s*TJ/g);
    pages.push(
      [...lines].map(([, line]) =>
        [...line.matchAll(/<([0-9a-f]*)>/gi)]
          .map(([, hex]) => WINDOWS_1252.decode(Buffer.from(hex, 'hex')))
          .join(''),
      ),
    );
  }
  return pages;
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

  it('keeps the closing note on the page of its section', async () => {
    const document = buildReportDocument(buildPlan(SAMPLE_INPUT), null, DATE);
    const pages = pdfPages(await renderPdf(document));
    const last = pages.find((lines) =>
      lines.some((line) => line.startsWith('Every figure in this report')),
    );

    expect(last).toContain('Assumptions and method');
  });

  it('never leaves a heading at the bottom of a page', async () => {
    const inputs: BudgetInput[] = [
      SAMPLE_INPUT,
      largest(),
      { ...SAMPLE_INPUT, goals: { ...SAMPLE_INPUT.goals, primaryGoal: 'expand_market' } },
      named('W'.repeat(80)),
    ];

    for (const input of inputs) {
      const document = buildReportDocument(buildPlan(input), null, DATE);
      const titles = document.blocks.flatMap((block) =>
        block.type === 'heading' ? [block.text] : [],
      );
      const endings = pdfPages(await renderPdf(document)).map((lines) => lines.at(-3));

      expect(endings.filter((line) => line && titles.includes(line))).toEqual([]);
    }
  });

  it('prints a figure in one piece, however long', async () => {
    const swiss = largest();
    swiss.business = { ...swiss.business, currency: 'CHF' };
    swiss.financials.expectedGrowthPct = 500;

    for (const input of [largest(), swiss]) {
      const document = buildReportDocument(buildPlan(input), null, DATE);
      const lines = new Set(pdfPages(await renderPdf(document)).flat());
      const figures = document.blocks.flatMap((block) => {
        if (block.type === 'stats') return block.items.map((item) => item.value);
        if (block.type !== 'table') return [];
        return [...block.rows, ...(block.footer ? [block.footer] : [])].flatMap((cells) =>
          cells.filter((_, i) => block.columns[i].align === 'right'),
        );
      });
      // Text such as "Grow revenue" may wrap between its words; "$1,200" and "12.5%" may not.
      const whole = figures.filter((figure) => /\d/.test(figure) && !figure.includes(' '));

      expect(whole.length).toBeGreaterThan(50);
      expect(whole.filter((figure) => !lines.has(pdfSafe(figure)))).toEqual([]);
    }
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
