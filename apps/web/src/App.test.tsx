import { SAMPLE_INPUT, type ApiErrorBody, type MetaResponse } from '@budget-plan/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from './App.tsx';
import { INSIGHTS, PLAN } from './test/fixtures.ts';

type Handler = (init?: RequestInit) => Response | Promise<Response>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const apiError = (statusCode: number, code: string, message: string) =>
  json({ statusCode, code, message } satisfies ApiErrorBody, statusCode);

const AI_ON: MetaResponse = { aiEnabled: true, aiModel: 'claude-opus-5-5' };
const AI_OFF: MetaResponse = { aiEnabled: false, aiModel: null };

/** Replaces `fetch` with the given routes; a request to any other path fails the test. */
function mockApi(routes: Record<string, Handler>) {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    async (url, init) => {
      const handler = routes[url];
      if (!handler) throw new Error(`Unexpected request to ${url}`);
      return handler(init);
    },
  );
  vi.stubGlobal('fetch', fetchMock);
  return {
    callsTo: (url: string) => fetchMock.mock.calls.filter(([called]) => called === url),
    bodyOf: (url: string) => {
      const call = fetchMock.mock.calls.findLast(([called]) => called === url);
      return JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
    },
  };
}

/** Loads the sample business and walks the four steps to the finished plan. */
async function createSamplePlan(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Load sample business' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Create budget plan' }));
}

describe('the form', () => {
  it('starts on the first step', async () => {
    mockApi({ '/api/meta': () => json(AI_OFF) });
    render(<App />);

    expect(screen.getByRole('heading', { name: 'About the business' })).toBeInTheDocument();
    expect(await screen.findByText('Rule-based mode')).toBeInTheDocument();
  });

  it('holds the user on a step until its fields are valid, and focuses the first problem', async () => {
    mockApi({ '/api/meta': () => json(AI_OFF) });
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getByRole('alert')).toHaveTextContent('2 fields need another look.');
    const name = screen.getByLabelText('Business name');
    expect(name).toHaveFocus();
    expect(name).toBeInvalid();
    expect(name).toHaveAccessibleDescription('Enter the business name');
    expect(screen.getByRole('heading', { name: 'About the business' })).toBeInTheDocument();

    await user.type(name, 'Corner Shop');
    expect(name).toBeValid();
    await user.type(screen.getByLabelText('Employees'), '3');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getByRole('heading', { name: 'Revenue, costs and cash' })).toHaveFocus();
  });

  it('adds up expenses and profit while the user types', async () => {
    mockApi({ '/api/meta': () => json(AI_OFF) });
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText('Business name'), 'Corner Shop');
    await user.type(screen.getByLabelText('Employees'), '3');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await user.type(screen.getByLabelText('Revenue per month'), '10,000');
    await user.type(screen.getByLabelText('Payroll & benefits'), '4000');
    await user.type(screen.getByLabelText('Rent & facilities'), '2500');

    expect(screen.getByText('Total expenses per month').nextSibling).toHaveTextContent('$6,500');
    expect(screen.getByText('Profit per month').nextSibling).toHaveTextContent(
      '$3,500 (35% of revenue)',
    );

    await user.click(screen.getByRole('radio', { name: 'Per year' }));

    expect(screen.getByLabelText('Revenue per year')).toHaveValue('10,000');
  });

  it('keeps the form in the browser between visits', async () => {
    mockApi({ '/api/meta': () => json(AI_OFF) });
    const user = userEvent.setup();
    const first = render(<App />);
    await user.type(screen.getByLabelText('Business name'), 'Corner Shop');
    first.unmount();

    render(<App />);

    expect(screen.getByLabelText('Business name')).toHaveValue('Corner Shop');

    await user.click(screen.getByRole('button', { name: 'Clear form' }));

    expect(screen.getByLabelText('Business name')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Clear form' })).not.toBeInTheDocument();
  });

  it('shows the server message when the plan cannot be created', async () => {
    mockApi({
      '/api/meta': () => json(AI_OFF),
      '/api/plans': () => apiError(500, 'INTERNAL_ERROR', 'Something went wrong on our side.'),
    });
    const user = userEvent.setup();
    render(<App />);

    await createSamplePlan(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side.');
    expect(screen.getByRole('heading', { name: 'Market conditions' })).toBeInTheDocument();
  });

  it('says so when the server cannot be reached', async () => {
    mockApi({
      '/api/meta': () => json(AI_OFF),
      '/api/plans': () => Promise.reject(new TypeError('Failed to fetch')),
    });
    const user = userEvent.setup();
    render(<App />);

    await createSamplePlan(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server.');
  });
});

describe('the plan', () => {
  it('shows the computed plan for the figures that were entered', async () => {
    const api = mockApi({ '/api/meta': () => json(AI_OFF), '/api/plans': () => json(PLAN) });
    const user = userEvent.setup();
    render(<App />);

    await createSamplePlan(user);

    const title = await screen.findByRole('heading', {
      level: 1,
      name: 'Harbor Street Coffee Roasters',
    });
    expect(title).toHaveFocus();
    expect(api.bodyOf('/api/plans')).toEqual(SAMPLE_INPUT);

    const health = screen.getByRole('region', { name: 'Financial health' });
    expect(within(health).getByText('73')).toBeInTheDocument();
    expect(within(health).getByText('Stable')).toBeInTheDocument();
    expect(within(health).getByRole('meter', { name: 'Liquidity' })).toHaveAttribute(
      'aria-valuetext',
      '11 of 25',
    );

    expect(screen.getByText('Projected revenue').nextSibling).toHaveTextContent('$1,161,120');
    expect(
      screen.getByRole('img', {
        name: /How \$1,161,120 of projected revenue is used: Operating costs 88.2%/,
      }),
    ).toBeInTheDocument();

    const table = screen.getByRole('table', { name: /Budget by category/ });
    const other = within(table).getByRole('row', { name: /Other expenses/ });
    expect(within(other).getByText('$69,997')).toBeInTheDocument();
    expect(within(other).getByText('Above')).toBeInTheDocument();
    const marketing = within(table).getByRole('row', { name: /Marketing & sales/ });
    expect(within(marketing).getByText('Within')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Thin cash reserves' })).toBeInTheDocument();
    expect(screen.getByText('Up to $54,827')).toBeInTheDocument();
  });

  it('is rule-based, and says so, when the server has no AI advisor', async () => {
    const api = mockApi({ '/api/meta': () => json(AI_OFF), '/api/plans': () => json(PLAN) });
    const user = userEvent.setup();
    render(<App />);

    await createSamplePlan(user);

    const advisor = await screen.findByRole('region', { name: 'AI advisor' });
    expect(advisor).toHaveTextContent('This plan is rule-based');
    expect(
      screen.getByRole('heading', { name: 'Invest $27,414 more in marketing & sales' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('No cutbacks needed: no budget is far above its range.'),
    ).toBeInTheDocument();
    expect(api.callsTo('/api/plans/insights')).toHaveLength(0);
  });

  it('shows the plan at once and adds the advisor’s text when it arrives', async () => {
    let answer: (response: Response) => void = () => {};
    const api = mockApi({
      '/api/meta': () => json(AI_ON),
      '/api/plans': () => json(PLAN),
      '/api/plans/insights': () => new Promise<Response>((resolve) => (answer = resolve)),
    });
    const user = userEvent.setup();
    render(<App />);

    await createSamplePlan(user);

    // The plan does not wait for the model.
    expect(
      await screen.findByText('The AI advisor is reading your plan.', { exact: false }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Invest $27,414 more in marketing & sales' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/A report downloaded now is rule-based/)).toBeInTheDocument();

    answer(json(INSIGHTS));

    const summary = await screen.findByRole('region', { name: 'Advisor’s summary' });
    expect(summary).toHaveTextContent(INSIGHTS.insights.executiveSummary);
    expect(summary).toHaveTextContent('Written by claude-opus-5-5');
    // The advisor's recommendations replace the rule-based ones.
    expect(
      screen.getByRole('heading', { name: 'Fund the wholesale subscription launch' }),
    ).toBeInTheDocument();
    expect(screen.getByText('About $40,000 a year')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Invest $27,414 more in marketing & sales' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Green coffee prices' })).toBeInTheDocument();
    expect(screen.queryByText(/A report downloaded now is rule-based/)).not.toBeInTheDocument();
    expect(api.bodyOf('/api/plans/insights')).toEqual(SAMPLE_INPUT);
  });

  it('keeps the plan and offers a retry when the advisor fails', async () => {
    const insights = vi
      .fn<Handler>()
      .mockResolvedValueOnce(apiError(503, 'AI_BUSY', 'The AI advisor is busy right now.'))
      .mockResolvedValueOnce(json(INSIGHTS));
    mockApi({
      '/api/meta': () => json(AI_ON),
      '/api/plans': () => json(PLAN),
      '/api/plans/insights': insights,
    });
    const user = userEvent.setup();
    render(<App />);

    await createSamplePlan(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The AI advisor is busy right now. The plan below is rule-based and complete without it.',
    );
    expect(screen.getByText('73')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ask the advisor again' }));

    expect(await screen.findByRole('region', { name: 'Advisor’s summary' })).toBeInTheDocument();
    expect(insights).toHaveBeenCalledTimes(2);
  });

  it('offers no retry for an error that trying again cannot fix', async () => {
    mockApi({
      '/api/meta': () => json(AI_ON),
      '/api/plans': () => json(PLAN),
      '/api/plans/insights': () => apiError(429, 'AI_RATE_LIMITED', 'You have reached the limit.'),
    });
    const user = userEvent.setup();
    render(<App />);

    await createSamplePlan(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('You have reached the limit.');
    expect(screen.queryByRole('button', { name: 'Ask the advisor again' })).not.toBeInTheDocument();
  });

  it('goes back to the form with the figures kept, and does not ask the advisor twice', async () => {
    const api = mockApi({
      '/api/meta': () => json(AI_ON),
      '/api/plans': () => json(PLAN),
      '/api/plans/insights': () => json(INSIGHTS),
    });
    const user = userEvent.setup();
    render(<App />);
    await createSamplePlan(user);
    await screen.findByRole('region', { name: 'Advisor’s summary' });

    await user.click(screen.getByRole('button', { name: 'Edit inputs' }));

    expect(screen.getByLabelText('Business name')).toHaveValue('Harbor Street Coffee Roasters');

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(screen.getByRole('button', { name: 'Create budget plan' }));

    expect(await screen.findByRole('region', { name: 'Advisor’s summary' })).toBeInTheDocument();
    expect(api.callsTo('/api/plans')).toHaveLength(2);
    expect(api.callsTo('/api/plans/insights')).toHaveLength(1);
  });

  it('stops waiting for the advisor when the user goes back to edit', async () => {
    let signal: AbortSignal | null | undefined;
    mockApi({
      '/api/meta': () => json(AI_ON),
      '/api/plans': () => json(PLAN),
      '/api/plans/insights': (init) => {
        signal = init?.signal;
        return new Promise<Response>(() => {});
      },
    });
    const user = userEvent.setup();
    render(<App />);
    await createSamplePlan(user);
    await screen.findByText('The AI advisor is reading your plan.', { exact: false });

    await user.click(screen.getByRole('button', { name: 'Edit inputs' }));

    expect(signal?.aborted).toBe(true);
  });
});

describe('report downloads', () => {
  function stubDownloads() {
    // jsdom implements neither blob URLs nor downloads.
    URL.createObjectURL = vi.fn<typeof URL.createObjectURL>(() => 'blob:report');
    URL.revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    return { saved };
  }

  const pdf = () =>
    new Response('%PDF-1.7', {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="budget-plan-harbor-2026-12-23.pdf"',
      },
    });

  it('downloads the report with the advisor’s text included', async () => {
    const api = mockApi({
      '/api/meta': () => json(AI_ON),
      '/api/plans': () => json(PLAN),
      '/api/plans/insights': () => json(INSIGHTS),
      '/api/reports/pdf': pdf,
    });
    const { saved } = stubDownloads();
    const user = userEvent.setup();
    render(<App />);
    await createSamplePlan(user);
    await screen.findByRole('region', { name: 'Advisor’s summary' });

    await user.click(screen.getByRole('button', { name: 'Download report as PDF' }));

    await waitFor(() => expect(saved).toEqual(['budget-plan-harbor-2026-12-23.pdf']));
    // The input goes to the server, not the plan: the server recomputes every figure.
    expect(api.bodyOf('/api/reports/pdf')).toEqual({
      input: SAMPLE_INPUT,
      insights: INSIGHTS.insights,
    });
  });

  it('downloads a rule-based report when there is no advisor text', async () => {
    const api = mockApi({
      '/api/meta': () => json(AI_OFF),
      '/api/plans': () => json(PLAN),
      '/api/reports/md': () => new Response('# Budget plan'),
    });
    const { saved } = stubDownloads();
    const user = userEvent.setup();
    render(<App />);
    await createSamplePlan(user);

    await user.click(await screen.findByRole('button', { name: 'Download report as Markdown' }));

    await waitFor(() => expect(saved).toEqual(['budget-plan.md']));
    expect(api.bodyOf('/api/reports/md')).toEqual({ input: SAMPLE_INPUT, insights: null });
  });

  it('says so when a report cannot be created', async () => {
    mockApi({
      '/api/meta': () => json(AI_OFF),
      '/api/plans': () => json(PLAN),
      '/api/reports/html': () =>
        apiError(500, 'INTERNAL_ERROR', 'Something went wrong on our side.'),
    });
    const { saved } = stubDownloads();
    const user = userEvent.setup();
    render(<App />);
    await createSamplePlan(user);

    await user.click(await screen.findByRole('button', { name: 'Download report as HTML' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side.');
    expect(saved).toEqual([]);
  });
});
