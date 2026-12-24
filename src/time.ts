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

/** "Created today", "Created yesterday", "Created 12 March". */
export function createdOn(iso: string, now = new Date()) {
  const date = new Date(iso);
  const days = daysAgo(date, now);
  if (days <= 0) return 'Created today';
  return `Created ${days === 1 ? 'yesterday' : calendarDay(date, now)}`;
}
