const minute = 60_000;
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const daysAgo = (date: Date, now: Date) =>
  Math.round((startOfDay(now).getTime() - startOfDay(date).getTime()) / (24 * 60 * minute));

const calendarDay = (date: Date, now: Date) =>
  date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });

/** "4 min ago", "3 hours ago", "Yesterday", "12 March". */
export function timeAgo(iso: string, now = new Date()) {
  const date = new Date(iso);
  const minutes = Math.floor((now.getTime() - date.getTime()) / minute);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const days = daysAgo(date, now);
  if (days === 0) {
    const hours = Math.floor(minutes / 60);
    return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  }
  return days === 1 ? 'Yesterday' : calendarDay(date, now);
}

/** For a list with a heading for each day: "4 min ago" in the last hour, then "10:42". */
export function timeInDay(iso: string, now = new Date()) {
  const date = new Date(iso);
  return now.getTime() - date.getTime() < 60 * minute ? timeAgo(iso, now) : clock(date);
}

/** "Today", "Yesterday", "Tue 22 Dec". */
export function dayHeading(iso: string, now = new Date()) {
  const date = new Date(iso);
  const days = daysAgo(date, now);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return `${date.toLocaleDateString('en-GB', { weekday: 'short' })} ${shortDay(date, now)}`;
}

/** "Created today", "Created yesterday", "Created 12 March". */
export function createdOn(iso: string, now = new Date()) {
  const date = new Date(iso);
  const days = daysAgo(date, now);
  if (days <= 0) return 'Created today';
  return `Created ${days === 1 ? 'yesterday' : calendarDay(date, now)}`;
}

const clock = (date: Date) =>
  date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const shortDay = (date: Date, now: Date) =>
  date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });

/** "4 min ago", "Yesterday, 16:20", "14 Dec, 16:20". */
export function timeWithClock(iso: string, now = new Date()) {
  const date = new Date(iso);
  const days = daysAgo(date, now);
  if (days <= 0) return timeAgo(iso, now);
  return `${days === 1 ? 'Yesterday' : shortDay(date, now)}, ${clock(date)}`;
}

/** The day of a moment, such as "14 Dec". */
export const dayOf = (iso: string, now = new Date()) => shortDay(new Date(iso), now);

/** A calendar day such as "2026-12-29", which is the same day in every time zone: "29 Dec". */
export function calendarDate(day: string, now = new Date()) {
  const [year, month, date] = day.split('-').map(Number);
  return shortDay(new Date(year!, month! - 1, date), now);
}

/** "Tue 29 Dec". */
export function calendarDateWithWeekday(day: string, now = new Date()) {
  const [year, month, date] = day.split('-').map(Number);
  const weekday = new Date(year!, month! - 1, date).toLocaleDateString('en-GB', {
    weekday: 'short',
  });
  return `${weekday} ${calendarDate(day, now)}`;
}

/** For narrow columns: "12 min ago", "2 h ago", "Yesterday", "21 Dec". */
export function timeShort(iso: string, now = new Date()) {
  const date = new Date(iso);
  const minutes = Math.floor((now.getTime() - date.getTime()) / minute);
  if (minutes < 60) return timeAgo(iso, now);
  const days = daysAgo(date, now);
  if (days === 0) return `${Math.floor(minutes / 60)} h ago`;
  return days === 1 ? 'Yesterday' : shortDay(date, now);
}

/** A calendar day some days from another, as the server writes it: "2026-12-29". */
export function calendarDayFrom(offset: number, from?: string) {
  const start = from ? new Date(`${from}T00:00`) : new Date();
  const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}

/** The calendar day of a moment, here. */
export function calendarDayOf(iso: string) {
  const days = daysAgo(new Date(iso), new Date());
  return calendarDayFrom(-days);
}

/** "Good morning" until noon, "Good afternoon" until six, then "Good evening". */
export function greeting(now = new Date()) {
  const hour = now.getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}
/** "Thursday 24 December". */
export const today = (now = new Date()) =>
  now
    .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
    .replace(',', '');
