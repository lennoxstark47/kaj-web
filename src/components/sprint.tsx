import clsx from 'clsx';
import { Clock } from 'lucide-react';
import type { Sprint } from '../api/queries';
import { calendarDate } from '../time';
import { statusTone } from './issue';

export const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
export const pointsDone = ({ points }: Sprint) =>
  `${points.done} of ${count(points.total, 'point')}`;

/** "7 days left", "Ends today", "2 days late". */
export function timeLeft(days: number) {
  if (days === 0) return 'Ends today';
  return days > 0 ? `${count(days, 'day')} left` : `${count(-days, 'day')} late`;
}

/** "17 Dec to 31 Dec". Nothing until both dates are known. */
export const sprintDates = ({ startsOn, endsOn }: Pick<Sprint, 'startsOn' | 'endsOn'>) =>
  startsOn && endsOn ? `${calendarDate(startsOn)} to ${calendarDate(endsOn)}` : null;

/** Points by status, finished first. The words beside it say the same, so it is hidden from screen readers. */
export function SprintBar({ sprint, className }: { sprint: Sprint; className?: string }) {
  const shown = sprint.statuses.filter((status) => status.points > 0).reverse();
  return (
    <div aria-hidden className={clsx('flex h-1.5 gap-0.5 overflow-hidden rounded-full', className)}>
      {shown.length === 0 && <div className="flex-1 bg-bg-neutral" />}
      {shown.map((status) => (
        <div
          key={status.id}
          title={`${status.name}: ${count(status.points, 'point')}`}
          className={statusTone(status, sprint.statuses).bar}
          style={{ flex: status.points }}
        />
      ))}
    </div>
  );
}

/** The active sprint in one line, on the board. */
export function SprintStatus({ sprint }: { sprint: Sprint }) {
  return (
    <div className="flex items-center gap-3 px-2">
      <span title={sprint.goal ?? undefined} className="max-w-50 truncate text-body-md-strong">
        {sprint.name}
      </span>
      <SprintBar sprint={sprint} className="w-30" />
      <span className="text-body-sm text-text-subtle tabular-nums">{pointsDone(sprint)}</span>
      {sprint.daysLeft !== null && (
        <span className="flex items-center gap-1 text-body-sm text-text-subtle">
          <Clock size={16} aria-hidden />
          {timeLeft(sprint.daysLeft)}
        </span>
      )}
    </div>
  );
}
