import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  StreamableFile,
} from '@nestjs/common';
import {
  REPORT_FORMATS,
  ReportRequestSchema,
  type ReportFormat,
  type ReportRequest,
} from '@budget-plan/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { buildPlan } from '../engine/engine.js';
import { buildReportDocument } from './document.js';
import { renderHtml } from './html.js';
import { renderMarkdown } from './markdown.js';
import { renderPdf } from './pdf.js';

const CONTENT_TYPES: Record<ReportFormat, string> = {
  pdf: 'application/pdf',
  html: 'text/html; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
};

@Controller('reports')
export class ReportsController {
  /**
   * Renders a report for download. The plan is recomputed from the input here rather than
   * accepted from the client, so the figures in a report always come from the engine.
   */
  @Post(':format')
  @HttpCode(HttpStatus.OK)
  async create(
    @Param('format') format: string,
    @Body(new ZodValidationPipe(ReportRequestSchema)) body: ReportRequest,
  ): Promise<StreamableFile> {
    if (!isReportFormat(format)) {
      throw new NotFoundException({
        code: 'UNKNOWN_FORMAT',
        message: `Reports are available as ${REPORT_FORMATS.join(', ')}.`,
      });
    }

    const now = new Date();
    const document = buildReportDocument(buildPlan(body.input), body.insights ?? null, now);
    const content =
      format === 'pdf'
        ? await renderPdf(document)
        : Buffer.from(format === 'html' ? renderHtml(document) : renderMarkdown(document), 'utf8');

    return new StreamableFile(content, {
      type: CONTENT_TYPES[format],
      disposition: `attachment; filename="${fileName(body.input.business.name, now, format)}"`,
      length: content.length,
    });
  }
}

function isReportFormat(value: string): value is ReportFormat {
  return (REPORT_FORMATS as readonly string[]).includes(value);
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
