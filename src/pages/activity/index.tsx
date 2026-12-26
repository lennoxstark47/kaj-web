import clsx from 'clsx';
import { ArrowRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useAddress, useChanges, type ChangeFilters } from '../../api/queries';
import { Button } from '../../components/button';
import { useMinute } from '../../components/claude-note';
import { issuePath } from '../../components/copy';
import { Avatar, ClaudeMark } from '../../components/identity';
import { StatusLabel, TypeIcon } from '../../components/issue';
import { LoadProblem } from '../../components/notes';
import { GithubMark } from '../../components/pull-request';
import { MadeByRule, RuleMark } from '../../components/rule';
import { Select } from '../../components/select';
import { dayHeading, timeInDay, timeWithClock } from '../../time';
import { useTitle } from '../../use-title';
import { useCurrentProject } from '../project';
import { describeGroup, groupBy, groupChanges, rowsOf, type Group } from './groups';

const makers = [
  ['everyone', 'Everyone'],
  ['people', 'People'],
  ['claude', 'Claude'],
  ['github', 'GitHub'],
  ['rule', 'Rules'],
] as const;
const kinds: { value: ChangeFilters['change']; label: string }[] = [
  { value: 'any', label: 'Any change' },
  { value: 'created', label: 'Created' },
  { value: 'status', label: 'Status' },
  { value: 'details', label: 'Details and people' },
  { value: 'comments', label: 'Comments' },
  { value: 'time', label: 'Time' },
  { value: 'archived', label: 'Archived' },
];
const periods = [
  { value: '1', label: 'Last 24 hours' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: 'all', label: 'Any time' },
] as const;

export function ActivityPage() {
  const project = useCurrentProject();
  useTitle('Activity', project.name);
  useMinute();
  const [by, setBy] = useState<ChangeFilters['by']>('everyone');
  const [change, setChange] = useState<ChangeFilters['change']>('any');
  const [period, setPeriod] = useState<(typeof periods)[number]['value']>('7');
  const shownMakers = makers.filter(
    ([value]) =>
      (value !== 'github' || project.permissions.includes('development.view')) &&
      (value !== 'rule' || project.permissions.includes('automation.view')),
  );
  const query = useChanges({ by, change, days: period === 'all' ? undefined : Number(period) });
  const days = useMemo(() => {
    const groups = groupChanges(query.data?.pages.flatMap((page) => page.changes) ?? []);
    return groupBy(groups, (group) => dayHeading(group.at));
  }, [query.data]);
  if (query.error && !query.data) {
    return <LoadProblem error={query.error} retry={() => void query.refetch()} />;
  }
  return (
    <div className="flex flex-col gap-6 px-8 pt-4 pb-8">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Changed by" className="flex gap-2 pr-4">
          {shownMakers.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={by === value}
              onClick={() => setBy(value)}
              className={clsx(
                'rounded-4 border px-3 py-[3px] text-body-sm-strong',
                by === value
                  ? 'border-transparent bg-brand-100 text-brand-700'
                  : 'border-line text-text-subtle hover:bg-bg-hover',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <Select
          look="compact"
          aria-label="Kind of change"
          value={change}
          options={kinds}
          onChange={setChange}
        />
        <Select
          look="compact"
          aria-label="Period"
          value={period}
          options={[...periods]}
          onChange={setPeriod}
        />
      </div>
      {days.map(([day, groups]) => (
        <section key={day} aria-label={day} className="flex flex-col gap-4">
          <h2 className="text-body-sm-strong text-text-subtlest">{day}</h2>
          <ol className="flex flex-col gap-4">
            {groups.map((group) => (
              <li key={group.id}>
                <GroupView group={group} />
              </li>
            ))}
          </ol>
        </section>
      ))}
      {query.data && days.length === 0 && (
        <p className="py-10 text-center text-text-subtle">
          {by === 'everyone' && change === 'any' && period === 'all'
            ? 'Nothing has changed yet.'
            : 'No changes match these filters.'}
        </p>
      )}
      {query.hasNextPage && (
        <Button
          kind="secondary"
          className="self-start"
          busy={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Show older
        </Button>
      )}
    </div>
  );
}

function GroupView({ group }: { group: Group }) {
  const { workspace, key } = useAddress();
  const { by, throughClaude, throughGithub, rule } = group.changes[0]!;
  const rows = throughClaude || rule ? rowsOf(group) : [];
  return (
    <div className="flex items-start gap-3">
      {rule ? (
        <RuleMark />
      ) : throughGithub ? (
        <GithubMark />
      ) : throughClaude ? (
        <ClaudeMark size={32} named={false} />
      ) : (
        <Avatar id={by.id} name={by.name} size={32} />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1.5">
        <div className="flex items-baseline gap-4">
          <p className="min-w-0 flex-1 text-text-subtle">
            <span className="text-body-md-strong text-text-default">
              {rule ? (
                <MadeByRule rule={rule} by={by} workspace={workspace} projectKey={key} />
              ) : (
                <>
                  {throughGithub && 'GitHub, connected by '}
                  {throughClaude && 'Claude for '}
                  {by.name}
                  {throughGithub && ','}
                </>
              )}
            </span>{' '}
            {describeGroup(group).map((word, index) =>
              typeof word === 'string' ? (
                word
              ) : (
                <Link
                  key={index}
                  to={issuePath(workspace, word.issue)}
                  title={group.changes[0]!.issue?.title}
                  className="rounded-4 hover:underline"
                >
                  {word.issue}
                </Link>
              ),
            )}
          </p>
          <time
            dateTime={group.at}
            title={timeWithClock(group.at)}
            className="shrink-0 text-body-sm text-text-subtlest"
          >
            {timeInDay(group.at)}
          </time>
        </div>
        {rows.length > 0 && (
          <ul className="overflow-hidden rounded-8 border border-line">
            {rows.map(({ issue, status, note }) => (
              <li
                key={issue.key}
                className="relative flex h-10 items-center gap-3 border-b border-line px-3 last:border-b-0 hover:bg-brand-50 has-focus-visible:shadow-[inset_0_0_0_2px_var(--color-brand-600)]"
              >
                <TypeIcon type={issue.type} named />
                <span className="shrink-0 text-body-sm-strong text-text-subtlest">{issue.key}</span>
                <Link
                  to={issuePath(workspace, issue.key)}
                  title={issue.title}
                  className="min-w-0 flex-1 truncate after:absolute after:inset-0 focus-visible:shadow-none"
                >
                  {issue.title}
                </Link>
                {note && <span className="shrink-0 text-body-sm text-text-subtle">{note}</span>}
                {status && (
                  <span className="flex shrink-0 items-center gap-2">
                    <StatusLabel status={status.from} />
                    <ArrowRight size={16} role="img" aria-label="to" className="text-text-subtle" />
                    <StatusLabel status={status.to} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
