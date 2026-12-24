import clsx from 'clsx';
import { User } from 'lucide-react';

const tones = ['bg-teal-600', 'bg-blue-600', 'bg-plum-600', 'bg-orange-600'] as const;
const projectTones = ['bg-brand-600', 'bg-teal-600', 'bg-orange-600', 'bg-plum-600'] as const;

/** The same person or project always gets the same colour. */
function toneFor<T>(id: string, choices: readonly T[]): T {
  let sum = 0;
  for (const char of id) sum = (sum * 31 + char.codePointAt(0)!) >>> 0;
  return choices[sum % choices.length]!;
}

/** Whole letters as people see them, so Bangla vowel signs stay with their letter. */
const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export const firstLetter = (text: string) =>
  [...letters.segment(text.trim())][0]?.segment.toLocaleUpperCase() ?? '';

export function initials(name: string) {
  const words = name.trim().split(/\s+/);
  return firstLetter(words[0] ?? '') + (words.length > 1 ? firstLetter(words.at(-1)!) : '');
}

const avatarSizes = { 20: 'size-5', 24: 'size-6', 28: 'size-7', 32: 'size-8' };

/** People are round. The name must be next to it, or in the button around it. */
export function Avatar({
  id,
  name,
  size = 24,
}: {
  id: string;
  name: string;
  size?: keyof typeof avatarSizes;
}) {
  return (
    <span
      aria-hidden
      className={clsx(
        'inline-flex shrink-0 items-center justify-center rounded-full text-label text-bg-surface',
        avatarSizes[size],
        toneFor(id, tones),
      )}
    >
      {initials(name)}
    </span>
  );
}

/** The place of a person when an issue has none. */
export function Unassigned() {
  return (
    <span
      aria-hidden
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-bg-neutral text-text-subtle"
    >
      <User size={14} />
    </span>
  );
}

/** Claude is square and turmeric. Nothing else is. */
export function ClaudeMark({
  size = 24,
  named = true,
}: {
  size?: 16 | 20 | 24 | 32;
  /** False when Claude is named beside it. */
  named?: boolean;
}) {
  return (
    <span
      {...(named ? { role: 'img', 'aria-label': 'Claude' } : { 'aria-hidden': true })}
      className={clsx(
        'inline-flex shrink-0 items-center justify-center bg-claude-500 text-label text-text-on-claude',
        size === 16 ? 'size-4 rounded-4' : clsx('rounded-6', avatarSizes[size]),
      )}
    >
      C
    </span>
  );
}

const iconSizes = {
  16: 'size-4 rounded-4 text-label',
  20: 'size-5 rounded-6 text-label',
  32: 'size-8 rounded-6 text-body-md-strong',
  40: 'size-10 rounded-6 text-title-sm',
};

/** A project or workspace, marked by its first letter. */
export function Mark({
  id,
  name,
  size = 32,
  kind = 'project',
}: {
  id: string;
  name: string;
  size?: keyof typeof iconSizes;
  kind?: 'project' | 'workspace';
}) {
  return (
    <span
      aria-hidden
      className={clsx(
        'inline-flex shrink-0 items-center justify-center text-bg-surface',
        iconSizes[size],
        kind === 'project' ? toneFor(id, projectTones) : toneFor(id, tones),
      )}
    >
      {firstLetter(name)}
    </span>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden
        className="flex size-7 items-center justify-center rounded-8 bg-brand-600 font-logo text-[18px] leading-[22px] font-bold text-bg-surface"
      >
        ক
      </span>
      <span className="text-title-sm">Kaj</span>
    </span>
  );
}
