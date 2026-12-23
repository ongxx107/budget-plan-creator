import PdfKit from 'pdfkit';
import { pct, sum } from '../common/format.js';
import type { Block, Card, Column, ReportDocument, SplitPart, Stat } from './document.js';

type Doc = InstanceType<typeof PdfKit>;

const REGULAR = 'Helvetica';
const BOLD = 'Helvetica-Bold';
const ITALIC = 'Helvetica-Oblique';

const INK = '#191919';
const MUTED = '#666666';
const LINE = '#e7e7e7';
const RULE = '#c2c2c2';
const ACCENT = '#257de0';
const TRACK = '#cce3fd';

/** Categorical slots in fixed order, with the ink that is legible on each fill. */
const SPLIT_COLORS = [
  { fill: '#257de0', ink: '#ffffff' },
  { fill: '#f47230', ink: '#ffffff' },
  { fill: '#00b894', ink: '#ffffff' },
  { fill: '#f2a600', ink: '#0b0b0b' },
  { fill: '#ee7fac', ink: '#ffffff' },
];

/** Renders the report as an A4 PDF. PDFKit is plain JavaScript, so no browser is needed in the image. */
export function renderPdf(document: ReportDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PdfKit({
      size: 'A4',
      margins: { top: 56, bottom: 64, left: 50, right: 50 },
      // Pages stay open until the end, so the footer can say "Page 2 of 5".
      bufferPages: true,
      info: { Title: pdfSafe(document.title), Creator: 'Budget Plan Creator' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    new PdfWriter(doc).write(document);
    doc.end();
  });
}

class PdfWriter {
  private readonly left: number;
  private readonly width: number;

  constructor(private readonly doc: Doc) {
    this.left = doc.page.margins.left;
    this.width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  }

  write(document: ReportDocument): void {
    const { doc } = this;
    doc.font(BOLD).fontSize(22).fillColor(INK);
    doc.text(pdfSafe(document.title), this.left, doc.y, { width: this.width });
    doc.y += 4;
    doc.font(REGULAR).fontSize(10).fillColor(MUTED);
    doc.text(pdfSafe(document.subtitle), this.left, doc.y, { width: this.width });
    doc.y += 12;
    this.hairline(RULE);
    doc.y += 4;

    let first = true;
    for (const block of document.blocks) {
      this.block(block, first);
      first = false;
    }
    this.footers(document.title);
  }

  private block(block: Block, first: boolean): void {
    switch (block.type) {
      case 'heading':
        return this.heading(block.level, block.text, first);
      case 'paragraph':
        return this.paragraph(block.text);
      case 'note':
        return this.note(block.text);
      case 'list':
        return this.list(block.items);
      case 'table':
        return this.table(block.columns, block.rows, block.footer);
      case 'stats':
        return this.stats(block.items);
      case 'split':
        return this.split(block.title, block.parts);
      case 'meter':
        return this.meter(block.label, block.pct, block.caption);
      case 'cards':
        return this.cards(block.items);
    }
  }

  // --- Layout helpers ---

  private get bottom(): number {
    return this.doc.page.height - this.doc.page.margins.bottom;
  }

  private get pageHeight(): number {
    return this.bottom - this.doc.page.margins.top;
  }

  private get atTop(): boolean {
    return this.doc.y <= this.doc.page.margins.top + 1;
  }

  /** Starts a new page unless `height` still fits on this one. */
  private ensure(height: number): void {
    if (this.doc.y + height > this.bottom) this.doc.addPage();
  }

  private hairline(color: string, y = this.doc.y): void {
    this.doc
      .moveTo(this.left, y)
      .lineTo(this.left + this.width, y)
      .lineWidth(0.5)
      .strokeColor(color)
      .stroke();
  }

  // --- Blocks ---

  private heading(level: 2 | 3, text: string, first: boolean): void {
    const { doc } = this;
    if (level === 2) {
      // Keep a heading with at least the start of its section.
      this.ensure(130);
      if (!first && !this.atTop) {
        doc.y += 14;
        this.hairline(LINE);
      }
      doc.y += 12;
      doc.font(BOLD).fontSize(14).fillColor(INK);
      doc.text(pdfSafe(text), this.left, doc.y, { width: this.width });
      doc.y += 6;
    } else {
      this.ensure(96);
      if (!this.atTop) doc.y += 8;
      doc.font(BOLD).fontSize(10.5).fillColor(INK);
      doc.text(pdfSafe(text), this.left, doc.y, { width: this.width });
      doc.y += 4;
    }
  }

  private paragraph(text: string): void {
    const { doc } = this;
    doc.font(REGULAR).fontSize(10).fillColor(INK);
    doc.text(pdfSafe(text), this.left, doc.y, { width: this.width, lineGap: 2.5 });
    doc.y += 5;
  }

  private note(text: string): void {
    const { doc } = this;
    const safe = pdfSafe(text);
    doc.font(ITALIC).fontSize(8.5).fillColor(MUTED);
    const height = doc.heightOfString(safe, { width: this.width, lineGap: 1.5 });
    if (height < this.pageHeight) this.ensure(height);
    doc.fillColor(MUTED).text(safe, this.left, doc.y, { width: this.width, lineGap: 1.5 });
    doc.y += 5;
  }

  private list(items: string[]): void {
    const { doc } = this;
    const indent = 12;
    for (const item of items) {
      const text = pdfSafe(item);
      doc.font(REGULAR).fontSize(10).fillColor(INK);
      const height = doc.heightOfString(text, { width: this.width - indent, lineGap: 2.5 });
      if (height < this.pageHeight) this.ensure(height);
      doc.circle(this.left + 3, doc.y + 5, 1.4).fill(INK);
      doc.fillColor(INK).text(text, this.left + indent, doc.y, {
        width: this.width - indent,
        lineGap: 2.5,
      });
      doc.y += 2.5;
    }
    doc.y += 3;
  }

  private table(columns: Column[], rows: string[][], footer?: string[]): void {
    const { doc } = this;
    const gutter = 12;
    const totalWeight = sum(columns.map((column) => column.width));
    const widths = columns.map((column) => (column.width / totalWeight) * this.width);
    // Half a gutter on each side of every inner column boundary; the outer edges stay flush.
    const slots = widths.map((width, i) => {
      const x = this.left + sum(widths.slice(0, i)) + (i === 0 ? 0 : gutter / 2);
      const trimmed =
        width - (i === 0 ? 0 : gutter / 2) - (i === widths.length - 1 ? 0 : gutter / 2);
      return { x, width: trimmed };
    });

    const drawRow = (cells: string[], kind: 'header' | 'body' | 'footer') => {
      const texts = cells.map(pdfSafe);
      doc.font(kind === 'body' ? REGULAR : BOLD).fontSize(kind === 'header' ? 8 : 8.5);
      const height =
        Math.max(
          ...texts.map((text, i) => doc.heightOfString(text || ' ', { width: slots[i].width })),
        ) + 8;

      if (doc.y + height > this.bottom) {
        doc.addPage();
        // Repeat the column headers on the new page.
        if (kind !== 'header')
          drawRow(
            columns.map((column) => column.header),
            'header',
          );
        doc.font(kind === 'body' ? REGULAR : BOLD).fontSize(8.5);
      }

      const y = doc.y;
      if (kind === 'footer') this.hairline(RULE, y);
      doc.fillColor(kind === 'header' ? MUTED : INK);
      texts.forEach((text, i) => {
        doc.text(text, slots[i].x, y + 4, { width: slots[i].width, align: columns[i].align });
      });
      doc.y = y + height;
      if (kind !== 'footer') this.hairline(kind === 'header' ? RULE : LINE);
    };

    // A table that fits on a page starts on a new one rather than breaking after a row or two.
    const estimatedHeight = (rows.length + (footer ? 2 : 1)) * 20;
    this.ensure(estimatedHeight <= this.pageHeight * 0.6 ? estimatedHeight : 100);
    drawRow(
      columns.map((column) => column.header),
      'header',
    );
    for (const row of rows) drawRow(row, 'body');
    if (footer) drawRow(footer, 'footer');
    doc.y += 8;
  }

  private stats(items: Stat[]): void {
    const { doc } = this;
    const perRow = items.length === 4 ? 4 : 3;
    const gap = 8;
    const pad = 9;
    const tileWidth = (this.width - gap * (perRow - 1)) / perRow;
    const inner = tileWidth - pad * 2;

    doc.y += 4;
    for (let i = 0; i < items.length; i += perRow) {
      const row = items.slice(i, i + perRow);
      const heights = row.map((item) => {
        let height = pad * 2;
        height += doc
          .font(REGULAR)
          .fontSize(8)
          .heightOfString(pdfSafe(item.label), { width: inner });
        height +=
          2 + doc.font(BOLD).fontSize(12.5).heightOfString(pdfSafe(item.value), { width: inner });
        if (item.detail) {
          height +=
            2 +
            doc.font(REGULAR).fontSize(8).heightOfString(pdfSafe(item.detail), { width: inner });
        }
        return height;
      });
      const height = Math.max(...heights);
      this.ensure(height + gap);

      const y = doc.y;
      row.forEach((item, column) => {
        const x = this.left + column * (tileWidth + gap);
        doc.roundedRect(x, y, tileWidth, height, 4).lineWidth(0.5).strokeColor(LINE).stroke();
        doc.font(REGULAR).fontSize(8).fillColor(MUTED);
        doc.text(pdfSafe(item.label), x + pad, y + pad, { width: inner });
        doc.font(BOLD).fontSize(12.5).fillColor(INK);
        doc.text(pdfSafe(item.value), x + pad, doc.y + 2, { width: inner });
        if (item.detail) {
          doc.font(REGULAR).fontSize(8).fillColor(MUTED);
          doc.text(pdfSafe(item.detail), x + pad, doc.y + 2, { width: inner });
        }
      });
      doc.y = y + height + gap;
    }
    doc.y += 2;
  }

  private split(title: string, parts: SplitPart[]): void {
    const { doc } = this;
    const barHeight = 16;
    const gap = 1.5;
    const legendRowHeight = 14;
    const legendRows = Math.ceil(parts.length / 2);
    // The colour follows the part, not its position, so a part at zero does not repaint the rest.
    const colored = parts.map((part, i) => ({
      ...part,
      color: SPLIT_COLORS[i % SPLIT_COLORS.length],
    }));
    const drawn = colored.filter((part) => part.amount > 0);

    this.ensure(18 + barHeight + 8 + legendRows * legendRowHeight + 10);
    doc.y += 4;
    doc.font(BOLD).fontSize(10).fillColor(INK);
    doc.text(pdfSafe(title), this.left, doc.y, { width: this.width });
    doc.y += 5;

    const y = doc.y;
    const total = sum(drawn.map((part) => part.amount));
    const usable = this.width - gap * (drawn.length - 1);
    let x = this.left;
    for (const part of drawn) {
      const width = Math.max(1.5, (part.amount / total) * usable);
      doc.roundedRect(x, y, width, barHeight, Math.min(2.5, width / 2)).fill(part.color.fill);
      const label = pct(part.sharePct);
      doc.font(BOLD).fontSize(8);
      // A label is printed only where the block is wide enough to hold it.
      if (doc.widthOfString(label) + 10 <= width) {
        doc.fillColor(part.color.ink).text(label, x + 5, y + 4.5, { lineBreak: false });
      }
      x += width + gap;
    }

    const legendTop = y + barHeight + 8;
    const columnGap = 24;
    const columnWidth = (this.width - columnGap) / 2;
    const shareWidth = 38;
    colored.forEach((part, i) => {
      const lx = this.left + (i % 2) * (columnWidth + columnGap);
      const ly = legendTop + Math.floor(i / 2) * legendRowHeight;
      doc.rect(lx, ly + 1.5, 7, 7).fill(part.color.fill);
      doc.font(REGULAR).fontSize(9).fillColor(INK);
      doc.text(pdfSafe(part.label), lx + 12, ly, { lineBreak: false });
      const share = pct(part.sharePct);
      doc.fillColor(MUTED);
      doc.text(share, lx + columnWidth - doc.widthOfString(share), ly, { lineBreak: false });
      const amount = pdfSafe(part.display);
      doc.font(BOLD).fillColor(INK);
      doc.text(amount, lx + columnWidth - shareWidth - doc.widthOfString(amount), ly, {
        lineBreak: false,
      });
    });
    doc.y = legendTop + legendRows * legendRowHeight + 8;
  }

  private meter(label: string, value: number, caption: string): void {
    const { doc } = this;
    const width = Math.min(this.width, 300);
    const trackHeight = 5;
    this.ensure(46);
    doc.y += 2;

    const y = doc.y;
    doc.font(REGULAR).fontSize(10).fillColor(INK);
    doc.text(pdfSafe(label), this.left, y, { lineBreak: false });
    const figure = pct(value);
    doc.font(BOLD);
    doc.text(figure, this.left + width - doc.widthOfString(figure), y, { lineBreak: false });

    const trackY = y + 16;
    doc.roundedRect(this.left, trackY, width, trackHeight, trackHeight / 2).fill(TRACK);
    const filled = (Math.max(0, Math.min(100, value)) / 100) * width;
    if (filled > 0) {
      doc
        .roundedRect(this.left, trackY, Math.max(filled, trackHeight), trackHeight, trackHeight / 2)
        .fill(ACCENT);
    }
    doc.font(REGULAR).fontSize(8.5).fillColor(MUTED);
    doc.text(pdfSafe(caption), this.left, trackY + trackHeight + 5, { width: this.width });
    doc.y += 6;
  }

  private cards(items: Card[]): void {
    const { doc } = this;
    const pad = 9;
    const inner = this.width - pad * 2;
    const bodyOptions = { width: inner, lineGap: 2 };

    for (const card of items) {
      const title = pdfSafe(card.title);
      const meta = card.meta ? pdfSafe(card.meta) : null;
      const body = card.body.map(pdfSafe);

      let height = pad * 2;
      height += doc.font(BOLD).fontSize(10).heightOfString(title, { width: inner });
      if (meta) height += 2 + doc.font(REGULAR).fontSize(8).heightOfString(meta, { width: inner });
      doc.font(REGULAR).fontSize(9.5);
      for (const line of body) height += 4 + doc.heightOfString(line, bodyOptions);

      // A card taller than a page (very long advisor text) flows across pages without a border.
      const fitsOnPage = height < this.pageHeight;
      if (fitsOnPage) this.ensure(height + 6);
      const y = doc.y;
      if (fitsOnPage) {
        doc
          .roundedRect(this.left, y, this.width, height, 4)
          .lineWidth(0.5)
          .strokeColor(LINE)
          .stroke();
      }

      const x = this.left + pad;
      doc
        .font(BOLD)
        .fontSize(10)
        .fillColor(INK)
        .text(title, x, y + pad, { width: inner });
      if (meta) {
        doc
          .font(REGULAR)
          .fontSize(8)
          .fillColor(MUTED)
          .text(meta, x, doc.y + 2, { width: inner });
      }
      doc.font(REGULAR).fontSize(9.5).fillColor(INK);
      for (const line of body) doc.text(line, x, doc.y + 4, bodyOptions);

      doc.y = fitsOnPage ? y + height + 6 : doc.y + pad + 6;
    }
    doc.y += 2;
  }

  private footers(title: string): void {
    const { doc } = this;
    const range = doc.bufferedPageRange();
    const label = pdfSafe(title.length > 70 ? `${title.slice(0, 69)}…` : title);
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      // Writing below the bottom margin would start a new page, so lift the margin first.
      const margin = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      const y = doc.page.height - 40;
      doc.font(REGULAR).fontSize(8).fillColor(MUTED);
      doc.text(label, this.left, y, { lineBreak: false });
      const page = `Page ${i + 1} of ${range.count}`;
      doc.text(page, this.left + this.width - doc.widthOfString(page), y, { lineBreak: false });
      doc.page.margins.bottom = margin;
    }
  }
}

const SUBSTITUTES: [RegExp, string][] = [
  [/[\u2192\u21d2]/g, '->'],
  [/\u2190/g, '<-'],
  [/\u2265/g, '>='],
  [/\u2264/g, '<='],
  [/\u2248/g, '~'],
  [/\u2260/g, '!='],
  [/[\u2010\u2011\u2212]/g, '-'],
  [/[\t\u2007\u2009\u200a\u202f]/g, ' '],
  [/\u200b|\u200c|\u200d|\ufeff/g, ''],
];

// Everything the built-in PDF fonts can draw: ASCII, Latin-1 and the Windows-1252 extras.
const UNSUPPORTED = /[^\n\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/g;

/**
 * The built-in PDF fonts cover Western European text only. Common symbols are swapped for
 * ASCII equivalents and anything else becomes "?", instead of silently drawing the wrong glyph.
 */
export function pdfSafe(text: string): string {
  let safe = text.replace(/\r\n?/g, '\n');
  for (const [pattern, replacement] of SUBSTITUTES) safe = safe.replace(pattern, replacement);
  return safe.replace(UNSUPPORTED, '?');
}
