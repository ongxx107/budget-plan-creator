import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  MAX_PLAN_VERSIONS,
  MAX_SAVED_PLANS,
  planFigures,
  type BudgetInput,
  type BudgetPlan,
  type InsightsResponse,
  type PlanVersionDetail,
  type PlanVersionFigures,
  type PlanVersionSummary,
  type SavedPlanDetail,
  type SavedPlanSummary,
  type SavePlanRequest,
} from '@budget-plan/shared';
import { Database } from '../db/database.js';
import { buildPlan } from '../engine/engine.js';
import type { Prisma } from '../generated/prisma/client.js';

/** The columns a version summary needs: everything but the three large JSON documents. */
const VERSION_SUMMARY = {
  number: true,
  note: true,
  createdAt: true,
  figures: true,
  hasInsights: true,
} satisfies Prisma.PlanVersionSelect;

type VersionSummaryRow = Prisma.PlanVersionGetPayload<{ select: typeof VERSION_SUMMARY }>;

interface PlanRow {
  id: string;
  name: string;
  versionCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Plans a user has saved, and their versions. Every query filters on the owner, so a plan
 * that belongs to someone else looks exactly like one that does not exist.
 */
@Injectable()
export class SavedPlansService {
  constructor(@Inject(Database) private readonly database: Database) {}

  async list(userId: string): Promise<SavedPlanSummary[]> {
    const rows = await this.database.client.savedPlan.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      include: { versions: { orderBy: { number: 'desc' }, take: 1, select: VERSION_SUMMARY } },
    });
    return rows.map((row) => toPlanSummary(row, latestOf(row.versions)));
  }

  /** Saves a new plan; what is saved becomes its version 1. */
  create(userId: string, request: SavePlanRequest): Promise<SavedPlanSummary> {
    return this.database.client.$transaction(async (tx) => {
      // Not locked: the cap only bounds storage, so two saves at once may pass it by one.
      if ((await tx.savedPlan.count({ where: { userId } })) >= MAX_SAVED_PLANS) {
        throw new ConflictException({
          code: 'PLAN_LIMIT_REACHED',
          message: `You can save up to ${MAX_SAVED_PLANS} plans. Delete one you no longer need.`,
        });
      }
      const row = await tx.savedPlan.create({
        data: {
          userId,
          name: request.input.business.name,
          versionCount: 1,
          versions: { create: { number: 1, ...versionContent(request) } },
        },
        include: { versions: { select: VERSION_SUMMARY } },
      });
      return toPlanSummary(row, latestOf(row.versions));
    });
  }

  /** Saves the next version of a plan. Earlier versions stay as they are. */
  addVersion(userId: string, planId: string, request: SavePlanRequest): Promise<SavedPlanSummary> {
    return this.database.client.$transaction(async (tx) => {
      // The update locks the plan's row, so two saves at once still get different numbers.
      const bumped = await tx.savedPlan.updateMany({
        where: { id: planId, userId, versionCount: { lt: MAX_PLAN_VERSIONS } },
        data: {
          versionCount: { increment: 1 },
          name: request.input.business.name,
          updatedAt: new Date(),
        },
      });
      const plan = await tx.savedPlan.findFirst({ where: { id: planId, userId } });
      if (!plan) throw planNotFound();
      if (bumped.count === 0) {
        throw new ConflictException({
          code: 'VERSION_LIMIT_REACHED',
          message: `A plan can have up to ${MAX_PLAN_VERSIONS} versions. Save this one as a new plan.`,
        });
      }
      const version = await tx.planVersion.create({
        data: { planId, number: plan.versionCount, ...versionContent(request) },
        select: VERSION_SUMMARY,
      });
      return toPlanSummary(plan, version);
    });
  }

  async get(userId: string, planId: string): Promise<SavedPlanDetail> {
    const row = await this.database.client.savedPlan.findFirst({
      where: { id: planId, userId },
      include: { versions: { orderBy: { number: 'desc' }, select: VERSION_SUMMARY } },
    });
    if (!row) throw planNotFound();
    return {
      ...toPlanSummary(row, latestOf(row.versions)),
      versions: row.versions.map(toVersionSummary),
    };
  }

  async getVersion(userId: string, planId: string, number: number): Promise<PlanVersionDetail> {
    const row = await this.database.client.planVersion.findFirst({
      where: { planId, number, savedPlan: { userId } },
    });
    if (!row) throw versionNotFound();
    return {
      ...toVersionSummary(row),
      planId,
      // Written by this service from validated data, so read back as the types they were.
      input: row.input as unknown as BudgetInput,
      plan: row.plan as unknown as BudgetPlan,
      insights: row.insights as unknown as InsightsResponse | null,
    };
  }

  /** Stores the advisor's answer with a version that was saved before the answer arrived. */
  async attachInsights(
    userId: string,
    planId: string,
    number: number,
    insights: InsightsResponse,
  ): Promise<PlanVersionSummary> {
    const db = this.database.client;
    const where = { planId, number, savedPlan: { userId } };
    const updated = await db.planVersion.updateMany({
      where,
      data: { insights: json(insights), hasInsights: true },
    });
    if (updated.count === 0) throw versionNotFound();
    return toVersionSummary(
      await db.planVersion.findFirstOrThrow({ where, select: VERSION_SUMMARY }),
    );
  }

  /** Deletes a plan with all of its versions. */
  async remove(userId: string, planId: string): Promise<void> {
    const deleted = await this.database.client.savedPlan.deleteMany({
      where: { id: planId, userId },
    });
    if (deleted.count === 0) throw planNotFound();
  }
}

/**
 * What a version stores. The plan is computed here from the input, never taken from the
 * client, so a saved plan always holds figures the engine produced.
 */
function versionContent(request: SavePlanRequest) {
  const plan = buildPlan(request.input);
  return {
    note: request.note || null,
    input: json(request.input),
    plan: json(plan),
    figures: json(planFigures(plan)),
    ...(request.insights ? { insights: json(request.insights), hasInsights: true } : {}),
  };
}

/** Our own plain objects, typed for a JSON column. */
function json(value: object): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function latestOf(versions: VersionSummaryRow[]): VersionSummaryRow {
  const [latest] = versions;
  // A plan is only ever created together with its first version.
  if (!latest) throw new Error('Saved plan without versions');
  return latest;
}

function toVersionSummary(row: VersionSummaryRow): PlanVersionSummary {
  return {
    number: row.number,
    createdAt: row.createdAt.toISOString(),
    note: row.note,
    hasInsights: row.hasInsights,
    figures: row.figures as unknown as PlanVersionFigures,
  };
}

function toPlanSummary(plan: PlanRow, latest: VersionSummaryRow): SavedPlanSummary {
  return {
    id: plan.id,
    name: plan.name,
    versionCount: plan.versionCount,
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
    latest: toVersionSummary(latest),
  };
}

export function planNotFound(): NotFoundException {
  return new NotFoundException({
    code: 'PLAN_NOT_FOUND',
    message: 'That plan does not exist, or it belongs to another account.',
  });
}

export function versionNotFound(): NotFoundException {
  return new NotFoundException({
    code: 'VERSION_NOT_FOUND',
    message: 'That version of the plan does not exist.',
  });
}
