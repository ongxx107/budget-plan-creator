import {
  LoginSchema,
  MIN_PASSWORD_LENGTH,
  RegisterSchema,
  type ValidationIssue,
} from '@budget-plan/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { ApiError } from '../api.ts';
import { Icon } from '../components/Icon.tsx';
import { TextField } from '../form/fields.tsx';
import { usePlanner } from '../planner/planner.ts';
import { useSession } from '../session/session.ts';
import { PageLoading, PageMessage } from './PageMessage.tsx';

type Mode = 'sign-in' | 'create';
type Field = 'email' | 'password';
type FieldErrors = Partial<Record<Field, string>>;

const COPY: Record<Mode, { title: string; submit: string; busy: string }> = {
  'sign-in': { title: 'Sign in', submit: 'Sign in', busy: 'Signing in…' },
  create: { title: 'Create an account', submit: 'Create account', busy: 'Creating account…' },
};

/** Where to go once signed in: the page that asked for it, if it was one of ours. */
function returnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && /^\/(?!\/)/.test(from) ? from : '/plans';
}

function byField(issues: ValidationIssue[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const { path, message } of issues) {
    if (path === 'email' || path === 'password') errors[path] ??= message;
  }
  return errors;
}

export function SignInPage() {
  const { meta, ready, user, signIn, register } = useSession();
  const planOnScreen = usePlanner().session !== null;
  const location = useLocation();
  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // The field focus should land on after the next render.
  const pendingFocus = useRef<Field | null>(null);

  useEffect(() => {
    const field = pendingFocus.current;
    pendingFocus.current = null;
    if (field) formRef.current?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
  });

  if (!ready) return <PageLoading what="your account" />;
  if (!meta?.accountsEnabled) {
    return (
      <PageMessage
        title="Accounts are not set up"
        action={
          <Link className="button" to="/">
            Go to the planner
          </Link>
        }
      >
        This server runs without a database, so plans cannot be saved here.
      </PageMessage>
    );
  }
  // Also the way out of this page after signing in below.
  if (user) return <Navigate to={returnPath(location.state)} replace />;

  function showErrors(next: FieldErrors): void {
    setErrors(next);
    setFailure(null);
    pendingFocus.current = next.email ? 'email' : next.password ? 'password' : null;
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const schema = mode === 'create' ? RegisterSchema : LoginSchema;
    const parsed = schema.safeParse({ email, password });
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return showErrors(byField(issues));
    }

    setErrors({});
    setFailure(null);
    setBusy(true);
    try {
      await (mode === 'create' ? register(parsed.data) : signIn(parsed.data));
    } catch (error) {
      if (!(error instanceof ApiError)) setFailure('Something went wrong. Try again.');
      else if (error.code === 'EMAIL_TAKEN') showErrors({ email: error.message });
      else if (error.issues.length > 0) showErrors(byField(error.issues));
      else setFailure(error.message);
    } finally {
      setBusy(false);
    }
  }

  function switchMode(): void {
    setMode(mode === 'create' ? 'sign-in' : 'create');
    setErrors({});
    setFailure(null);
  }

  const copy = COPY[mode];
  return (
    <div className="auth-page">
      <header>
        <h1>{copy.title}</h1>
        <p className="auth-intro">
          {planOnScreen
            ? 'Your plan stays open while you do. You can save it as soon as you are back.'
            : 'An account keeps your budget plans and every version you save of them.'}
        </p>
      </header>

      <form
        ref={formRef}
        className="card auth-card"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        {failure && (
          <p className="callout callout-error" role="alert">
            <Icon name="critical" />
            {failure}
          </p>
        )}
        <TextField
          label="Email"
          name="email"
          type="email"
          value={email}
          onChange={setEmail}
          error={errors.email}
          autoComplete="email"
          maxLength={254}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          value={password}
          onChange={setPassword}
          error={errors.password}
          hint={
            mode === 'create'
              ? `At least ${MIN_PASSWORD_LENGTH} characters. There is no password reset yet, so keep it somewhere safe.`
              : undefined
          }
          autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
        />
        <button type="submit" className="button button-primary" aria-disabled={busy}>
          {busy ? copy.busy : copy.submit}
        </button>
      </form>

      <p className="auth-switch">
        {mode === 'create' ? 'Already have an account?' : 'No account yet?'}{' '}
        <button type="button" className="button button-quiet" onClick={switchMode}>
          {mode === 'create' ? 'Sign in' : 'Create an account'}
        </button>
      </p>
    </div>
  );
}
