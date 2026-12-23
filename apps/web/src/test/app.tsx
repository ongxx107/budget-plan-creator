import type { ApiErrorBody, MetaResponse } from '@budget-plan/shared';
import { render, screen } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import App from '../App.tsx';

export type Handler = (init?: RequestInit) => Response | Promise<Response>;

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export const noContent = () => new Response(null, { status: 204 });

export const apiError = (statusCode: number, code: string, message: string) =>
  json({ statusCode, code, message } satisfies ApiErrorBody, statusCode);

export const AI_ON: MetaResponse = {
  aiEnabled: true,
  aiModel: 'claude-opus-5-5',
  accountsEnabled: false,
};
export const AI_OFF: MetaResponse = { aiEnabled: false, aiModel: null, accountsEnabled: false };

/**
 * Replaces `fetch` with the given routes: `'/api/meta'` answers any method, `'POST /api/plans'`
 * only that one. A request to anything else fails, which the app shows as an unreachable server.
 */
export function mockApi(routes: Record<string, Handler>) {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    async (url, init) => {
      const handler = routes[`${init?.method ?? 'GET'} ${url}`] ?? routes[url];
      if (!handler) throw new Error(`Unexpected request: ${init?.method ?? 'GET'} ${url}`);
      return handler(init);
    },
  );
  vi.stubGlobal('fetch', fetchMock);

  const callsTo = (route: string) =>
    fetchMock.mock.calls.filter(
      ([url, init]) => route === url || route === `${init?.method ?? 'GET'} ${url}`,
    );
  return {
    callsTo,
    bodyOf: (route: string) =>
      JSON.parse(String(callsTo(route).at(-1)?.[1]?.body)) as Record<string, unknown>,
  };
}

/** The app at an address, as the browser would show it there. */
export function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

type User = ReturnType<typeof userEvent.setup>;

/** Walks the four steps of a filled form to the finished plan. */
export async function submitForm(user: User) {
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Create budget plan' }));
}

/** Loads the sample business and creates its plan. */
export async function createSamplePlan(user: User) {
  await user.click(screen.getByRole('button', { name: 'Load sample business' }));
  await submitForm(user);
}
