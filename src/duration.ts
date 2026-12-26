/*
 * Time spent and estimates are whole minutes everywhere in Kaj. This turns what people type into
 * minutes, and minutes into what people read.
 */

const number = String.raw`(\d{1,5}(?:[.,]\d{1,4})?|[.,]\d{1,4})`;
const hours = new RegExp(String.raw`^${number}\s*(?:h|hr|hrs|hour|hours)$`);
const minutes = /^(\d{1,6})\s*(?:m|min|mins|minute|minutes)$/;
const both = /^(\d{1,5})\s*(?:h|hr|hrs|hour|hours)\s*(\d{1,2})\s*(?:m|min|mins|minute|minutes)?$/;
const clock = /^(\d{1,5}):([0-5]\d)$/;

/**
 * Minutes from "1h 30m", "1.5h", "1,5 h", "45m" or "1:30". Undefined for anything else, also for a
 * number alone, because "2" could be hours or minutes.
 */
export function readDuration(text: string): number | undefined {
  const typed = text.trim().toLowerCase().replace(/\s+/g, ' ');
  const two = both.exec(typed) ?? clock.exec(typed);
  if (two) return Number(two[2]) < 60 ? Number(two[1]) * 60 + Number(two[2]) : undefined;
  const inHours = hours.exec(typed);
  if (inHours) return Math.round(Number(inHours[1]!.replace(',', '.')) * 60);
  const inMinutes = minutes.exec(typed);
  return inMinutes ? Number(inMinutes[1]) : undefined;
}

/** What to say when it can't be read. */
export const durationProblem = (text: string) =>
  text.trim() === ''
    ? 'Enter a time, such as 1h 30m or 1.5h'
    : /^\d+([.,]\d+)?$/.test(text.trim())
      ? `Add h or m, such as ${text.trim()}h or ${Math.round(Number(text.trim().replace(',', '.')))}m`
      : 'Use hours and minutes, such as 1h 30m or 1.5h';

/** "1h 30m", "2h" or "45m", for a field that someone can edit. */
export function writeDuration(total: number) {
  const [h, m] = [Math.floor(total / 60), total % 60];
  return [h > 0 && `${h}h`, (m > 0 || h === 0) && `${m}m`].filter(Boolean).join(' ');
}

/** The number of hours for tables: "7.5", "0.25". */
export const hoursOf = (total: number) =>
  (total / 60).toLocaleString('en', { maximumFractionDigits: 2 });
/** "3 h 30 min", "2 h" or "45 min", in a sentence. */
export function sayTime(total: number) {
  const [h, m] = [Math.floor(total / 60), total % 60];
  return [h > 0 && `${h} h`, (m > 0 || h === 0) && `${m} min`].filter(Boolean).join(' ');
}
/** "5.5 h". */
export const sayHours = (total: number) => `${hoursOf(total)} h`;
