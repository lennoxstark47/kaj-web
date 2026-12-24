import type { ReactNode } from 'react';
import { useMe, useProjectMembers, type IssueType, type Project } from '../../api/queries';
import { Button } from '../../components/button';
import { FilterMenu } from '../../components/filter-menu';
import { Avatar, Unassigned } from '../../components/identity';
import { issueTypes, TypeIcon } from '../../components/issue';
import { Search } from '../../components/search';
import { none, type useFilters } from './filters';

type Shown = { assignee: { id: string; name: string } | null; parent: { key: string } | null };
const count = (cards: Shown[], test: (card: Shown) => boolean) => cards.filter(test).length;

/** Narrows the board or the backlog. What belongs on the right goes in as children. */
export function Toolbar({
  label,
  project,
  cards,
  types,
  filters,
  set,
  active,
  children,
}: {
  label: string;
  project: Project;
  cards: Shown[];
  types: readonly IssueType[];
  children?: ReactNode;
} & ReturnType<typeof useFilters>) {
  const { data: me } = useMe();
  const { data: members = [] } = useProjectMembers();
  // Someone who left the project can still have issues here.
  const people = new Map(members.map(({ id, name }) => [id, name]));
  for (const { assignee } of cards) if (assignee) people.set(assignee.id, assignee.name);
  const faces = [...people].slice(0, 5);
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <Search
        label={label}
        value={filters.search}
        onChange={(search) => set({ search })}
        className="w-50"
      />
      <FilterMenu
        label="Assignee"
        find="Find a person"
        chosen={filters.assignee}
        onChange={(assignee) => set({ assignee })}
        face={
          <span className="flex items-center">
            {faces.map(([id, name]) => (
              <span
                key={id}
                title={name}
                className="-mr-1 flex rounded-full border-2 border-bg-surface last:mr-0"
              >
                <Avatar id={id} name={name} />
              </span>
            ))}
            {people.size > faces.length && (
              <span className="pl-2 text-body-sm text-text-subtle">
                +{people.size - faces.length}
              </span>
            )}
          </span>
        }
        options={[
          ...[...people].map(([id, name]) => ({
            value: id,
            label: id === me?.id ? `${name} (you)` : name,
            mark: <Avatar id={id} name={name} />,
            count: count(cards, (card) => card.assignee?.id === id),
          })),
          {
            value: none,
            label: 'Unassigned',
            mark: <Unassigned />,
            count: count(cards, (card) => !card.assignee),
          },
        ]}
      />
      <FilterMenu
        label="Epic"
        {...(project.epics.length > 7 ? { find: 'Find an epic' } : {})}
        chosen={filters.epic}
        onChange={(epic) => set({ epic })}
        options={[
          ...project.epics.map(({ key, title }) => ({
            value: key,
            label: title,
            count: count(cards, (card) => card.parent?.key === key),
          })),
          { value: none, label: 'No epic', count: count(cards, (card) => !card.parent) },
        ]}
      />
      <FilterMenu
        label="Type"
        chosen={filters.type}
        onChange={(type) => set({ type: type as typeof filters.type })}
        options={types.map((type) => ({
          value: type,
          label: issueTypes[type],
          mark: <TypeIcon type={type} />,
        }))}
      />
      {active && (
        <Button kind="subtle" onClick={() => set({ search: '', assignee: [], epic: [], type: [] })}>
          Clear filters
        </Button>
      )}
      {children}
    </div>
  );
}
