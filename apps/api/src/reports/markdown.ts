import { pct } from '../common/format.js';
import type { Block, ReportDocument } from './document.js';

/** Renders the report as GitHub-flavoured Markdown. */
export function renderMarkdown(document: ReportDocument): string {
  const parts = [`# ${escape(document.title)}`, `_${escape(document.subtitle)}_`];
  for (const block of document.blocks) parts.push(renderBlock(block));
  return `${parts.join('\n\n')}\n`;
}

function renderBlock(block: Block): string {
  switch (block.type) {
    case 'heading':
      return `${'#'.repeat(block.level)} ${escape(block.text)}`;
    case 'paragraph':
      return escape(block.text);
    case 'note':
      return `_${escape(block.text)}_`;
    case 'list':
      return block.items.map((item) => `- ${escape(item)}`).join('\n');
    case 'table':
      return table(
        block.columns.map((column) => column.header),
        block.columns.map((column) => column.align),
        block.footer
          ? [...block.rows, block.footer.map((cell) => (cell ? `**${escape(cell)}**` : ''))]
          : block.rows,
        // Footer cells are already escaped and wrapped in bold.
        block.footer ? block.rows.length : -1,
      );
    case 'stats':
      return table(
        ['Measure', 'Value', 'Detail'],
        ['left', 'right', 'left'],
        block.items.map((item) => [item.label, item.value, item.detail ?? '']),
      );
    case 'split':
      return [
        `**${escape(block.title)}**`,
        table(
          ['Use', 'Amount', 'Share'],
          ['left', 'right', 'right'],
          block.parts.map((part) => [part.label, part.display, pct(part.sharePct)]),
        ),
      ].join('\n\n');
    case 'meter':
      return `**${escape(block.label)}:** ${pct(block.pct)} (${escape(block.caption)})`;
    case 'cards':
      return block.items
        .map((card) => {
          const head = `- **${escape(card.title)}**${card.meta ? ` (${escape(card.meta)})` : ''}`;
          return [head, ...card.body.map((line) => `  ${escape(line)}`)].join('  \n');
        })
        .join('\n');
  }
}

function table(
  headers: string[],
  aligns: ('left' | 'right')[],
  rows: string[][],
  preEscapedRow = -1,
): string {
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [
    line(headers.map(escape)),
    line(aligns.map((align) => (align === 'right' ? '---:' : ':---'))),
    ...rows.map((row, i) => line(i === preEscapedRow ? row : row.map(escape))),
  ].join('\n');
}

/**
 * Business names, notes and AI text are plain text: characters Markdown would read as
 * formatting are escaped, and line breaks are flattened so they cannot break a table or list.
 */
function escape(text: string): string {
  return text
    .replace(/\s*\n\s*/g, ' ')
    .replace(/[\\`*_[\]<>|]/g, '\\$&')
    .replace(/^([#+-]|\d+\.)(?=\s)/, '\\$1');
}
