import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import type { IssueType } from '../../api/queries';

export type Filters = { search: string; assignee: string[]; epic: string[]; type: IssueType[] };
/** Stands for "Unassigned" and "No epic". */
export const none = 'none';
export const boardTypes: IssueType[] = ['story', 'task', 'bug'];
const allTypes: IssueType[] = ['epic', ...boardTypes, 'subtask'];

/** The filters live in the address, so a view can be shared and survives a reload. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo((): Filters => {
    const list = (name: string) => (params.get(name) ?? '').split(',').filter(Boolean);
    return {
      search: params.get('q') ?? '',
      assignee: list('assignee'),
      epic: list('epic'),
      type: allTypes.filter((type) => list('type').includes(type)),
    };
  }, [params]);
  const set = (changes: Partial<Filters>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(changes)) {
          const text = Array.isArray(value) ? value.join() : value;
          const key = name === 'search' ? 'q' : name;
          if (text) next.set(key, text);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );
  const active = filters.assignee.length + filters.epic.length + filters.type.length > 0;
  return { filters, set, active: active || filters.search !== '' };
}

type Matched = {
  key: string;
  title: string;
  type: IssueType;
  assignee: { id: string } | null;
  parent: { key: string } | null;
};
export function matches(card: Matched, { search, assignee, epic, type }: Filters) {
  const wanted = search.trim().toLocaleLowerCase();
  // A subtask's parent is an issue, not an epic.
  const epicKey = card.type === 'subtask' ? none : (card.parent?.key ?? none);
  return (
    (!wanted || `${card.key} ${card.title}`.toLocaleLowerCase().includes(wanted)) &&
    (assignee.length === 0 || assignee.includes(card.assignee?.id ?? none)) &&
    (epic.length === 0 || epic.includes(epicKey)) &&
    (type.length === 0 || type.includes(card.type))
  );
}
