import { Zap } from 'lucide-react';
import { Link } from 'react-router';
import type { Entry } from '../api/queries';

/** Square, so it isn't a person, and not turmeric, which is Claude's. */
export function RuleMark() {
  return (
    <span
      aria-hidden
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-6 bg-brand-100 text-brand-700"
    >
      <Zap size={16} />
    </span>
  );
}

type Made = Pick<Entry, 'by' | 'throughClaude' | 'rule'>;

/** Who changed something, when only words fit: "Rule “Merged means done”, for Priya Sen". */
export const madeBy = ({ by, throughClaude, rule }: Made) =>
  rule
    ? `${rule.name === null ? 'a rule' : `Rule “${rule.name}”`}, for ${by.name}`
    : (throughClaude ? 'Claude for ' : '') + by.name;

export const rulePath = (workspace: string, projectKey: string, id: string) =>
  `/w/${workspace}/${projectKey}/settings/rules/${id}`;

/** The same in history, where the rule can be opened. A viewer isn't told which rule it was. */
export function MadeByRule({
  rule,
  by,
  workspace,
  projectKey,
}: {
  rule: NonNullable<Made['rule']>;
  by: Made['by'];
  workspace: string;
  projectKey: string;
}) {
  if (rule.id === null || rule.name === null) return <>A rule, for {by.name},</>;
  return (
    <>
      Rule{' '}
      <Link to={rulePath(workspace, projectKey, rule.id)} className="rounded-4 hover:underline">
        “{rule.name}”
      </Link>
      , for {by.name},
    </>
  );
}
