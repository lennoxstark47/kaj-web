import clsx from 'clsx';
import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';

/* How to connect something, and what it may then do. For Claude and GitHub. */

export function Steps({ children }: { children: ReactNode }) {
  return (
    <ol aria-label="How to connect" className="min-w-0 flex-1 rounded-8 border border-line">
      {children}
    </ol>
  );
}

export function Step({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-4 border-b border-line p-5 last:border-b-0">
      <span
        aria-hidden
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-body-md-strong text-brand-700"
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3 pt-1">
        <h2 className="text-body-md-strong">{title}</h2>
        {children}
      </div>
    </li>
  );
}

export function Abilities({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby="abilities"
      className="flex flex-col gap-4 rounded-8 bg-bg-sunken p-5 lg:w-85 lg:shrink-0"
    >
      <h2 id="abilities" className="text-title-sm">
        {title}
      </h2>
      <ul className="flex flex-col gap-4">{children}</ul>
      <p className="text-body-sm text-text-subtle">{note}</p>
    </section>
  );
}

export function Ability({
  never = false,
  title,
  children,
}: {
  never?: boolean;
  title: string;
  children: string;
}) {
  const Icon = never ? X : Check;
  return (
    <li className="flex gap-3">
      <Icon
        size={16}
        aria-hidden
        className={clsx('mt-0.5 shrink-0', never ? 'text-red-600' : 'text-green-600')}
      />
      <div className="flex flex-col gap-1">
        <span className="text-body-md-strong">{title}</span>
        <span className="text-text-subtle">{children}</span>
      </div>
    </li>
  );
}
