import clsx from 'clsx';
import { Archive, ChevronRight, Ellipsis, Pencil, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useNavigate, useOutletContext } from 'react-router';
import { ApiError } from '../api/client';
import { formErrors } from '../api/errors';
import { useAddress, useProject, useUpdateProject, type Project } from '../api/queries';
import { IconButton } from '../components/button';
import { FormDialog } from '../components/dialog';
import { TextField } from '../components/field';
import { Mark } from '../components/identity';
import { Menu, MenuItem } from '../components/menu';
import { LoadProblem, PageNote } from '../components/notes';
import { useToast } from '../components/toast';
import { useTitle } from '../use-title';
import { NotFound } from './not-found';

export const useCurrentProject = () => useOutletContext<Project>();

export function ProjectLayout() {
  const project = useProject();
  if (project.error instanceof ApiError && project.error.status === 404) {
    return <NotFound what="project" />;
  }
  if (project.error && !project.data) {
    return <LoadProblem error={project.error} retry={() => void project.refetch()} />;
  }
  if (!project.data) return null;
  return (
    <div className="flex min-h-full flex-col">
      <ProjectHeader project={project.data} />
      <Outlet context={project.data} />
    </div>
  );
}

/** Board, Backlog, Issues, Time, Reports and Activity get tabs when their screens exist. */
function ProjectHeader({ project }: { project: Project }) {
  const { workspace } = useAddress();
  const [renaming, setRenaming] = useState(false);
  const canChange = project.permissions.includes('project.settings');
  const base = `/w/${workspace}/${project.key}`;
  return (
    <header
      className={clsx('flex flex-col gap-2 border-b border-line px-8 pt-5', !canChange && 'pb-4')}
    >
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-text-subtle">
        <Link to={`/w/${workspace}/projects`} className="rounded-4 hover:underline">
          Projects
        </Link>
        <ChevronRight size={16} aria-hidden />
      </nav>
      <div className="flex min-w-0 items-center gap-3">
        <Mark id={project.key} name={project.name} />
        <h1 className="truncate text-title-lg" title={project.name}>
          {project.name}
        </h1>
        {project.archived && (
          <span className="rounded-4 bg-bg-neutral px-1.5 py-0.5 text-label text-text-subtle">
            Archived
          </span>
        )}
        {canChange && <ProjectMenu project={project} onRename={() => setRenaming(true)} />}
      </div>
      {canChange && (
        <nav aria-label="Project" className="flex gap-5">
          <NavLink
            to={`${base}/settings`}
            className={({ isActive }) =>
              clsx(
                'flex h-10 items-center gap-1.5 border-b-2 px-1 text-body-md-strong',
                isActive
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-text-subtle hover:text-text-default',
              )
            }
          >
            <Settings2 size={16} aria-hidden />
            Settings
          </NavLink>
        </nav>
      )}
      {renaming && <RenameProject project={project} onClose={() => setRenaming(false)} />}
    </header>
  );
}

function ProjectMenu({ project, onRename }: { project: Project; onRename: () => void }) {
  const { workspace } = useAddress();
  const update = useUpdateProject();
  const toast = useToast();
  const navigate = useNavigate();
  const problem = (error: Error) =>
    toast({ problem: true, title: `${project.name} didn't change`, detail: error.message });
  const setArchived = async (archived: boolean) => {
    try {
      await update.mutateAsync({ archived });
    } catch (error) {
      return problem(error as Error);
    }
    if (!archived) return toast({ title: `${project.name} restored` });
    toast({
      title: `${project.name} archived`,
      detail: 'It no longer appears in lists. Nothing was deleted.',
      action: { label: 'Undo', run: () => void setArchived(false) },
    });
    void navigate(`/w/${workspace}/projects`);
  };
  return (
    <Menu trigger={<IconButton icon={Ellipsis} label="Project actions" />} label="Project actions">
      <MenuItem icon={Pencil} onSelect={onRename}>
        Rename project
      </MenuItem>
      {project.archived ? (
        <MenuItem icon={Archive} onSelect={() => void setArchived(false)}>
          Restore project
        </MenuItem>
      ) : (
        <MenuItem icon={Archive} danger onSelect={() => void setArchived(true)}>
          Archive project
        </MenuItem>
      )}
    </Menu>
  );
}

function RenameProject({ project, onClose }: { project: Project; onClose: () => void }) {
  const [name, setName] = useState(project.name);
  const update = useUpdateProject();
  const { fields, form } = formErrors(update.error, ['name']);
  return (
    <FormDialog
      open
      title="Rename project"
      submitLabel="Save name"
      onClose={onClose}
      onSubmit={() => update.mutate({ name }, { onSuccess: onClose })}
      busy={update.isPending}
      error={form}
    >
      <TextField
        label="Name"
        autoComplete="off"
        value={name}
        maxLength={80}
        onChange={(event) => setName(event.target.value)}
        error={fields.name}
        hint={`The key stays ${project.key}.`}
      />
    </FormDialog>
  );
}

/** Where a project opens until the board exists (phase 2). */
export function ProjectHome() {
  const project = useCurrentProject();
  useTitle(project.name);
  if (project.permissions.includes('project.settings'))
    return <Navigate to="settings/members" replace />;
  return (
    <PageNote title="Nothing here yet">
      You're in {project.name}. Its board and issues will appear here once they are ready.
    </PageNote>
  );
}
