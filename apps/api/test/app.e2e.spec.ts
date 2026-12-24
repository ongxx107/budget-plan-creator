import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SAMPLE_INPUT, type BudgetPlan } from '@budget-plan/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, fakeAnthropic, FINAL_MESSAGE } from './app.js';
import { SAMPLE_INSIGHTS, testConfig } from './fixtures.js';

const invalidInput = {
  ...SAMPLE_INPUT,
  financials: { ...SAMPLE_INPUT.financials, revenue: 0 },
};

describe('API', () => {
  const anthropic = fakeAnthropic();
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createApp(testConfig(), anthropic.client);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  describe('GET /api/health', () => {
    it('answers ok', async () => {
      await http().get('/api/health').expect(200, { status: 'ok' });
    });
  });

  describe('GET /api/meta', () => {
    it('says the AI advisor is available and which model writes', async () => {
      await http().get('/api/meta').expect(200, {
        aiEnabled: true,
        aiModel: 'claude-opus-5-5',
        accountsEnabled: false,
      });
    });
  });

  describe('POST /api/plans', () => {
    it('computes a plan', async () => {
      const response = await http().post('/api/plans').send(SAMPLE_INPUT).expect(200);
      const plan = response.body as BudgetPlan;

      expect(plan.business.name).toBe('Harbor Street Coffee Roasters');
      expect(plan.allocation.projectedRevenue).toBe(1_161_120);
      expect(plan.allocation.lines).toHaveLength(11);
      expect(plan.scenarios).toHaveLength(4);
    });

    it('rejects invalid figures and names each field', async () => {
      const response = await http().post('/api/plans').send(invalidInput).expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        issues: [{ path: 'financials.revenue', message: 'Enter your revenue' }],
      });
    });

    it('rejects figures that would round to nothing rather than computing with them', async () => {
      const response = await http()
        .post('/api/plans')
        .send({
          ...SAMPLE_INPUT,
          financials: {
            ...SAMPLE_INPUT.financials,
            period: 'annual',
            revenue: 4,
            expectedGrowthPct: -90,
          },
        })
        .expect(400);

      expect(response.body).toMatchObject({
        code: 'VALIDATION_ERROR',
        issues: [
          {
            path: 'financials.expectedGrowthPct',
            message: "Next year's revenue would round to zero. Enter a smaller fall.",
          },
        ],
      });
    });

    it('rejects a body that is not a budget input', async () => {
      const response = await http().post('/api/plans').send({ hello: 'world' }).expect(400);

      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(response.body.issues.length).toBeGreaterThan(0);
    });

    it('answers malformed JSON without leaking parser details', async () => {
      const response = await http()
        .post('/api/plans')
        .set('Content-Type', 'application/json')
        .send('{"business": ')
        .expect(400);

      expect(response.body).toEqual({
        statusCode: 400,
        code: 'BAD_REQUEST',
        message: 'The request could not be understood.',
      });
    });
  });

  describe('POST /api/plans/insights', () => {
    it('returns what the advisor wrote', async () => {
      const response = await http().post('/api/plans/insights').send(SAMPLE_INPUT).expect(200);

      expect(response.body.insights).toEqual(SAMPLE_INSIGHTS);
      expect(response.body.model).toBe('claude-opus-5-5');
    });

    it('validates the input before spending a model call', async () => {
      anthropic.finalMessage.mockClear();

      await http().post('/api/plans/insights').send(invalidInput).expect(400);

      expect(anthropic.finalMessage).not.toHaveBeenCalled();
    });

    it('answers 422 when the model declines', async () => {
      anthropic.finalMessage.mockResolvedValueOnce({
        ...FINAL_MESSAGE,
        stop_reason: 'refusal',
        parsed_output: null,
      });

      const response = await http().post('/api/plans/insights').send(SAMPLE_INPUT).expect(422);

      expect(response.body).toEqual({
        statusCode: 422,
        code: 'AI_DECLINED',
        message: 'The AI advisor declined to write insights for this plan.',
      });
    });

    it('answers 500 without internals when something unexpected breaks', async () => {
      anthropic.finalMessage.mockRejectedValueOnce(new TypeError('secret internal detail'));

      const response = await http().post('/api/plans/insights').send(SAMPLE_INPUT).expect(500);

      expect(response.body.code).toBe('INTERNAL_ERROR');
      expect(JSON.stringify(response.body)).not.toContain('secret');
    });
  });

  describe('POST /api/reports/:format', () => {
    it('renders Markdown', async () => {
      const response = await http()
        .post('/api/reports/md')
        .send({ input: SAMPLE_INPUT })
        .expect(200)
        .expect('Content-Type', 'text/markdown; charset=utf-8');

      expect(response.headers['content-disposition']).toMatch(
        /^attachment; filename="budget-plan-harbor-street-coffee-roasters-\d{4}-\d{2}-\d{2}\.md"$/,
      );
      expect(response.text).toContain('# Budget plan: Harbor Street Coffee Roasters');
      expect(response.text).not.toContain('Advisor insights');
    });

    it('includes the advisor sections when insights are sent along', async () => {
      const response = await http()
        .post('/api/reports/md')
        .send({ input: SAMPLE_INPUT, insights: SAMPLE_INSIGHTS })
        .expect(200);

      expect(response.text).toContain('## Advisor insights');
      expect(response.text).toContain(SAMPLE_INSIGHTS.executiveSummary);
    });

    it('renders HTML', async () => {
      const response = await http()
        .post('/api/reports/html')
        .send({ input: SAMPLE_INPUT })
        .expect(200)
        .expect('Content-Type', 'text/html; charset=utf-8');

      expect(response.text).toMatch(/^<!doctype html>/);
    });

    it('renders a PDF', async () => {
      const response = await http()
        .post('/api/reports/pdf')
        .send({ input: SAMPLE_INPUT })
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200)
        .expect('Content-Type', 'application/pdf');

      const pdf = response.body as Buffer;
      expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
      expect(Number(response.headers['content-length'])).toBe(pdf.length);
    });

    it('answers 404 for a format it does not have', async () => {
      const response = await http()
        .post('/api/reports/docx')
        .send({ input: SAMPLE_INPUT })
        .expect(404);

      expect(response.body.code).toBe('UNKNOWN_FORMAT');
    });

    it('validates the input and the insights', async () => {
      const badInput = await http()
        .post('/api/reports/md')
        .send({ input: invalidInput })
        .expect(400);
      const badInsights = await http()
        .post('/api/reports/md')
        .send({ input: SAMPLE_INPUT, insights: { executiveSummary: 42 } })
        .expect(400);

      expect(badInput.body.issues[0].path).toBe('input.financials.revenue');
      expect(badInsights.body.issues[0].path).toMatch(/^insights\./);
    });
  });

  describe('every response', () => {
    it('carries a request id, and keeps a well-formed one from the caller', async () => {
      const generated = await http().get('/api/health');
      const echoed = await http().get('/api/health').set('X-Request-Id', 'trace-123');
      const replaced = await http().get('/api/health').set('X-Request-Id', 'bad id\twith spaces');

      expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
      expect(echoed.headers['x-request-id']).toBe('trace-123');
      expect(replaced.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('may not be kept by browsers or proxies', async () => {
      const plan = await http().post('/api/plans').send(SAMPLE_INPUT).expect(200);
      const missing = await http().get('/api/nope').expect(404);

      expect(plan.headers['cache-control']).toBe('no-store');
      expect(missing.headers['cache-control']).toBe('no-store');
    });

    it('does not advertise the framework', async () => {
      const response = await http().get('/api/health');

      expect(response.headers['x-powered-by']).toBeUndefined();
    });

    it('answers unknown API routes in the common error shape', async () => {
      const response = await http().get('/api/nope').expect(404);

      expect(response.body).toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
    });
  });
});

describe('samples/budget-input.json', () => {
  it('is the sample business, so the README and CI examples stay true', async () => {
    const file = join(import.meta.dirname, '..', '..', '..', 'samples', 'budget-input.json');

    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(SAMPLE_INPUT);
  });
});

describe('API without AI credentials', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createApp(testConfig({ enabled: false }), null);
  });

  afterAll(async () => {
    await app.close();
  });

  it('still computes plans and reports', async () => {
    await request(app.getHttpServer()).post('/api/plans').send(SAMPLE_INPUT).expect(200);
    await request(app.getHttpServer())
      .post('/api/reports/md')
      .send({ input: SAMPLE_INPUT })
      .expect(200);
  });

  it('tells the web app that AI insights are off', async () => {
    await request(app.getHttpServer())
      .get('/api/meta')
      .expect(200, { aiEnabled: false, aiModel: null, accountsEnabled: false });
  });

  it('answers 503 for insights', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/plans/insights')
      .send(SAMPLE_INPUT)
      .expect(503);

    expect(response.body.code).toBe('AI_DISABLED');
  });
});

describe('advisor rate limit', () => {
  const anthropic = fakeAnthropic();
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createApp(testConfig({ requestsPerHour: 2 }), anthropic.client);
  });

  afterAll(async () => {
    await app.close();
  });

  it('stops a client after its hourly allowance and says when to retry', async () => {
    const http = () => request(app.getHttpServer());
    await http().post('/api/plans/insights').send(SAMPLE_INPUT).expect(200);
    await http().post('/api/plans/insights').send(SAMPLE_INPUT).expect(200);

    const limited = await http().post('/api/plans/insights').send(SAMPLE_INPUT).expect(429);

    expect(limited.body.code).toBe('AI_RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect(anthropic.finalMessage).toHaveBeenCalledTimes(2);
    // The plan itself is never rate limited.
    await http().post('/api/plans').send(SAMPLE_INPUT).expect(200);
  });
});

describe('the address a client is counted under', () => {
  /** The status of an advisor request that claims to come from the given address. */
  const insightsFrom = async (app: NestExpressApplication, forwardedFor: string) => {
    const response = await request(app.getHttpServer())
      .post('/api/plans/insights')
      .set('X-Forwarded-For', forwardedFor)
      .send(SAMPLE_INPUT);
    return response.status;
  };

  it('is not one the client names itself when no proxy is in front', async () => {
    const app = await createApp(testConfig({ requestsPerHour: 2 }), fakeAnthropic().client);
    try {
      expect(await insightsFrom(app, '203.0.113.1')).toBe(200);
      expect(await insightsFrom(app, '203.0.113.2')).toBe(200);

      // A third address is still the same client: the header is its own.
      expect(await insightsFrom(app, '203.0.113.3')).toBe(429);
    } finally {
      await app.close();
    }
  });

  it('is the one the proxy reports when the server is told there is a proxy', async () => {
    const app = await createApp(
      { ...testConfig({ requestsPerHour: 2 }), trustedProxies: 1 },
      fakeAnthropic().client,
    );
    try {
      expect(await insightsFrom(app, '203.0.113.1')).toBe(200);
      expect(await insightsFrom(app, '203.0.113.1')).toBe(200);
      expect(await insightsFrom(app, '203.0.113.1')).toBe(429);

      // Another client behind the same proxy has its own allowance.
      expect(await insightsFrom(app, '203.0.113.2')).toBe(200);
      // The proxy appends the address it saw, so one a client puts in front changes nothing.
      expect(await insightsFrom(app, '198.51.100.7, 203.0.113.1')).toBe(429);
    } finally {
      await app.close();
    }
  });
});

describe('API without a database', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createApp(testConfig(), null);
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports nobody as signed in, so the web app can load', async () => {
    await request(app.getHttpServer()).get('/api/auth/session').expect(200, { user: null });
  });

  it('answers 503 for accounts and saved plans', async () => {
    const credentials = { email: 'ana@example.com', password: 'correct horse battery' };

    for (const path of ['/api/auth/register', '/api/auth/login']) {
      const response = await request(app.getHttpServer()).post(path).send(credentials).expect(503);
      expect(response.body.code).toBe('ACCOUNTS_DISABLED');
    }
    const response = await request(app.getHttpServer()).get('/api/saved-plans').expect(503);
    expect(response.body.code).toBe('ACCOUNTS_DISABLED');
  });

  it('lets a browser with a stale cookie sign out', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', `bpc_session=${'a'.repeat(43)}`)
      .expect(204);
  });
});
