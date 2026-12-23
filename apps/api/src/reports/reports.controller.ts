import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  StreamableFile,
} from '@nestjs/common';
import { ReportRequestSchema, type ReportRequest } from '@budget-plan/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { buildPlan } from '../engine/engine.js';
import { parseReportFormat, reportFile } from './render.js';

@Controller('reports')
export class ReportsController {
  /**
   * Renders a report for download. The plan is recomputed from the input here rather than
   * accepted from the client, so the figures in a report always come from the engine.
   */
  @Post(':format')
  @HttpCode(HttpStatus.OK)
  create(
    @Param('format') format: string,
    @Body(new ZodValidationPipe(ReportRequestSchema)) body: ReportRequest,
  ): Promise<StreamableFile> {
    return reportFile(
      buildPlan(body.input),
      body.insights ?? null,
      new Date(),
      parseReportFormat(format),
    );
  }
}
