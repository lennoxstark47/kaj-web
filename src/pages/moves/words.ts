import type { ImportedPerson, ImportPreview } from '../../api/moves';
import { count } from '../../components/sprint';

/** Chosen for someone who isn't in the workspace. */
export const nobody = 'nobody';

/** Whoever has the same address here, once. The admin can change it. */
export function firstChoices(people: Pick<ImportedPerson, 'id' | 'suggested'>[]) {
  const taken = new Set<string>();
  return Object.fromEntries(
    people.map(({ id, suggested }) => {
      if (!suggested || taken.has(suggested.id)) return [id, nobody];
      taken.add(suggested.id);
      return [id, suggested.id];
    }),
  );
}

/** Whether one person here stands for two in the file. */
export function twice(chosen: Record<string, string>) {
  const people = Object.values(chosen).filter((person) => person !== nobody);
  return new Set(people).size < people.length;
}

export function sayContents(counts: ImportPreview['counts']) {
  const parts = [
    count(counts.issues, 'issue'),
    counts.comments > 0 && count(counts.comments, 'comment'),
    counts.sprints > 0 && count(counts.sprints, 'sprint'),
    counts.timeEntries > 0 && count(counts.timeEntries, 'time entry').replace('entrys', 'entries'),
    counts.rules > 0 && count(counts.rules, 'rule'),
    counts.pullRequests > 0 && count(counts.pullRequests, 'pull request'),
  ].filter((part) => typeof part === 'string');
  const last = parts.pop()!;
  return parts.length > 0 ? `${parts.join(', ')} and ${last}` : last;
}
