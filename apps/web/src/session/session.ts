import type { AccountUser, Credentials, MetaResponse } from '@budget-plan/shared';
import { createContext, use } from 'react';

export interface SessionValue {
  /** What the server can do. Null until it has answered, and when it cannot be reached. */
  meta: MetaResponse | null;
  /** False until the first answer about who is signed in has arrived. */
  ready: boolean;
  user: AccountUser | null;
  /** Asks the server again; used when the first try failed while it was still starting. */
  refresh: () => Promise<MetaResponse | null>;
  signIn: (credentials: Credentials) => Promise<void>;
  register: (credentials: Credentials) => Promise<void>;
  signOut: () => Promise<void>;
  /** The server answered that the session is over. */
  expire: () => void;
}

export const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession needs a SessionProvider above it');
  return value;
}
