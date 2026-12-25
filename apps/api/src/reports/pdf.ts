import PdfKit from 'pdfkit';
import { clamp, pct, sum } from '../common/format.js';
import type { Block, Card, Column, ReportDocument, SplitPart, Stat } from './document.js';

type Doc = InstanceType<typeof PdfKit>;
type Heading = Extract<Block, { type: 'heading' }>;
type RowKind = 'header' | 'body' | 'footer';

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

// Measures that both drawing a block and working out the room it needs rely on.
const LIST_INDENT = 12;
const TABLE_GUTTER = 12;
const STAT_GAP = 8;
const STAT_PAD = 9;
const SPLIT_BAR = 16;
const SPLIT_LEGEND_ROW = 14;
const METER_HEIGHT = 46;
const CARD_PAD = 9;
/** How far type may shrink to keep a long figure in one piece. */
const MIN_SCALE = 0.7;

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

    document.blocks.forEach((block, i) => {
      this.block(block, document.blocks.slice(i + 1), i === 0);
    });
    this.footers(document.title);
  }

  /** `rest` is what follows the block: a heading looks ahead, so it is not left behind. */
  private block(block: Block, rest: Block[], first: boolean): void {
    switch (block.type) {
      case 'heading':
        return this.heading(block, rest, first);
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

  /** Starts a new page unless `height` still fits on this one, or the page is still empty. */
  private ensure(height: number): void {
    if (!this.atTop && this.doc.y + height > this.bottom) this.doc.addPage();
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

  private heading(block: Heading, rest: Block[], first: boolean): void {
    const { doc } = this;
    const text = pdfSafe(block.text);
    this.ensure(this.headingRoom(block, rest));
    if (block.level === 2) {
      if (!first && !this.atTop) {
        doc.y += 14;
        this.hairline(LINE);
      }
      doc.y += 12;
      doc.font(BOLD).fontSize(14).fillColor(INK);
      doc.text(text, this.left, doc.y, { width: this.width });
      doc.y += 6;
    } else {
      if (!this.atTop) doc.y += 8;
      doc.font(BOLD).fontSize(10.5).fillColor(INK);
      doc.text(text, this.left, doc.y, { width: this.width });
      doc.y += 4;
    }
  }

  /**
   * The room a heading asks for: itself and the start of what it introduces, so that it is
   * never the last thing on a page.
   */
  private headingRoom(block: Heading, rest: Block[]): number {
    const { doc } = this;
    doc.font(BOLD).fontSize(block.level === 2 ? 14 : 10.5);
    const text = doc.heightOfString(pdfSafe(block.text), { width: this.width });
    // The heading as drawn in the middle of a page, and a point to spare for rounding.
    const own = (block.level === 2 ? 14 + 12 + text + 6 : 8 + text + 4) + 1;
    // Never less than a few lines of what follows.
    const least = block.level === 2 ? 130 : 96;

    // The closing section is short and ends with the small print. Kept whole, it cannot leave
    // that note alone on a last page.
    if (block.level === 2 && !rest.some((next) => next.type === 'heading' && next.level === 2)) {
      const whole = own + this.flowHeight(rest);
      if (whole <= this.pageHeight / 2) return Math.max(least, whole);
    }
    return Math.max(least, own + this.startRoom(rest));
  }

  /** The room the first of `blocks` asks for before it starts: what has to fit under a heading. */
  private startRoom(blocks: Block[]): number {
    const [block, ...rest] = blocks;
    if (!block) return 0;
    switch (block.type) {
      case 'heading':
        return this.headingRoom(block, rest);
      case 'note':
        // A note under a heading is a caption, so what it captions has to fit as well.
        return this.noteHeight(block.text) + 5 + this.startRoom(rest);
      case 'paragraph':
        // Two lines; the rest may run on.
        return Math.min(this.paragraphHeight(block.text), 30);
      case 'list': {
        if (block.items.length === 0) return 0;
        // An item or a card taller than a page runs on from where it starts.
        const height = this.itemHeight(block.items[0]);
        return height < this.pageHeight ? height : 30;
      }
      case 'table':
        return this.tableStart(block.rows, block.footer);
      case 'stats': {
        const layout = this.statsLayout(block.items);
        return 4 + this.tilesHeight(block.items.slice(0, layout.perRow), layout) + STAT_GAP;
      }
      case 'split':
        return this.splitHeight(block.parts);
      case 'meter':
        return METER_HEIGHT;
      case 'cards': {
        if (block.items.length === 0) return 0;
        const height = this.cardHeight(block.items[0]);
        return height < this.pageHeight ? height + 6 : 60;
      }
    }
  }

  /** The height of text blocks set one under the other; other blocks have no fixed height. */
  private flowHeight(blocks: Block[]): number {
    return sum(
      blocks.map((block) => {
        switch (block.type) {
          case 'paragraph':
            return this.paragraphHeight(block.text) + 5;
          case 'note':
            return this.noteHeight(block.text) + 5;
          case 'list':
            return sum(block.items.map((item) => this.itemHeight(item) + 2.5)) + 3;
          default:
            return Infinity;
        }
      }),
    );
  }

  private paragraph(text: string): void {
    const { doc } = this;
    doc.font(REGULAR).fontSize(10).fillColor(INK);
    doc.text(pdfSafe(text), this.left, doc.y, { width: this.width, lineGap: 2.5 });
    doc.y += 5;
  }

  private paragraphHeight(text: string): number {
    const { doc } = this;
    doc.font(REGULAR).fontSize(10);
    return doc.heightOfString(pdfSafe(text), { width: this.width, lineGap: 2.5 });
  }

  private note(text: string): void {
    const { doc } = this;
    const height = this.noteHeight(text);
    if (height < this.pageHeight) this.ensure(height);
    doc.font(ITALIC).fontSize(8.5).fillColor(MUTED);
    doc.text(pdfSafe(text), this.left, doc.y, { width: this.width, lineGap: 1.5 });
    doc.y += 5;
  }

  private noteHeight(text: string): number {
    const { doc } = this;
    doc.font(ITALIC).fontSize(8.5);
    return doc.heightOfString(pdfSafe(text), { width: this.width, lineGap: 1.5 });
  }

  private list(items: string[]): void {
    const { doc } = this;
    for (const item of items) {
      const height = this.itemHeight(item);
      if (height < this.pageHeight) this.ensure(height);
      doc.circle(this.left + 3, doc.y + 5, 1.4).fill(INK);
      doc.font(REGULAR).fontSize(10).fillColor(INK);
      doc.text(pdfSafe(item), this.left + LIST_INDENT, doc.y, {
        width: this.width - LIST_INDENT,
        lineGap: 2.5,
      });
      doc.y += 2.5;
    }
    doc.y += 3;
  }

  private itemHeight(text: string): number {
    const { doc } = this;
    doc.font(REGULAR).fontSize(10);
    return doc.heightOfString(pdfSafe(text), { width: this.width - LIST_INDENT, lineGap: 2.5 });
  }

  private table(columns: Column[], rows: string[][], footer?: string[]): void {
    const { doc } = this;
    const header = columns.map((column) => column.header);
    const { slots, scale } = this.tableLayout(columns, rows, footer);
    const style = (kind: RowKind) => {
      doc.font(kind === 'body' ? REGULAR : BOLD).fontSize((kind === 'header' ? 8 : 8.5) * scale);
    };

    const drawRow = (cells: string[], kind: RowKind) => {
      const texts = cells.map(pdfSafe);
      style(kind);
      const height =
        Math.max(
          ...texts.map((text, i) => doc.heightOfString(text || ' ', { width: slots[i].width })),
        ) + 8;

      if (doc.y + height > this.bottom) {
        doc.addPage();
        // Repeat the column headers on the new page.
        if (kind !== 'header') drawRow(header, 'header');
        style(kind);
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

    this.ensure(this.tableStart(rows, footer));
    drawRow(header, 'header');
    for (const row of rows) drawRow(row, 'body');
    if (footer) drawRow(footer, 'footer');
    doc.y += 8;
  }

  /** A table that fits on a page starts on a new one rather than breaking after a row or two. */
  private tableStart(rows: string[][], footer?: string[]): number {
    const estimatedHeight = (rows.length + (footer ? 2 : 1)) * 20;
    return estimatedHeight <= this.pageHeight * 0.6 ? estimatedHeight : 100;
  }

  /**
   * Where the columns go, and how far the type has to shrink. Columns share the width by
   * weight, but a figure is never broken in two: a column short of room takes it from the
   * others, and when there is not enough to go round, the type shrinks.
   */
  private tableLayout(columns: Column[], rows: string[][], footer?: string[]) {
    const { doc } = this;
    const last = columns.length - 1;
    const totalWeight = sum(columns.map((column) => column.width));
    // Half a gutter on each side of every inner column boundary; the outer edges stay flush.
    const share = columns.map(
      (column, i) =>
        (column.width / totalWeight) * this.width -
        (i === 0 ? 0 : TABLE_GUTTER / 2) -
        (i === last ? 0 : TABLE_GUTTER / 2),
    );
    // Text wraps between words; a figure stays on one line.
    const need = columns.map((column, i) => {
      const wrap = column.align === 'left';
      doc.font(BOLD).fontSize(8);
      const head = this.widest([column.header], true);
      doc.font(REGULAR).fontSize(8.5);
      const body = this.widest(
        rows.map((row) => row[i] ?? ''),
        wrap,
      );
      doc.font(BOLD);
      const foot = this.widest([footer?.[i] ?? ''], wrap);
      return Math.max(head, body, foot) + 1;
    });

    let x = this.left;
    const slots = fitColumns(share, need).map((width) => {
      const slot = { x, width };
      x += width + TABLE_GUTTER;
      return slot;
    });
    return { slots, scale: clamp(sum(share) / sum(need), MIN_SCALE, 1) };
  }

  /**
   * The widest stretch of `texts` that has to stay on one line, in the current font: each word
   * where the text may wrap, all of it where it may not. PDFKit breaks anything wider than its
   * box in the middle, which splits a long figure in two.
   */
  private widest(texts: string[], wrap: boolean): number {
    const runs = texts.flatMap((text) => pdfSafe(text).split(wrap ? /[ \n]+/ : '\n'));
    return Math.max(0, ...runs.map((run) => this.doc.widthOfString(run)));
  }

  private stats(items: Stat[]): void {
    const { doc } = this;
    const layout = this.statsLayout(items);
    const { perRow, tileWidth, inner, valueSize } = layout;

    doc.y += 4;
    for (let i = 0; i < items.length; i += perRow) {
      const row = items.slice(i, i + perRow);
      const height = this.tilesHeight(row, layout);
      this.ensure(height + STAT_GAP);

      const y = doc.y;
      row.forEach((item, column) => {
        const x = this.left + column * (tileWidth + STAT_GAP);
        doc.roundedRect(x, y, tileWidth, height, 4).lineWidth(0.5).strokeColor(LINE).stroke();
        doc.font(REGULAR).fontSize(8).fillColor(MUTED);
        doc.text(pdfSafe(item.label), x + STAT_PAD, y + STAT_PAD, { width: inner });
        doc.font(BOLD).fontSize(valueSize).fillColor(INK);
        doc.text(pdfSafe(item.value), x + STAT_PAD, doc.y + 2, { width: inner });
        if (item.detail) {
          doc.font(REGULAR).fontSize(8).fillColor(MUTED);
          doc.text(pdfSafe(item.detail), x + STAT_PAD, doc.y + 2, { width: inner });
        }
      });
      doc.y = y + height + STAT_GAP;
    }
    doc.y += 2;
  }

  private statsLayout(items: Stat[]) {
    const perRow = items.length === 4 ? 4 : 3;
    const tileWidth = (this.width - STAT_GAP * (perRow - 1)) / perRow;
    const inner = tileWidth - STAT_PAD * 2;
    // A figure too long for its tile gets smaller type, in every tile, instead of two lines.
    this.doc.font(BOLD).fontSize(12.5);
    const widest = this.widest(
      items.map((item) => item.value),
      true,
    );
    const valueSize = 12.5 * clamp(inner / (widest + 1), MIN_SCALE, 1);
    return { perRow, tileWidth, inner, valueSize };
  }

  /** The height of one row of tiles: that of its tallest tile. */
  private tilesHeight(row: Stat[], { inner, valueSize }: { inner: number; valueSize: number }) {
    const { doc } = this;
    const heights = row.map((item) => {
      let height = STAT_PAD * 2;
      height += doc.font(REGULAR).fontSize(8).heightOfString(pdfSafe(item.label), { width: inner });
      height +=
        2 +
        doc.font(BOLD).fontSize(valueSize).heightOfString(pdfSafe(item.value), { width: inner });
      if (item.detail) {
        height +=
          2 + doc.font(REGULAR).fontSize(8).heightOfString(pdfSafe(item.detail), { width: inner });
      }
      return height;
    });
    return Math.max(...heights);
  }

  private splitHeight(parts: SplitPart[]): number {
    return 18 + SPLIT_BAR + 8 + Math.ceil(parts.length / 2) * SPLIT_LEGEND_ROW + 10;
  }

  private split(title: string, parts: SplitPart[]): void {
    const { doc } = this;
    const barHeight = SPLIT_BAR;
    const gap = 1.5;
    const legendRowHeight = SPLIT_LEGEND_ROW;
    const legendRows = Math.ceil(parts.length / 2);
    // The colour follows the part, not its position, so a part at zero does not repaint the rest.
    const colored = parts.map((part, i) => ({
      ...part,
      color: SPLIT_COLORS[i % SPLIT_COLORS.length],
    }));
    const drawn = colored.filter((part) => part.amount > 0);

    this.ensure(this.splitHeight(parts));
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
    this.ensure(METER_HEIGHT);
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
    const pad = CARD_PAD;
    const inner = this.width - pad * 2;
    const bodyOptions = { width: inner, lineGap: 2 };

    for (const card of items) {
      const title = pdfSafe(card.title);
      const meta = card.meta ? pdfSafe(card.meta) : null;
      const body = card.body.map(pdfSafe);

      // A card taller than a page (very long advisor text) flows across pages without a border.
      const height = this.cardHeight(card);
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

  private cardHeight(card: Card): number {
    const { doc } = this;
    const inner = this.width - CARD_PAD * 2;
    let height = CARD_PAD * 2;
    height += doc.font(BOLD).fontSize(10).heightOfString(pdfSafe(card.title), { width: inner });
    if (card.meta) {
      height +=
        2 + doc.font(REGULAR).fontSize(8).heightOfString(pdfSafe(card.meta), { width: inner });
    }
    doc.font(REGULAR).fontSize(9.5);
    for (const line of card.body) {
      height += 4 + doc.heightOfString(pdfSafe(line), { width: inner, lineGap: 2 });
    }
    return height;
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

/**
 * Column widths that give each column what it needs. A column short of room takes it from
 * those with room to spare; when there is not enough to go round, every column gets the same
 * fraction of its need.
 */
function fitColumns(share: number[], need: number[]): number[] {
  const short = sum(need.map((wanted, i) => Math.max(0, wanted - share[i])));
  if (short === 0) return share;
  const spare = sum(share.map((width, i) => Math.max(0, width - need[i])));
  if (spare <= short) return need.map((wanted) => (wanted * sum(share)) / sum(need));
  return share.map((width, i) =>
    width > need[i] ? width - ((width - need[i]) * short) / spare : need[i],
  );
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
