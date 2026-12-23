import type { AccountUser, MetaResponse } from '@budget-plan/shared';
import { useEffect, useState, type ReactNode } from 'react';
import * as api from '../api.ts';
import { SessionContext, type SessionValue } from './session.ts';

async function load(): Promise<{ meta: MetaResponse | null; user: AccountUser | null }> {
  const meta = await api.getMeta().catch(() => null);
  // Without accounts on the server there is no session to ask about.
  const user = meta?.accountsEnabled ? await api.getSession().catch(() => null) : null;
  return { meta, user };
}

/** What the server offers and who is signed in, for the whole app. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    meta: MetaResponse | null;
    user: AccountUser | null;
    ready: boolean;
  }>({ meta: null, user: null, ready: false });

  useEffect(() => {
    let cancelled = false;
    void load().then((loaded) => {
      if (!cancelled) setState({ ...loaded, ready: true });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const value: SessionValue = {
    ...state,
    refresh: async () => {
      const loaded = await load();
      setState({ ...loaded, ready: true });
      return loaded.meta;
    },
    signIn: async (credentials) => {
      const user = await api.signIn(credentials);
      setState((current) => ({ ...current, user }));
    },
    register: async (credentials) => {
      const user = await api.register(credentials);
      setState((current) => ({ ...current, user }));
    },
    signOut: async () => {
      // Signed out in this browser whatever the server says: the user asked to leave.
      await api.signOut().catch(() => undefined);
      setState((current) => ({ ...current, user: null }));
    },
    expire: () => setState((current) => ({ ...current, user: null })),
  };

  return <SessionContext value={value}>{children}</SessionContext>;
}
