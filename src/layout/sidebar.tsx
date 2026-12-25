import clsx from 'clsx';
import { House, LayoutGrid, Link, Plus, Settings2, User, type LucideIcon } from 'lucide-react';
import { NavLink } from 'react-router';
import { useProjects, type Workspace } from '../api/queries';
import { Mark } from '../components/identity';

const itemStyle = ({ isActive }: { isActive: boolean }) =>
  clsx(
    'flex h-9 shrink-0 items-center rounded-6 pr-2 text-body-md-strong',
    isActive ? 'bg-brand-100 text-brand-700' : 'text-text-subtle hover:bg-bg-hover',
  );

function NavItem({ to, icon: Icon, children }: { to: string; icon: LucideIcon; children: string }) {
  return (
    // Only in small letters, because a project's key can be SETTINGS.
    <NavLink to={to} caseSensitive className={(state) => clsx(itemStyle(state), 'gap-3 pl-2')}>
      <Icon size={16} aria-hidden />
      {children}
    </NavLink>
  );
}

export function Sidebar({
  workspace,
  onCreateProject,
}: {
  workspace: Workspace;
  onCreateProject: () => void;
}) {
  const { data: projects = [] } = useProjects();
  const base = `/w/${workspace.slug}`;
  return (
    <nav
      aria-label="Main"
      className="flex w-62 shrink-0 flex-col gap-1 overflow-y-auto border-r border-line bg-bg-surface px-3 py-4"
    >
      <NavItem to={`${base}/home`} icon={House}>
        Home
      </NavItem>
      <NavItem to={`${base}/my-issues`} icon={User}>
        My issues
      </NavItem>
      <NavItem to={`${base}/projects`} icon={LayoutGrid}>
        All projects
      </NavItem>
      <div className="flex items-center pt-4 pb-1 pl-2">
        <h2 className="flex-1 text-body-sm-strong text-text-subtlest">Projects</h2>
        <button
          type="button"
          aria-label="Create project"
          title="Create project"
          onClick={onCreateProject}
          className="-m-1 rounded-4 p-1 text-text-subtle hover:bg-bg-neutral"
        >
          <Plus size={16} aria-hidden />
        </button>
      </div>
      {projects.map((project) => (
        <NavLink
          key={project.id}
          to={`${base}/${project.key}`}
          title={project.name}
          className={(state) => clsx(itemStyle(state), 'gap-2 pl-1.5')}
        >
          <Mark id={project.key} name={project.name} size={20} />
          <span className="truncate">{project.name}</span>
        </NavLink>
      ))}
      <div className="flex-1" />
      <div className="h-px shrink-0 bg-line" />
      <NavItem to={`${base}/claude`} icon={Link}>
        Claude connection
      </NavItem>
      {workspace.permissions.includes('people.manage') && (
        <NavItem to={`${base}/settings`} icon={Settings2}>
          Workspace settings
        </NavItem>
      )}
    </nav>
  );
}
