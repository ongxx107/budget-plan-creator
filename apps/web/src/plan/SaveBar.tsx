import { MAX_VERSION_NOTE_LENGTH } from '@budget-plan/shared';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { Status } from '../components/badges.tsx';
import { Icon } from '../components/Icon.tsx';
import { usePlanner } from '../planner/planner.ts';
import { useSession } from '../session/session.ts';

/** Says whether the plan on screen is saved to the account, and saves it. */
export function SaveBar() {
  const { user } = useSession();
  const { saved, target, saveState, save } = usePlanner();
  const noteId = useId();
  const [note, setNote] = useState('');

  const saving = saveState.status === 'saving';
  const error = saveState.status === 'error' ? <SaveError message={saveState.message} /> : null;

  if (saved) {
    return (
      <div className="plan-bar">
        <p className="plan-bar-text" role="status">
          <Status tone="good">Saved</Status> as version {saved.number} of “{saved.name}”.
        </p>
        <Link className="button" to={`/plans/${saved.planId}`}>
          View history
        </Link>
        {error}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="plan-bar">
        <p className="plan-bar-text">
          Sign in to save this plan and see how it changes from one version to the next.
        </p>
        <Link className="button" to="/sign-in" state={{ from: '/' }}>
          Sign in to save
        </Link>
        {error}
      </div>
    );
  }

  if (target) {
    const next = target.versionCount + 1;
    return (
      <form
        className="plan-bar"
        onSubmit={(event) => {
          event.preventDefault();
          void save(note);
        }}
      >
        <p className="plan-bar-text">
          Not saved yet. This will be version {next} of “{target.name}”.
        </p>
        <div className="plan-bar-note">
          <label className="visually-hidden" htmlFor={noteId}>
            What changed in this version (optional)
          </label>
          <div className="input-box">
            <input
              id={noteId}
              type="text"
              value={note}
              maxLength={MAX_VERSION_NOTE_LENGTH}
              placeholder="What changed? (optional)"
              autoComplete="off"
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        </div>
        <button type="submit" className="button button-primary" aria-disabled={saving}>
          {saving ? 'Saving…' : `Save as version ${next}`}
        </button>
        {error}
      </form>
    );
  }

  return (
    <div className="plan-bar">
      <p className="plan-bar-text">
        Not saved yet. Save this plan to come back to it and see how it changes over time.
      </p>
      <button
        type="button"
        className="button button-primary"
        aria-disabled={saving}
        onClick={() => void save()}
      >
        {saving ? 'Saving…' : 'Save plan'}
      </button>
      {error}
    </div>
  );
}

function SaveError({ message }: { message: string }) {
  return (
    <p className="plan-bar-error" role="alert">
      <Icon name="alert" />
      {message}
    </p>
  );
}
