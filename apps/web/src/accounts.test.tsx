import { SAMPLE_INPUT, type MetaResponse, type SavedPlanSummary } from '@budget-plan/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { formatDate } from './format.ts';
import {
  AI_OFF,
  apiError,
  createSamplePlan,
  json,
  mockApi,
  noContent,
  renderApp,
  submitForm,
  type Handler,
} from './test/app.tsx';
import {
  EARLIER_PLAN,
  INSIGHTS,
  PLAN,
  PLAN_ID,
  savedPlan,
  USER,
  versionDetail,
  versionSummary,
} from './test/fixtures.ts';

const ACCOUNTS: MetaResponse = { aiEnabled: false, aiModel: null, accountsEnabled: true };
const ACCOUNTS_AI: MetaResponse = {
  aiEnabled: true,
  aiModel: 'claude-opus-5-5',
  accountsEnabled: true,
};

const NAME = PLAN.business.name;
const SAVED = `/api/saved-plans/${PLAN_ID}`;

/** What the server answers after saving: the plan with `count` versions. */
function summary(count: number, extra: Parameters<typeof versionSummary>[2] = {}) {
  const { versions: _versions, ...plan } = savedPlan(
    ...Array.from({ length: count }, (_, index) =>
      versionSummary(index + 1, PLAN, index + 1 === count ? extra : {}),
    ),
  );
  return plan satisfies SavedPlanSummary;
}

const anonymous = (meta = ACCOUNTS): Record<string, Handler> => ({
  '/api/meta': () => json(meta),
  '/api/auth/session': () => json({ user: null }),
});

const signedIn = (meta = ACCOUNTS): Record<string, Handler> => ({
  '/api/meta': () => json(meta),
  '/api/auth/session': () => json({ user: USER }),
});

/** The line that says where the plan on screen is saved. */
const savedAs = (version: number) => screen.findByText(new RegExp(`as version ${version} of`));

/** The row of a version in the list of all versions. */
const versionRow = (version: number) =>
  within(screen.getByRole('table', { name: /Saved versions/ })).getByRole('row', {
    name: new RegExp(`Version ${version}`),
  });

async function fillCredentials(user: ReturnType<typeof userEvent.setup>, password: string) {
  await user.type(screen.getByLabelText('Email'), ' Ana@Example.com');
  await user.type(screen.getByLabelText('Password'), password);
}

describe('accounts', () => {
  it('offers no accounts when the server has no database', async () => {
    const api = mockApi({ '/api/meta': () => json(AI_OFF) });
    renderApp('/plans');

    expect(
      await screen.findByRole('heading', { name: 'Saved plans are not set up' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(api.callsTo('/api/auth/session')).toHaveLength(0);
  });

  it('sends a visitor of My plans to sign in, and back there afterwards', async () => {
    const api = mockApi({
      ...anonymous(),
      '/api/auth/login': () => json({ user: USER }),
      '/api/saved-plans': () => json({ plans: [] }),
    });
    const user = userEvent.setup();
    renderApp('/plans');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();

    await fillCredentials(user, 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'My plans' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'No saved plans yet' })).toBeInTheDocument();
    expect(screen.getByText('ana@example.com')).toBeInTheDocument();
    // The email goes out the way the server stores it.
    expect(api.bodyOf('/api/auth/login')).toEqual({
      email: 'ana@example.com',
      password: 'correct horse',
    });
  });

  it('checks the sign-in form before asking the server', async () => {
    const api = mockApi(anonymous());
    const user = userEvent.setup();
    renderApp('/sign-in');

    await user.click(await screen.findByRole('button', { name: 'Sign in' }));

    const email = screen.getByLabelText('Email');
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription('Enter a valid email address');
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password');
    expect(api.callsTo('/api/auth/login')).toHaveLength(0);
  });

  it('says so when the email or password is wrong', async () => {
    mockApi({
      ...anonymous(),
      '/api/auth/login': () =>
        apiError(401, 'INVALID_CREDENTIALS', 'The email or password is not correct.'),
    });
    const user = userEvent.setup();
    renderApp('/sign-in');
    await screen.findByRole('heading', { name: 'Sign in' });

    await fillCredentials(user, 'not my password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The email or password is not correct.',
    );
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('creates an account', async () => {
    const register = vi
      .fn<Handler>()
      .mockResolvedValueOnce(
        apiError(409, 'EMAIL_TAKEN', 'An account with this email already exists. Sign in instead.'),
      )
      .mockResolvedValueOnce(json({ user: USER }, 201));
    mockApi({
      ...anonymous(),
      '/api/auth/register': register,
      '/api/saved-plans': () => json({ plans: [] }),
    });
    const user = userEvent.setup();
    renderApp('/sign-in');

    await user.click(await screen.findByRole('button', { name: 'Create an account' }));
    await fillCredentials(user, 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    const password = screen.getByLabelText('Password');
    expect(password).toHaveFocus();
    expect(password).toHaveAccessibleDescription(/Use at least 8 characters/);
    expect(register).not.toHaveBeenCalled();

    await user.type(password, ' but longer');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(
      await screen.findByText(/An account with this email already exists/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'My plans' })).toBeInTheDocument();
  });

  it('signs out, and takes the figures off the screen', async () => {
    const api = mockApi({ ...signedIn(), 'POST /api/auth/logout': noContent });
    const user = userEvent.setup();
    renderApp();
    await user.type(screen.getByLabelText('Business name'), 'Corner Shop');

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByLabelText('Business name')).toHaveValue('');
    expect(api.callsTo('POST /api/auth/logout')).toHaveLength(1);
  });
});

describe('saving a plan', () => {
  it('asks a visitor to sign in, and keeps the plan meanwhile', async () => {
    const api = mockApi({
      ...anonymous(),
      '/api/plans': () => json(PLAN),
      '/api/auth/login': () => json({ user: USER }),
      'POST /api/saved-plans': () => json(summary(1), 201),
    });
    const user = userEvent.setup();
    renderApp();
    await createSamplePlan(user);

    await user.click(await screen.findByRole('link', { name: 'Sign in to save' }));

    expect(screen.getByText(/Your plan stays open/)).toBeInTheDocument();

    await fillCredentials(user, 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    // Back on the plan, which was not computed again.
    expect(await screen.findByRole('heading', { level: 1, name: NAME })).toBeInTheDocument();
    expect(api.callsTo('/api/plans')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Save plan' }));

    expect(await savedAs(1)).toHaveTextContent(`Saved as version 1 of “${NAME}”.`);
    expect(screen.getByRole('link', { name: 'View history' })).toHaveAttribute(
      'href',
      `/plans/${PLAN_ID}`,
    );
    // The input goes to the server, not the plan: the server computes what it stores.
    expect(api.bodyOf('POST /api/saved-plans')).toEqual({
      input: SAMPLE_INPUT,
      insights: null,
      note: null,
    });
  });

  it('saves a changed plan as the next version, and an unchanged one not again', async () => {
    const api = mockApi({
      ...signedIn(),
      '/api/plans': () => json(PLAN),
      'POST /api/saved-plans': () => json(summary(1), 201),
      [`POST ${SAVED}/versions`]: () => json(summary(2, { note: 'Hired a barista' }), 201),
    });
    const user = userEvent.setup();
    renderApp();
    await createSamplePlan(user);
    await user.click(await screen.findByRole('button', { name: 'Save plan' }));
    await savedAs(1);

    // Back to the form and out again without a change: it still is version 1.
    await user.click(screen.getByRole('button', { name: 'Edit inputs' }));
    expect(screen.getByText(/You are editing/)).toHaveTextContent(
      `You are editing ${NAME}. Saving the plan you create adds version 2 to it.`,
    );
    await submitForm(user);

    expect(await savedAs(1)).toHaveTextContent('Saved as version 1');
    expect(screen.queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();

    // With a change it is a new version of the same plan.
    await user.click(screen.getByRole('button', { name: 'Edit inputs' }));
    const employees = screen.getByLabelText('Employees');
    await user.clear(employees);
    await user.type(employees, '10');
    await submitForm(user);

    expect(await screen.findByText(/Not saved yet/)).toHaveTextContent(
      `This will be version 2 of “${NAME}”.`,
    );

    await user.type(
      screen.getByLabelText('What changed in this version (optional)'),
      'Hired a barista',
    );
    await user.click(screen.getByRole('button', { name: 'Save as version 2' }));

    expect(await savedAs(2)).toHaveTextContent('Saved as version 2');
    expect(api.bodyOf(`POST ${SAVED}/versions`)).toEqual({
      input: { ...SAMPLE_INPUT, business: { ...SAMPLE_INPUT.business, employees: 10 } },
      insights: null,
      note: 'Hired a barista',
    });
    expect(api.callsTo('POST /api/saved-plans')).toHaveLength(1);
  });

  it('saves the advisor’s answer with the plan', async () => {
    const api = mockApi({
      ...signedIn(ACCOUNTS_AI),
      '/api/plans': () => json(PLAN),
      '/api/plans/insights': () => json(INSIGHTS),
      'POST /api/saved-plans': () => json(summary(1, { hasInsights: true }), 201),
    });
    const user = userEvent.setup();
    renderApp();
    await createSamplePlan(user);
    await screen.findByRole('region', { name: 'Advisor’s summary' });

    await user.click(screen.getByRole('button', { name: 'Save plan' }));

    await savedAs(1);
    expect(api.bodyOf('POST /api/saved-plans')).toMatchObject({ insights: INSIGHTS });
  });

  it('adds the advisor’s answer to a plan that was saved before it arrived', async () => {
    let answer: (response: Response) => void = () => {};
    const api = mockApi({
      ...signedIn(ACCOUNTS_AI),
      '/api/plans': () => json(PLAN),
      '/api/plans/insights': () => new Promise<Response>((resolve) => (answer = resolve)),
      'POST /api/saved-plans': () => json(summary(1), 201),
      [`PUT ${SAVED}/versions/1/insights`]: () =>
        json(versionSummary(1, PLAN, { hasInsights: true })),
    });
    const user = userEvent.setup();
    renderApp();
    await createSamplePlan(user);

    await user.click(await screen.findByRole('button', { name: 'Save plan' }));
    await savedAs(1);
    expect(api.bodyOf('POST /api/saved-plans')).toMatchObject({ insights: null });

    answer(json(INSIGHTS));

    await screen.findByRole('region', { name: 'Advisor’s summary' });
    await waitFor(() => expect(api.callsTo(`PUT ${SAVED}/versions/1/insights`)).toHaveLength(1));
    expect(api.bodyOf(`PUT ${SAVED}/versions/1/insights`)).toEqual(INSIGHTS);
  });

  it('shows the advisor still writing in the history, instead of offering to ask again', async () => {
    let answer: (response: Response) => void = () => {};
    const saved = versionSummary(1);
    const api = mockApi({
      ...signedIn(ACCOUNTS_AI),
      '/api/plans': () => json(PLAN),
      '/api/plans/insights': () => new Promise<Response>((resolve) => (answer = resolve)),
      'POST /api/saved-plans': () => json(summary(1), 201),
      [SAVED]: () => json(savedPlan(saved)),
      [`${SAVED}/versions/1`]: () => json(versionDetail(saved)),
      [`PUT ${SAVED}/versions/1/insights`]: () =>
        json(versionSummary(1, PLAN, { hasInsights: true })),
    });
    const user = userEvent.setup();
    renderApp();
    await createSamplePlan(user);
    await user.click(await screen.findByRole('button', { name: 'Save plan' }));

    await user.click(await screen.findByRole('link', { name: 'View history' }));

    expect(await screen.findByText('Version 1 of 1')).toBeInTheDocument();
    expect(screen.getByText(/The AI advisor is reading your plan/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ask the AI advisor' })).not.toBeInTheDocument();
    expect(within(versionRow(1)).getByText('Not included')).toBeInTheDocument();

    answer(json(INSIGHTS));

    expect(await screen.findByRole('region', { name: 'Advisor’s summary' })).toBeInTheDocument();
    expect(await within(versionRow(1)).findByText('Included')).toBeInTheDocument();
    expect(api.callsTo('/api/plans/insights')).toHaveLength(1);
    expect(api.callsTo(`PUT ${SAVED}/versions/1/insights`)).toHaveLength(1);
  });

  it('says so when the session has ended, and keeps the plan on screen', async () => {
    mockApi({
      ...signedIn(),
      '/api/plans': () => json(PLAN),
      'POST /api/saved-plans': () => apiError(401, 'UNAUTHENTICATED', 'Sign in to continue.'),
    });
    const user = userEvent.setup();
    renderApp();
    await createSamplePlan(user);

    await user.click(await screen.findByRole('button', { name: 'Save plan' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your session has ended. Sign in again to save this plan.',
    );
    expect(screen.getByRole('link', { name: 'Sign in to save' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: NAME })).toBeInTheDocument();
  });

  it('shows the server’s reason when the plan cannot be saved', async () => {
    mockApi({
      ...signedIn(),
      '/api/plans': () => json(PLAN),
      'POST /api/saved-plans': () =>
        apiError(409, 'PLAN_LIMIT_REACHED', 'You have reached the limit of 100 saved plans.'),
    });
    const user = userEvent.setup();
    renderApp();
    await createSamplePlan(user);

    await user.click(await screen.findByRole('button', { name: 'Save plan' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You have reached the limit of 100 saved plans.',
    );
    expect(screen.getByRole('button', { name: 'Save plan' })).toBeInTheDocument();
  });
});

describe('my plans', () => {
  it('lists the saved plans with the figures of their latest version', async () => {
    const second = {
      ...summary(1),
      id: '0193f3a0-0000-7000-8000-0000000000bb',
      name: 'Corner Shop',
      latest: versionSummary(1, {
        ...EARLIER_PLAN,
        health: { ...EARLIER_PLAN.health, label: 'watch' },
      }),
    };
    mockApi({ ...signedIn(), '/api/saved-plans': () => json({ plans: [summary(3), second] }) });
    renderApp('/plans');

    const table = await screen.findByRole('table', { name: /Saved plans/ });
    const first = within(table).getByRole('row', { name: new RegExp(NAME) });
    expect(within(first).getByRole('link', { name: NAME })).toHaveAttribute(
      'href',
      `/plans/${PLAN_ID}`,
    );
    expect(within(first).getByText('E-commerce · Growth', { exact: false })).toBeInTheDocument();
    expect(within(first).getByText('73')).toBeInTheDocument();
    expect(within(first).getByText('Stable')).toBeInTheDocument();
    expect(within(first).getByText('$1,161,120')).toBeInTheDocument();
    expect(within(first).getByText('$82,242')).toBeInTheDocument();
    expect(within(first).getByRole('cell', { name: '3' })).toBeInTheDocument();
    expect(within(first).getByText(formatDate('2026-12-13T12:00:00.000Z'))).toBeInTheDocument();

    // Spending above revenue is named, not left to a minus sign.
    const shop = within(table).getByRole('row', { name: /Corner Shop/ });
    expect(within(shop).getByText('Needs attention')).toBeInTheDocument();
    expect(within(shop).getByRole('cell', { name: /-\$49,748\s*Shortfall/ })).toBeInTheDocument();
  });

  it('starts a new plan with an empty form', async () => {
    mockApi({ ...signedIn(), '/api/saved-plans': () => json({ plans: [summary(1)] }) });
    const user = userEvent.setup();
    renderApp();
    await user.type(screen.getByLabelText('Business name'), 'Corner Shop');

    await user.click(await screen.findByRole('link', { name: 'My plans' }));
    await user.click(await screen.findByRole('button', { name: 'New plan' }));

    expect(screen.getByLabelText('Business name')).toHaveValue('');
  });

  it('asks to sign in again when the session has ended', async () => {
    mockApi({
      ...signedIn(),
      '/api/saved-plans': () => apiError(401, 'UNAUTHENTICATED', 'Sign in to continue.'),
    });
    renderApp('/plans');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});

describe('a saved plan', () => {
  const v1 = versionSummary(1, EARLIER_PLAN);
  const v2 = versionSummary(2, PLAN, { note: 'Raised the growth target' });

  const twoVersions = (meta = ACCOUNTS): Record<string, Handler> => ({
    ...signedIn(meta),
    [SAVED]: () => json(savedPlan(v1, v2)),
    [`${SAVED}/versions/1`]: () => json(versionDetail(v1, EARLIER_PLAN)),
    [`${SAVED}/versions/2`]: () => json(versionDetail(v2)),
  });

  it('shows the latest version as it was saved, and what changed since the one before', async () => {
    mockApi(twoVersions());
    renderApp(`/plans/${PLAN_ID}`);

    expect(await screen.findByRole('heading', { level: 1, name: NAME })).toHaveFocus();
    expect(screen.getByText('Version 2 of 2')).toBeInTheDocument();
    expect(screen.getByText(/Raised the growth target”/)).toBeInTheDocument();
    // The stored plan itself, not a new computation.
    expect(
      within(screen.getByRole('region', { name: 'Financial health' })).getByText('73'),
    ).toBeInTheDocument();

    const changes = screen.getByRole('region', { name: 'What changed since version 1' });
    const figures = within(changes).getByRole('table', { name: /Headline figures/ });
    const cells = (table: HTMLElement, name: RegExp) =>
      within(within(table).getByRole('row', { name }))
        .getAllByRole('cell')
        .map((cell) => cell.textContent);
    expect(cells(figures, /Projected revenue/)).toEqual(['$1,000,000', '$1,161,120', '+$161,120']);
    expect(cells(figures, /Planned result/)).toEqual(['-$49,748', '$82,242', '+$131,990']);
    expect(cells(figures, /Growth investment/)).toEqual(['$54,827', '$54,827', 'No change']);
    expect(cells(figures, /Cash cover/)).toEqual(['2.1 months', '2.6 months', '+0.5 months']);
    expect(cells(figures, /Financial health score/)).toEqual(['68', '73', '+5 points']);

    const budgets = within(changes).getByRole('table', { name: /Budget by category/ });
    expect(cells(budgets, /Marketing & sales/)).toEqual(['$120,000', '$149,130', '+$29,130']);
    expect(cells(budgets, /Other expenses/)).toEqual(['$69,997', '$69,997', 'No change']);

    expect(versionRow(2)).toHaveTextContent('On screen');
    expect(versionRow(2)).toHaveTextContent('Raised the growth target');
    expect(within(versionRow(1)).getByRole('link', { name: 'Version 1' })).toHaveAttribute(
      'href',
      `/plans/${PLAN_ID}/versions/1`,
    );
  });

  it('opens an earlier version, and says it is not the latest', async () => {
    const api = mockApi(twoVersions());
    const user = userEvent.setup();
    renderApp(`/plans/${PLAN_ID}`);

    await user.click(await screen.findByRole('link', { name: 'Version 1' }));

    expect(await screen.findByText('Version 1 of 2')).toBeInTheDocument();
    expect(screen.getByText('Not the latest version')).toBeInTheDocument();
    expect(screen.getByText(/This is the first version of the plan/)).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Financial health' })).getByText('68'),
    ).toBeInTheDocument();
    expect(api.callsTo(`${SAVED}/versions/1`)).toHaveLength(2);

    await user.click(screen.getByRole('link', { name: 'Go to version 2' }));

    expect(await screen.findByText('Version 2 of 2')).toBeInTheDocument();
  });

  it('shows the advice that was saved, without asking the advisor again', async () => {
    const api = mockApi({
      ...twoVersions(ACCOUNTS_AI),
      [`${SAVED}/versions/2`]: () => json(versionDetail(v2, PLAN, INSIGHTS)),
    });
    renderApp(`/plans/${PLAN_ID}`);

    const advice = await screen.findByRole('region', { name: 'Advisor’s summary' });
    expect(advice).toHaveTextContent(INSIGHTS.insights.executiveSummary);
    expect(within(versionRow(2)).getByText('Included')).toBeInTheDocument();
    expect(api.callsTo('/api/plans/insights')).toHaveLength(0);
  });

  it('asks the advisor about a version saved without advice only on request, and keeps the answer', async () => {
    const api = mockApi({
      ...twoVersions(ACCOUNTS_AI),
      '/api/plans/insights': () => json(INSIGHTS),
      [`PUT ${SAVED}/versions/2/insights`]: () =>
        json(versionSummary(2, PLAN, { hasInsights: true })),
    });
    const user = userEvent.setup();
    renderApp(`/plans/${PLAN_ID}`);

    const ask = await screen.findByRole('button', { name: 'Ask the AI advisor' });
    expect(api.callsTo('/api/plans/insights')).toHaveLength(0);
    expect(within(versionRow(2)).getByText('Not included')).toBeInTheDocument();

    await user.click(ask);

    expect(await screen.findByRole('region', { name: 'Advisor’s summary' })).toBeInTheDocument();
    expect(api.bodyOf('/api/plans/insights')).toEqual(SAMPLE_INPUT);
    expect(await within(versionRow(2)).findByText('Included')).toBeInTheDocument();
    expect(api.bodyOf(`PUT ${SAVED}/versions/2/insights`)).toEqual(INSIGHTS);
  });

  it('puts a saved version back into the form, to save as the next version', async () => {
    const api = mockApi({ ...twoVersions(), '/api/plans': () => json(PLAN) });
    const user = userEvent.setup();
    renderApp(`/plans/${PLAN_ID}`);

    await user.click(await screen.findByRole('button', { name: 'Edit as new version' }));

    expect(screen.getByLabelText('Business name')).toHaveValue(NAME);
    expect(screen.getByText(/You are editing/)).toHaveTextContent('adds version 3 to it');

    await submitForm(user);

    // Nothing was changed, so it is the version it came from, not a new one.
    expect(await savedAs(2)).toHaveTextContent(`Saved as version 2 of “${NAME}”.`);
    expect(api.bodyOf('/api/plans')).toEqual(SAMPLE_INPUT);
  });

  it('downloads the report of the saved version', async () => {
    // jsdom implements neither blob URLs nor downloads.
    URL.createObjectURL = vi.fn<typeof URL.createObjectURL>(() => 'blob:report');
    URL.revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    mockApi({
      ...twoVersions(),
      [`${SAVED}/versions/2/reports/pdf`]: () =>
        new Response('%PDF-1.7', {
          headers: {
            'Content-Disposition': 'attachment; filename="budget-plan-harbor-2026-12-12.pdf"',
          },
        }),
    });
    const user = userEvent.setup();
    renderApp(`/plans/${PLAN_ID}`);

    await user.click(await screen.findByRole('button', { name: 'Download report as PDF' }));

    await waitFor(() => expect(saved).toEqual(['budget-plan-harbor-2026-12-12.pdf']));
  });

  it('deletes the plan only after asking', async () => {
    const api = mockApi({
      ...twoVersions(),
      [`DELETE ${SAVED}`]: noContent,
      '/api/saved-plans': () => json({ plans: [] }),
    });
    const user = userEvent.setup();
    renderApp(`/plans/${PLAN_ID}`);

    await user.click(await screen.findByRole('button', { name: 'Delete this plan' }));

    const confirm = screen.getByRole('group', { name: 'Delete this plan' });
    expect(confirm).toHaveTextContent(
      `Delete ${NAME} and all 2 of its saved versions? This cannot be undone.`,
    );
    expect(within(confirm).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(api.callsTo(`DELETE ${SAVED}`)).toHaveLength(0);

    await user.click(within(confirm).getByRole('button', { name: 'Delete plan' }));

    expect(await screen.findByRole('heading', { name: 'My plans' })).toBeInTheDocument();
    expect(api.callsTo(`DELETE ${SAVED}`)).toHaveLength(1);
  });

  it('says so when the plan does not exist or belongs to someone else', async () => {
    mockApi({
      ...signedIn(),
      [SAVED]: () => apiError(404, 'PLAN_NOT_FOUND', 'This saved plan does not exist.'),
    });
    renderApp(`/plans/${PLAN_ID}`);

    expect(
      await screen.findByRole('heading', { name: 'Saved plan not found' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to my plans' })).toHaveAttribute('href', '/plans');
  });

  it('does not ask the server for a version number that cannot exist', async () => {
    const api = mockApi(signedIn());
    renderApp(`/plans/${PLAN_ID}/versions/latest`);

    expect(
      await screen.findByRole('heading', { name: 'Saved plan not found' }),
    ).toBeInTheDocument();
    expect(api.callsTo(SAVED)).toHaveLength(0);
  });
});
