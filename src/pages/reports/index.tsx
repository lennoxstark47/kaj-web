import { useSearchParams } from 'react-router';
import {
  useCsvAddress,
  useIssueList,
  useProjectMembers,
  useReport,
  useSprints,
  type Report,
} from '../../api/queries';
import { ButtonLink } from '../../components/button';
import { Avatar, Unassigned } from '../../components/identity';
import { LoadProblem } from '../../components/notes';
import { RoleNeeded } from '../../components/role-needed';
import { Select } from '../../components/select';
import { count, timeLeft } from '../../components/sprint';
import { rowStyle, Table, Th } from '../../components/table';
import { sayHours } from '../../duration';
import { dayOf, timeAgo } from '../../time';
import { useTitle } from '../../use-title';
import { useCurrentProject } from '../project';
import { ChartCard } from './chart';
import { IssuesByStatus, PointsLeft, TimeByIssue, Velocity } from './charts';

const any = 'any';
const current = 'current';

export function ReportsPage() {
  const project = useCurrentProject();
  useTitle('Reports', project.name);
  const allowed = project.permissions.includes('report.view');
  const [params, setParams] = useSearchParams();
  const sprint = params.get('sprint') ?? current;
  const person = params.get('person') ?? undefined;
  const epic = params.get('epic') ?? undefined;
  const query = useReport(sprint, { ...(person && { person }), ...(epic && { epic }) }, allowed);
  const sprints = useSprints();
  const members = useProjectMembers();
  const epics = useIssueList({ project: project.key, type: ['epic'] }, allowed);
  const csv = useCsvAddress();
  if (!allowed) return <RoleNeeded role="project manager" page="Reports" />;
  if (query.error && !query.data) {
    return <LoadProblem error={query.error} retry={() => void query.refetch()} />;
  }
  const report = query.data;
  if (!report || !sprints.data) return null;
  const choose = (name: string, usual: string) => (value: string) =>
    setParams((before) => {
      const next = new URLSearchParams(before);
      if (value === usual) next.delete(name);
      else next.set(name, value);
      return next;
    });
  const active = sprints.data.find(({ state }) => state === 'active');
  const states = { active: '', planned: ' (planned)', completed: ' (completed)' };
  const filtered = person !== undefined || epic !== undefined;
  return (
    <div className="flex flex-col gap-4 px-8 pt-4 pb-8">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          look="compact"
          aria-label="Sprint"
          value={sprint === active?.id ? current : sprint}
          onChange={choose('sprint', current)}
          options={[
            { value: current, label: active?.name ?? 'No active sprint' },
            ...sprints.data
              .filter(({ state }) => state !== 'active')
              .map(({ id, name, state }) => ({ value: id, label: name + states[state] })),
          ]}
        />
        <Select
          look="compact"
          aria-label="Person"
          value={person ?? any}
          onChange={choose('person', any)}
          options={[
            { value: any, label: 'Everyone' },
            ...(members.data ?? [])
              .filter(({ role }) => role !== 'viewer')
              .map(({ id, name }) => ({ value: id, label: name })),
            { value: 'none', label: 'Unassigned' },
          ]}
        />
        <Select
          look="compact"
          aria-label="Epic"
          value={epic ?? any}
          onChange={choose('epic', any)}
          options={[
            { value: any, label: 'Any epic' },
            ...(epics.data?.pages[0]?.issues ?? []).map(({ key, title }) => ({
              value: key,
              label: title,
            })),
          ]}
        />
        <span className="ml-auto text-body-sm text-text-subtle">
          Updated {timeAgo(new Date(query.dataUpdatedAt).toISOString()).toLowerCase()}
        </span>
        {report.sprint && (
          <ButtonLink download href={csv('report.csv', { sprint: report.sprint.id, person, epic })}>
            Export CSV
          </ButtonLink>
        )}
      </div>
      {report.progress && <Tiles report={report} filtered={filtered} />}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <PointsLeft report={report} />
        <IssuesByStatus report={report} />
        <TimeByIssue report={report} />
        <Velocity report={report} />
      </div>
      <Team report={report} />
    </div>
  );
}

function Tiles({ report, filtered }: { report: Report; filtered: boolean }) {
  const { points, left, plan, behind, minutes, estimateMinutes, withoutEstimate, over } =
    report.progress!;
  const sprint = report.sprint!;
  const ended = sprint.state === 'completed';
  // The plan is for the whole sprint, whoever is chosen above.
  const pace = `${left} left, the plan was ${plan} by ${ended ? 'the end' : 'today'}`;
  const keys = over.map(({ key }) => key);
  const named = keys.length > 3 ? [...keys.slice(0, 2), `${keys.length - 2} more`] : keys;
  const tiles = [
    {
      label: 'Points done',
      value: points.total === null ? String(points.done) : `${points.done} of ${points.total}`,
      detail: ended
        ? `Completed ${dayOf(sprint.completedAt!)}`
        : sprint.daysLeft === null
          ? 'Not started yet'
          : `${timeLeft(sprint.daysLeft)}${sprint.daysLeft > 0 ? ' in the sprint' : ''}`,
    },
    behind === null
      ? { label: 'Plan', value: '–', detail: 'Starts with the sprint' }
      : {
          label: behind > 0 ? 'Behind plan' : behind < 0 ? 'Ahead of plan' : 'On plan',
          value: count(Math.abs(behind), 'point'),
          detail: filtered ? `Whole sprint: ${pace}` : pace,
        },
    {
      label: 'Time logged',
      value: sayHours(minutes),
      detail:
        (estimateMinutes > 0 ? `of ${sayHours(estimateMinutes)} estimated` : 'No estimates yet') +
        (estimateMinutes > 0 && withoutEstimate > 0
          ? `, ${count(withoutEstimate, 'issue')} without one`
          : ''),
    },
    {
      label: 'Over estimate',
      value: count(over.length, 'issue'),
      detail:
        named.length === 0
          ? 'No issue is over its estimate'
          : [named.slice(0, -1).join(', '), named.at(-1)].filter(Boolean).join(' and '),
    },
  ];
  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map(({ label, value, detail }) => (
        <div
          key={label}
          className="flex min-w-0 flex-col gap-1 rounded-8 border border-line px-5 py-4"
        >
          <dt className="text-body-sm-strong text-text-subtle">{label}</dt>
          <dd className="text-title-lg">{value}</dd>
          <dd className="truncate text-body-sm text-text-subtle" title={detail}>
            {detail}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Team({ report }: { report: Report }) {
  const number = 'text-right pr-4 tabular-nums';
  return (
    <ChartCard
      title="Team this sprint"
      subtitle="Use this to balance work. Hours are not a measure of performance."
      empty={
        !report.sprint
          ? 'Start a sprint to see who has the most open work.'
          : report.workload.length === 0 && 'Nobody has work in this sprint yet.'
      }
    >
      <div className="pt-3.5">
        <Table
          label="Team this sprint"
          head={
            <>
              <Th>Person</Th>
              <Th className="w-30 text-right">Open issues</Th>
              <Th className="w-30 text-right">Open points</Th>
              <Th className="w-30 text-right">Done issues</Th>
              <Th className="w-38 text-right">Time this sprint</Th>
              <Th className="w-30 text-right">Today</Th>
            </>
          }
        >
          {report.workload.map((row) => (
            <tr key={row.person?.id ?? 'none'} className={`h-12 ${rowStyle}`}>
              <th scope="row" className="px-4 text-left">
                <span className="flex min-w-0 items-center gap-3">
                  {row.person ? (
                    <Avatar id={row.person.id} name={row.person.name} />
                  ) : (
                    <Unassigned />
                  )}
                  <span className="truncate text-body-md-strong">
                    {row.person?.name ?? 'Unassigned'}
                  </span>
                </span>
              </th>
              <td className={number}>{row.openIssues}</td>
              <td className={number}>{row.openPoints}</td>
              <td className={number}>{row.doneIssues}</td>
              <td className={number}>{sayHours(row.minutes)}</td>
              <td className={number}>{sayHours(row.today)}</td>
            </tr>
          ))}
        </Table>
      </div>
    </ChartCard>
  );
}
