import type { TimeWeek, WeekStatus } from '../../api/queries';
import { calendarDayFrom } from '../../time';

const dateOf = (day: string) => new Date(`${day}T00:00`);
const say = (day: string, options: Intl.DateTimeFormatOptions) =>
  dateOf(day).toLocaleDateString('en-GB', options);

/** The Monday of the week a day is in. */
export const mondayOf = (day: string) => calendarDayFrom(-((dateOf(day).getDay() + 6) % 7), day);

/** "21 to 25 December", "28 December to 1 January". With the year when it isn't this one. */
export function weekName(monday: string, today = calendarDayFrom(0)) {
  const friday = calendarDayFrom(4, monday);
  const long = { day: 'numeric', month: 'long' } as const;
  const start = say(monday, monday.slice(0, 7) === friday.slice(0, 7) ? { day: 'numeric' } : long);
  const year = friday.slice(0, 4) === today.slice(0, 4) ? '' : ` ${friday.slice(0, 4)}`;
  return `${start} to ${say(friday, long)}${year}`;
}

/** Monday to Friday, and a day at the weekend only when there is time on it. */
export const shownDays = (week: Pick<TimeWeek, 'week' | 'days'>) =>
  week.days
    .map((minutes, index) => ({ index, minutes, day: calendarDayFrom(index, week.week) }))
    .filter(({ index, minutes }) => index < 5 || minutes > 0);

/** "Mon 21 December". */
export const longDay = (day: string) => `${dayColumn(day)} ${say(day, { month: 'long' })}`;

/** "Mon 21", for a column. */
export const dayColumn = (day: string) =>
  `${say(day, { weekday: 'short' })} ${dateOf(day).getDate()}`;

export const weekStatuses: Record<WeekStatus, { label: string; tone: string }> = {
  open: { label: 'Not submitted', tone: 'bg-bg-neutral text-text-subtle' },
  submitted: { label: 'Submitted', tone: 'bg-blue-100 text-blue-600' },
  approved: { label: 'Approved', tone: 'bg-green-100 text-green-600' },
  returned: { label: 'Returned', tone: 'bg-red-100 text-red-600' },
};

type Person = TimeWeek['people'][number];
export type IssueInWeek = Person['issues'][number] & {
  people: { person: Person['person']; days: number[]; minutes: number }[];
};

export const totalOf = (rows: { days: number[] }[]) =>
  rows.reduce((total, { days }) => total.map((sum, i) => sum + days[i]!), [0, 0, 0, 0, 0, 0, 0]);
export const sum = (days: number[]) => days.reduce((total, minutes) => total + minutes, 0);

/** The same week by issue, each with the people who worked on it. */
export function byIssue(people: Person[]): IssueInWeek[] {
  const issues = new Map<string, IssueInWeek>();
  for (const { person, issues: theirs } of people) {
    for (const issue of theirs) {
      const row = issues.get(issue.key) ?? {
        ...issue,
        days: issue.days.map(() => 0),
        minutes: 0,
        people: [],
      };
      row.days = row.days.map((minutes, index) => minutes + issue.days[index]!);
      row.minutes += issue.minutes;
      row.people.push({ person, days: issue.days, minutes: issue.minutes });
      issues.set(issue.key, row);
    }
  }
  const number = (key: string) => Number(key.split('-')[1]);
  return [...issues.values()].sort((a, b) => number(a.key) - number(b.key));
}

export const ownLast = (people: Person[]) => [
  ...people.filter((row) => !row.own),
  ...people.filter((row) => row.own),
];
