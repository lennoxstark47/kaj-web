import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  LogOut,
  Monitor,
  Moon,
  PanelLeft,
  Plus,
  Settings2,
  Sun,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api/client';
import {
  useMe,
  useProjects,
  useSetTheme,
  useTokens,
  workspacesQuery,
  type Workspace,
} from '../api/queries';
import { Button, IconButton } from '../components/button';
import { Avatar, ClaudeMark, Logo, Mark } from '../components/identity';
import { Menu, MenuChoice, MenuDivider, MenuHeading, MenuItem } from '../components/menu';
import { useToast } from '../components/toast';
import { workspaceRoleLabel } from '../roles';
import { useCreateIssueDialog } from './app-layout';
import { GlobalSearch } from './global-search';

type Props = { workspace: Workspace; sidebarOpen: boolean; onToggleSidebar: () => void };

export function TopBar({ workspace, sidebarOpen, onToggleSidebar }: Props) {
  const navigate = useNavigate();
  const settings = `/w/${workspace.slug}/settings/people`;
  const { data: projects = [] } = useProjects();
  const canCreate = projects.some((project) => project.permissions.includes('issue.write'));
  const createIssue = useCreateIssueDialog();
  const managesPeople = workspace.permissions.includes('people.manage');
  return (
    <header className="flex h-14 shrink-0 items-center gap-4 border-b border-line bg-bg-surface pr-4 pl-3">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <IconButton
          icon={PanelLeft}
          label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          aria-expanded={sidebarOpen}
          onClick={onToggleSidebar}
        />
        <Link
          to={`/w/${workspace.slug}/home`}

          className="rounded-8"
        >
          <Logo />
        </Link>
        <span aria-hidden className="h-5 w-px bg-line" />
        <WorkspaceSwitcher workspace={workspace} settings={managesPeople ? settings : null} />
      </div>
      <div className="flex min-w-0 flex-[0_1_500px] items-center gap-2">
        <GlobalSearch key={workspace.slug} workspace={workspace.slug} />
        {canCreate && (
          <Button icon={Plus} onClick={() => createIssue()}>
            Create
          </Button>
        )}
      </div>
      <div className="flex flex-1 shrink-0 items-center justify-end gap-2">
        <ClaudeStatus workspace={workspace} />
        {managesPeople && (
          <IconButton
            icon={Settings2}
            label="Workspace settings"
            onClick={() => void navigate(settings)}
          />
        )}
        <ProfileMenu />
      </div>
    </header>
  );
}

function ClaudeStatus({ workspace }: { workspace: Workspace }) {
  const { data: tokens } = useTokens();
  if (!tokens) return null;
  const connected = workspace.mcpEnabled && tokens.some((token) => !token.expired);
  return (
    <Link
      to={`/w/${workspace.slug}/claude`}
      className="flex h-8 items-center gap-2 rounded-6 border border-line pr-2.5 pl-1 text-body-md-strong whitespace-nowrap hover:bg-bg-hover"
    >
      <ClaudeMark named={false} />
      {connected ? 'Claude connected' : 'Connect Claude'}
    </Link>
  );
}

function WorkspaceSwitcher({
  workspace,
  settings,
}: {
  workspace: Workspace;
  settings: string | null;
}) {
  const navigate = useNavigate();
  const { data: all = [] } = useQuery(workspacesQuery);
  if (all.length < 2) {
    return (
      <span className="truncate px-2 text-body-md-strong text-text-subtle">{workspace.name}</span>
    );
  }
  return (
    <Menu
      className="w-72"
      label="Workspaces"
      trigger={
        <button
          type="button"
          className="flex h-8 min-w-0 items-center gap-1.5 rounded-6 px-2 text-body-md-strong text-text-subtle hover:bg-bg-neutral data-[state=open]:bg-bg-neutral"
        >
          <span className="truncate">{workspace.name}</span>
          <ChevronDown size={16} aria-hidden className="shrink-0" />
        </button>
      }
    >
      <MenuHeading>Your workspaces</MenuHeading>
      {all.map((item) => (
        <MenuItem
          key={item.slug}
          className="h-13"
          textValue={item.name}
          aria-current={item.slug === workspace.slug ? 'true' : undefined}
          onSelect={() => void navigate(`/w/${item.slug}/home`)}
        >
          <Mark kind="workspace" id={item.slug} name={item.name} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-body-md-strong">{item.name}</span>
            <span className="text-body-sm text-text-subtle">{workspaceRoleLabel(item.role)}</span>
          </span>
          {item.slug === workspace.slug && (
            <Check size={16} aria-hidden className="shrink-0 text-brand-600" />
          )}
        </MenuItem>
      ))}
      {settings && (
        <>
          <MenuDivider />
          <MenuItem icon={Settings2} onSelect={() => void navigate(settings)}>
            Workspace settings
          </MenuItem>
        </>
      )}
    </Menu>
  );
}

const themes = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
] as const;

function ProfileMenu() {
  const { data: me } = useMe();
  const setTheme = useSetTheme();
  const toast = useToast();
  const client = useQueryClient();
  const navigate = useNavigate();
  if (!me) return null;

  const signOut = async () => {
    try {
      await api.POST('/api/v1/auth/logout');
    } catch {
      toast({
        problem: true,
        title: "You're still signed in",
        detail: 'Kaj could not be reached. Try again.',
      });
      return;
    }
    await navigate('/sign-in', { replace: true });
    // Nothing from this session may stay for the next person on this computer.
    client.clear();
  };

  return (
    <Menu
      align="end"
      className="w-64"
      label="Profile"
      trigger={
        <button type="button" className="rounded-full">
          <Avatar id={me.id} name={me.name} size={28} />
          <span className="sr-only">Profile: {me.name}</span>
        </button>
      }
    >
      <div className="flex flex-col p-2">
        <span className="truncate text-body-md-strong">{me.name}</span>
        <span className="truncate text-body-sm text-text-subtle">{me.email}</span>
      </div>
      <MenuDivider />
      <MenuHeading>Theme</MenuHeading>
      <MenuChoice
        value={setTheme.isPending ? setTheme.variables : me.theme}
        options={[...themes]}
        onChange={(theme) =>
          setTheme.mutate(theme, {
            onError: (error) =>
              toast({ problem: true, title: 'Theme not saved', detail: error.message }),
          })
        }
      />
      <MenuDivider />
      <MenuItem icon={LogOut} onSelect={() => void signOut()}>
        Sign out
      </MenuItem>
    </Menu>
  );
}
