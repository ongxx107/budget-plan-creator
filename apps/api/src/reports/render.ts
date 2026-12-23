import { NotFoundException, StreamableFile } from '@nestjs/common';
import {
  REPORT_FORMATS,
  type AdvisorInsights,
  type BudgetPlan,
  type ReportFormat,
} from '@budget-plan/shared';
import { buildReportDocument } from './document.js';
import { renderHtml } from './html.js';
import { renderMarkdown } from './markdown.js';
import { renderPdf } from './pdf.js';

const CONTENT_TYPES: Record<ReportFormat, string> = {
  pdf: 'application/pdf',
  html: 'text/html; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
};

/** The `:format` of a report route; an unknown one is a 404. */
export function parseReportFormat(value: string): ReportFormat {
  if ((REPORT_FORMATS as readonly string[]).includes(value)) return value as ReportFormat;
  throw new NotFoundException({
    code: 'UNKNOWN_FORMAT',
    message: `Reports are available as ${REPORT_FORMATS.join(', ')}.`,
  });
}

/** Renders the report of a plan as a file to download. `date` is when the plan was prepared. */
export async function reportFile(
  plan: BudgetPlan,
  insights: AdvisorInsights | null,
  date: Date,
  format: ReportFormat,
): Promise<StreamableFile> {
  const document = buildReportDocument(plan, insights, date);
  const content =
    format === 'pdf'
      ? await renderPdf(document)
      : Buffer.from(format === 'html' ? renderHtml(document) : renderMarkdown(document), 'utf8');

  return new StreamableFile(content, {
    type: CONTENT_TYPES[format],
    disposition: `attachment; filename="${fileName(plan.business.name, date, format)}"`,
    length: content.length,
  });
}

/** `budget-plan-harbor-street-coffee-2026-12-23.pdf`: ASCII only, so it is safe in a header. */
export function fileName(businessName: string, date: Date, format: ReportFormat): string {
  const slug = businessName
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return `budget-plan-${slug || 'business'}-${date.toISOString().slice(0, 10)}.${format}`;
}
