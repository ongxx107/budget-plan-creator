import type { ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { Icon } from './components/Icon.tsx';
import { PageLoading, PageMessage } from './pages/PageMessage.tsx';
import { PlannerPage } from './pages/PlannerPage.tsx';
import { PlansPage } from './pages/PlansPage.tsx';
import { SavedPlanPage } from './pages/SavedPlanPage.tsx';
import { SignInPage } from './pages/SignInPage.tsx';
import { usePlanner } from './planner/planner.ts';
import { PlannerProvider } from './planner/PlannerProvider.tsx';
import { useSession } from './session/session.ts';
import { SessionProvider } from './session/SessionProvider.tsx';

/** The whole app. It needs a router above it: the browser's, or an in-memory one in tests. */
export default function App() {
  return (
    <SessionProvider>
      <PlannerProvider>
        <div className="app">
          <Header />
          <main className="app-main">
            <Routes>
              <Route path="/" element={<PlannerPage />} />
              <Route path="/sign-in" element={<SignInPage />} />
              <Route path="/plans" element={<SignedIn page={<PlansPage />} />} />
              <Route path="/plans/:planId" element={<SignedIn page={<SavedPlanPage />} />} />
              <Route
                path="/plans/:planId/versions/:number"
                element={<SignedIn page={<SavedPlanPage />} />}
              />
              <Route
                path="*"
                element={
                  <PageMessage title="Page not found" action={<PlannerLink />}>
                    There is nothing at this address.
                  </PageMessage>
                }
              />
            </Routes>
          </main>
          <footer className="app-footer">
            Budget Plan Creator computes every figure from your inputs. It supports planning and is
            not regulated financial, tax or legal advice.
          </footer>
        </div>
      </PlannerProvider>
    </SessionProvider>
  );
}

function PlannerLink() {
  return (
    <Link className="button" to="/">
      Go to the planner
    </Link>
  );
}

function Header() {
  const { meta, ready, user, signOut } = useSession();
  const planner = usePlanner();
  const location = useLocation();
  const navigate = useNavigate();

  function handleSignOut(): void {
    // Leave the pages that need an account first, so they do not ask to sign in again.
    void navigate('/');
    // The figures on screen belong to the account that is leaving this browser.
    planner.startNew();
    void signOut();
  }

  return (
    <header className="app-header">
      <div className="app-header-inner">
        <Link className="brand" to="/">
          <svg className="brand-mark" viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
            <rect width="32" height="32" rx="7" />
            <rect x="7" y="17" width="4.5" height="8" rx="1.2" />
            <rect x="13.75" y="12" width="4.5" height="13" rx="1.2" />
            <rect x="20.5" y="7" width="4.5" height="18" rx="1.2" />
          </svg>
          Budget Plan Creator
        </Link>

        <div className="app-header-side">
          {meta &&
            (meta.aiEnabled ? (
              <span className="tag tag-ai">
                <Icon name="ai" />
                AI advisor on
              </span>
            ) : (
              <span className="tag">Rule-based mode</span>
            ))}
          {meta?.accountsEnabled &&
            ready &&
            (user ? (
              <nav className="account" aria-label="Account">
                <Link to="/plans">My plans</Link>
                <span className="account-email" title={user.email}>
                  {user.email}
                </span>
                <button type="button" className="button button-quiet" onClick={handleSignOut}>
                  Sign out
                </button>
              </nav>
            ) : (
              location.pathname !== '/sign-in' && (
                // With a plan on screen, signing in comes back to it.
                <Link
                  className="button"
                  to="/sign-in"
                  state={planner.session ? { from: '/' } : undefined}
                >
                  Sign in
                </Link>
              )
            ))}
        </div>
      </div>
    </header>
  );
}

/** A page that belongs to an account. Anyone else is sent to sign in, and back afterwards. */
function SignedIn({ page }: { page: ReactNode }) {
  const { meta, ready, user } = useSession();
  const location = useLocation();

  if (!ready) return <PageLoading what="your account" />;
  if (!meta) {
    return (
      <PageMessage title="The server cannot be reached">
        Check your connection and reload the page.
      </PageMessage>
    );
  }
  if (!meta.accountsEnabled) {
    return (
      <PageMessage title="Saved plans are not set up" action={<PlannerLink />}>
        This server runs without a database, so it has no accounts or saved plans.
      </PageMessage>
    );
  }
  if (!user) return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
  return page;
}
