import { inflateSync } from 'node:zlib';
import { MAX_AMOUNT, SAMPLE_INPUT, type BudgetInput } from '@budget-plan/shared';
import { describe, expect, it } from 'vitest';
import { SAMPLE_INSIGHTS } from '../../test/fixtures.js';
import { buildPlan } from '../engine/engine.js';
import { buildReportDocument, type Block, type Column, type ReportDocument } from './document.js';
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

  it('keeps a note with the end of the block above it', async () => {
    const NOTE = 'Small print for the block above.';
    const TEXT = 'Costs rise with inflation and payroll grows with part of any revenue growth. ';
    const columns: Column[] = [
      { header: 'Category', align: 'left', width: 3 },
      { header: 'Budget', align: 'right', width: 1 },
    ];
    const smallTable: Block = {
      type: 'table',
      columns,
      rows: [['Rent', '$1,200']],
      footer: ['Total', '$1,200'],
    };
    const endings: Record<string, Block> = {
      'a long paragraph': { type: 'paragraph', text: TEXT.repeat(8).trim() },
      'a short paragraph': { type: 'paragraph', text: 'One line of text.' },
      'a list': { type: 'list', items: ['First item.', 'Second item.', 'Third item.'] },
      'one list item': { type: 'list', items: ['The only item.'] },
      cards: {
        type: 'cards',
        items: [
          { title: 'First card', meta: 'High priority', body: ['What to do.', 'First step.'] },
          { title: 'Second card', body: ['What to do.'] },
        ],
      },
      'one card': { type: 'cards', items: [{ title: 'Only card', body: ['What to do.'] }] },
      'a small table': smallTable,
      // Its rows are several lines high, so it is taller than the renderer expects at its start.
      'a table of long cells': {
        type: 'table',
        columns,
        rows: Array.from({ length: 2 }, () => [TEXT.repeat(3).trim(), '$1,200']),
      },
      tiles: { type: 'stats', items: [{ label: 'Target', value: '$1,200', detail: '6 months' }] },
      'a split': {
        type: 'split',
        title: 'How revenue is used',
        parts: [{ label: 'Costs', amount: 1200, display: '$1,200', sharePct: 100 }],
      },
      'a meter': { type: 'meter', label: 'Funded', pct: 40, caption: '$480 of $1,200' },
    };
    // Under a heading the note is a long one. A heading always asks for more room than a short
    // block and a one-line note take, which would hide whether it counts the note.
    const cases = [
      { titled: true, note: Array.from({ length: 5 }, () => NOTE).join('\n'), from: 30 },
      { titled: false, note: NOTE, from: 35 },
    ];

    const problems: string[] = [];

    for (const [name, ending] of Object.entries(endings)) {
      for (const { titled, note, from } of cases) {
        const notePages = new Set<number>();
        let atFoot = 0;
        // The block is pushed down the page and over its foot in small steps: a line above it
        // is 14.1 points high, and a line set as a note is 2.3 points higher.
        for (let lines = from; lines < from + 13; lines++) {
          for (let notes = 0; notes < 7; notes++) {
            const document: ReportDocument = {
              title: 'Report',
              subtitle: 'Prepared for a test',
              blocks: [
                ...Array.from({ length: notes }, (): Block => ({ type: 'note', text: '-' })),
                {
                  type: 'paragraph',
                  text: Array.from({ length: lines - notes }, () => '-').join('\n'),
                },
                ...(titled ? [{ type: 'heading', level: 3, text: 'Section' } as const] : []),
                ending,
                { type: 'note', text: note },
                { type: 'paragraph', text: 'What comes next.' },
              ],
            };
            const pages = pdfPages(await renderPdf(document)).map((page) => page.slice(0, -2));
            const text = pages.flat().join(' ').replace(/\s+/g, ' ');
            const noteLines = pages.map((page) => page.filter((line) => line === NOTE).length);
            notePages.add(noteLines.findIndex(Boolean));
            // The note is the last thing on the first page.
            if (noteLines[0] > 0 && !pages[0].includes('What comes next.')) atFoot++;
            const where = `${name}, ${titled ? 'titled, ' : ''}${lines} lines, ${notes} as notes`;
            const fail = (what: string) => problems.push(`${what}: ${where}`);

            // All of the note is on one page, and not at its top, where it would read as a
            // caption of what comes next.
            if (noteLines.filter(Boolean).join() !== `${note.split('\n').length}`) {
              fail('note in pieces');
            }
            if (pages.some((page) => page[0] === NOTE)) fail('note at the top of a page');
            if (pages.some((page) => page.at(-1) === 'Section')) fail('heading left behind');
            // Nothing is lost or repeated where a paragraph is split.
            if (ending.type === 'paragraph' && !text.includes(ending.text)) fail('text changed');
            // A small table moves as a whole and does not leave its header behind.
            if (
              ending === smallTable &&
              pages.flat().filter((line) => line === 'Category').length > 1
            ) {
              fail('small table split');
            }
          }
        }
        // The steps have to take the note from the first page to the second.
        if ([...notePages].sort().join() !== '0,1') {
          problems.push(`foot of the page not reached: ${name}`);
        }
        // A note that still fits stays where it is. From the step that takes the line under
        // it off the page to the step that takes the note off, the block moves down 16.6
        // points: 7 steps or more. A heading and a small table ask for room in round figures.
        if (!titled && ending !== smallTable && atFoot < 7) {
          problems.push(`note moved off the page too soon: ${name}`);
        }
      }
    }

    expect(problems).toEqual([]);
    // Some two thousand documents take about two seconds, which a slow machine could stretch
    // past the usual limit of five.
  }, 20_000);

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
