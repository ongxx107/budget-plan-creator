import { createHash } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  MAX_PLAN_VERSIONS,
  MAX_SAVED_PLANS,
  SAMPLE_INPUT,
  type BudgetInput,
  type InsightsResponse,
  type PlanVersionDetail,
  type SavedPlanDetail,
  type SavedPlanSummary,
} from '@budget-plan/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { Database } from '../src/db/database.js';
import { buildPlan } from '../src/engine/engine.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { createApp } from './app.js';
import { SAMPLE_INSIGHTS, testConfig } from './fixtures.js';

const databaseUrl = inject('testDatabaseUrl');

const ANA = { email: 'ana@example.com', password: 'correct horse battery' };
const BEN = { email: 'ben@example.com', password: 'another long password' };

const INSIGHTS: InsightsResponse = {
  insights: SAMPLE_INSIGHTS,
  model: 'claude-opus-5-5',
  generatedAt: '2026-12-01T09:30:00.000Z',
};

function inputWith(financials: Partial<BudgetInput['financials']>, name?: string): BudgetInput {
  return {
    ...SAMPLE_INPUT,
    business: { ...SAMPLE_INPUT.business, name: name ?? SAMPLE_INPUT.business.name },
    financials: { ...SAMPLE_INPUT.financials, ...financials },
  };
}

function sessionCookie(response: request.Response): string {
  const cookies = response.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = cookies?.find((each) => each.startsWith('bpc_session='));
  if (!cookie) throw new Error('The response set no session cookie');
  return cookie;
}

// Runs against a real Postgres, so the queries, constraints and transactions are the real ones.
describe.skipIf(!databaseUrl)('accounts and saved plans', () => {
  let app: NestExpressApplication;
  let db: PrismaClient;

  beforeAll(async () => {
    app = await createApp({ ...testConfig(), database: { url: databaseUrl } }, null);
    db = app.get(Database).client;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    // Sessions, plans and versions go with their user.
    await db.user.deleteMany();
  });

  /** A browser: it keeps the cookies it is given. */
  const browser = () => request.agent(app.getHttpServer());

  async function signedIn(credentials = ANA) {
    const agent = browser();
    await agent.post('/api/auth/register').send(credentials).expect(201);
    return agent;
  }

  async function savePlan(
    agent: ReturnType<typeof browser>,
    body: object = { input: SAMPLE_INPUT },
  ) {
    const response = await agent.post('/api/saved-plans').send(body).expect(201);
    return response.body as SavedPlanSummary;
  }

  it('tells the web app that accounts are available', async () => {
    const response = await browser().get('/api/meta').expect(200);

    expect(response.body.accountsEnabled).toBe(true);
  });

  it('lets no browser or proxy keep a copy of who is signed in or of their plans', async () => {
    const agent = await signedIn();
    await savePlan(agent);

    const session = await agent.get('/api/auth/session').expect(200);
    const plans = await agent.get('/api/saved-plans').expect(200);

    expect(session.headers['cache-control']).toBe('no-store');
    expect(plans.headers['cache-control']).toBe('no-store');
  });

  describe('signing up', () => {
    it('creates the account and signs the browser in', async () => {
      const agent = browser();

      const response = await agent.post('/api/auth/register').send(ANA).expect(201);

      expect(response.body).toEqual({ user: { id: expect.any(String), email: ANA.email } });
      const session = await agent.get('/api/auth/session').expect(200);
      expect(session.body).toEqual(response.body);
    });

    it('sets a cookie that scripts and other sites cannot use', async () => {
      const response = await browser().post('/api/auth/register').send(ANA).expect(201);

      const cookie = sessionCookie(response);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Path=/');
      expect(cookie).toMatch(/Expires=/);
      // Plain HTTP here; over HTTPS the cookie is marked Secure (next test).
      expect(cookie).not.toContain('Secure');
    });

    it('marks the cookie Secure when the request came over HTTPS', async () => {
      // HTTPS ends at a proxy, which says so in a header the server is told to believe.
      const behindProxy = await createApp(
        { ...testConfig(), database: { url: databaseUrl }, trustedProxies: 1 },
        null,
      );
      try {
        const response = await request(behindProxy.getHttpServer())
          .post('/api/auth/register')
          .set('X-Forwarded-Proto', 'https')
          .send(ANA)
          .expect(201);

        expect(sessionCookie(response)).toContain('Secure');
      } finally {
        await behindProxy.close();
      }
    });

    it('does not believe a client that claims HTTPS when no proxy is in front', async () => {
      const response = await browser()
        .post('/api/auth/register')
        .set('X-Forwarded-Proto', 'https')
        .send(ANA)
        .expect(201);

      expect(sessionCookie(response)).not.toContain('Secure');
    });

    it('stores a hash of the password and of the session token, never the values', async () => {
      const response = await browser().post('/api/auth/register').send(ANA).expect(201);
      const token = /^bpc_session=([^;]+)/.exec(sessionCookie(response))?.[1] ?? '';

      const user = await db.user.findUniqueOrThrow({ where: { email: ANA.email } });
      const [session] = await db.session.findMany();

      expect(user.passwordHash).toMatch(/^scrypt\$/);
      expect(user.passwordHash).not.toContain(ANA.password);
      expect(session?.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
      expect(JSON.stringify(session)).not.toContain(token);
    });

    it('treats differently written emails as the same account', async () => {
      await browser().post('/api/auth/register').send(ANA).expect(201);

      const response = await browser()
        .post('/api/auth/register')
        .send({ ...ANA, email: '  Ana@Example.COM ' })
        .expect(409);

      expect(response.body.code).toBe('EMAIL_TAKEN');
      expect(await db.user.count()).toBe(1);
    });

    it('names the fields that need another look', async () => {
      const response = await browser()
        .post('/api/auth/register')
        .send({ email: 'not-an-email', password: 'short' })
        .expect(400);

      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(response.body.issues).toEqual([
        { path: 'email', message: 'Enter a valid email address' },
        { path: 'password', message: 'Use at least 8 characters' },
      ]);
      expect(await db.user.count()).toBe(0);
    });
  });

  describe('signing in', () => {
    beforeEach(async () => {
      await browser().post('/api/auth/register').send(ANA).expect(201);
    });

    it('signs in with the right password, however the email is typed', async () => {
      const agent = browser();

      await agent
        .post('/api/auth/login')
        .send({ email: ' ANA@example.com', password: ANA.password })
        .expect(200);

      const session = await agent.get('/api/auth/session').expect(200);
      expect(session.body.user.email).toBe(ANA.email);
    });

    it('gives one answer for a wrong password and an unknown email', async () => {
      const wrongPassword = await browser()
        .post('/api/auth/login')
        .send({ email: ANA.email, password: 'not the password' })
        .expect(401);
      const unknownEmail = await browser()
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: ANA.password })
        .expect(401);

      expect(wrongPassword.body.code).toBe('INVALID_CREDENTIALS');
      expect(unknownEmail.body).toEqual(wrongPassword.body);
      expect(wrongPassword.headers['set-cookie']).toBeUndefined();
    });

    it('signs out: the session is gone on the server, not only in the browser', async () => {
      const agent = browser();
      const login = await agent.post('/api/auth/login').send(ANA).expect(200);
      const cookie = sessionCookie(login).split(';')[0] ?? '';

      await agent.post('/api/auth/logout').expect(204);

      expect((await agent.get('/api/auth/session').expect(200)).body).toEqual({ user: null });
      // Replaying the old cookie does not bring the session back.
      await browser().get('/api/saved-plans').set('Cookie', cookie).expect(401);
    });

    it('stops accepting a session once it has expired', async () => {
      const agent = browser();
      await agent.post('/api/auth/login').send(ANA).expect(200);
      await db.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });

      expect((await agent.get('/api/auth/session').expect(200)).body).toEqual({ user: null });
      const response = await agent.get('/api/saved-plans').expect(401);
      expect(response.body.code).toBe('UNAUTHENTICATED');
    });

    it('clears out expired sessions of the user at the next sign-in', async () => {
      await db.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });

      await browser().post('/api/auth/login').send(ANA).expect(200);

      expect(await db.session.count()).toBe(1);
    });

    it('treats a made-up cookie as nobody', async () => {
      const response = await browser()
        .get('/api/auth/session')
        .set('Cookie', `bpc_session=${'x'.repeat(43)}`)
        .expect(200);

      expect(response.body).toEqual({ user: null });
    });
  });

  describe('saved plans', () => {
    it('are only for signed-in users', async () => {
      const response = await browser().post('/api/saved-plans').send({ input: SAMPLE_INPUT });

      expect(response.status).toBe(401);
      expect(response.body.code).toBe('UNAUTHENTICATED');
      expect(await db.savedPlan.count()).toBe(0);
    });

    it('saves a plan as version 1, with figures the server computed', async () => {
      const agent = await signedIn();

      const saved = await savePlan(agent);

      expect(saved).toEqual({
        id: expect.any(String),
        name: 'Harbor Street Coffee Roasters',
        versionCount: 1,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
        latest: {
          number: 1,
          createdAt: expect.any(String),
          note: null,
          hasInsights: false,
          figures: {
            industry: 'ecommerce',
            stage: 'growth',
            currency: 'USD',
            healthScore: 73,
            healthLabel: 'stable',
            projectedRevenue: 1_161_120,
            plannedSpending: 1_078_878,
            plannedResult: 82_242,
            cashCoverMonths: 2.6,
          },
        },
      });
      const list = await agent.get('/api/saved-plans').expect(200);
      expect(list.body).toEqual({ plans: [saved] });
    });

    it('returns a version with what was entered, computed and advised', async () => {
      const agent = await signedIn();
      const saved = await savePlan(agent, { input: SAMPLE_INPUT, insights: INSIGHTS });

      const response = await agent.get(`/api/saved-plans/${saved.id}/versions/1`).expect(200);

      const version = response.body as PlanVersionDetail;
      expect(version.planId).toBe(saved.id);
      expect(version.hasInsights).toBe(true);
      expect(version.input).toEqual(SAMPLE_INPUT);
      expect(version.plan).toEqual(buildPlan(SAMPLE_INPUT));
      expect(version.insights).toEqual(INSIGHTS);
    });

    it('adds versions without touching earlier ones', async () => {
      const agent = await signedIn();
      const saved = await savePlan(agent);

      const response = await agent
        .post(`/api/saved-plans/${saved.id}/versions`)
        .send({
          input: inputWith({ revenue: 90_000 }, 'Harbor Street Roasters'),
          note: '  Raised the revenue forecast  ',
        })
        .expect(201);

      const updated = response.body as SavedPlanSummary;
      expect(updated.versionCount).toBe(2);
      expect(updated.name).toBe('Harbor Street Roasters');
      expect(updated.latest.number).toBe(2);
      expect(updated.latest.note).toBe('Raised the revenue forecast');
      expect(updated.latest.figures.projectedRevenue).toBe(1_274_400);

      const detail = (await agent.get(`/api/saved-plans/${saved.id}`).expect(200))
        .body as SavedPlanDetail;
      expect(detail.versions.map((version) => version.number)).toEqual([2, 1]);
      expect(detail.versions[1]).toEqual(saved.latest);
      const first = await agent.get(`/api/saved-plans/${saved.id}/versions/1`).expect(200);
      expect(first.body.input).toEqual(SAMPLE_INPUT);
    });

    it('numbers versions without gaps or duplicates when saves arrive at once', async () => {
      const agent = await signedIn();
      const saved = await savePlan(agent);

      const responses = await Promise.all(
        [84_000, 85_000, 86_000, 87_000, 88_000].map((revenue) =>
          agent
            .post(`/api/saved-plans/${saved.id}/versions`)
            .send({ input: inputWith({ revenue }) }),
        ),
      );

      expect(responses.map((response) => response.status)).toEqual([201, 201, 201, 201, 201]);
      const numbers = responses.map(
        (response) => (response.body as SavedPlanSummary).latest.number,
      );
      expect(numbers.toSorted((a, b) => a - b)).toEqual([2, 3, 4, 5, 6]);
      const detail = await agent.get(`/api/saved-plans/${saved.id}`).expect(200);
      expect(detail.body.versionCount).toBe(6);
    });

    it('lists the most recently saved plan first', async () => {
      const agent = await signedIn();
      const first = await savePlan(agent, { input: inputWith({}, 'First Business') });
      await savePlan(agent, { input: inputWith({}, 'Second Business') });
      await agent
        .post(`/api/saved-plans/${first.id}/versions`)
        .send({ input: inputWith({ revenue: 90_000 }, 'First Business') })
        .expect(201);

      const list = await agent.get('/api/saved-plans').expect(200);

      const plans = (list.body as { plans: SavedPlanSummary[] }).plans;
      expect(plans.map((plan) => plan.name)).toEqual(['First Business', 'Second Business']);
      expect(plans[0]?.latest.number).toBe(2);
    });

    it('stores advice that arrives after the version was saved', async () => {
      const agent = await signedIn();
      const saved = await savePlan(agent);

      const response = await agent
        .put(`/api/saved-plans/${saved.id}/versions/1/insights`)
        .send(INSIGHTS)
        .expect(200);

      expect(response.body.hasInsights).toBe(true);
      const version = await agent.get(`/api/saved-plans/${saved.id}/versions/1`).expect(200);
      expect(version.body.insights).toEqual(INSIGHTS);
      const list = await agent.get('/api/saved-plans').expect(200);
      expect(list.body.plans[0].latest.hasInsights).toBe(true);
    });

    it('validates what it is asked to save', async () => {
      const agent = await signedIn();
      const saved = await savePlan(agent);

      const badInput = await agent
        .post('/api/saved-plans')
        .send({ input: inputWith({ revenue: 0 }) })
        .expect(400);
      const longNote = await agent
        .post(`/api/saved-plans/${saved.id}/versions`)
        .send({ input: SAMPLE_INPUT, note: 'x'.repeat(201) })
        .expect(400);
      const badInsights = await agent
        .put(`/api/saved-plans/${saved.id}/versions/1/insights`)
        .send({ ...INSIGHTS, insights: { executiveSummary: 'Only this' } })
        .expect(400);

      expect(badInput.body.issues[0].path).toBe('input.financials.revenue');
      expect(longNote.body.issues[0].path).toBe('note');
      expect(badInsights.body.code).toBe('VALIDATION_ERROR');
      expect(await db.planVersion.count()).toBe(1);
    });

    it('deletes a plan with all of its versions', async () => {
      const agent = await signedIn();
      const saved = await savePlan(agent);
      await agent
        .post(`/api/saved-plans/${saved.id}/versions`)
        .send({ input: inputWith({ revenue: 90_000 }) })
        .expect(201);

      await agent.delete(`/api/saved-plans/${saved.id}`).expect(204);

      expect((await agent.get('/api/saved-plans').expect(200)).body).toEqual({ plans: [] });
      expect(await db.planVersion.count()).toBe(0);
      await agent.delete(`/api/saved-plans/${saved.id}`).expect(404);
    });

    it('answers 404 for plans and versions that do not exist', async () => {
      const agent = await signedIn();
      const saved = await savePlan(agent);
      const unknownId = '01a2a42d-a11b-7374-82f1-ea33e27e0c6f';

      for (const path of [`/api/saved-plans/${unknownId}`, '/api/saved-plans/not-an-id']) {
        const response = await agent.get(path).expect(404);
        expect(response.body.code).toBe('PLAN_NOT_FOUND');
      }
      await agent.get(`/api/saved-plans/${unknownId}/versions/1`).expect(404);
      for (const number of ['2', '0', '-1', 'abc', '99999999999']) {
        const response = await agent.get(`/api/saved-plans/${saved.id}/versions/${number}`);
        expect(response.status).toBe(404);
        expect(response.body.code).toBe('VERSION_NOT_FOUND');
      }
    });

    it('keeps one account out of the plans of another', async () => {
      const ana = await signedIn(ANA);
      const ben = await signedIn(BEN);
      const saved = await savePlan(ana);
      const base = `/api/saved-plans/${saved.id}`;

      const attempts = await Promise.all([
        ben.get(base),
        ben.get(`${base}/versions/1`),
        ben.get(`${base}/versions/1/reports/md`),
        ben.post(`${base}/versions`).send({ input: inputWith({ revenue: 1 }) }),
        ben.put(`${base}/versions/1/insights`).send(INSIGHTS),
        ben.delete(base),
      ]);

      expect(attempts.map((response) => response.status)).toEqual([404, 404, 404, 404, 404, 404]);
      expect((await ben.get('/api/saved-plans').expect(200)).body).toEqual({ plans: [] });
      // And nothing of Ana's changed.
      const detail = (await ana.get(base).expect(200)).body as SavedPlanDetail;
      expect(detail.versionCount).toBe(1);
      expect(detail.latest.hasInsights).toBe(false);
    });

    it('caps the number of plans per account', async () => {
      const agent = await signedIn();
      const user = await db.user.findUniqueOrThrow({ where: { email: ANA.email } });
      await db.savedPlan.createMany({
        data: Array.from({ length: MAX_SAVED_PLANS }, (_, index) => ({
          userId: user.id,
          name: `Plan ${index}`,
        })),
      });

      const response = await agent.post('/api/saved-plans').send({ input: SAMPLE_INPUT });

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('PLAN_LIMIT_REACHED');
      expect(await db.savedPlan.count()).toBe(MAX_SAVED_PLANS);
    });

    it('caps the number of versions per plan', async () => {
      const agent = await signedIn();
      const saved = await savePlan(agent);
      await db.savedPlan.update({
        where: { id: saved.id },
        data: { versionCount: MAX_PLAN_VERSIONS },
      });

      const response = await agent
        .post(`/api/saved-plans/${saved.id}/versions`)
        .send({ input: SAMPLE_INPUT });

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('VERSION_LIMIT_REACHED');
      expect(await db.planVersion.count()).toBe(1);
      const plan = await db.savedPlan.findUniqueOrThrow({ where: { id: saved.id } });
      expect(plan.versionCount).toBe(MAX_PLAN_VERSIONS);
    });
  });

  describe('the report of a saved version', () => {
    it('shows what was stored, dated to the day it was saved', async () => {
      const agent = await signedIn();
      const saved = await savePlan(agent, { input: SAMPLE_INPUT, insights: INSIGHTS });
      // What the engine would compute today is beside the point: history is what was saved.
      const stored = buildPlan(SAMPLE_INPUT);
      stored.highlights = ['A finding only the stored plan has.'];
      await db.planVersion.updateMany({
        data: { plan: stored as object, createdAt: new Date('2026-03-05T10:00:00Z') },
      });

      const response = await agent
        .get(`/api/saved-plans/${saved.id}/versions/1/reports/md`)
        .expect(200);

      expect(response.headers['content-type']).toBe('text/markdown; charset=utf-8');
      expect(response.headers['content-disposition']).toBe(
        'attachment; filename="budget-plan-harbor-street-coffee-roasters-2026-03-05.md"',
      );
      expect(response.text).toContain('Prepared March 5, 2026');
      expect(response.text).toContain('A finding only the stored plan has.');
      expect(response.text).toContain(SAMPLE_INSIGHTS.executiveSummary);
    });

    it('comes as a PDF too, and answers 404 for a format it does not have', async () => {
      const agent = await signedIn();
      const saved = await savePlan(agent);

      const pdf = await agent
        .get(`/api/saved-plans/${saved.id}/versions/1/reports/pdf`)
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      const unknown = await agent.get(`/api/saved-plans/${saved.id}/versions/1/reports/docx`);

      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      expect(unknown.status).toBe(404);
      expect(unknown.body.code).toBe('UNKNOWN_FORMAT');
    });
  });
});

describe.skipIf(!databaseUrl)('sign-in attempt limit', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const config = testConfig();
    app = await createApp(
      { ...config, database: { url: databaseUrl }, auth: { ...config.auth, attemptsPerHour: 2 } },
      null,
    );
    await app.get(Database).client.user.deleteMany();
  });

  afterAll(async () => {
    await app.close();
  });

  it('stops a client after its hourly allowance and says when to retry', async () => {
    const attempt = () =>
      request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'ana@example.com', password: 'a wrong guess' });

    await attempt().expect(401);
    await attempt().expect(401);
    const refused = await attempt().expect(429);

    expect(refused.body.code).toBe('TOO_MANY_ATTEMPTS');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    // Signing up counts against the same allowance.
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'ana@example.com', password: 'correct horse battery' })
      .expect(429);
  });
});
