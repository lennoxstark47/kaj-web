import clsx from 'clsx';
import { useState } from 'react';
import { Link } from 'react-router';
import { useAddress, type Report } from '../../api/queries';
import { Button } from '../../components/button';
import { issuePath } from '../../components/copy';
import { StatusLabel, TypeIcon } from '../../components/issue';
import { count } from '../../components/sprint';
import { hoursOf, sayHours } from '../../duration';
import { calendarDate, calendarDateWithWeekday } from '../../time';
import { ChartCard, Grid, Legend, Tip, useMarks, type Fact } from './chart';
import { axisTicks, namedDays } from './scale';

type Sprint = NonNullable<Report['sprint']>;
const none = '–';

/** What is left on each day, against a steady pace from the first day to the last. */
export function PointsLeft({ report, className }: { report: Report; className?: string }) {
  const { burndown, sprint, today } = report;
  return (
    <ChartCard
      title="Points left"
      className={className ?? ''}
      subtitle={burndown && sprint && `${sprint.name}, ${dates(sprint)}. ${added(report)}`}
      empty={
        !sprint
          ? 'Start a sprint to see points left.'
          : !burndown
            ? `${sprint.name} hasn’t started. Points left show from its first day.`
            : burndown.days.every(({ total }) => !total) &&
              'Give this sprint’s issues points to see points left.'
      }
      {...(burndown && {
        table: {
          head: ['Day', 'Points left', 'Plan', 'Done', 'In the sprint'],
          rows: burndown.days.map((day) => [
            calendarDateWithWeekday(day.day),
            day.left ?? none,
            day.plan,
            day.done ?? none,
            day.total ?? none,
          ]),
        },
      })}
    >
      {burndown && <Burndown days={burndown.days} today={today} />}
    </ChartCard>
  );
}

const dates = ({ startsOn, endsOn }: Sprint) =>
  startsOn && endsOn ? `${calendarDate(startsOn)} to ${calendarDate(endsOn)}` : 'No dates';
function added({ burndown, sprint }: Report) {
  const { onLastDay, sinceStart } = burndown!.added;
  const say = (points: number) =>
    `${count(Math.abs(points), 'point')} ${points > 0 ? 'added' : 'taken out'}`;
  if (onLastDay !== 0) {
    return `${say(onLastDay)} ${sprint!.state === 'active' ? 'today' : 'on the last day'}.`;
  }
  return sinceStart === 0
    ? 'Nothing added since the start.'
    : `${say(sinceStart)} since the start.`;
}

function Burndown({
  days,
  today,
}: Pick<NonNullable<Report['burndown']>, 'days'> & Pick<Report, 'today'>) {
  const known = days.flatMap((day, index) =>
    day.left === null ? [] : [{ index, left: day.left }],
  );
  const last = known[known.length - 1];
  const { active, mark } = useMarks(days.length, last?.index ?? 0);
  const ticks = axisTicks(Math.max(...days.map((day) => Math.max(day.left ?? 0, day.plan))));
  const top = ticks[ticks.length - 1]!;
  const x = (index: number) => (days.length === 1 ? 0 : (100 * index) / (days.length - 1));
  const y = (value: number) => 100 - (100 * value) / top;
  const path = (points: { index: number; value: number }[]) =>
    points.map(({ index, value }) => `${x(index)},${y(value)}`).join(' ');
  const facts = (index: number): Fact[] => {
    const { left, plan, done } = days[index]!;
    return [
      ...(left === null
        ? []
        : [{ label: 'left', value: count(left, 'point'), key: 'main' } as const]),
      { label: 'by the plan', value: count(plan, 'point'), key: 'plan' },
      ...(done === null ? [] : [{ label: 'done', value: String(done) }]),
    ];
  };
  const names = namedDays(days.length);
  const plan = last && days[last.index]!.plan;
  // Two labels need 36 of the 196 pixels between them. Otherwise the plan is in the tooltip.
  const planFits = last !== undefined && Math.abs(last.left - plan!) / top > 36 / 196;
  const onRight = last !== undefined && x(last.index) < 75;
  const lineStyle = { fill: 'none', vectorEffect: 'non-scaling-stroke' } as const;
  return (
    <div data-chart className="pt-6 pb-7 pl-8">
      <div className="relative h-49">
        <Grid ticks={ticks} />
        <svg
          aria-hidden
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          <polyline
            points={path([
              { index: 0, value: days[0]!.plan },
              { index: days.length - 1, value: days[days.length - 1]!.plan },
            ])}
            style={lineStyle}
            className="stroke-text-subtlest"
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
          <polyline
            points={path(known.map(({ index, left }) => ({ index, value: left })))}
            style={lineStyle}
            className="stroke-chart-main"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
        {active !== null && (
          <div
            aria-hidden
            className="absolute inset-y-0 border-l border-line-strong"
            style={{ left: `${x(active)}%` }}
          />
        )}
        {[last?.index, active].map((index, place) => {
          const left = index === null || index === undefined ? null : days[index]!.left;
          return left === null ? null : (
            <span
              key={place}
              aria-hidden
              className="absolute size-3 -translate-1/2 rounded-full border-2 border-bg-surface bg-chart-main"
              style={{ left: `${x(index!)}%`, top: `${y(left)}%` }}
            />
          );
        })}
        {last && active === null && (
          <div aria-hidden>
            <span
              className={clsx(
                'absolute -translate-y-1/2 px-3 whitespace-nowrap',
                !onRight && '-mt-3 -translate-x-full',
              )}
              style={{ left: `${x(last.index)}%`, top: `${y(last.left)}%` }}
            >
              {count(last.left, 'point')} left
            </span>
            {planFits && (
              <span
                className={clsx(
                  'absolute px-3 text-body-sm whitespace-nowrap text-text-subtle',
                  onRight ? '-translate-y-full' : '-translate-x-full',
                )}
                style={{ left: `${x(last.index)}%`, top: `${y(plan!)}%` }}
              >
                Plan was {plan}
              </span>
            )}
          </div>
        )}
        {names.map((index) => (
          <span
            key={index}
            aria-hidden
            className={clsx(
              'absolute top-full pt-2 text-body-sm whitespace-nowrap text-text-subtle',
              index === days.length - 1 && index > 0
                ? '-translate-x-full'
                : index > 0 && '-translate-x-1/2',
              days[index]!.day === today && 'text-body-sm-strong',
            )}
            style={{ left: `${x(index)}%` }}
          >
            {calendarDate(days[index]!.day)}
          </span>
        ))}
        {days.map((day, index) => {
          const width = 100 / Math.max(days.length - 1, 1);
          return (
            <div
              key={day.day}
              {...mark(index, calendarDateWithWeekday(day.day), facts(index))}
              className="absolute inset-y-0 rounded-4"
              style={{ left: `${x(index) - width / 2}%`, width: `${width}%` }}
            />
          );
        })}
        {active !== null && (
          <Tip
            title={calendarDateWithWeekday(days[active]!.day)}
            facts={facts(active)}
            className={clsx('top-2', x(active) > 60 ? '-ml-3 -translate-x-full' : 'ml-3')}
            style={{ left: `${x(active)}%` }}
          />
        )}
      </div>
    </div>
  );
}

export function IssuesByStatus({ report }: { report: Report }) {
  const { status, sprint } = report;
  const total = status.reduce((sum, { issues }) => sum + issues, 0);
  const most = Math.max(...status.map(({ issues }) => issues), 1);
  const { active, mark } = useMarks(status.length);
  const facts = (index: number): Fact[] => {
    const { issues, points } = status[index]!;
    return [
      { label: issues === 1 ? 'issue' : 'issues', value: String(issues), key: 'main' },
      { label: points === 1 ? 'point' : 'points', value: String(points) },
    ];
  };
  return (
    <ChartCard
      title="Issues by status"
      subtitle={sprint && `${count(total, 'issue')} in ${sprint.name}`}
      empty={
        !sprint
          ? 'Start a sprint to see its issues by status.'
          : total === 0 && 'No issues to show. Add some to the sprint, or change the filters.'
      }
      table={{
        head: ['Status', 'Issues', 'Points'],
        rows: status.map(({ name, issues, points }) => [name, issues, points]),
      }}
    >
      <div data-chart className="flex flex-col pt-3.5">
        {status.map((item, index) => (
          <div
            key={item.id}
            {...mark(index, item.name, facts(index))}
            className="relative flex h-10 items-center rounded-4"
          >
            <span className="w-25 shrink-0 truncate pr-2">
              <StatusLabel status={item} all={status} />
            </span>
            <span className="flex flex-1 items-center gap-3 pr-10">
              <span
                className={clsx('h-4 rounded-r-4 bg-chart-main', active === index && 'opacity-85')}
                style={{ width: `${(100 * item.issues) / most}%` }}
              />
              <span className="-mr-10 w-7 tabular-nums">{item.issues}</span>
            </span>
            {active === index && (
              <Tip title={item.name} facts={facts(index)} className="top-9 left-25" />
            )}
          </div>
        ))}
      </div>
    </ChartCard>
  );
}

/** What each issue took, with everything ever logged on it, because that is what an estimate is for. */
export function TimeByIssue({ report, className }: { report: Report; className?: string }) {
  const { workspace } = useAddress();
  const [all, setAll] = useState(false);
  const { time, sprint } = report;
  const shown = all ? time : time.slice(0, 10);
  const longest = Math.max(
    ...time.map((row) => Math.max(row.minutes, row.estimateMinutes ?? 0)),
    1,
  );
  const { active, mark } = useMarks(shown.length);
  const overBy = (row: Report['time'][number]) =>
    row.estimateMinutes ? Math.max(row.minutes - row.estimateMinutes, 0) : 0;
  const facts = (row: Report['time'][number]): Fact[] => [
    { label: 'logged', value: sayHours(row.minutes), key: 'main' },
    ...(overBy(row) ? [{ label: 'over', value: sayHours(overBy(row)), key: 'over' } as const] : []),
    { label: 'estimated', value: row.estimateMinutes ? sayHours(row.estimateMinutes) : 'Not' },
    { label: '', value: `${row.status.name}, ${row.assignee?.name ?? 'unassigned'}` },
  ];
  return (
    <ChartCard
      title="Time by issue"
      className={className ?? ''}
      subtitle="Logged time against the estimate, most time first"
      empty={
        !sprint
          ? 'Start a sprint to compare its time with the estimates.'
          : time.every(({ minutes }) => minutes === 0) &&
            'Log time on this sprint’s issues to compare it with the estimates.'
      }
      table={{
        head: ['Issue', 'Logged', 'Estimate', 'Over'],
        rows: time.map((row) => [
          `${row.key} ${row.title}`,
          sayHours(row.minutes),
          row.estimateMinutes ? sayHours(row.estimateMinutes) : none,
          overBy(row) ? sayHours(overBy(row)) : none,
        ]),
      }}
    >
      <Legend
        items={[
          { label: 'Logged', look: 'main' },
          { label: 'Over estimate', look: 'over' },
          { label: 'Estimate', look: 'tick' },
        ]}
      />
      <ul data-chart className="flex flex-col pt-4">
        {shown.map((row, index) => {
          const over = overBy(row);
          const part = (minutes: number) => `${(100 * minutes) / longest}%`;
          return (
            <li key={row.key} className="relative flex h-8 items-center gap-3">
              <TypeIcon type={row.type} named />
              <span className="w-13 shrink-0 text-body-sm-strong text-text-subtlest">
                {row.key}
              </span>
              <Link
                to={issuePath(workspace, row.key)}
                title={row.title}
                className="w-49 shrink-0 truncate rounded-4 hover:underline"
              >
                {row.title}
              </Link>
              <div
                {...mark(index, row.key, facts(row))}
                className="relative flex h-6 min-w-20 flex-1 items-center gap-0.5 rounded-4"
              >
                <span
                  className={clsx('h-3 bg-chart-main', !over && 'rounded-r-4')}
                  style={{ width: part(row.minutes - over) }}
                />
                {over > 0 && (
                  <span className="h-3 rounded-r-4 bg-chart-over" style={{ width: part(over) }} />
                )}
                {row.estimateMinutes && (
                  <span
                    className="absolute inset-y-0.5 w-0.5 -translate-x-1/2 bg-text-default"
                    style={{ left: part(row.estimateMinutes) }}
                  />
                )}
                {active === index && (
                  <Tip title={row.key} facts={facts(row)} className="top-6 left-0" />
                )}
              </div>
              <span className="flex shrink-0 gap-3 text-body-sm text-text-subtle tabular-nums">
                <span className="w-15 text-right text-body-md-strong text-text-default">
                  {hoursOf(row.minutes)} h
                </span>
                <span className="flex w-13 items-center">
                  {row.estimateMinutes ? `of ${sayHours(row.estimateMinutes)}` : none}
                </span>
                <span className="flex w-15 items-center text-body-sm-strong whitespace-nowrap text-text-default">
                  {over > 0 && `${sayHours(over)} over`}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      {time.length > shown.length && (
        <Button kind="secondary" className="mt-3 self-start" onClick={() => setAll(true)}>
          Show all {time.length}
        </Button>
      )}
    </ChartCard>
  );
}

/** Points, never hours: this is about how much a team finishes, for planning the next sprint. */
export function Velocity({ report }: { report: Report }) {
  const { sprints, average } = report.velocity;
  const { active, mark } = useMarks(sprints.length, sprints.length - 1);
  const ticks = axisTicks(Math.max(...sprints.map((s) => Math.max(s.planned, s.finished)), 1));
  const top = ticks[ticks.length - 1]!;
  const facts = (index: number): Fact[] => [
    { label: 'planned', value: count(sprints[index]!.planned, 'point'), key: 'planned' },
    { label: 'finished', value: count(sprints[index]!.finished, 'point'), key: 'main' },
  ];
  const many = { 2: 'two', 3: 'three', 4: 'four' }[sprints.length];
  return (
    <ChartCard
      title="Points finished per sprint"
      subtitle={many ? `Average ${average} over the last ${many} sprints` : 'The last sprint'}
      empty={sprints.length === 0 && 'Complete a sprint to see points finished.'}
      table={{
        head: ['Sprint', 'Planned', 'Finished'],
        rows: sprints.map(({ name, planned, finished }) => [name, planned, finished]),
      }}
    >
      <Legend
        items={[
          { label: 'Planned', look: 'planned' },
          { label: 'Finished', look: 'main' },
        ]}
      />
      <div data-chart className="pt-9 pb-7 pl-7">
        <div className="relative h-40">
          <Grid ticks={ticks} />
          <div className="absolute inset-0 flex">
            {sprints.map((sprint, index) => (
              <div
                key={sprint.id}
                {...mark(index, sprint.name, facts(index))}
                className="relative flex min-w-0 flex-1 items-end justify-center gap-0.5 rounded-4"
              >
                <span
                  className="w-5 rounded-t-4 bg-line-medium"
                  style={{ height: `${(100 * sprint.planned) / top}%` }}
                />
                <span
                  className={clsx(
                    'relative w-5 rounded-t-4 bg-chart-main',
                    active === index && 'opacity-85',
                  )}
                  style={{ height: `${(100 * sprint.finished) / top}%` }}
                >
                  <span className="absolute bottom-full left-1/2 -translate-x-1/2 pb-0.5 text-body-sm-strong tabular-nums">
                    {sprint.finished}
                  </span>
                </span>
                <span className="absolute top-full max-w-full truncate px-0.5 pt-2 text-body-sm text-text-subtle">
                  {sprint.name}
                </span>
                {active === index && (
                  <Tip
                    title={sprint.name}
                    facts={facts(index)}
                    className={clsx(
                      'bottom-full mb-1',
                      index >= sprints.length / 2 ? 'right-0' : 'left-0',
                    )}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </ChartCard>
  );
}
