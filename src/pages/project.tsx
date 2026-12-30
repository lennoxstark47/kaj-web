import clsx from 'clsx';
import {
  Activity,
  Archive,
  ChartColumn,
  ChevronRight,
  Clock,
  Columns3,
  Download,
  Ellipsis,
  Layers,
  List,
  Pencil,
  Settings2,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useOutletContext } from 'react-router';
import { ApiError } from '../api/client';
import { formErrors } from '../api/errors';
import {
  useAddress,
  useProject,
  useUpdateProject,
  useWorkspace,
  type Project,
} from '../api/queries';
import { IconButton } from '../components/button';
import { FormDialog } from '../components/dialog';
import { TextField } from '../components/field';
import { Mark } from '../components/identity';
import { Menu, MenuItem } from '../components/menu';
import { LoadProblem } from '../components/notes';
import { TimeNotice } from '../components/time-notice';
import { useToast } from '../components/toast';
import { ExportProject } from './moves/export';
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
    <div className="flex h-full flex-col">
      <ProjectHeader project={project.data} />
      <TimeNotice key={project.data.key} project={project.data} />
      <Outlet context={project.data} />
    </div>
  );
}

function ProjectHeader({ project }: { project: Project }) {
  const { workspace } = useAddress();
  const { data: about } = useWorkspace();
  const [renaming, setRenaming] = useState(false);
  const [exporting, setExporting] = useState(false);
  const canChange = project.permissions.includes('project.settings');
  const base = `/w/${workspace}/${project.key}`;
  return (
    <header className="flex shrink-0 flex-col gap-2 border-b border-line px-8 pt-5">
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
        {canChange && (
          <ProjectMenu
            project={project}
            onRename={() => setRenaming(true)}
            onExport={
              about?.permissions.includes('project.export') ? () => setExporting(true) : null
            }
          />
        )}
      </div>
      <nav aria-label="Project" className="flex gap-5">
        <Tab to={`${base}/board`} icon={Columns3}>
          Board
        </Tab>
        <Tab to={`${base}/backlog`} icon={Layers}>
          Backlog
        </Tab>
        <Tab to={`${base}/issues`} icon={List}>
          Issues
        </Tab>
        {project.permissions.includes('time.log_own') && (
          <Tab to={`${base}/time`} icon={Clock}>
            Time
          </Tab>
        )}
        {project.permissions.includes('report.view') && (
          <Tab to={`${base}/reports`} icon={ChartColumn}>
            Reports
          </Tab>
        )}
        <Tab to={`${base}/activity`} icon={Activity}>
          Activity
        </Tab>
        {canChange && (
          <Tab to={`${base}/settings`} icon={Settings2}>
            Settings
          </Tab>
        )}
      </nav>
      {renaming && <RenameProject project={project} onClose={() => setRenaming(false)} />}
      {exporting && <ExportProject project={project} onClose={() => setExporting(false)} />}
    </header>
  );
}

function Tab({ to, icon: Icon, children }: { to: string; icon: LucideIcon; children: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        clsx(
          'flex h-10 items-center gap-1.5 border-b-2 px-1 text-body-md-strong',
          isActive
            ? 'border-brand-600 text-brand-700'
            : 'border-transparent text-text-subtle hover:text-text-default',
        )
      }
    >
      <Icon size={16} aria-hidden />
      {children}
    </NavLink>
  );
}

function ProjectMenu({
  project,
  onRename,
  onExport,
}: {
  project: Project;
  onRename: () => void;
  /** Only for admins of the workspace. */
  onExport: (() => void) | null;
}) {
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
      {onExport && (
        <MenuItem icon={Download} onSelect={onExport}>
          Export project
        </MenuItem>
      )}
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
