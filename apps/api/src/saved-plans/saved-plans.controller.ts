import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Injectable,
  Param,
  type PipeTransform,
  Post,
  Put,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  InsightsResponseSchema,
  SavePlanRequestSchema,
  type AccountUser,
  type InsightsResponse,
  type PlanVersionDetail,
  type PlanVersionSummary,
  type SavedPlanDetail,
  type SavedPlansResponse,
  type SavedPlanSummary,
  type SavePlanRequest,
} from '@budget-plan/shared';
import { CurrentUser, SessionGuard } from '../auth/session.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { parseReportFormat, reportFile } from '../reports/render.js';
import { planNotFound, SavedPlansService, versionNotFound } from './saved-plans.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An id that cannot be one is a plan that does not exist, not a database error. */
@Injectable()
class PlanIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!UUID.test(value)) throw planNotFound();
    return value.toLowerCase();
  }
}

@Injectable()
class VersionNumberPipe implements PipeTransform<string, number> {
  transform(value: string): number {
    if (!/^[1-9]\d{0,5}$/.test(value)) throw versionNotFound();
    return Number(value);
  }
}

const savePlan = new ZodValidationPipe(SavePlanRequestSchema);

/** The signed-in user's saved plans. */
@Controller('saved-plans')
@UseGuards(SessionGuard)
export class SavedPlansController {
  constructor(@Inject(SavedPlansService) private readonly plans: SavedPlansService) {}

  @Get()
  async list(@CurrentUser() user: AccountUser): Promise<SavedPlansResponse> {
    return { plans: await this.plans.list(user.id) };
  }

  @Post()
  create(
    @CurrentUser() user: AccountUser,
    @Body(savePlan) body: SavePlanRequest,
  ): Promise<SavedPlanSummary> {
    return this.plans.create(user.id, body);
  }

  @Get(':id')
  get(
    @CurrentUser() user: AccountUser,
    @Param('id', PlanIdPipe) planId: string,
  ): Promise<SavedPlanDetail> {
    return this.plans.get(user.id, planId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AccountUser, @Param('id', PlanIdPipe) planId: string): Promise<void> {
    return this.plans.remove(user.id, planId);
  }

  @Post(':id/versions')
  addVersion(
    @CurrentUser() user: AccountUser,
    @Param('id', PlanIdPipe) planId: string,
    @Body(savePlan) body: SavePlanRequest,
  ): Promise<SavedPlanSummary> {
    return this.plans.addVersion(user.id, planId, body);
  }

  @Get(':id/versions/:number')
  getVersion(
    @CurrentUser() user: AccountUser,
    @Param('id', PlanIdPipe) planId: string,
    @Param('number', VersionNumberPipe) number: number,
  ): Promise<PlanVersionDetail> {
    return this.plans.getVersion(user.id, planId, number);
  }

  @Put(':id/versions/:number/insights')
  attachInsights(
    @CurrentUser() user: AccountUser,
    @Param('id', PlanIdPipe) planId: string,
    @Param('number', VersionNumberPipe) number: number,
    @Body(new ZodValidationPipe(InsightsResponseSchema)) insights: InsightsResponse,
  ): Promise<PlanVersionSummary> {
    return this.plans.attachInsights(user.id, planId, number, insights);
  }

  /**
   * The report of a saved version, rendered from what was stored: the same figures and
   * advice the user saw when they saved it, dated to that day.
   */
  @Get(':id/versions/:number/reports/:format')
  async report(
    @CurrentUser() user: AccountUser,
    @Param('id', PlanIdPipe) planId: string,
    @Param('number', VersionNumberPipe) number: number,
    @Param('format') format: string,
  ): Promise<StreamableFile> {
    const reportFormat = parseReportFormat(format);
    const version = await this.plans.getVersion(user.id, planId, number);
    return reportFile(
      version.plan,
      version.insights?.insights ?? null,
      new Date(version.createdAt),
      reportFormat,
    );
  }
}
