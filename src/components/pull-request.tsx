import clsx from 'clsx';
import { Check, Clock, GitMerge, GitPullRequest, User, X, type LucideIcon } from 'lucide-react';
import type { Card, PullRequest } from '../api/queries';
import { timeShort } from '../time';

type State = PullRequest['state'];

export const pullRequestStates: Record<
  State,
  { name: string; label: string; icon: string; text: string }
> = {
  draft: {
    name: 'Draft',
    label: 'bg-bg-neutral text-text-subtle',
    icon: 'bg-bg-neutral text-text-subtle',
    text: 'text-text-subtle',
  },
  open: {
    name: 'Open',
    label: 'bg-blue-100 text-blue-600',
    icon: 'bg-blue-600 text-bg-surface',
    text: 'text-blue-600',
  },
  merged: {
    name: 'Merged',
    label: 'bg-green-100 text-green-600',
    icon: 'bg-green-600 text-bg-surface',
    text: 'text-green-600',
  },
  closed: {
    name: 'Closed',
    label: 'bg-red-100 text-red-600',
    icon: 'bg-red-600 text-bg-surface',
    text: 'text-red-600',
  },
};

/** The state in a solid square, like the icons of issue types. The state is always beside it in words. */
export function PullRequestIcon({ state }: { state: State }) {
  const Icon = state === 'merged' ? GitMerge : GitPullRequest;
  return (
    <span
      aria-hidden
      className={clsx(
        'inline-flex size-5 shrink-0 items-center justify-center rounded-4',
        pullRequestStates[state].icon,
      )}
    >
      <Icon size={12} />
    </span>
  );
}

export function PullRequestLabel({ state }: { state: State }) {
  const { name, label } = pullRequestStates[state];
  return (
    <span className={clsx('inline-flex h-5 items-center rounded-4 px-1.5 text-label', label)}>
      {name}
    </span>
  );
}

type Result = { text: string; icon: LucideIcon; tone: string };
const checks: Record<PullRequest['checks'], Result | null> = {
  none: null,
  running: { text: 'Checks running', icon: Clock, tone: 'text-blue-600' },
  passed: { text: 'Checks passed', icon: Check, tone: 'text-green-600' },
  failed: { text: 'Checks failed', icon: X, tone: 'text-red-600' },
};
const reviews: Record<PullRequest['review'], Result | null> = {
  none: null,
  waiting: { text: 'Review needed', icon: User, tone: 'text-teal-600' },
  approved: { text: 'Approved', icon: Check, tone: 'text-green-600' },
  changes: { text: 'Changes requested', icon: X, tone: 'text-red-600' },
};

/** Its checks and review, each in words and in the colour of the result. */
export function PullRequestResults({ pull }: { pull: PullRequest }) {
  const over = pull.state === 'merged' || pull.state === 'closed';
  // Nobody has to review it any more.
  const review = over && pull.review === 'waiting' ? null : reviews[pull.review];
  return [checks[pull.checks], review].map(
    (result) =>
      result && (
        <span
          key={result.text}
          className={clsx('flex items-center gap-1 text-body-sm', result.tone)}
        >
          <result.icon size={14} aria-hidden />
          {result.text}
        </span>
      ),
  );
}

/** What a card says: the state of one, or how many of several are merged. */
export const describeMark = ({ state, merged, total }: NonNullable<Card['pullRequests']>) =>
  state ? pullRequestStates[state].name : `${merged}/${total} merged`;

/** GitHub in history. Square, because only people are round, and grey, because turmeric is Claude's. */
export function GithubMark() {
  return (
    <span
      aria-hidden
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-6 bg-bg-neutral text-text-subtle"
    >
      <GitPullRequest size={16} />
    </span>
  );
}

/** What GitHub or a person did, in history. */
export const pullRequestVerbs: Record<string, string> = {
  'development.linked': 'linked',
  'development.unlinked': 'unlinked',
  'development.merged': 'merged',
  'development.closed': 'closed',
  'development.reopened': 'reopened',
};
/** The pull request a line of history is about, as it was then. */
export const pullRequestIn = (value: unknown) =>
  (value as { pullRequest: { repository: string; number: number; title: string } }).pullRequest;

/** "web-shop" from "shebok-health/web-shop". */
export const shortRepository = (name: string) => name.split('/').at(-1)!;

/** "12 min ago", "2 h ago", "yesterday", "21 Dec", in the middle of a sentence. */
export const shortAgoInText = (iso: string) =>
  timeShort(iso).replace(/^(Just now|Yesterday)$/, (word) => word.toLowerCase());

const longestBranch = 60;

/**
 * A name for a branch, with the issue's key in it: "med-42-split-one-order". A number joins the word
 * before it, or "after MED 7" would become a second key and link the pull request to MED-7 too.
 */
export function branchName(key: string, title: string) {
  const words =
    title
      .normalize('NFKD')
      .replace(/[\u0300-\u036f'’]/g, '')
      .toLowerCase()
      .match(/[a-z0-9]+/g) ?? [];
  let name = key.toLowerCase();
  for (const [index, word] of words.entries()) {
    const joined = index > 0 && /^\d/.test(word) ? word : `-${word}`;
    if (name.length + joined.length > longestBranch) break;
    name += joined;
  }
  return name;
}
