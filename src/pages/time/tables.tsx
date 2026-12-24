import clsx from 'clsx';
import { ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useAddress, type TimeEntry, type TimeWeek, type WeekStatus } from '../../api/queries';
import { Button } from '../../components/button';
import { issuePath } from '../../components/copy';
import { Avatar, ClaudeMark } from '../../components/identity';
import { TypeIcon } from '../../components/issue';
import { sayHours } from '../../duration';
import { calendarDateWithWeekday, calendarDayFrom } from '../../time';
import { dayColumn, shownDays, weekStatuses } from './week';

/** A week that was reopened waits for its person like one that was never submitted. */
export function WeekStatusLabel({
  status,
  reopened = false,
}: {
  status: WeekStatus;
  reopened?: boolean;
}) {
  const { label, tone } =
    status === 'open' && reopened
      ? { ...weekStatuses.open, label: 'Reopened' }
      : weekStatuses[status];
  return (
    <span
      className={clsx('inline-flex h-5 items-center rounded-4 px-1.5 text-body-sm-strong', tone)}
    >
      {label}
    </span>
  );
}

type Row = {
  id: string;
  name: ReactNode;
  days: number[];
  minutes: number;
  /** After the total, such as the status and the buttons. */
  after?: ReactNode;
  /** What the row opens into. */
  inside?: Omit<Row, 'after' | 'inside'>[];
  /** Said first when the row is open, such as why a week was returned. */
  note?: ReactNode;
};
type Props = {
  week: Pick<TimeWeek, 'week' | 'today' | 'days'>;
  first: string;
  rows: Row[];
  /** Adds everything up in a last row. */
  total?: { days: number[]; minutes: number };
  after?: { label: string; width: string };
  /** Said when there are no rows. */
  empty: string;
};

/** Hours for each day of a week, with a row that can open for each person or issue. */
export function WeekTable({ week, first, rows, total, after, empty }: Props) {
  const [opened, setOpened] = useState<string[]>([]);
  const days = shownDays(week);
  const narrow = after !== undefined;
  const width = narrow ? 'w-18' : 'w-24';
  const opens = rows.some((row) => row.inside);
  const cells = (row: { days: number[]; minutes: number }, strong = false, plain = false) => (
    <>
      {days.map(({ index, day }) => (
        <td
          key={day}
          className={clsx(
            'pr-4 text-right whitespace-nowrap',
            strong && 'text-body-md-strong',
            !plain && !narrow && day === week.today && 'bg-brand-50',
            row.days[index] === 0 && 'text-text-subtlest',
          )}
        >
          {row.days[index] ? sayHours(row.days[index]) : <NoTime />}
        </td>
      ))}
      <td className="pr-4 text-right text-body-md-strong whitespace-nowrap">
        {row.minutes ? sayHours(row.minutes) : <NoTime />}
      </td>
    </>
  );
  return (
    <div className="overflow-x-auto rounded-8 border border-line">
      <table
        aria-label="Timesheet"
        className={clsx(
          'w-full table-fixed border-collapse text-left tabular-nums',
          narrow ? 'min-w-250' : 'min-w-220',
        )}
      >
        <thead className="bg-bg-sunken text-body-sm-strong text-text-subtle">
          <tr className="h-9 border-b border-line">
            <th scope="col" className="px-4 text-body-sm-strong">
              {first}
            </th>
            {days.map(({ day }) => (
              <th
                key={day}
                scope="col"
                {...(day === week.today ? { 'aria-current': 'date' as const } : {})}
                className={clsx(
                  width,
                  'pr-4 text-right text-body-sm-strong',
                  day === week.today && 'text-brand-700',
                )}
              >
                {dayColumn(day)}
              </th>
            ))}
            <th scope="col" className={clsx(width, 'pr-4 text-right text-body-sm-strong')}>
              Total
            </th>
            {after && (
              <th scope="col" className={clsx(after.width, 'px-4 text-body-sm-strong')}>
                {after.label}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr className="h-20">
              <td
                colSpan={days.length + (after ? 3 : 2)}
                className="px-4 text-center text-text-subtle"
              >
                {empty}
              </td>
            </tr>
          )}
          {rows.flatMap((row) => {
            const open = opened.includes(row.id);
            const canOpen = !!row.note || !!row.inside?.length;
            return [
              <tr
                key={row.id}
                className={clsx(narrow ? 'h-14' : 'h-12', 'border-b border-line last:border-b-0')}
              >
                <th scope="row" className="px-4 text-left font-normal">
                  {canOpen ? (
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() =>
                        setOpened(open ? opened.filter((id) => id !== row.id) : [...opened, row.id])
                      }
                      className="-ml-1 flex max-w-full min-w-0 items-center gap-3 rounded-6 py-1 pr-2 pl-1 text-left hover:bg-bg-hover"
                    >
                      <ChevronRight
                        size={16}
                        aria-hidden
                        className={clsx('shrink-0 text-text-subtle', open && 'rotate-90')}
                      />
                      {row.name}
                    </button>
                  ) : (
                    <span className={clsx('flex min-w-0 items-center gap-3', opens && 'pl-7')}>
                      {row.name}
                    </span>
                  )}
                </th>
                {cells(row)}
                {after && <td className="px-4">{row.after}</td>}
              </tr>,
              ...(open && row.note
                ? [
                    <tr
                      key={`${row.id} note`}
                      className="h-10 border-b border-line last:border-b-0"
                    >
                      <td colSpan={days.length + 3} className="py-2 pr-4 pl-10 wrap-anywhere">
                        {row.note}
                      </td>
                    </tr>,
                  ]
                : []),
              ...(open
                ? (row.inside?.map((line) => (
                    <tr
                      key={`${row.id} ${line.id}`}
                      className="h-10 border-b border-line last:border-b-0"
                    >
                      <th scope="row" className="pr-4 pl-10 text-left font-normal">
                        <span className="flex min-w-0 items-center gap-3">{line.name}</span>
                      </th>
                      {cells(line)}
                      {after && <td />}
                    </tr>
                  )) ?? [])
                : []),
            ];
          })}
        </tbody>
        {total && rows.length > 0 && (
          <tfoot className="bg-bg-sunken">
            <tr className="h-12 border-t border-line">
              <th scope="row" className="px-4 text-left text-body-md-strong">
                Total
              </th>
              {cells(total, true, true)}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
const NoTime = () => (
  <>
    <span aria-hidden>–</span>
    <span className="sr-only">None</span>
  </>
);

export function PersonName({
  person,
  own = false,
}: {
  person: { id: string; name: string };
  own?: boolean;
}) {
  return (
    <>
      <Avatar id={person.id} name={person.name} />
      <span className="truncate text-body-md-strong">
        {person.name}
        {own && ' (you)'}
      </span>
    </>
  );
}
export function IssueName({ issue }: { issue: TimeEntry['issue'] }) {
  const { workspace } = useAddress();
  return (
    <>
      <TypeIcon type={issue.type} named />
      <span className="shrink-0 text-body-sm-strong text-text-subtlest">{issue.key}</span>
      <Link
        to={issuePath(workspace, issue.key)}
        title={issue.title}
        className="truncate rounded-4 hover:underline"
      >
        {issue.title}
      </Link>
    </>
  );
}

function dayName(day: string, today: string) {
  if (day === today) return 'Today';
  return day === calendarDayFrom(-1, today) ? 'Yesterday' : calendarDateWithWeekday(day);
}

/** Entries, last logged first. One that this person may change opens a dialog. */
export function LatestEntries({
  title,
  entries,
  today,
  onOpen,
}: {
  title: string;
  entries: TimeEntry[];
  today: string;
  onOpen: (entry: TimeEntry) => void;
}) {
  const [all, setAll] = useState(false);
  if (entries.length === 0) return null;
  const shown = all ? entries : entries.slice(0, 10);
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-title-sm">{title}</h2>
      <ul className="overflow-hidden rounded-8 border border-line">
        {shown.map((entry) => (
          <li
            key={entry.id}
            className={clsx(
              'relative flex h-13 items-center gap-3 border-b border-line px-4 last:border-b-0 has-focus-visible:shadow-[inset_0_0_0_2px_var(--color-brand-600)]',
              entry.canChange && 'hover:bg-brand-50',
            )}
          >
            <Avatar id={entry.person.id} name={entry.person.name} />
            <span className="w-29 shrink-0 truncate text-body-md-strong" title={entry.person.name}>
              {entry.person.name}
            </span>
            <TypeIcon type={entry.issue.type} named />
            <span
              title={entry.issue.title}
              className="w-13 shrink-0 text-body-sm-strong text-text-subtlest"
            >
              {entry.issue.key}
            </span>
            {entry.canChange ? (
              <button
                type="button"
                title={entry.note || entry.issue.title}
                onClick={() => onOpen(entry)}
                className="min-w-0 flex-1 truncate text-left after:absolute after:inset-0 focus-visible:shadow-none"
              >
                <span className="sr-only">Edit time: </span>
                {entry.note || entry.issue.title}
              </button>
            ) : (
              <span className="min-w-0 flex-1 truncate" title={entry.note || entry.issue.title}>
                {entry.note || entry.issue.title}
              </span>
            )}
            {entry.throughClaude && (
              <span className="flex shrink-0 items-center gap-1.5 text-body-sm text-text-subtle">
                <ClaudeMark size={20} named={false} />
                Logged through Claude
              </span>
            )}
            <span className="w-20 shrink-0 text-right text-body-sm text-text-subtle">
              {dayName(entry.workedOn, today)}
            </span>
            <span className="w-13 shrink-0 text-right text-body-md-strong tabular-nums">
              {sayHours(entry.minutes)}
            </span>
          </li>
        ))}
      </ul>
      {entries.length > shown.length && (
        <Button kind="secondary" className="self-start" onClick={() => setAll(true)}>
          Show all {entries.length}
        </Button>
      )}
    </section>
  );
}
