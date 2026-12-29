import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { useAddress, useRuleRuns } from '../../api/queries';
import { Button } from '../../components/button';
import { useMinute } from '../../components/claude-note';
import { issuePath } from '../../components/copy';
import { Avatar } from '../../components/identity';
import { LoadProblem } from '../../components/notes';
import { RoleNeeded } from '../../components/role-needed';
import { rowStyle, Table, Th } from '../../components/table';
import { dayOf, timeWithClock } from '../../time';
import { useTitle } from '../../use-title';
import { NotFound } from '../not-found';
import { useCurrentProject } from '../project';
import { SettingsSegments } from '../time-settings';
import { BackToRules, PausedNote, RemoveRule, RuleSwitch, useRulesBase } from './index';
import { ResultWords } from './result';
import { sentenceOf } from './words';

/** One rule and what it did. Its name in history leads here, also after it was removed. */
export function RulePage() {
  const project = useCurrentProject();
  const { rule: id = '' } = useParams();
  const { workspace } = useAddress();
  const base = useRulesBase();
  const navigate = useNavigate();
  const [removing, setRemoving] = useState(false);
  const log = useRuleRuns(id);
  const first = log.data?.pages[0];
  useTitle(first?.rule.name ?? 'Rule', project.name);
  useMinute();
  if (!project.permissions.includes('automation.view')) {
    return <RoleNeeded role="developer" page="Rules" />;
  }
  if (log.error instanceof ApiError && [400, 404].includes(log.error.status)) {
    return <NotFound what="rule" />;
  }
  if (log.error && !log.data) {
    return <LoadProblem error={log.error} retry={() => void log.refetch()} />;
  }
  if (!first) return null;
  const { rule, choices } = first;
  const runs = log.data!.pages.flatMap((page) => page.runs);
  const canManage =
    project.permissions.includes('automation.manage') && !project.archived && !rule.removed;
  return (
    <div className="flex flex-col gap-6 px-8 pt-6 pb-8">
      {project.permissions.includes('project.settings') && <SettingsSegments />}
      <BackToRules />
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex min-w-60 flex-1 flex-col gap-1">
          <h2 className="text-title-sm wrap-anywhere">{rule.name}</h2>
          <p className="wrap-anywhere text-text-subtle">{sentenceOf(rule, choices)}.</p>
          <PausedNote rule={rule} canManage={canManage} />
        </div>
        {canManage ? (
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-2">
              <RuleSwitch rule={rule} />
              <span aria-hidden>{rule.enabled ? 'On' : 'Off'}</span>
            </span>
            <span className="flex gap-2">
              <Button kind="secondary" onClick={() => void navigate(`${base}/${rule.id}/edit`)}>
                Edit
              </Button>
              <Button kind="subtle" onClick={() => setRemoving(true)}>
                Remove
              </Button>
            </span>
          </div>
        ) : (
          <span className="text-text-subtle">
            {rule.removed ? 'Removed' : rule.enabled ? 'On' : 'Off'}
          </span>
        )}
      </div>
      <p className="flex items-center gap-2">
        <Avatar id={rule.actsFor.id} name={rule.actsFor.name} size={20} />
        Acts for {rule.actsFor.name}, who last changed it on {dayOf(rule.changedAt)}
      </p>
      <section aria-label="What it did" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-title-sm">What it did</h2>
          <p className="text-text-subtle">
            Kept for 90 days. What it changed stays in each issue’s history for good.
          </p>
        </div>
        {runs.length === 0 ? (
          <p className="text-text-subtlest">
            Nothing yet. Issues that changed before it was turned on stay as they are.
          </p>
        ) : (
          <Table
            label="What it did"
            minWidth="min-w-230"
            head={
              <>
                <Th className="w-40">When</Th>
                <Th className="w-28">Issue</Th>
                <Th className="w-60">Started by</Th>
                <Th className="w-36">Result</Th>
                <Th>Details</Th>
              </>
            }
          >
            {runs.map((run) => (
              <tr key={run.id} className={rowStyle}>
                <td className="px-4 py-3 text-body-sm text-text-subtle">
                  <time dateTime={run.at}>{timeWithClock(run.at)}</time>
                </td>
                <td className="px-4 py-3">
                  <Link
                    to={issuePath(workspace, run.issue.key)}
                    className="rounded-4 text-brand-700 hover:underline"
                  >
                    {run.issue.key}
                  </Link>
                </td>
                <td className="px-4 py-3 wrap-anywhere">{run.startedBy}</td>
                <td className="px-4 py-3">
                  <ResultWords result={run.result} />
                </td>
                <td className="px-4 py-3 wrap-anywhere">{run.details}</td>
              </tr>
            ))}
          </Table>
        )}
        {log.hasNextPage && (
          <Button
            kind="secondary"
            className="self-start"
            busy={log.isFetchingNextPage}
            onClick={() => void log.fetchNextPage()}
          >
            Show older
          </Button>
        )}
      </section>
      {removing && (
        <RemoveRule
          rule={rule}
          onClose={() => setRemoving(false)}
          onRemoved={() => void navigate(base)}
        />
      )}
    </div>
  );
}
