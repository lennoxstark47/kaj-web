import clsx from 'clsx';
import type { RuleRun } from '../../api/queries';

const results = {
  done: ['Done', 'text-green-600'],
  nothing: ['Nothing to do', 'text-text-subtle'],
  refused: ['Refused', 'text-red-600'],
  stopped: ['Stopped', 'text-orange-600'],
} as const;

/** Always in words. The colour only helps to find it. */
export function ResultWords({ result }: { result: RuleRun['result'] }) {
  const [words, colour] = results[result];
  return <span className={clsx('text-body-md-strong', colour)}>{words}</span>;
}
