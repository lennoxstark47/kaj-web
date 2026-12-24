import clsx from 'clsx';
import type { ReactNode } from 'react';
import type { IssueType, Priority, Status } from '../api/queries';

export const issueTypes: Record<IssueType, string> = {
  epic: 'Epic',
  story: 'Story',
  task: 'Task',
  bug: 'Bug',
  subtask: 'Subtask',
};
export const priorities: Record<Priority, string> = {
  urgent: 'Urgent',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

// Drawn in the Figma file, on the Components page. The colours are tokens, so they change with the mode.
const typeShapes: Record<IssueType, { tone: string; path: string; filled?: boolean }> = {
  task: { tone: 'text-blue-600', path: 'M4.5 8.3L6.8 10.6L11.5 5.6' },
  bug: {
    tone: 'text-red-600',
    path: 'M8 10.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5Z',
    filled: true,
  },
  story: { tone: 'text-green-600', path: 'M5.5 4.5H10.5V11.5L8 9.7L5.5 11.5V4.5Z', filled: true },
  epic: {
    tone: 'text-plum-600',
    path: 'M8.8 3.5L5 8.8H7.8L7.2 12.5L11 7.2H8.2L8.8 3.5Z',
    filled: true,
  },
  subtask: { tone: 'text-text-subtle', path: 'M5 4.5V9H11' },
};
const priorityShapes: Record<Priority, { tone: string; path: string }> = {
  urgent: { tone: 'text-red-600', path: 'M4 8L8 4L12 8M4 12.5L8 8.5L12 12.5' },
  high: { tone: 'text-orange-600', path: 'M4 10L8 6L12 10' },
  medium: { tone: 'text-text-subtlest', path: 'M4 6H12M4 10H12' },
  low: { tone: 'text-blue-600', path: 'M4 6L8 10L12 6' },
};

/** Leave named out when the name is written beside it. */
const naming = (named: boolean, label: string) =>
  named ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };

export function TypeIcon({ type, named = false }: { type: IssueType; named?: boolean }) {
  const { tone, path, filled } = typeShapes[type];
  return (
    <svg
      viewBox="0 0 16 16"
      className={clsx('size-4 shrink-0', tone)}
      {...naming(named, issueTypes[type])}
    >
      <rect width="16" height="16" rx="4" fill="currentColor" />
      <path
        d={path}
        className={clsx('stroke-bg-surface', filled ? 'fill-bg-surface' : 'fill-none')}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PriorityIcon({ priority, named = false }: { priority: Priority; named?: boolean }) {
  const { tone, path } = priorityShapes[priority];
  return (
    <svg
      viewBox="0 0 16 16"
      className={clsx('size-4 shrink-0', tone)}
      {...naming(named, `${priorities[priority]} priority`)}
    >
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const tones = {
  neutral: {
    label: 'bg-bg-neutral text-text-subtle',
    button: 'bg-bg-neutral text-text-default',
    bar: 'bg-bg-neutral',
  },
  blue: {
    label: 'bg-blue-100 text-blue-600',
    button: 'bg-blue-600 text-bg-surface',
    bar: 'bg-blue-600',
  },
  teal: {
    label: 'bg-teal-100 text-teal-600',
    button: 'bg-teal-600 text-bg-surface',
    bar: 'bg-teal-600',
  },
  green: {
    label: 'bg-green-100 text-green-600',
    button: 'bg-green-600 text-bg-surface',
    bar: 'bg-green-600',
  },
};

/** The first status for work under way is blue and any after it teal, whatever they are called. */
export function statusTone(status: Status, all: Status[]) {
  if (status.category === 'todo') return tones.neutral;
  if (status.category === 'done') return tones.green;
  const active = all.filter((item) => item.category === 'active');
  return active.findIndex((item) => item.id === status.id) > 0 ? tones.teal : tones.blue;
}

const labelStyle = 'inline-flex h-5 min-w-0 shrink-0 items-center rounded-4 px-1.5';

/** An epic, or the issue a subtask belongs to. */
export function ParentLabel({
  parent,
}: {
  parent: { key: string; title: string; type: IssueType } | null;
}) {
  if (!parent) return null;
  return <EpicLabel>{parent.type === 'epic' ? parent.title : parent.key}</EpicLabel>;
}
export function StatusLabel({ status, all }: { status: Status; all: Status[] }) {
  return (
    <span className={clsx(labelStyle, 'text-label', statusTone(status, all).label)}>
      {status.name}
    </span>
  );
}
export function EpicLabel({ children }: { children: string }) {
  return (
    <span
      title={children}
      className="inline-flex h-5 max-w-full items-center rounded-4 bg-plum-100 px-1.5 text-label text-plum-600"
    >
      <span className="truncate">{children}</span>
    </span>
  );
}
export function TextLabel({ children }: { children: string }) {
  return (
    <span className={clsx(labelStyle, 'bg-bg-neutral text-body-sm text-text-subtle')}>
      {children}
    </span>
  );
}
const countTones = {
  neutral: 'bg-bg-neutral text-text-subtle',
  blue: 'bg-blue-100 text-blue-600',
  green: 'bg-green-100 text-green-600',
};
export function Count({
  children,
  label,
  tone = 'neutral',
}: {
  children: ReactNode;
  label?: string;
  tone?: keyof typeof countTones;
}) {
  return (
    <span
      className={clsx(
        'inline-flex h-4.5 min-w-5.5 shrink-0 items-center justify-center rounded-full px-1.5 text-label tabular-nums',
        countTones[tone],
      )}
    >
      {children}
      {label && <span className="sr-only"> {label}</span>}
    </span>
  );
}
