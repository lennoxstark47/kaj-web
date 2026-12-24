import {
  keepPreviousData,
  useInfiniteQuery,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { useParams } from 'react-router';
import { applyTheme, type Theme } from '../theme';
import { api, ApiError, read } from './client';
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
export type Board = Ok<`${typeof w}/projects/{key}/board`, 'get'>;
export type Column = Board['columns'][number];
export type Card = Column['issues'][number];
export type Issue = Ok<`${typeof w}/issues/{key}`, 'get'>;
export type IssueType = Issue['type'];
export type Priority = Issue['priority'];
export type Status = Issue['status'];
export type ClaudeNote = NonNullable<Card['claude']>;
export type AccessToken = Ok<`${typeof w}/tokens`, 'get'>[number];
export type Change = Ok<`${typeof w}/projects/{key}/activity`, 'get'>['changes'][number];
export type Entry = Ok<`${typeof w}/issues/{key}/activity`, 'get'>['entries'][number];
type Body<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends {
  requestBody: { content: { 'application/json': infer T } };
}
  ? T
  : never;
export type NewIssue = Body<`${typeof w}/issues`, 'post'>;
export type IssueChanges = Omit<Body<`${typeof w}/issues/{key}`, 'patch'>, 'version'>;
export type Place = { after?: string; before?: string };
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

/** The workspace, project and issue named in the page address. */
export function useAddress() {
  const { workspace = '', key = '', issue = '' } = useParams();
  return { workspace, key, issue };
}

// Every key starts with the workspace, so switching can never show another workspace's data.
export const keys = {
  workspace: (slug: string) => ['w', slug, 'workspace'],
  members: (slug: string) => ['w', slug, 'members'],
  invitations: (slug: string) => ['w', slug, 'invitations'],
  tokens: (slug: string) => ['w', slug, 'tokens'],
  projects: (slug: string) => ['w', slug, 'projects'],
  project: (slug: string, key: string) => ['w', slug, 'project', key],
  projectMembers: (slug: string, key: string) => ['w', slug, 'project', key, 'members'],
  changes: (slug: string, key: string) => ['w', slug, 'project', key, 'changes'],
  board: (slug: string, key: string) => ['w', slug, 'project', key, 'board'],
  issues: (slug: string) => ['w', slug, 'issue'],
  issue: (slug: string, key: string) => ['w', slug, 'issue', key],
  activity: (slug: string, key: string) => ['w', slug, 'issue', key, 'activity'],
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
/** Your own access tokens for Claude. */
export function useTokens() {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: keys.tokens(workspace),
    queryFn: () => read(api.GET(`${w}/tokens`, { params: { path: { workspace } } })),
    refetchOnWindowFocus: 'always',
  });
}
export function useProjects() {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: keys.projects(workspace),
    queryFn: () => read(api.GET(`${w}/projects`, { params: { path: { workspace } } })),
  });
}
/** The project in the address, or another one, such as the one chosen in a form. */
export function useProject(other?: string) {
  const address = useAddress();
  const { workspace } = address;
  const key = other ?? address.key;
  return useQuery({
    enabled: key !== '',
    queryKey: keys.project(workspace, key),
    queryFn: () => read(api.GET(`${w}/projects/{key}`, { params: { path: { workspace, key } } })),
  });
}
export function useProjectMembers(other?: string) {
  const address = useAddress();
  const { workspace } = address;
  const key = other ?? address.key;
  return useQuery({
    enabled: key !== '',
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

export type NewToken = Body<`${typeof w}/tokens`, 'post'>;
export function useCreateToken() {
  const { workspace } = useAddress();
  return useChange(
    (body: NewToken) => read(api.POST(`${w}/tokens`, { params: { path: { workspace } }, body })),
    [keys.tokens(workspace)],
  );
}
export function useRevokeToken() {
  const { workspace } = useAddress();
  return useChange(
    (id: string) => read(api.DELETE(`${w}/tokens/{id}`, { params: { path: { workspace, id } } })),
    [keys.tokens(workspace)],
  );
}
/** Lets Claude connect to the workspace, or stops it for everyone. */
export function useAllowClaude() {
  const { workspace } = useAddress();
  return useChange(
    (mcpEnabled: boolean) =>
      read(api.PATCH(`${w}/`, { params: { path: { workspace } }, body: { mcpEnabled } })),
    [keys.workspace(workspace)],
  );
}

export type ChangeFilters = {
  by: 'everyone' | 'people' | 'claude';
  change: 'any' | 'created' | 'status' | 'details' | 'comments' | 'archived';
  days: number | undefined;
};
/** What changed in the project, newest first. */
export function useChanges({ by, change, days }: ChangeFilters) {
  const { workspace, key } = useAddress();
  return useInfiniteQuery({
    queryKey: [...keys.changes(workspace, key), by, change, days],
    queryFn: ({ pageParam }) =>
      read(
        api.GET(`${w}/projects/{key}/activity`, {
          params: {
            path: { workspace, key },
            query: { by, change, ...(days && { days }), ...(pageParam && { after: pageParam }) },
          },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (page) => page.next,
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
    refetchOnWindowFocus: 'always',
  });
}

/** Refreshes every 10 seconds while the tab is visible, and as soon as it is looked at again. */
export function useBoard(types: IssueType[], paused: boolean) {
  const { workspace, key } = useAddress();
  const list = types.join();
  return useQuery({
    queryKey: [...keys.board(workspace, key), list],
    queryFn: () =>
      read(
        api.GET(`${w}/projects/{key}/board`, {
          params: { path: { workspace, key }, query: { types: list } },
        }),
      ),
    placeholderData: keepPreviousData,
    refetchInterval: paused ? false : 10_000,
    refetchOnWindowFocus: paused ? false : 'always',
  });
}
export function useIssue() {
  const { workspace, issue: key } = useAddress();
  return useQuery({
    queryKey: keys.issue(workspace, key),
    queryFn: () => read(api.GET(`${w}/issues/{key}`, { params: { path: { workspace, key } } })),
    // Claude or a teammate may be working on it right now.
    refetchInterval: 10_000,
    refetchOnWindowFocus: 'always',
  });
}
export function useIssueActivity(show: 'all' | 'comments' | 'history', limit: number) {
  const { workspace, issue: key } = useAddress();
  return useQuery({
    queryKey: [...keys.activity(workspace, key), show, limit],
    queryFn: () =>
      read(
        api.GET(`${w}/issues/{key}/activity`, {
          params: { path: { workspace, key }, query: { show, limit } },
        }),
      ),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
    refetchOnWindowFocus: 'always',
  });
}

const projectOf = (issueKey: string) => issueKey.split('-')[0]!;

/** After an issue changes: its project's board, labels and epics, the project list, and open issues. */
function useRefreshIssues() {
  const { workspace } = useAddress();
  const client = useQueryClient();
  return (issue: Issue) => {
    client.setQueryData(keys.issue(workspace, issue.key), issue);
    void client.invalidateQueries({ queryKey: keys.project(workspace, issue.project.key) });
    void client.invalidateQueries({ queryKey: keys.projects(workspace) });
    void client.invalidateQueries({
      queryKey: keys.issues(workspace),
      // The answer above is already the newest version of this issue. Its activity is not.
      predicate: (query) => query.queryKey[3] !== issue.key || query.queryKey.length > 4,
    });
  };
}

export function useCreateIssue() {
  const { workspace } = useAddress();
  const refresh = useRefreshIssues();
  return useMutation({
    mutationFn: (body: NewIssue) =>
      read(api.POST(`${w}/issues`, { params: { path: { workspace } }, body })),
    onSuccess: refresh,
  });
}

/** The issue as it is now, when a change was refused because it was based on an older version. */
export const currentIssue = (error: unknown) =>
  error instanceof ApiError && error.code === 'version_conflict'
    ? (error.details.issue as Issue)
    : undefined;

/**
 * Changes an issue. Changes run one after another, each based on the version on screen at that time,
 * so two quick edits by one person don't collide. Give a version when the issue itself isn't open.
 */
export function useUpdateIssue(key: string) {
  const { workspace } = useAddress();
  const client = useQueryClient();
  const refresh = useRefreshIssues();
  return useMutation({
    scope: { id: `issue-${workspace}-${key}` },
    mutationFn: async (changes: IssueChanges & { version?: number }) => {
      const onScreen = client.getQueryData<Issue>(keys.issue(workspace, key));
      const version = changes.version ?? onScreen?.version ?? 0;
      const params = { path: { workspace, key } };
      return read(api.PATCH(`${w}/issues/{key}`, { params, body: { ...changes, version } }));
    },
    onSuccess: refresh,
    onError: (error) => {
      const current = currentIssue(error);
      if (current) refresh(current);
    },
  });
}

export function useArchiveIssue() {
  const { workspace } = useAddress();
  const refresh = useRefreshIssues();
  return useMutation({
    mutationFn: ({ key, archived }: { key: string; archived: boolean }) => {
      const params = { path: { workspace, key } };
      return read(
        archived
          ? api.POST(`${w}/issues/{key}/archive`, { params })
          : api.POST(`${w}/issues/{key}/restore`, { params }),
      );
    },
    onSuccess: refresh,
  });
}

/** Moves a card on the board. The card moves at once, and goes back if the server refuses. */
export function useMoveIssue() {
  const { workspace, key: project } = useAddress();
  const client = useQueryClient();
  const refresh = useRefreshIssues();
  const board = { queryKey: keys.board(workspace, project) };
  const mutationKey = ['move', workspace, project];
  const find = (key: string) => {
    for (const [, data] of client.getQueriesData<Board>(board)) {
      for (const column of data?.columns ?? []) {
        const card = column.issues.find((issue) => issue.key === key);
        if (card) return card;
      }
    }
    return undefined;
  };
  return useMutation({
    mutationKey,
    scope: { id: mutationKey.join() },
    mutationFn: ({ key, statusId, place }: { key: string; statusId: string; place: Place }) =>
      read(
        api.POST(`${w}/issues/{key}/move`, {
          params: { path: { workspace, key } },
          body: { version: find(key)?.version ?? 0, statusId, ...place },
        }),
      ),
    onMutate: async ({ key, statusId, place }) => {
      // Set before the first wait, so the card never jumps back to where it was.
      const cancelled = client.cancelQueries(board);
      client.setQueriesData<Board>(board, (data) => data && moveCard(data, key, statusId, place));
      await cancelled;
    },
    onSuccess: (issue) =>
      client.setQueriesData<Board>(
        board,
        (data) =>
          data && {
            ...data,
            columns: data.columns.map((column) => ({
              ...column,
              issues: column.issues.map((card) =>
                card.key === issue.key ? { ...card, version: issue.version } : card,
              ),
            })),
          },
      ),
    onSettled: (issue, error) => {
      const known = issue ?? currentIssue(error);
      // Later moves are still waiting. Reading the board now would undo them on screen.
      if (client.isMutating({ mutationKey }) > 1) return;
      if (known) refresh(known);
      else void client.invalidateQueries(board);
    },
  });
}

export function moveCard(board: Board, key: string, statusId: string, place: Place): Board {
  const card = board.columns.flatMap((column) => column.issues).find((issue) => issue.key === key);
  if (!card) return board;
  return {
    ...board,
    columns: board.columns.map((column) => {
      const issues = column.issues.filter((issue) => issue.key !== key);
      if (column.id !== statusId) {
        return issues.length === column.issues.length ? column : { ...column, issues };
      }
      const beside = issues.findIndex((issue) => issue.key === (place.after ?? place.before));
      const index = beside < 0 ? issues.length : place.after ? beside + 1 : beside;
      return { ...column, issues: [...issues.slice(0, index), card, ...issues.slice(index)] };
    }),
  };
}

function useCommentChange<Input, Output>(run: (input: Input) => Promise<Output>) {
  const { workspace, issue, key } = useAddress();
  return useChange(run, [
    keys.issue(workspace, issue),
    keys.board(workspace, key || projectOf(issue)),
  ]);
}
export function useAddComment() {
  const { workspace, issue: key } = useAddress();
  return useCommentChange((body: string) =>
    read(
      api.POST(`${w}/issues/{key}/comments`, {
        params: { path: { workspace, key } },
        body: { body },
      }),
    ),
  );
}
export function useEditComment() {
  const { workspace } = useAddress();
  return useCommentChange(({ id, body }: { id: string; body: string }) =>
    read(api.PATCH(`${w}/comments/{id}`, { params: { path: { workspace, id } }, body: { body } })),
  );
}
export function useDeleteComment() {
  const { workspace } = useAddress();
  return useCommentChange((id: string) =>
    read(api.DELETE(`${w}/comments/{id}`, { params: { path: { workspace, id } } })),
  );
}
