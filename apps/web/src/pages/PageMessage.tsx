import type { ReactNode } from 'react';

/** A page that has one thing to say: nothing found, nothing set up, still loading. */
export function PageMessage({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="page-message">
      <h1>{title}</h1>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function PageLoading({ what }: { what: string }) {
  return (
    <p className="page-loading" role="status">
      Loading {what}…
    </p>
  );
}
