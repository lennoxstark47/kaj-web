import type { ReactNode } from 'react';
import { Button } from './button';

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-6 bg-red-100 px-3 py-2 text-body-md text-red-600">
      {children}
    </p>
  );
}

/** Shown in place of a page or list: nothing yet, not found, or something went wrong. */
export function PageNote({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-110 flex-col items-center gap-2 px-8 py-20 text-center">
      <h1 className="text-title-md">{title}</h1>
      {children && <p className="text-text-subtle">{children}</p>}
      {action && <div className="pt-3">{action}</div>}
    </div>
  );
}

export function LoadProblem({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <PageNote
      title="This didn't load"
      action={
        <Button kind="secondary" onClick={retry}>
          Try again
        </Button>
      }
    >
      {error.message}
    </PageNote>
  );
}
