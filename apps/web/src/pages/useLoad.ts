import { useEffect, useRef, useState } from 'react';
import { ApiError, isAbort } from '../api.ts';
import { useSession } from '../session/session.ts';

export type Loaded<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; code: string; message: string };

/**
 * Loads once, when the component appears; give the component a `key` to load something else.
 * A session that has ended is reported to the app, which then asks the user to sign in.
 */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>): Loaded<T> {
  const { expire } = useSession();
  const [state, setState] = useState<Loaded<T>>({ status: 'loading' });
  // The first render's functions are the ones this load belongs to.
  const first = useRef({ load, expire });

  useEffect(() => {
    const controller = new AbortController();
    first.current.load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ status: 'ready', data });
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbort(error)) return;
        if (error instanceof ApiError && error.status === 401) return first.current.expire();
        setState(
          error instanceof ApiError
            ? { status: 'error', code: error.code, message: error.message }
            : { status: 'error', code: 'UNKNOWN', message: 'Something went wrong. Try again.' },
        );
      },
    );
    return () => controller.abort();
  }, []);

  return state;
}
