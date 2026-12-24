import clsx from 'clsx';
import { useState } from 'react';
import { Link } from 'react-router';
import { useAddress, useProjects, useWorkspace, type ProjectSummary } from '../api/queries';
import { Button } from '../components/button';
import { Avatar, ClaudeMark, Mark } from '../components/identity';
import { LoadProblem, PageNote } from '../components/notes';
import { Search } from '../components/search';
import { pointsDone, SprintBar } from '../components/sprint';
import { rowStyle, Table, Th } from '../components/table';
import { useLayout } from '../layout/app-layout';
import { createdOn, timeAgo } from '../time';
import { useTitle } from '../use-title';

export function AllProjects() {
  const { data: workspace } = useWorkspace();
  useTitle('All projects', workspace?.name);
  const projects = useProjects();
  const { createProject } = useLayout();
  const [search, setSearch] = useState('');

  if (projects.error && !projects.data) {
    return <LoadProblem error={projects.error} retry={() => void projects.refetch()} />;
  }
  if (!projects.data) return null;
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

  const wanted = search.trim().toLocaleLowerCase();
  const found = projects.data.filter((project) =>
    `${project.name} ${project.key}`.toLocaleLowerCase().includes(wanted),
  );
  return (
    <div className="flex flex-col gap-5 p-8">
      <div className="flex items-center gap-4">
        <h1 className="flex-1 text-title-lg">All projects</h1>
        <Button onClick={createProject}>Create project</Button>
      </div>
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
