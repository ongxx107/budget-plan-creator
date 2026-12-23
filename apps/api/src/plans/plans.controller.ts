import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  BudgetInputSchema,
  type BudgetInput,
  type BudgetPlan,
  type InsightsResponse,
  type MetaResponse,
} from '@budget-plan/shared';
import type { Response } from 'express';
import { AdvisorRateLimitGuard } from '../advisor/advisor-rate-limit.guard.js';
import { AdvisorError, toHttpException } from '../advisor/advisor.errors.js';
import { AdvisorService } from '../advisor/advisor.service.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { Database } from '../db/database.js';
import { buildPlan } from '../engine/engine.js';

const budgetInput = new ZodValidationPipe(BudgetInputSchema);

@Controller()
export class PlansController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(AdvisorService) private readonly advisor: AdvisorService,
    @Inject(Database) private readonly database: Database,
  ) {}

  /** Tells the web app what this server can do: AI insights, accounts and saved plans. */
  @Get('meta')
  meta(): MetaResponse {
    return {
      aiEnabled: this.advisor.enabled,
      aiModel: this.advisor.enabled ? this.config.ai.model : null,
      accountsEnabled: this.database.enabled,
    };
  }

  /** The computed plan. Fast and free, so the UI can show it before the advisor answers. */
  @Post('plans')
  @HttpCode(HttpStatus.OK)
  create(@Body(budgetInput) input: BudgetInput): BudgetPlan {
    return buildPlan(input);
  }

  /** The advisor's text for the plan of this input. Slow (a model call) and rate limited. */
  @Post('plans/insights')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AdvisorRateLimitGuard)
  async insights(
    @Body(budgetInput) input: BudgetInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<InsightsResponse> {
    // Stop paying for an answer nobody will read when the browser gives up or navigates away.
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) abort.abort();
    });

    try {
      return await this.advisor.advise(input, buildPlan(input), {
        signal: abort.signal,
        requestId: res.locals.requestId as string,
      });
    } catch (error) {
      if (error instanceof AdvisorError) throw toHttpException(error);
      throw error;
    }
  }
}
