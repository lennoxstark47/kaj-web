import clsx from 'clsx';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  useAddress,
  useDrafts,
  useProjects,
  useWorkspace,
  type DraftSummary,
  type ProjectSummary,
} from '../api/queries';
import { Button } from '../components/button';
import { Avatar, ClaudeMark, Mark } from '../components/identity';
import { LoadProblem, PageNote } from '../components/notes';
import { Search } from '../components/search';
import { TextLabel } from '../components/issue';
import { count, pointsDone, SprintBar } from '../components/sprint';
import { dashed } from '../components/suggestion';
import { rowStyle, Table, Th } from '../components/table';
import { useLayout } from '../layout/app-layout';
import { createdOn, dayOf, timeAgo } from '../time';
import { useTitle } from '../use-title';

export function AllProjects() {
  const { data: workspace } = useWorkspace();
  useTitle('All projects', workspace?.name);
  const projects = useProjects();
  const drafts = useDrafts();
  const { createProject } = useLayout();
  const [search, setSearch] = useState('');
  const { workspace: slug } = useAddress();
  const navigate = useNavigate();
  const importLink = workspace?.permissions.includes('project.import') && (
    <Button kind="secondary" onClick={() => void navigate(`/w/${slug}/projects/import`)}>
      Import project
    </Button>
  );

  if (projects.error && !projects.data) {
    return <LoadProblem error={projects.error} retry={() => void projects.refetch()} />;
  }
  if (!projects.data) return null;
  const yours = drafts.data ?? [];
  if (projects.data.length === 0 && yours.length === 0) {
    return (
      <PageNote
        title="No projects yet"
        action={
          <div className="flex gap-2">
            <Button onClick={createProject}>Create project</Button>
            {importLink}
          </div>
        }
      >
        Create the first one, or ask a project manager to add you to theirs.
      </PageNote>
    );
  }

  const wanted = search.trim().toLocaleLowerCase();
  const found = projects.data.filter((project) =>
    `${project.name} ${project.key}`.toLocaleLowerCase().includes(wanted),
  );
  return (
    <div className="flex flex-col gap-5 p-8">
      <div className="flex items-center gap-4">
        <h1 className="flex-1 text-title-lg">All projects</h1>
        {importLink}
        <Button onClick={createProject}>Create project</Button>
      </div>
      {yours.length > 0 && (
        <ul aria-label="Your drafts" className="flex flex-col gap-2">
          {yours.map((draft) => (
            <Draft key={draft.id} draft={draft} />
          ))}
        </ul>
      )}
      <Search label="Search projects" value={search} onChange={setSearch} className="w-50" />
      <p role="status" className={found.length > 0 ? 'sr-only' : 'text-text-subtle'}>
        {found.length > 0
          ? `${found.length} ${found.length === 1 ? 'project' : 'projects'}`
          : `No projects match “${search.trim()}”.`}
      </p>
      {found.length > 0 && (
        <Table
          label="Projects"
          minWidth="min-w-250"
          head={
            <>
              <Th>Project</Th>
              <Th className="w-40">Lead</Th>
              <Th className="w-[110px]">Open issues</Th>
              <Th className="w-[330px]">Current sprint</Th>
              <Th className="w-[170px]">Last change</Th>
            </>
          }
        >
          {found.map((project) => (
            <Row key={project.id} project={project} />
          ))}
        </Table>
      )}
    </div>
  );
}

const states: Record<DraftSummary['state'], (draft: DraftSummary) => string> = {
  reading: () => 'Kaj is reading the documents',
  ready: ({ issues, expiresAt }) => `${count(issues, 'issue')}, kept until ${dayOf(expiresAt)}`,
  failed: () => 'Kaj couldn’t draft it',
};

/** A project that doesn't exist yet. Only the person who drafted it sees it. */
function Draft({ draft }: { draft: DraftSummary }) {
  const { workspace } = useAddress();
  return (
    <li
      className={clsx(
        'relative flex min-h-12 flex-wrap items-center gap-x-3 rounded-8 px-4 py-2 hover:bg-brand-50 has-focus-visible:shadow-[inset_0_0_0_2px_var(--color-brand-600)]',
        dashed,
      )}
    >
      <Link
        to={`/w/${workspace}/projects/drafts/${draft.id}`}
        className="min-w-0 truncate text-body-md-strong after:absolute after:inset-0 focus-visible:shadow-none"
      >
        {draft.name}
      </Link>
      <span className="text-body-sm text-text-subtle">{draft.key}</span>
      <TextLabel>Draft</TextLabel>
      <span className="text-body-sm text-text-subtle">{states[draft.state](draft)}</span>
    </li>
  );
}

function Row({ project }: { project: ProjectSummary }) {
  const { workspace } = useAddress();
  const { lastChange } = project;
  return (
    <tr
      className={clsx(
        rowStyle,
        'relative h-15 hover:bg-brand-50 has-focus-visible:shadow-[inset_0_0_0_2px_var(--color-brand-600)]',
      )}
    >
      <td className="px-4">
        <div className="flex items-center gap-3">
          <Mark id={project.key} name={project.name} />
          <div className="flex min-w-0 flex-col">
            {/* The link covers the whole row. */}
            <Link
              to={`/w/${workspace}/${project.key}`}
              title={project.name}
              className="truncate text-body-md-strong after:absolute after:inset-0 focus-visible:shadow-none"
            >
              {project.name}
            </Link>
            <span className="text-body-sm text-text-subtle">{project.key}</span>
          </div>
        </div>
      </td>
      <td className="pl-4">
        <div className="flex items-center gap-3">
          <Avatar id={project.lead.id} name={project.lead.name} />
          <span className="truncate" title={project.lead.name}>
            {project.lead.name}
          </span>
        </div>
      </td>
      <td className="px-4 tabular-nums">{project.openIssues}</td>
      <td className="px-4 text-text-subtle">
        {project.sprint ? (
          <div className="flex items-center gap-3">
            <span className="min-w-0 truncate text-text-default" title={project.sprint.name}>
              {project.sprint.name}
            </span>
            <SprintBar sprint={project.sprint} className="w-30 shrink-0" />
            <span className="shrink-0 text-body-sm tabular-nums">{pointsDone(project.sprint)}</span>
          </div>
        ) : (
          'No sprint started'
        )}
      </td>
      <td className="px-4 text-text-subtle">
        <div className="flex items-center gap-3">
          {lastChange.throughClaude && <ClaudeMark size={20} />}
          {lastChange.action === 'project.created'
            ? createdOn(lastChange.at)
            : timeAgo(lastChange.at)}
        </div>
      </td>
    </tr>
  );
}
