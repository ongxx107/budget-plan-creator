import { pct } from '../common/format.js';
import type { Block, ReportDocument } from './document.js';

/**
 * Renders the report as one self-contained HTML file: no scripts, no external requests, and
 * print styles so the browser's "Save as PDF" also gives a clean document.
 */
export function renderHtml(document: ReportDocument): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(document.title)}</title>
<style>${STYLES}</style>
</head>
<body>
<main>
<header>
<h1>${escape(document.title)}</h1>
<p class="subtitle">${escape(document.subtitle)}</p>
</header>
${document.blocks.map(renderBlock).join('\n')}
</main>
</body>
</html>
`;
}

/** Categorical slots in fixed order, with the ink that is legible on each fill. */
const SPLIT_COLORS = [
  { fill: '#257de0', ink: '#ffffff' },
  { fill: '#f47230', ink: '#ffffff' },
  { fill: '#00b894', ink: '#ffffff' },
  { fill: '#f2a600', ink: '#0b0b0b' },
  { fill: '#ee7fac', ink: '#ffffff' },
];

function renderBlock(block: Block): string {
  switch (block.type) {
    case 'heading':
      return `<h${block.level}>${escape(block.text)}</h${block.level}>`;
    case 'paragraph':
      return `<p>${escape(block.text)}</p>`;
    case 'note':
      return `<p class="note">${escape(block.text)}</p>`;
    case 'list':
      return `<ul>${block.items.map((item) => `<li>${escape(item)}</li>`).join('')}</ul>`;
    case 'table': {
      const cls = (i: number) => (block.columns[i]?.align === 'right' ? ' class="num"' : '');
      const row = (cells: string[], tag: 'td' | 'th') =>
        `<tr>${cells.map((cell, i) => `<${tag}${cls(i)}>${escape(cell)}</${tag}>`).join('')}</tr>`;
      return `<div class="table-wrap"><table>
<thead>${row(
        block.columns.map((column) => column.header),
        'th',
      )}</thead>
<tbody>${block.rows.map((cells) => row(cells, 'td')).join('')}</tbody>
${block.footer ? `<tfoot>${row(block.footer, 'td')}</tfoot>` : ''}
</table></div>`;
    }
    case 'stats':
      return `<dl class="stats">${block.items
        .map(
          (item) =>
            `<div><dt>${escape(item.label)}</dt><dd>${escape(item.value)}</dd>${
              item.detail ? `<dd class="detail">${escape(item.detail)}</dd>` : ''
            }</div>`,
        )
        .join('')}</dl>`;
    case 'split': {
      // The colour follows the part, not its position, so a part at zero does not repaint the rest.
      const parts = block.parts.map((part, i) => ({
        ...part,
        color: SPLIT_COLORS[i % SPLIT_COLORS.length],
      }));
      const drawn = parts.filter((part) => part.amount > 0);
      return `<figure class="split">
<figcaption>${escape(block.title)}</figcaption>
<div class="bar" role="img" aria-label="${escape(
        drawn.map((part) => `${part.label} ${part.display}, ${pct(part.sharePct)}`).join('; '),
      )}">${drawn
        .map(
          (part) =>
            // A label is printed only where the block is wide enough to hold it.
            `<span style="flex:${part.amount} 0 0;background:${part.color.fill};color:${part.color.ink}">${
              part.sharePct >= 9 ? `<b>${pct(part.sharePct)}</b>` : ''
            }</span>`,
        )
        .join('')}</div>
<ul class="legend">${parts
        .map(
          (part) =>
            `<li><i style="background:${part.color.fill}"></i><span>${escape(part.label)}</span><b>${escape(part.display)}</b><em>${pct(part.sharePct)}</em></li>`,
        )
        .join('')}</ul>
</figure>`;
    }
    case 'meter': {
      const width = Math.max(0, Math.min(100, block.pct));
      return `<div class="meter">
<div class="meter-head"><span>${escape(block.label)}</span><b>${pct(block.pct)}</b></div>
<div class="track" role="img" aria-label="${escape(`${block.label}: ${pct(block.pct)}`)}"><span style="width:${width}%"></span></div>
<p class="detail">${escape(block.caption)}</p>
</div>`;
    }
    case 'cards':
      return `<div class="cards">${block.items
        .map(
          (card) =>
            `<article><h4>${escape(card.title)}</h4>${
              card.meta ? `<p class="meta">${escape(card.meta)}</p>` : ''
            }${card.body.map((line) => `<p>${escape(line)}</p>`).join('')}</article>`,
        )
        .join('')}</div>`;
  }
}

/** Everything in the report is plain text, including the business name, notes and AI output. */
function escape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STYLES = `
:root{color-scheme:light;--ink:#191919;--muted:#666666;--line:#e7e7e7;--rule:#c2c2c2;--plane:#f9f9f9;--surface:#ffffff;--accent:#257de0;--track:#cce3fd}
*{box-sizing:border-box}
html{background:var(--plane)}
body{margin:0;font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink)}
main{max-width:860px;margin:32px auto;padding:48px 56px;background:var(--surface);border:1px solid var(--line);border-radius:12px}
header{border-bottom:1px solid var(--rule);padding-bottom:20px;margin-bottom:8px}
h1{font-size:28px;line-height:1.2;margin:0 0 6px;text-wrap:balance}
.subtitle{margin:0;color:var(--muted)}
h2{font-size:20px;margin:40px 0 12px;padding-top:20px;border-top:1px solid var(--line);break-after:avoid}
header+h2{border-top:0;padding-top:0;margin-top:28px}
h3{font-size:15px;margin:26px 0 8px;break-after:avoid}
h4{font-size:15px;margin:0 0 2px}
p{margin:0 0 10px;max-width:70ch}
ul{margin:0 0 10px;padding-left:20px}
li{margin:0 0 5px;max-width:70ch}
.note,.detail,.meta{color:var(--muted);font-size:13px}
.note{font-style:italic}
.table-wrap{overflow-x:auto;margin:0 0 12px}
table{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}
th{text-align:left;font-weight:600;color:var(--muted);font-size:12px;border-bottom:1px solid var(--rule);padding:6px 8px;white-space:nowrap}
td{border-bottom:1px solid var(--line);padding:7px 8px;vertical-align:top}
th:first-child,td:first-child{padding-left:0}
th:last-child,td:last-child{padding-right:0}
th.num,td.num{text-align:right;white-space:nowrap}
tfoot td{font-weight:600;border-bottom:0;border-top:1px solid var(--rule)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:14px 0 6px}
.stats div{border:1px solid var(--line);border-radius:8px;padding:12px 14px;break-inside:avoid}
.stats dt{color:var(--muted);font-size:13px}
.stats dd{margin:2px 0 0;font-size:20px;font-weight:600}
.stats dd.detail{font-size:13px;font-weight:400}
.split{margin:14px 0 18px;break-inside:avoid}
.split figcaption{font-weight:600;margin-bottom:8px}
.bar{display:flex;gap:2px;height:28px}
.bar span{border-radius:4px;min-width:3px;font-size:12px;line-height:28px;white-space:nowrap}
.bar b{padding-left:8px;font-weight:600}
.legend{list-style:none;padding:0;margin:10px 0 0;display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:4px 24px;font-size:14px}
.legend li{display:flex;align-items:center;gap:8px;margin:0;max-width:none}
.legend i{width:10px;height:10px;border-radius:2px;flex:none}
.legend span{flex:1}
.legend b{font-weight:600;font-variant-numeric:tabular-nums}
.legend em{font-style:normal;color:var(--muted);min-width:46px;text-align:right;font-variant-numeric:tabular-nums}
.meter{margin:12px 0;max-width:480px;break-inside:avoid}
.meter-head{display:flex;justify-content:space-between;margin-bottom:6px}
.track{height:8px;border-radius:4px;background:var(--track);overflow:hidden}
.track span{display:block;height:100%;border-radius:4px;background:var(--accent)}
.meter .detail{margin-top:6px}
.cards{display:grid;gap:10px;margin:0 0 12px}
.cards article{border:1px solid var(--line);border-radius:8px;padding:12px 14px;break-inside:avoid}
.cards p{margin:6px 0 0}
.cards .meta{margin:0}
@media (max-width:640px){main{margin:0;padding:24px 18px;border:0;border-radius:0}}
@media print{html{background:#fff}main{margin:0;padding:0;border:0;max-width:none}body{font-size:11pt}.bar span,.legend i,.track,.track span{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
