import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  backlogId,
  useAddress,
  useIssueList,
  useMe,
  useMembers,
  useProjects,
  useSprints,
  type IssueFilters,
  type IssueRow,
  type IssueType,
  type Priority,
  type Project,
  type Status,
} from '../../api/queries';
import { Button } from '../../components/button';
import { useMinute } from '../../components/claude-note';
import { issuePath } from '../../components/copy';
import { FilterMenu } from '../../components/filter-menu';
import { Avatar, ClaudeMark, Mark, Unassigned } from '../../components/identity';
import {
  issueTypes,
  ParentLabel,
  priorities,
  PriorityIcon,
  StatusLabel,
  TypeIcon,
} from '../../components/issue';
import { LoadProblem } from '../../components/notes';
import { Search } from '../../components/search';
import { count } from '../../components/sprint';
import { timeShort, timeWithClock } from '../../time';
import { useTitle } from '../../use-title';
import { none } from '../board/filters';
import { useCurrentProject } from '../project';

type Scope = 'project' | 'mine' | 'everywhere';
const lists = ['status', 'assignee', 'type', 'priority', 'epic', 'sprint'] as const;
type Lists = Record<(typeof lists)[number], string[]>;
type Filters = Lists & { search: string };

/** Stands for every status that isn't finished. */
const open = 'open';
/** In the address when even "Open" was taken off. */
const any = 'any';

/** The filters live in the address, so a view can be shared. Without a status there, open ones show. */
function useListFilters(usual: string[]) {
  const [params, setParams] = useSearchParams();
  const read = (name: string) => params.getAll(name).filter(Boolean);
  const chosen = Object.fromEntries(lists.map((name) => [name, read(name)])) as Lists;
  const filters: Filters = {
    ...chosen,
    status: chosen.status.length > 0 ? chosen.status.filter((status) => status !== any) : usual,
    search: params.get('q') ?? '',
  };
  const set = (changes: Partial<Filters>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        const { search, ...rest } = changes;
        if (search !== undefined) next.delete('q');
        if (search) next.set('q', search);
        for (const [name, values] of Object.entries(rest)) {
          next.delete(name);
          const isUsual = name === 'status' && values.join() === usual.join();
          if (isUsual) continue;
          for (const value of values) next.append(name, value);
          if (name === 'status' && values.length === 0) next.set(name, any);
        }
        return next;
      },
      { replace: true },
    );
  const active = filters.search !== '' || lists.some((name) => chosen[name].length > 0);
  const clear = () => setParams({}, { replace: true });
  return { filters, set, clear, active };
}

/** Waits for a pause in typing, so that not every letter is a search. */
function usePause(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 200);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

const categories: { value: Status['category']; label: string }[] = [
  { value: 'todo', label: 'To do' },
  { value: 'active', label: 'In progress' },
  { value: 'done', label: 'Done' },
];

/** What to ask the server for. Projects name their statuses themselves, so across projects it is by category. */
function toQuery(filters: Filters, search: string, scope: Scope, project?: Project): IssueFilters {
  const { status, assignee, type, priority, epic, sprint } = filters;
  const isOpen = (category: string) => category !== 'done';
  const statusFilter = project
    ? {
        status: [
          ...new Set(
            status.flatMap((name) =>
              name === open
                ? project.statuses.filter((item) => isOpen(item.category)).map((item) => item.name)
                : [name],
            ),
          ),
        ],
      }
    : {
        category: [
          ...new Set(
            status.flatMap((name) =>
              name === open
                ? (['todo', 'active'] as const)
                : categories.filter((item) => item.value === name).map((item) => item.value),
            ),
          ),
        ],
      };
  return {
    ...(search.trim() && { query: search.trim() }),
    ...(project && { project: project.key }),
    ...(status.length > 0 && statusFilter),
    ...(scope === 'mine' ? { assignee: ['me'] } : assignee.length > 0 && { assignee }),
    ...(type.length > 0 && { type: type as IssueType[] }),
    ...(priority.length > 0 && { priority: priority as Priority[] }),
    ...(epic.length > 0 && { epic }),
    ...(sprint.length > 0 && { sprint }),
    // With words to look for, the closest match comes first.
    sort: search.trim() ? 'relevance' : 'priority',
  };
}

export function IssuesPage() {
  const project = useCurrentProject();
  useTitle('Issues', project.name);
  return (
    <div className="px-8 pt-4 pb-8">
      <IssueList scope="project" project={project} />
    </div>
  );
}

export function MyIssues() {
  useTitle('My issues');
  return (
    <div className="flex flex-col gap-5 p-8">
      <h1 className="text-title-lg">My issues</h1>
      <IssueList scope="mine" />
    </div>
  );
}

/** Where the search in the top bar leads. */
export function AllIssues() {
  useTitle('All issues');
  return (
    <div className="flex flex-col gap-5 p-8">
      <h1 className="text-title-lg">All issues</h1>
      <IssueList scope="everywhere" />
    </div>
  );
}

function IssueList({ scope, project }: { scope: Scope; project?: Project }) {
  // A search across everything is often for something finished.
  const { filters, set, clear, active } = useListFilters(scope === 'everywhere' ? [] : [open]);
  const search = usePause(filters.search);
  const list = useIssueList(toQuery(filters, search, scope, project));
  useMinute();
  const pages = list.data?.pages;
  const issues = pages?.flatMap((page) => page.issues) ?? [];
  const total = pages?.[0]?.total;
  if (list.error && !list.data) {
    return <LoadProblem error={list.error} retry={() => void list.refetch()} />;
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Search
          label="Search issues"
          value={filters.search}
          onChange={(text) => set({ search: text })}
          className="w-50"
        />
        <StatusFilter project={project} chosen={filters.status} set={set} />
        {scope !== 'mine' && (
          <AssigneeFilter
            project={project}
            chosen={filters.assignee}
            set={set}
            counts={pages?.[0]?.people ?? []}
          />
        )}
        <FilterMenu
          label="Type"
          chosen={filters.type}
          onChange={(type) => set({ type })}
          options={(['story', 'task', 'bug', 'epic', 'subtask'] as const).map((type) => ({
            value: type,
            label: issueTypes[type],
            mark: <TypeIcon type={type} />,
          }))}
        />
        <FilterMenu
          label="Priority"
          chosen={filters.priority}
          onChange={(priority) => set({ priority })}
          options={(Object.keys(priorities) as Priority[]).map((priority) => ({
            value: priority,
            label: priorities[priority],
            mark: <PriorityIcon priority={priority} />,
          }))}
        />
        {project && (
          <>
            <FilterMenu
              label="Epic"
              {...(project.epics.length > 7 ? { find: 'Find an epic' } : {})}
              chosen={filters.epic}
              onChange={(epic) => set({ epic })}
              options={project.epics.map(({ key, title }) => ({ value: key, label: title }))}
            />
            <SprintFilter chosen={filters.sprint} set={set} />
          </>
        )}
        {active && (
          <Button kind="subtle" onClick={clear}>
            Clear filters
          </Button>
        )}
        <p role="status" className="ml-auto text-text-subtle tabular-nums">
          {total !== undefined && count(total, 'issue')}
        </p>
      </div>
      {total === 0 ? (
        <p className="py-10 text-center text-text-subtle">
          {active
            ? 'No issues match these filters.'
            : scope === 'mine'
              ? 'Nothing open is assigned to you.'
              : 'No open issues.'}
        </p>
      ) : (
        issues.length > 0 && <IssueTable issues={issues} scope={scope} />
      )}
      {list.hasNextPage && (
        <Button
          kind="secondary"
          className="self-start"
          busy={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          Show more
        </Button>
      )}
    </div>
  );
}

type FilterProps = { chosen: string[]; set: (changes: Partial<Filters>) => void };

function StatusFilter({ project, chosen, set }: FilterProps & { project: Project | undefined }) {
  return (
    <FilterMenu
      label="Status"
      chosen={chosen}
      onChange={(status) => set({ status })}
      // The usual choice is named, and isn't marked as a filter someone added.
      {...(chosen.join() === open ? { usual: 'Open' } : {})}
      options={[
        { value: open, label: 'Open' },
        ...(project
          ? project.statuses.map((status) => ({
              value: status.name,
              label: status.name,
            }))
          : categories),
      ]}
    />
  );
}

function AssigneeFilter({
  project,
  chosen,
  set,
  counts,
}: FilterProps & {
  project: Project | undefined;
  counts: { id: string | null; issues: number }[];
}) {
  const { data: me } = useMe();
  const { data: members = [] } = useMembers();
  const issuesOf = (id: string | null) => counts.find((row) => row.id === id)?.issues ?? 0;
  // In a project, only the people with issues there. Someone chosen stays, to be taken off again.
  const people = members.filter(
    ({ id, active }) => issuesOf(id) > 0 || chosen.includes(id) || (!project && active),
  );
  return (
    <FilterMenu
      label="Assignee"
      find="Find a person"
      chosen={chosen}
      onChange={(assignee) => set({ assignee })}
      options={[
        ...people.map(({ id, name }) => ({
          value: id,
          label: id === me?.id ? `${name} (you)` : name,
          mark: <Avatar id={id} name={name} />,
          count: issuesOf(id),
        })),
        { value: none, label: 'Unassigned', mark: <Unassigned />, count: issuesOf(null) },
      ]}
    />
  );
}

function SprintFilter({ chosen, set }: FilterProps) {
  const { data: sprints = [] } = useSprints();
  return (
    <FilterMenu
      label="Sprint"
      {...(sprints.length > 7 ? { find: 'Find a sprint' } : {})}
      chosen={chosen}
      onChange={(sprint) => set({ sprint })}
      options={[
        ...sprints.map(({ name, state }) => ({
          value: name,
          label: state === 'active' ? `${name} (active)` : name,
        })),
        { value: backlogId, label: 'Backlog' },
      ]}
    />
  );
}

const cell = 'border-r border-line px-2 last:border-r-0';

function IssueTable({ issues, scope }: { issues: IssueRow[]; scope: Scope }) {
  const heads: [string, string][] = [
    ['Type', 'w-12'],
    ['Key', 'w-19'],
    ['Title', ''],
    ['Epic', 'w-29'],
    ['Status', 'w-29'],
    scope === 'mine' ? ['Project', 'w-45'] : ['Assignee', 'w-37'],
    ['Priority', 'w-28'],
    ['Points', 'w-16'],
    ['Updated', 'w-23'],
  ];
  return (
    <div className="overflow-x-auto rounded-8 border border-line">
      <table aria-label="Issues" className="w-full min-w-250 table-fixed border-collapse text-left">
        <thead className="bg-bg-sunken text-body-sm-strong text-text-subtle">
          <tr className="h-9 border-b border-line">
            {heads.map(([name, width]) => (
              <th key={name} scope="col" className={`${cell} ${width} text-body-sm-strong`}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {issues.map((issue) => (
            <Row key={issue.key} issue={issue} scope={scope} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ issue, scope }: { issue: IssueRow; scope: Scope }) {
  const { workspace } = useAddress();
  const { data: projects = [] } = useProjects();
  const { assignee } = issue;
  const projectKey = issue.key.split('-')[0]!;
  const its = projects.find(({ key }) => key === projectKey);
  return (
    <tr className="relative h-[41px] border-b border-line last:border-b-0 hover:bg-brand-50 has-focus-visible:shadow-[inset_0_0_0_2px_var(--color-brand-600)]">
      <td className={cell}>
        <TypeIcon type={issue.type} named />
      </td>
      <td className={`${cell} text-body-sm-strong whitespace-nowrap text-text-subtlest`}>
        {issue.key}
      </td>
      <td className={cell}>
        <div className="flex items-center gap-2">
          <Link
            to={issuePath(workspace, issue.key)}
            title={issue.title}
            className="min-w-0 flex-1 truncate after:absolute after:inset-0 focus-visible:shadow-none"
          >
            {issue.title}
          </Link>
          {issue.claude && <ClaudeMark size={20} />}
        </div>
      </td>
      <td className={cell}>
        <div className="flex">
          <ParentLabel parent={issue.parent} />
        </div>
      </td>
      <td className={cell}>
        <div className="flex">
          <StatusLabel status={issue.status} all={its?.statuses ?? [issue.status]} />
        </div>
      </td>
      <td className={cell}>
        <div className="flex items-center gap-2">
          {scope === 'mine' ? (
            <>
              <Mark id={projectKey} name={its?.name ?? projectKey} size={20} />
              <span className="truncate">{its?.name ?? projectKey}</span>
            </>
          ) : (
            <>
              {assignee ? <Avatar id={assignee.id} name={assignee.name} /> : <Unassigned />}
              <span title={assignee?.name} className={assignee ? 'truncate' : 'text-text-subtle'}>
                {assignee?.name ?? 'Unassigned'}
              </span>
            </>
          )}
        </div>
      </td>
      <td className={cell}>
        <div className="flex items-center gap-2">
          <PriorityIcon priority={issue.priority} />
          {priorities[issue.priority]}
        </div>
      </td>
      <td className={`${cell} tabular-nums`}>{issue.points}</td>
      <td className={`${cell} text-body-sm whitespace-nowrap text-text-subtle`}>
        <time dateTime={issue.updatedAt} title={timeWithClock(issue.updatedAt)}>
          {timeShort(issue.updatedAt)}
        </time>
      </td>
    </tr>
  );
}
