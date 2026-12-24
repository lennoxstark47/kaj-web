import type { FormEvent, ReactNode } from 'react';
import { Button } from '../components/button';
import { Logo } from '../components/identity';
import { ErrorNote } from '../components/notes';

/** The plain centred page used before signing in. */
export function SignedOutPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <main className="flex min-h-full flex-col items-center gap-6 bg-bg-sunken px-4 py-16">
      <Logo />
      <div className="flex w-full max-w-100 flex-col gap-5 rounded-12 bg-bg-raised p-8 shadow-raised">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-lg">{title}</h1>
          {intro && <p className="text-text-subtle">{intro}</p>}
        </div>
        {children}
      </div>
    </main>
  );
}

type FormProps = {
  onSubmit: () => void;
  busy: boolean;
  label: string;
  error?: string | undefined;
  children: ReactNode;
};

export function SignedOutForm({ onSubmit, busy, label, error, children }: FormProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) onSubmit();
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {children}
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button type="submit" busy={busy} className="h-9">
        {label}
      </Button>
    </form>
  );
}
