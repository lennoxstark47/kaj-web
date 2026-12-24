import { Copy } from 'lucide-react';
import { Link } from 'react-router';
import {
  useAddress,
  useClaudeChanges,
  useIssueList,
  useMe,
  useProjects,
  useWorkspace,
  type IssueRow,
  type ProjectSummary,
} from '../api/queries';
import { Button } from '../components/button';
import { useMinute } from '../components/claude-note';
import { issuePath, useCopy } from '../components/copy';
import { ClaudeMark, Mark } from '../components/identity';
import { Count, PriorityIcon, StatusLabel, TypeIcon } from '../components/issue';
import { LoadProblem, PageNote } from '../components/notes';
import { count, pointsDone, SprintBar } from '../components/sprint';
import { useLayout } from '../layout/app-layout';
import { greeting, timeWithClock, today } from '../time';
import { useTitle } from '../use-title';
import { describeGroup, groupChanges } from './activity/groups';

const prompt = 'What should I work on next in Kaj?';

/** "Sprint 6 in Medicine delivery ends in 7 days." About the sprint that ends first. */
export function sprintNews(projects: Pick<ProjectSummary, 'name' | 'sprint'>[]) {
  const [next] = projects
    .flatMap(({ name, sprint }) =>
      sprint && sprint.daysLeft !== null
        ? [{ name, sprint: sprint.name, days: sprint.daysLeft }]
        : [],
    )
    .sort((a, b) => a.days - b.days);
  if (!next) return '';
  const { days } = next;
  const when =
    days < 0
      ? `was due to end ${count(-days, 'day')} ago`
      : days === 0
        ? 'ends today'
        : days === 1
          ? 'ends tomorrow'
          : `ends in ${days} days`;
  return `${next.sprint} in ${next.name} ${when}.`;
}

export function Home() {
  const { data: workspace } = useWorkspace();
  useTitle('Home', workspace?.name);
  const { data: me } = useMe();
  const projects = useProjects();
  const { createProject } = useLayout();
  if (projects.error && !projects.data) {
    return <LoadProblem error={projects.error} retry={() => void projects.refetch()} />;
  }
  if (!projects.data || !me) return null;
  if (projects.data.length === 0) {
    return (
      <PageNote
        title="No projects yet"
        action={<Button onClick={createProject}>Create project</Button>}
      >
        Create the first one, or ask a project manager to add you to theirs.
      </PageNote>
    );
  }
  return (
    <div className="flex flex-col gap-6 p-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-title-lg">
          {greeting()}, {me.name.split(' ')[0]}
        </h1>
        <p className="text-text-subtle">
          {today()}. {sprintNews(projects.data)}
        </p>
      </div>
      <ul
        aria-label="Your projects"
        className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4"
      >
        {projects.data.map((project) => (
          <ProjectCard key={project.id} project={project} />
        ))}
      </ul>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <MyWork projects={projects.data} />
        <ClaudeForYou projects={projects.data} />
      </div>
    </div>
  );
}

function ProjectCard({ project }: { project: ProjectSummary }) {
  const { workspace } = useAddress();
  const { sprint } = project;
  return (
    <li className="relative flex flex-col gap-4 rounded-8 bg-bg-raised p-4 shadow-raised hover:bg-brand-50 has-focus-visible:shadow-focus">
      <div className="flex items-center gap-3">
        <Mark id={project.key} name={project.name} size={40} />
        <div className="flex min-w-0 flex-col">
          <h2 className="truncate text-title-sm">
            <Link
              to={`/w/${workspace}/${project.key}`}
              title={project.name}
              className="after:absolute after:inset-0 focus-visible:shadow-none"
            >
              {project.name}
            </Link>
          </h2>
          <span className="text-body-sm text-text-subtle">{project.key}</span>
        </div>
      </div>
      <div className="flex min-h-11 flex-col gap-2">
        {sprint ? (
          <>
            <div className="flex gap-3 text-body-sm">
              <span className="min-w-0 flex-1 truncate text-body-sm-strong">{sprint.name}</span>
              <span className="text-text-subtle tabular-nums">{pointsDone(sprint)}</span>
            </div>
            <SprintBar sprint={sprint} />
          </>
        ) : (
          <>
            <span className="text-body-sm-strong">No sprint yet</span>
            <span className="text-body-sm text-text-subtle">
              {project.openIssues > 0
                ? 'Plan one in the backlog'
                : 'Add issues to plan the first one'}
            </span>
          </>
        )}
      </div>
      <div className="flex items-center border-t border-line pt-3">
        <span className="flex-1 text-body-sm text-text-subtle">My open issues</span>
        <Count>{project.myOpenIssues}</Count>
      </div>
    </li>
  );
}

function MyWork({ projects }: { projects: ProjectSummary[] }) {
  const { workspace } = useAddress();
  const list = useIssueList({
    assignee: ['me'],
    category: ['todo', 'active'],
    sort: 'priority',
    limit: 8,
  });
  const page = list.data?.pages[0];
  return (
    <section
      aria-labelledby="my-work"
      className="min-w-0 flex-1 overflow-hidden rounded-8 border border-line"
    >
      <div className="flex items-center gap-2 p-4">
        <h2 id="my-work" className="text-title-sm">
          Assigned to me
        </h2>
        {page && <Count label={page.total === 1 ? 'issue' : 'issues'}>{page.total}</Count>}
        <Link
          to={`/w/${workspace}/my-issues`}
          className="ml-auto rounded-4 text-body-md-strong text-brand-600 hover:underline"
        >
          See all
        </Link>
      </div>
      {list.error && !page && (
        <p className="border-t border-line p-4 text-text-subtle">{list.error.message}</p>
      )}
      {page?.total === 0 && (
        <p className="border-t border-line p-4 text-text-subtle">
          Nothing open is assigned to you.
        </p>
      )}
      <ul>
        {page?.issues.map((issue) => (
          <MyIssue key={issue.key} issue={issue} projects={projects} />
        ))}
      </ul>
    </section>
  );
}

function MyIssue({ issue, projects }: { issue: IssueRow; projects: ProjectSummary[] }) {
  const { workspace } = useAddress();
  const key = issue.key.split('-')[0]!;
  const project = projects.find((item) => item.key === key);
  return (
    <li className="relative flex h-13 items-center gap-3 border-t border-line px-4 hover:bg-brand-50 has-focus-visible:shadow-[inset_0_0_0_2px_var(--color-brand-600)]">
      <TypeIcon type={issue.type} named />
      <div className="flex min-w-0 flex-1 flex-col">
        <Link
          to={issuePath(workspace, issue.key)}
          title={issue.title}
          className="truncate after:absolute after:inset-0 focus-visible:shadow-none"
        >
          {issue.title}
        </Link>
        <span className="truncate text-body-sm text-text-subtle">
          {issue.key} in {project?.name ?? key}
        </span>
      </div>
      <StatusLabel status={issue.status} all={project?.statuses ?? [issue.status]} />
      <PriorityIcon priority={issue.priority} named />
    </li>
  );
}

function ClaudeForYou({ projects }: { projects: ProjectSummary[] }) {
  const { workspace } = useAddress();
  const { data: changes } = useClaudeChanges();
  const copy = useCopy();
  useMinute();
  const groups = groupChanges(changes ?? []).slice(0, 4);
  return (
    <section
      aria-labelledby="claude-did"
      className="flex flex-col gap-4 rounded-8 border border-line p-4 lg:w-90 lg:shrink-0"
    >
      <h2 id="claude-did" className="text-title-sm">
        Claude did this for you
      </h2>
      {changes && groups.length === 0 && (
        <p className="text-text-subtle">
          Nothing yet. What Claude changes on your behalf appears here.
        </p>
      )}
      {groups.length > 0 && (
        <ul className="flex flex-col gap-4">
          {groups.map((group) => {
            const words = describeGroup(group);
            const keys = new Set(group.changes.map((change) => change.project));
            const [key] = keys;
            const named = words.some((word) => typeof word !== 'string');
            const place =
              !named && keys.size === 1 ? projects.find((item) => item.key === key)?.name : null;
            return (
              <li key={group.id} className="flex gap-3">
                <ClaudeMark />
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="wrap-anywhere">
                    {words.map((word, index) =>
                      typeof word === 'string' ? (
                        index === 0 ? (
                          word.charAt(0).toUpperCase() + word.slice(1)
                        ) : (
                          word
                        )
                      ) : (
                        <Link
                          key={index}
                          to={issuePath(workspace, word.issue)}
                          title={group.changes[0]!.issue?.title}
                          className="rounded-4 hover:underline"
                        >
                          {word.issue}
                        </Link>
                      ),
                    )}
                    {place && ` in ${place}`}
                  </p>
                  <time dateTime={group.at} className="text-body-sm text-text-subtle">
                    {timeWithClock(group.at)}
                  </time>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-col items-start gap-2 rounded-6 bg-bg-sunken p-3">
        <p>{prompt}</p>
        <button
          type="button"
          onClick={() => void copy(prompt, 'Prompt')}
          className="flex items-center gap-1.5 rounded-4 text-body-sm-strong text-brand-600 hover:underline"
        >
          <Copy size={16} aria-hidden />
          Copy prompt
        </button>
      </div>
    </section>
  );
}
