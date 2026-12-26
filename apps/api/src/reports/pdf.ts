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
const PARAGRAPH_LINE_GAP = 2.5;
/**
 * What a note needs above it when it follows a block of each kind: the space the block leaves
 * under itself, less any of it that the last piece of the block already asks room for.
 */
const NOTE_GAP = { paragraph: 5, list: 5.5, table: 8, stats: 2, split: 2, meter: 0, cards: 2 };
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

  /**
   * `rest` is what follows the block. A heading looks ahead, so it is not left behind. So does
   * a block with a note under it: the note belongs to that block, and at the top of the next
   * page it would read as a caption of what comes after.
   */
  private block(block: Block, rest: Block[], first: boolean): void {
    const noteRoom = this.noteRoom(block, rest);
    switch (block.type) {
      case 'heading':
        return this.heading(block, rest, first);
      case 'paragraph':
        return this.paragraph(block.text, noteRoom);
      case 'note':
        return this.note(block.text);
      case 'list':
        return this.list(block.items, noteRoom);
      case 'table':
        return this.table(block.columns, block.rows, block.footer, noteRoom);
      case 'stats':
        return this.stats(block.items, noteRoom);
      case 'split':
        return this.split(block.title, block.parts, noteRoom);
      case 'meter':
        return this.meter(block.label, block.pct, block.caption, noteRoom);
      case 'cards':
        return this.cards(block.items, noteRoom);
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
    // Where the start of a block is all of it, the note under it has to fit as well.
    const noteRoom = this.noteRoom(block, rest);
    switch (block.type) {
      case 'heading':
        return this.headingRoom(block, rest);
      case 'note':
        // A note under a heading is a caption, so what it captions has to fit as well.
        return this.noteHeight(block.text) + 5 + this.startRoom(rest);
      case 'paragraph': {
        // Two lines; the rest may run on.
        const height = this.paragraphHeight(block.text);
        return height > 30 ? 30 : height + noteRoom;
      }
      case 'list': {
        if (block.items.length === 0) return 0;
        // An item or a card taller than a page runs on from where it starts.
        const height = this.itemHeight(block.items[0]);
        if (height >= this.pageHeight) return 30;
        return block.items.length > 1 ? height : height + noteRoom;
      }
      case 'table':
        return this.tableStart(block.rows, block.footer) + noteRoom;
      case 'stats': {
        const layout = this.statsLayout(block.items);
        const height = 4 + this.tilesHeight(block.items.slice(0, layout.perRow), layout) + STAT_GAP;
        return block.items.length > layout.perRow ? height : height + noteRoom;
      }
      case 'split':
        return this.splitHeight(block.parts) + noteRoom;
      case 'meter':
        return METER_HEIGHT + noteRoom;
      case 'cards': {
        if (block.items.length === 0) return 0;
        const height = this.cardHeight(block.items[0]);
        if (height >= this.pageHeight) return 60;
        return block.items.length > 1 ? height + 6 : height + 6 + noteRoom;
      }
    }
  }

  /**
   * The room a note right after `block` needs. The last piece of the block asks for it as
   * well as for itself, so the note never goes over the page alone. It is no more than the
   * note takes, and a hair for rounding: a note that fits where it is stays there.
   */
  private noteRoom(block: Block, rest: Block[]): number {
    const [next] = rest;
    // Under a heading a note is a caption, which `startRoom` sees to.
    if (next?.type !== 'note' || block.type === 'heading' || block.type === 'note') return 0;
    return NOTE_GAP[block.type] + this.noteHeight(next.text) + 0.1;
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

  private paragraph(text: string, noteRoom: number): void {
    const { doc } = this;
    const draw = (part: string) => {
      doc.font(REGULAR).fontSize(10).fillColor(INK);
      doc.text(part, this.left, doc.y, { width: this.width, lineGap: PARAGRAPH_LINE_GAP });
    };
    const whole = pdfSafe(text);
    const height = this.paragraphHeight(whole);
    // PDFKit sets a line wherever the line itself fits, without the gap under it.
    const endsHere = doc.y + height - PARAGRAPH_LINE_GAP <= this.bottom + 0.1;

    if (noteRoom > 0 && endsHere && doc.y + height + noteRoom > this.bottom) {
      // The paragraph ends at the foot of the page and leaves no room for its note. Its last
      // lines go over the page, so the note has the end of the paragraph above it.
      const [head, tail] = this.beforeLastLines(whole, height);
      if (head) draw(head);
      if (!this.atTop) doc.addPage();
      draw(tail);
    } else {
      draw(whole);
    }
    doc.y += 5;
  }

  private paragraphHeight(text: string): number {
    const { doc } = this;
    doc.font(REGULAR).fontSize(10);
    return doc.heightOfString(pdfSafe(text), { width: this.width, lineGap: PARAGRAPH_LINE_GAP });
  }

  /**
   * Splits a paragraph in front of its last two lines, or its last line where it has fewer
   * than four. Lines fill up from the start, so the first part is set as it is within the
   * whole paragraph. One line cannot be split: it comes back as the second part.
   */
  private beforeLastLines(text: string, height: number): [string, string] {
    const line = this.paragraphHeight('x');
    const lines = Math.round(height / line);
    const keep = (lines - (lines < 4 ? 1 : 2)) * line + 0.5;
    // Each word with the space or line break after it.
    const words = text.split(/(?<=[ \n])/);
    const head = (count: number) => words.slice(0, count).join('').trimEnd();
    let count = words.length - 1;
    while (count > 0 && this.paragraphHeight(head(count)) > keep) count--;
    return [head(count), words.slice(count).join('').trimStart()];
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

  private list(items: string[], noteRoom: number): void {
    const { doc } = this;
    for (const [i, item] of items.entries()) {
      const height = this.itemHeight(item);
      const last = i === items.length - 1;
      if (height < this.pageHeight) this.ensure(last ? height + noteRoom : height);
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

  private table(
    columns: Column[],
    rows: string[][],
    footer: string[] | undefined,
    noteRoom: number,
  ): void {
    const { doc } = this;
    const header = columns.map((column) => column.header);
    const { slots, scale } = this.tableLayout(columns, rows, footer);
    const style = (kind: RowKind) => {
      doc.font(kind === 'body' ? REGULAR : BOLD).fontSize((kind === 'header' ? 8 : 8.5) * scale);
    };

    // `room` is what has to fit under the row on the same page.
    const drawRow = (cells: string[], kind: RowKind, room = 0) => {
      const texts = cells.map(pdfSafe);
      style(kind);
      const height =
        Math.max(
          ...texts.map((text, i) => doc.heightOfString(text || ' ', { width: slots[i].width })),
        ) + 8;

      if (doc.y + height + room > this.bottom) {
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

    this.ensure(this.tableStart(rows, footer) + noteRoom);
    drawRow(header, 'header');
    const all: [string[], RowKind][] = rows.map((row) => [row, 'body']);
    if (footer) all.push([footer, 'footer']);
    for (const [i, [cells, kind]] of all.entries()) {
      drawRow(cells, kind, i === all.length - 1 ? noteRoom : 0);
    }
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

  private stats(items: Stat[], noteRoom: number): void {
    const { doc } = this;
    const layout = this.statsLayout(items);
    const { perRow, tileWidth, inner, valueSize } = layout;

    doc.y += 4;
    for (let i = 0; i < items.length; i += perRow) {
      const row = items.slice(i, i + perRow);
      const height = this.tilesHeight(row, layout);
      const last = i + perRow >= items.length;
      this.ensure(height + STAT_GAP + (last ? noteRoom : 0));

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

  private split(title: string, parts: SplitPart[], noteRoom: number): void {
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

    this.ensure(this.splitHeight(parts) + noteRoom);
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

  private meter(label: string, value: number, caption: string, noteRoom: number): void {
    const { doc } = this;
    const width = Math.min(this.width, 300);
    const trackHeight = 5;
    this.ensure(METER_HEIGHT + noteRoom);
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

  private cards(items: Card[], noteRoom: number): void {
    const { doc } = this;
    const pad = CARD_PAD;
    const inner = this.width - pad * 2;
    const bodyOptions = { width: inner, lineGap: 2 };

    for (const [i, card] of items.entries()) {
      const title = pdfSafe(card.title);
      const meta = card.meta ? pdfSafe(card.meta) : null;
      const body = card.body.map(pdfSafe);

      // A card taller than a page (very long advisor text) flows across pages without a border.
      const height = this.cardHeight(card);
      const fitsOnPage = height < this.pageHeight;
      const last = i === items.length - 1;
      if (fitsOnPage) this.ensure(height + 6 + (last ? noteRoom : 0));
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
