import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { useParams } from 'react-router';
import { applyTheme, type Theme } from '../theme';
import { api, read } from './client';
import type { paths } from './schema';

type Ok<
  P extends keyof paths,
  M extends keyof paths[P],
  S extends number = 200,
> = paths[P][M] extends {
  responses: Record<S, { content: { 'application/json': infer T } }>;
}
  ? T
  : never;

const w = '/api/v1/w/{workspace}' as const;
export type Me = Ok<'/api/v1/me', 'get'>;
export type WorkspaceSummary = Ok<'/api/v1/workspaces', 'get'>[number];
export type Workspace = Ok<`${typeof w}/`, 'get'>;
export type Member = Ok<`${typeof w}/members`, 'get'>[number];
export type Invitation = Ok<`${typeof w}/invitations`, 'get'>[number];
export type ProjectSummary = Ok<`${typeof w}/projects`, 'get'>[number];
export type Project = Ok<`${typeof w}/projects/{key}`, 'get'>;
export type ProjectMember = Ok<`${typeof w}/projects/{key}/members`, 'get'>[number];
export type ProjectRole = ProjectMember['role'];
export type WorkspaceRole = Member['role'];

export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: async () => {
    const me = await read(api.GET('/api/v1/me'));
    applyTheme(me.theme);
    return me;
  },
});
export const useMe = () => useQuery(meQuery);
export const workspacesQuery = queryOptions({
  queryKey: ['workspaces'],
  queryFn: () => read(api.GET('/api/v1/workspaces')),
});

/** The workspace and project named in the page address. */
export function useAddress() {
  const { workspace = '', key = '' } = useParams();
  return { workspace, key };
}

// Every key starts with the workspace, so switching can never show another workspace's data.
export const keys = {
  workspace: (slug: string) => ['w', slug, 'workspace'],
  members: (slug: string) => ['w', slug, 'members'],
  invitations: (slug: string) => ['w', slug, 'invitations'],
  projects: (slug: string) => ['w', slug, 'projects'],
  project: (slug: string, key: string) => ['w', slug, 'project', key],
  projectMembers: (slug: string, key: string) => ['w', slug, 'project', key, 'members'],
};

export function useWorkspace() {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: keys.workspace(workspace),
    queryFn: () => read(api.GET(`${w}/`, { params: { path: { workspace } } })),
  });
}
export function useMembers(enabled = true) {
  const { workspace } = useAddress();
  return useQuery({
    enabled,
    queryKey: keys.members(workspace),
    queryFn: () => read(api.GET(`${w}/members`, { params: { path: { workspace } } })),
  });
}
export function useInvitations() {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: keys.invitations(workspace),
    queryFn: () => read(api.GET(`${w}/invitations`, { params: { path: { workspace } } })),
  });
}
export function useProjects() {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: keys.projects(workspace),
    queryFn: () => read(api.GET(`${w}/projects`, { params: { path: { workspace } } })),
  });
}
export function useProject() {
  const { workspace, key } = useAddress();
  return useQuery({
    queryKey: keys.project(workspace, key),
    queryFn: () => read(api.GET(`${w}/projects/{key}`, { params: { path: { workspace, key } } })),
  });
}
export function useProjectMembers() {
  const { workspace, key } = useAddress();
  return useQuery({
    queryKey: keys.projectMembers(workspace, key),
    queryFn: () =>
      read(api.GET(`${w}/projects/{key}/members`, { params: { path: { workspace, key } } })),
  });
}

/** A change that refreshes what it affects before it counts as finished. */
function useChange<Input, Output>(run: (input: Input) => Promise<Output>, refresh: QueryKey[]) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => Promise.all(refresh.map((queryKey) => client.invalidateQueries({ queryKey }))),
  });
}

export function useSetTheme() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (theme: Theme) => read(api.PATCH('/api/v1/me', { body: { theme } })),
    onMutate: applyTheme,
    onSuccess: (me) => client.setQueryData(meQuery.queryKey, me),
    onError: () => {
      const me = client.getQueryData(meQuery.queryKey);
      if (me) applyTheme(me.theme);
    },
  });
}

export function useCreateProject() {
  const { workspace } = useAddress();
  return useChange(
    (body: { name: string; key: string }) =>
      read(api.POST(`${w}/projects`, { params: { path: { workspace } }, body })),
    [keys.projects(workspace)],
  );
}
export function useUpdateProject() {
  const { workspace, key } = useAddress();
  return useChange(
    (body: { name?: string; archived?: boolean }) =>
      read(api.PATCH(`${w}/projects/{key}`, { params: { path: { workspace, key } }, body })),
    [keys.projects(workspace), keys.project(workspace, key)],
  );
}
export function useSetProjectMember() {
  const { workspace, key } = useAddress();
  return useChange(
    ({ id, role }: { id: string; role: ProjectRole }) =>
      read(
        api.PUT(`${w}/projects/{key}/members/{id}`, {
          params: { path: { workspace, key, id } },
          body: { role },
        }),
      ),
    // Your own role can be the one that changed, so the project is read again too.
    [keys.project(workspace, key), keys.projects(workspace)],
  );
}
export function useRemoveProjectMember() {
  const { workspace, key } = useAddress();
  return useChange(
    (id: string) =>
      read(
        api.DELETE(`${w}/projects/{key}/members/{id}`, {
          params: { path: { workspace, key, id } },
        }),
      ),
    [keys.project(workspace, key), keys.projects(workspace)],
  );
}
export function useUpdateMember() {
  const { workspace } = useAddress();
  return useChange(
    ({ id, ...body }: { id: string; role?: WorkspaceRole; active?: boolean }) =>
      read(api.PATCH(`${w}/members/{id}`, { params: { path: { workspace, id } }, body })),
    [['w', workspace]],
  );
}
export function useInvite() {
  const { workspace } = useAddress();
  return useChange(
    (body: { email: string; role: WorkspaceRole }) =>
      read(api.POST(`${w}/invitations`, { params: { path: { workspace } }, body })),
    [keys.invitations(workspace)],
  );
}
export function useWithdrawInvitation() {
  const { workspace } = useAddress();
  return useChange(
    (id: string) =>
      read(api.DELETE(`${w}/invitations/{id}`, { params: { path: { workspace, id } } })),
    [keys.invitations(workspace)],
  );
}
