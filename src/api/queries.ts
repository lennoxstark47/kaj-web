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
export type Attachment = Issue['attachments'][number];
export type IssueType = Issue['type'];
export type Priority = Issue['priority'];
export type Sprint = Ok<`${typeof w}/projects/{key}/sprints`, 'get'>[number];
export type IssueRow = Ok<`${typeof w}/issues`, 'get'>['issues'][number];
export type ClaudeChange = Ok<`${typeof w}/claude-changes`, 'get'>[number];
export type Status = Issue['status'];
export type StatusCategory = Status['category'];
export type BoardSettings = Ok<`${typeof w}/projects/{key}/board-settings`, 'get'>;
export type WorkflowSettings = Ok<`${typeof w}/projects/{key}/workflow`, 'get'>;
export type Move = WorkflowSettings['moves'][number];
export type MoveWho = Move['who'];
export type MoveField = Move['requiredFields'][number];
export type RuleList = Ok<`${typeof w}/projects/{key}/rules`, 'get'>;
export type Rule = RuleList['rules'][number];
export type RuleRun = Ok<`${typeof w}/rules/{id}/runs`, 'get'>['runs'][number];
export type RuleChoices = RuleList['choices'];
export type ClaudeNote = NonNullable<Card['claude']>;
export type AccessToken = Ok<`${typeof w}/tokens`, 'get'>[number];
export type Change = Ok<`${typeof w}/projects/{key}/activity`, 'get'>['changes'][number];
export type Entry = Ok<`${typeof w}/issues/{key}/activity`, 'get'>['entries'][number];
export type TimeWeek = Ok<`${typeof w}/projects/{key}/time`, 'get'>;
export type TimeEntry = TimeWeek['entries'][number];
export type WeekStatus = TimeWeek['ownWeeks'][number]['status'];
export type Github = Ok<`${typeof w}/github`, 'get'>;
export type PullRequest = NonNullable<Issue['pullRequests']>[number];
export type Report = Ok<`${typeof w}/projects/{key}/reports/{sprint}`, 'get'>;
export type Suggestions = Ok<`${typeof w}/projects/{key}/suggestions`, 'post'>;
export type TicketCheck = Ok<`${typeof w}/projects/{key}/ticket-check`, 'post'>;
export type WrittenForMe = Ok<`${typeof w}/projects/{key}/ticket-check/write`, 'post'>;
export type CatchUp = Ok<`${typeof w}/issues/{key}/catch-up`, 'post'>;
export type CatchUpDiscussion = Ok<`${typeof w}/issues/{key}/catch-up/discussion`, 'post'>;
export type ProjectDraft = Ok<`${typeof w}/project-drafts/{id}`, 'get'>;
export type DraftedProject = NonNullable<ProjectDraft['draft']>;
export type DraftChoices = ProjectDraft['choices'];
export type DraftSummary = Ok<`${typeof w}/project-drafts`, 'get'>[number];
export type AiSettings = Ok<`${typeof w}/ai/settings`, 'get'>;
export type TicketFinding = TicketCheck['findings'][number];
export type SuggestedPerson = NonNullable<Suggestions['person']>;
export type ListSuggestions = Ok<`${typeof w}/projects/{key}/suggestions/backlog`, 'post'>;
type Body<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends {
  requestBody: { content: { 'application/json': infer T } };
}
  ? T
  : never;
export type DraftRequest = Body<`${typeof w}/project-drafts`, 'post'>;
export type NewRule = Body<`${typeof w}/projects/{key}/rules`, 'post'>;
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
  mail: (slug: string) => ['w', slug, 'mail'],
  tokens: (slug: string) => ['w', slug, 'tokens'],
  github: (slug: string) => ['w', slug, 'github'],
  projects: (slug: string) => ['w', slug, 'projects'],
  project: (slug: string, key: string) => ['w', slug, 'project', key],
  projectMembers: (slug: string, key: string) => ['w', slug, 'project', key, 'members'],
  changes: (slug: string, key: string) => ['w', slug, 'project', key, 'changes'],
  board: (slug: string, key: string) => ['w', slug, 'project', key, 'board'],
  rules: (slug: string, key: string) => ['w', slug, 'project', key, 'rules'],
  boardSettings: (slug: string, key: string) => ['w', slug, 'project', key, 'board-settings'],
  workflow: (slug: string, key: string) => ['w', slug, 'project', key, 'workflow'],
  backlog: (slug: string, key: string) => ['w', slug, 'project', key, 'backlog'],
  sprints: (slug: string, key: string) => ['w', slug, 'project', key, 'sprints'],
  suggestions: (slug: string, key: string) => ['w', slug, 'project', key, 'suggestions'],
  ticketCheck: (slug: string, key: string) => ['w', slug, 'project', key, 'ticket-check'],
  ai: (slug: string) => ['w', slug, 'ai'],
  drafts: (slug: string) => ['w', slug, 'drafts'],
  draft: (slug: string, id: string) => ['w', slug, 'drafts', id],
  time: (slug: string, key: string) => ['w', slug, 'project', key, 'time'],
  reports: (slug: string, key: string) => ['w', slug, 'project', key, 'reports'],
  lists: (slug: string) => ['w', slug, 'list'],
  claudeChanges: (slug: string) => ['w', slug, 'claude-changes'],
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
    // Most emails are sent within seconds. One that a mail service refused is tried again much later.
    refetchInterval: ({ state }) => {
      const waiting = state.data?.filter(({ emailState }) => emailState === 'waiting') ?? [];
      if (waiting.length === 0) return false;
      const isNew = waiting.some(({ createdAt }) => Date.now() - Date.parse(createdAt) < 60_000);
      return isNew ? 2000 : 30_000;
    },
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
/** Your own drafts of projects. Nobody else sees them. Looks again while one is being written. */
export function useDrafts() {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: keys.drafts(workspace),
    queryFn: () => read(api.GET(`${w}/project-drafts`, { params: { path: { workspace } } })),
    refetchInterval: ({ state }) =>
      state.data?.some((one) => one.state === 'reading') ? 2000 : false,
  });
}
/** Looks again every second while it is being written. */
export function useDraft(id: string) {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: keys.draft(workspace, id),
    queryFn: () =>
      read(api.GET(`${w}/project-drafts/{id}`, { params: { path: { workspace, id } } })),
    refetchInterval: ({ state }) => (state.data?.state === 'reading' ? 1000 : false),
    // What the person ticked is newer here than on the server.
    refetchOnWindowFocus: false,
  });
}
/** Sends a file as it is. Kaj reads it and answers how long it is. */
export function useReadDocument() {
  const { workspace } = useAddress();
  return useMutation({
    mutationFn: (file: File) =>
      read(
        api.POST(`${w}/project-drafts/files`, {
          params: {
            path: { workspace },
            // In a header, because addresses are written into logs.
            header: { 'x-kaj-file-name': encodeURIComponent(file.name) },
          },
          headers: { 'content-type': 'application/octet-stream' },
          body: file as unknown as string,
          bodySerializer: (body) => body,
        }),
      ),
  });
}
export function useForgetDocument() {
  const { workspace } = useAddress();
  return useMutation({
    mutationFn: (id: string) =>
      read(api.DELETE(`${w}/project-drafts/files/{id}`, { params: { path: { workspace, id } } })),
  });
}
export function useStartDraft() {
  const { workspace } = useAddress();
  return useChange(
    (body: DraftRequest) =>
      read(api.POST(`${w}/project-drafts`, { params: { path: { workspace } }, body })),
    [keys.drafts(workspace)],
  );
}
export function useSaveDraftChoices(id: string) {
  const { workspace } = useAddress();
  const client = useQueryClient();
  return useMutation({
    // One after the other, so that an older one never arrives last.
    scope: { id: `draft ${id}` },
    // Whoever leaves the page and comes back finds what they chose, not what was loaded first.
    onMutate: (choices) =>
      client.setQueryData<ProjectDraft>(
        keys.draft(workspace, id),
        (old) => old && { ...old, choices },
      ),
    mutationFn: (body: DraftChoices) =>
      read(
        api.PUT(`${w}/project-drafts/{id}/choices`, { params: { path: { workspace, id } }, body }),
      ),
    // The list counts what is ticked.
    onSuccess: () => client.invalidateQueries({ queryKey: keys.drafts(workspace), exact: true }),
  });
}
export function useDiscardDraft() {
  const { workspace } = useAddress();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      read(api.DELETE(`${w}/project-drafts/{id}`, { params: { path: { workspace, id } } })),
    onSuccess: (_nothing, id) => {
      client.removeQueries({ queryKey: keys.draft(workspace, id) });
      return client.invalidateQueries({ queryKey: keys.drafts(workspace), exact: true });
    },
  });
}
export function useCreateDrafted(id: string) {
  const { workspace } = useAddress();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DraftChoices & { name?: string; key?: string }) =>
      read(
        api.POST(`${w}/project-drafts/{id}/create`, { params: { path: { workspace, id } }, body }),
      ),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: keys.projects(workspace) });
      void client.invalidateQueries({ queryKey: keys.drafts(workspace), exact: true });
    },
  });
}
export function useUpdateProject() {
  const { workspace, key } = useAddress();
  return useChange(
    (body: Body<`${typeof w}/projects/{key}`, 'patch'>) =>
      read(api.PATCH(`${w}/projects/{key}`, { params: { path: { workspace, key } }, body })),
    [keys.projects(workspace), keys.project(workspace, key)],
  );
}
export function useBoardSettings() {
  const { workspace, key } = useAddress();
  return useQuery({
    queryKey: keys.boardSettings(workspace, key),
    queryFn: () =>
      read(api.GET(`${w}/projects/{key}/board-settings`, { params: { path: { workspace, key } } })),
  });
}
/** The rules of a project, in the order they run, and what they can refer to. */
export function useRules() {
  const { workspace, key } = useAddress();
  return useQuery({
    queryKey: keys.rules(workspace, key),
    queryFn: () =>
      read(api.GET(`${w}/projects/{key}/rules`, { params: { path: { workspace, key } } })),
    refetchInterval: 10_000,
  });
}
/** One rule and what it did, newest first. */
export function useRuleRuns(id: string) {
  const { workspace, key } = useAddress();
  return useInfiniteQuery({
    queryKey: [...keys.rules(workspace, key), id],
    queryFn: ({ pageParam }) =>
      read(
        api.GET(`${w}/rules/{id}/runs`, {
          params: { path: { workspace, id }, query: { ...(pageParam && { after: pageParam }) } },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (page) => page.next,
    refetchInterval: 10_000,
  });
}
export function useCreateRule() {
  const { workspace, key } = useAddress();
  return useChange(
    (body: NewRule) =>
      read(api.POST(`${w}/projects/{key}/rules`, { params: { path: { workspace, key } }, body })),
    [keys.rules(workspace, key), keys.changes(workspace, key)],
  );
}
export function useUpdateRule() {
  const { workspace, key } = useAddress();
  return useChange(
    ({ id, ...body }: { id: string } & Body<`${typeof w}/rules/{id}`, 'patch'>) =>
      read(api.PATCH(`${w}/rules/{id}`, { params: { path: { workspace, id } }, body })),
    [keys.rules(workspace, key), keys.changes(workspace, key)],
  );
}
export function useRemoveRule() {
  const { workspace, key } = useAddress();
  return useChange(
    (id: string) => read(api.DELETE(`${w}/rules/{id}`, { params: { path: { workspace, id } } })),
    [keys.rules(workspace, key), keys.changes(workspace, key)],
  );
}
export function useOrderRules() {
  const { workspace, key } = useAddress();
  return useChange(
    (rules: string[]) =>
      read(
        api.PUT(`${w}/projects/{key}/rules/order`, {
          params: { path: { workspace, key } },
          body: { rules },
        }),
      ),
    [keys.rules(workspace, key)],
  );
}
/** Statuses and columns are saved together, so the board is never half changed. */
export function useSaveBoardSettings() {
  const { workspace, key } = useAddress();
  return useChange(
    (body: Body<`${typeof w}/projects/{key}/board-settings`, 'put'>) =>
      read(
        api.PUT(`${w}/projects/{key}/board-settings`, {
          params: { path: { workspace, key } },
          body,
        }),
      ),
    // Statuses show on nearly every screen of a project.
    [
      keys.boardSettings(workspace, key),
      keys.project(workspace, key),
      keys.board(workspace, key),
      keys.backlog(workspace, key),
      keys.lists(workspace),
    ],
  );
}
export function useWorkflow() {
  const { workspace, key } = useAddress();
  return useQuery({
    queryKey: keys.workflow(workspace, key),
    queryFn: () =>
      read(api.GET(`${w}/projects/{key}/workflow`, { params: { path: { workspace, key } } })),
  });
}
/** The workflow and its moves are saved together, so a move never points at nothing. */
export function useSaveWorkflow() {
  const { workspace, key } = useAddress();
  return useChange(
    (body: Body<`${typeof w}/projects/{key}/workflow`, 'put'>) =>
      read(api.PUT(`${w}/projects/{key}/workflow`, { params: { path: { workspace, key } }, body })),
    // Which moves are allowed shows on the board and on every issue.
    [
      keys.workflow(workspace, key),
      keys.project(workspace, key),
      keys.board(workspace, key),
      keys.issues(workspace),
    ],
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
  by: 'everyone' | 'people' | 'claude' | 'github' | 'rule';
  change: 'any' | 'created' | 'status' | 'details' | 'comments' | 'time' | 'archived';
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
export function useIssue(other?: string) {
  const address = useAddress();
  const { workspace } = address;
  const key = other ?? address.issue;
  return useQuery({
    enabled: key !== '',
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

/** Where an issue stands, as far as Kaj can tell by itself. Costs nothing, so it follows the issue. */
export function useCatchUp(key: string) {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: [...keys.issue(workspace, key), 'catch-up'],
    queryFn: () =>
      read(api.POST(`${w}/issues/{key}/catch-up`, { params: { path: { workspace, key } } })),
    // Whoever opens it wants to know how it is now.
    refetchOnMount: 'always',
    refetchInterval: 10_000,
    refetchOnWindowFocus: 'always',
  });
}
/**
 * What AI reads in the comments. It can cost tokens, so it is asked once when the panel opens and then
 * only by a button. Its key isn't under the workspace, where other changes refresh everything. It is
 * forgotten when the panel closes, because the server remembers it for as long as it is true.
 */
export function useCatchUpDiscussion(key: string, enabled: boolean) {
  const { workspace } = useAddress();
  return useQuery({
    enabled,
    queryKey: ['catch-up-discussion', workspace, key],
    queryFn: () =>
      read(
        api.POST(`${w}/issues/{key}/catch-up/discussion`, {
          params: { path: { workspace, key } },
        }),
      ),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

const projectOf = (issueKey: string) => issueKey.split('-')[0]!;

/** After an issue changes: everything about its project, every list, and open issues. */
function useRefreshIssues() {
  const { workspace } = useAddress();
  const client = useQueryClient();
  return (issue: Issue) => {
    client.setQueryData(keys.issue(workspace, issue.key), issue);
    void client.invalidateQueries({ queryKey: keys.project(workspace, issue.project.key) });
    void client.invalidateQueries({ queryKey: keys.projects(workspace) });
    void client.invalidateQueries({ queryKey: keys.lists(workspace) });
    void client.invalidateQueries({ queryKey: keys.claudeChanges(workspace) });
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

/**
 * Who could take an issue, and issues like it. It is asked with POST, so that titles stay out of the
 * server's logs, but changes nothing. The last answer stays while a new one for the project comes.
 */
export function useSuggestions(
  key: string,
  about: Body<`${typeof w}/projects/{key}/suggestions`, 'post'> | null,
  /** Raised when the issue changes, to ask again. */
  version?: number,
) {
  const { workspace } = useAddress();
  const project = keys.suggestions(workspace, key);
  return useQuery({
    enabled: about !== null && key !== '',
    queryKey: [...project, about, version],
    queryFn: () =>
      read(
        api.POST(`${w}/projects/{key}/suggestions`, {
          params: { path: { workspace, key } },
          body: about!,
        }),
      ),
    placeholderData: (last, query) =>
      project.every((part, index) => query?.queryKey[index] === part) ? last : undefined,
    staleTime: 60_000,
    // Nobody waits for it, and typing asks again.
    retry: false,
  });
}
/** What could be clearer in an issue that is being written. The last answer stays while a new one comes. */
export function useTicketCheck(
  key: string,
  about: Body<`${typeof w}/projects/{key}/ticket-check`, 'post'> | null,
) {
  const { workspace } = useAddress();
  const project = keys.ticketCheck(workspace, key);
  return useQuery({
    enabled: about !== null && key !== '',
    queryKey: [...project, about],
    queryFn: () =>
      read(
        api.POST(`${w}/projects/{key}/ticket-check`, {
          params: { path: { workspace, key } },
          body: about!,
        }),
      ),
    placeholderData: (last, query) =>
      project.every((part, index) => query?.queryKey[index] === part) ? last : undefined,
    staleTime: 60_000,
    // What was typed isn't kept once the dialog is gone, and nobody waits for the answer.
    gcTime: 0,
    retry: false,
  });
}
/**
 * The same for an issue in another language, which AI translates. It costs tokens, so only a button
 * starts it, and nothing asks again by itself.
 */
export function useTranslatedCheck(key: string) {
  const { workspace } = useAddress();
  return useMutation({
    mutationFn: (body: Body<`${typeof w}/projects/{key}/ticket-check/translated`, 'post'>) =>
      read(
        api.POST(`${w}/projects/{key}/ticket-check/translated`, {
          params: { path: { workspace, key } },
          body,
        }),
      ),
  });
}
/** A draft from AI. It changes nothing: what is used goes into the form first. */
export function useWriteForMe(key: string) {
  const { workspace } = useAddress();
  return useMutation({
    mutationFn: (body: Body<`${typeof w}/projects/{key}/ticket-check/write`, 'post'>) =>
      read(
        api.POST(`${w}/projects/{key}/ticket-check/write`, {
          params: { path: { workspace, key } },
          body,
        }),
      ),
  });
}
/** The same for every open issue in a sprint or the backlog that nobody has. */
export function useListSuggestions(sprintId: string | null) {
  const { workspace, key } = useAddress();
  return useQuery({
    queryKey: [...keys.suggestions(workspace, key), 'list', sprintId],
    queryFn: () =>
      read(
        api.POST(`${w}/projects/{key}/suggestions/backlog`, {
          params: { path: { workspace, key } },
          body: { sprintId },
        }),
      ),
    // What is being chosen must not change under someone's hands.
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/**
 * Gives several issues to several people, one after another. Those that went well stay done, and the
 * answer says which didn't.
 */
export function useAssignIssues() {
  const { workspace, key: project } = useAddress();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (chosen: { key: string; version: number; assigneeId: string }[]) => {
      const refused: { key: string; message: string }[] = [];
      for (const { key, ...body } of chosen) {
        try {
          await read(
            api.PATCH(`${w}/issues/{key}`, { params: { path: { workspace, key } }, body }),
          );
        } catch (error) {
          refused.push({ key, message: (error as Error).message });
        }
      }
      return refused;
    },
    onSettled: () =>
      Promise.all(
        [
          keys.backlog(workspace, project),
          keys.board(workspace, project),
          keys.changes(workspace, project),
          keys.lists(workspace),
          keys.issues(workspace),
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      ),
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

/**
 * Moves an issue to another place on the board or in the backlog. It moves on screen at once, and goes
 * back if the server refuses. "to" is a status on the board, and a sprint or "backlog" in the backlog.
 */
export function useMoveIssue(view: 'board' | 'backlog' = 'board') {
  const { workspace, key: project } = useAddress();
  const client = useQueryClient();
  const refresh = useRefreshIssues();
  const shown = { queryKey: keys[view](workspace, project) };
  const mutationKey = ['move', workspace, project];
  const find = (key: string) => {
    for (const [, data] of client.getQueriesData<Lanes>(shown)) {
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
    mutationFn: ({ key, to, place }: { key: string; to: string; place: Place }) =>
      read(
        api.POST(`${w}/issues/{key}/move`, {
          params: { path: { workspace, key } },
          body: {
            version: find(key)?.version ?? 0,
            ...(view === 'board' ? { statusId: to } : { sprintId: to === backlogId ? null : to }),
            ...place,
          },
        }),
      ),
    onMutate: async ({ key, to, place }) => {
      // Set before the first wait, so the card never jumps back to where it was.
      const cancelled = client.cancelQueries(shown);
      client.setQueriesData<Lanes>(shown, (data) => data && moveCard(data, key, to, place));
      await cancelled;
    },
    onSuccess: (issue) =>
      client.setQueriesData<Lanes>(
        shown,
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
      // Later moves are still waiting. Reading the list now would undo them on screen.
      if (client.isMutating({ mutationKey }) > 1) return;
      if (known) refresh(known);
      else void client.invalidateQueries(shown);
    },
  });
}

type Lanes = {
  columns: {
    id: string;
    /** On the board. A card lands in one of these; the column only shows them together. */
    statuses?: { id: string }[];
    issues: { key: string; version: number; statusId?: string }[];
  }[];
};

/** Where a card goes on screen before the server answers. "to" is a status, or a sprint section. */
export function moveCard<View extends Lanes>(
  view: View,
  key: string,
  to: string,
  place: Place,
): View {
  const card = view.columns.flatMap((column) => column.issues).find((issue) => issue.key === key);
  if (!card) return view;
  const holds = (column: Lanes['columns'][number]) =>
    column.id === to || (column.statuses ?? []).some((status) => status.id === to);
  const moved = card.statusId === undefined ? card : { ...card, statusId: to };
  return {
    ...view,
    columns: view.columns.map((column) => {
      const issues = column.issues.filter((issue) => issue.key !== key);
      if (!holds(column)) {
        return issues.length === column.issues.length ? column : { ...column, issues };
      }
      const beside = issues.findIndex((issue) => issue.key === (place.after ?? place.before));
      const index = beside < 0 ? issues.length : place.after ? beside + 1 : beside;
      return { ...column, issues: [...issues.slice(0, index), moved, ...issues.slice(index)] };
    }),
  };
}

// Sprints

/** Stands for issues in no sprint, here and in the address of the Issues screen. */
export const backlogId = 'backlog';

/** Sprints as sections, with the backlog last, so that moving works as it does on the board. */
export type Section = {
  id: string;
  name: string;
  sprint: Sprint | null;
  issues: IssueRow[];
  /** Can be more than the issues above, because a very long backlog is cut. */
  total: number;
  points: { category: Status['category']; points: number }[];
};
export function useBacklog(paused: boolean) {
  const { workspace, key } = useAddress();
  return useQuery({
    queryKey: keys.backlog(workspace, key),
    queryFn: async (): Promise<{ columns: Section[] }> => {
      const { sprints, backlog } = await read(
        api.GET(`${w}/projects/{key}/backlog`, { params: { path: { workspace, key } } }),
      );
      const sections = sprints.map(({ rows, ...sprint }): Section => {
        const sum = (category: Status['category']) =>
          sprint.statuses
            .filter((status) => status.category === category)
            .reduce((total, status) => total + status.points, 0);
        return {
          id: sprint.id,
          name: sprint.name,
          sprint,
          issues: rows,
          total: sprint.issues,
          points: (['todo', 'active', 'done'] as const).map((category) => ({
            category,
            points: sum(category),
          })),
        };
      });
      const rest: Section = {
        id: backlogId,
        name: 'Backlog',
        sprint: null,
        issues: backlog.rows,
        total: backlog.issues,
        points: [{ category: 'todo', points: backlog.points }],
      };
      return { columns: [...sections, rest] };
    },
    refetchInterval: paused ? false : 10_000,
    refetchOnWindowFocus: paused ? false : 'always',
  });
}
/** Every sprint of a project: the active one, then planned, then completed. */
export function useSprints(other?: string) {
  const address = useAddress();
  const { workspace } = address;
  const key = other ?? address.key;
  return useQuery({
    enabled: key !== '',
    queryKey: keys.sprints(workspace, key),
    queryFn: () =>
      read(api.GET(`${w}/projects/{key}/sprints`, { params: { path: { workspace, key } } })),
  });
}

/**
 * After a sprint changes, anything that shows issues can be different. This doesn't wait for the new
 * lists: a completed sprint leaves the screen with them, and its dialog must finish first.
 */
function useSprintChange<Input, Output>(run: (input: Input) => Promise<Output>) {
  const { workspace } = useAddress();
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['w', workspace] });
    },
  });
}
export type SprintFields = {
  name: string;
  goal: string | null;
  startsOn: string | null;
  endsOn: string | null;
};
export function useSaveSprint() {
  const { workspace, key } = useAddress();
  return useSprintChange(({ id, ...body }: SprintFields & { id?: string | undefined }) =>
    read(
      id
        ? api.PATCH(`${w}/sprints/{id}`, { params: { path: { workspace, id } }, body })
        : api.POST(`${w}/projects/{key}/sprints`, { params: { path: { workspace, key } }, body }),
    ),
  );
}
export function useStartSprint() {
  const { workspace } = useAddress();
  return useSprintChange(({ id, ...body }: { id: string; startsOn: string; endsOn: string }) =>
    read(api.POST(`${w}/sprints/{id}/start`, { params: { path: { workspace, id } }, body })),
  );
}
export function useCompleteSprint() {
  const { workspace } = useAddress();
  return useSprintChange(({ id, moveUnfinishedTo }: { id: string; moveUnfinishedTo: string }) =>
    read(
      api.POST(`${w}/sprints/{id}/complete`, {
        params: { path: { workspace, id } },
        body: { moveUnfinishedTo },
      }),
    ),
  );
}

// Lists

export type IssueFilters = Omit<
  NonNullable<paths[`${typeof w}/issues`]['get']['parameters']['query']>,
  'cursor'
>;
/** Issues that match, a page at a time. Uses the same search as Claude. */
export function useIssueList(filters: IssueFilters, enabled = true) {
  const { workspace } = useAddress();
  return useInfiniteQuery({
    enabled,
    queryKey: [...keys.lists(workspace), filters],
    queryFn: ({ pageParam }) =>
      read(
        api.GET(`${w}/issues`, {
          params: {
            path: { workspace },
            query: { ...filters, ...(pageParam && { cursor: pageParam }) },
          },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (page) => page.next,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: 'always',
  });
}
/** What Claude did for you, across projects. */
export function useClaudeChanges() {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: keys.claudeChanges(workspace),
    queryFn: () =>
      read(
        api.GET(`${w}/claude-changes`, { params: { path: { workspace }, query: { limit: 50 } } }),
      ),
    refetchInterval: 30_000,
    refetchOnWindowFocus: 'always',
  });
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

// GitHub

/** The accounts that are connected, for workspace admins. */
export function useAiSettings() {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: keys.ai(workspace),
    queryFn: () => read(api.GET(`${w}/ai/settings`, { params: { path: { workspace } } })),
  });
}
export type AiChanges = Body<`${typeof w}/ai/settings`, 'patch'>;
export function useUpdateAiSettings() {
  const { workspace } = useAddress();
  return useChange(
    (body: AiChanges) =>
      read(api.PATCH(`${w}/ai/settings`, { params: { path: { workspace } }, body })),
    // The workspace says whether the buttons are shown.
    [keys.ai(workspace), keys.workspace(workspace)],
  );
}
export function useMailSettings() {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: keys.mail(workspace),
    queryFn: () => read(api.GET(`${w}/mail/settings`, { params: { path: { workspace } } })),
  });
}
export function useUpdateMailSettings() {
  const { workspace } = useAddress();
  return useChange(
    (body: { first: string }) =>
      read(api.PATCH(`${w}/mail/settings`, { params: { path: { workspace } }, body })),
    [keys.mail(workspace)],
  );
}
export function useGithub() {
  const { workspace } = useAddress();
  return useQuery({
    queryKey: keys.github(workspace),
    queryFn: () => read(api.GET(`${w}/github`, { params: { path: { workspace } } })),
    // Repositories can be added or removed on GitHub at any time.
    refetchInterval: 10_000,
    refetchOnWindowFocus: 'always',
  });
}
/** Answers with the page on GitHub to continue on. */
export function useConnectGithub() {
  const { workspace } = useAddress();
  return useMutation({
    mutationFn: () => read(api.POST(`${w}/github/connect`, { params: { path: { workspace } } })),
  });
}
/** The same, after an owner approved a request or after stopping halfway. The number says which one. */
export function useFinishGithub(workspace: string) {
  return useMutation({
    mutationFn: (installationId?: number) =>
      read(
        api.POST(`${w}/github/finish`, {
          params: { path: { workspace } },
          body: installationId === undefined ? {} : { installationId },
        }),
      ),
  });
}
export function useDisconnectGithub() {
  const { workspace } = useAddress();
  return useChange(
    (id: string) => read(api.DELETE(`${w}/github/{id}`, { params: { path: { workspace, id } } })),
    [['w', workspace]],
  );
}
export function useChooseRepositories() {
  const { workspace } = useAddress();
  return useChange(
    ({ key, repositories }: { key: string; repositories: string[] }) =>
      read(
        api.PUT(`${w}/projects/{key}/repositories`, {
          params: { path: { workspace, key } },
          body: { repositories },
        }),
      ),
    [keys.github(workspace), ['w', workspace, 'project'], keys.issues(workspace)],
  );
}

/** What GitHub sent the person back with works only once, so these ask once and never again. */
const once = {
  staleTime: Infinity,
  retry: false,
  retryOnMount: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;
/** After choosing repositories. The address of these pages doesn't name the workspace. */
export const useGithubSignIn = (
  workspace: string,
  body: Body<`${typeof w}/github/sign-in`, 'post'>,
) =>
  useQuery({
    ...once,
    queryKey: ['w', workspace, 'github-sign-in', body],
    queryFn: () => read(api.POST(`${w}/github/sign-in`, { params: { path: { workspace } }, body })),
  });
/** After signing in at GitHub. */
export const useGithubConfirm = (
  workspace: string,
  body: Body<`${typeof w}/github/confirm`, 'post'>,
) => {
  const client = useQueryClient();
  return useQuery({
    ...once,
    queryKey: ['w', workspace, 'github-confirm', body],
    queryFn: async () => {
      const github = await read(
        api.POST(`${w}/github/confirm`, { params: { path: { workspace } }, body }),
      );
      client.setQueryData(keys.github(workspace), github);
      return github;
    },
  });
};

export function useLinkPullRequest(key: string) {
  const { workspace } = useAddress();
  const refresh = useRefreshIssues();
  return useMutation({
    mutationFn: (url: string) =>
      read(
        api.POST(`${w}/issues/{key}/pull-requests`, {
          params: { path: { workspace, key } },
          body: { url },
        }),
      ),
    onSuccess: refresh,
  });
}
export function useUnlinkPullRequest(key: string) {
  const { workspace } = useAddress();
  return useChange(
    (id: string) =>
      read(
        api.DELETE(`${w}/issues/{key}/pull-requests/{id}`, {
          params: { path: { workspace, key, id } },
        }),
      ),
    [keys.issue(workspace, key), keys.project(workspace, projectOf(key))],
  );
}

// Time

/** One week of a project's time, as much of it as this person may see. Any day of the week will do. */
export function useTimeWeek(week: string | undefined, enabled = true) {
  const { workspace, key } = useAddress();
  return useQuery({
    enabled,
    queryKey: [...keys.time(workspace, key), week ?? 'now'],
    queryFn: () =>
      read(
        api.GET(`${w}/projects/{key}/time`, {
          params: { path: { workspace, key }, query: week ? { week } : {} },
        }),
      ),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
    refetchOnWindowFocus: 'always',
  });
}

/** Time shows in the week, on the issue, in history and in reports. */
function useTimeChange<Input, Output>(run: (input: Input) => Promise<Output>) {
  const { workspace } = useAddress();
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['w', workspace, 'project'] }),
        client.invalidateQueries({ queryKey: keys.issues(workspace) }),
      ]),
  });
}
export type TimeFields = { minutes: number; workedOn: string; note: string };
export function useLogTime() {
  const { workspace } = useAddress();
  return useTimeChange(({ issue, ...body }: TimeFields & { issue: string }) =>
    read(api.POST(`${w}/issues/{key}/time`, { params: { path: { workspace, key: issue } }, body })),
  );
}
export function useUpdateTime() {
  const { workspace } = useAddress();
  return useTimeChange(({ id, ...body }: TimeFields & { id: string }) =>
    read(api.PATCH(`${w}/time/{id}`, { params: { path: { workspace, id } }, body })),
  );
}
export function useRemoveTime() {
  const { workspace } = useAddress();
  return useTimeChange((id: string) =>
    read(api.DELETE(`${w}/time/{id}`, { params: { path: { workspace, id } } })),
  );
}

export type SheetChange =
  | { what: 'submit'; week: string }
  | { what: 'withdraw'; week: string }
  | { what: 'approve'; week: string; user: string }
  | { what: 'return'; week: string; user: string; reason: string }
  | { what: 'reopen'; week: string; user: string; reason: string };
/** Submits or withdraws your own week, or decides about someone else's. */
export function useChangeSheet() {
  const { workspace, key } = useAddress();
  const sheet = `${w}/projects/{key}/timesheets/{week}` as const;
  return useTimeChange((change: SheetChange) => {
    const own = { path: { workspace, key, week: change.week } };
    if (change.what === 'submit') return read(api.POST(`${sheet}/submit`, { params: own }));
    if (change.what === 'withdraw') return read(api.POST(`${sheet}/withdraw`, { params: own }));
    const params = { path: { ...own.path, user: change.user } };
    if (change.what === 'approve') return read(api.POST(`${sheet}/{user}/approve`, { params }));
    const body = { reason: change.reason };
    return change.what === 'return'
      ? read(api.POST(`${sheet}/{user}/return`, { params, body }))
      : read(api.POST(`${sheet}/{user}/reopen`, { params, body }));
  });
}

/** The address of a CSV file. The browser downloads it with the person's own session. */
export function useCsvAddress() {
  const { workspace, key } = useAddress();
  return (file: 'time.csv' | 'report.csv', query: Record<string, string | undefined>) => {
    const given = Object.entries(query).filter((pair): pair is [string, string] => !!pair[1]);
    return `/api/v1/w/${workspace}/projects/${key}/${file}?${new URLSearchParams(given).toString()}`;
  };
}

// Reports

export type ReportFilters = { person?: string; epic?: string };
export function useReport(sprint: string, filters: ReportFilters, enabled = true) {
  const { workspace, key } = useAddress();
  return useQuery({
    enabled,
    queryKey: [...keys.reports(workspace, key), sprint, filters],
    queryFn: () =>
      read(
        api.GET(`${w}/projects/{key}/reports/{sprint}`, {
          params: { path: { workspace, key, sprint }, query: filters },
        }),
      ),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
    refetchOnWindowFocus: 'always',
  });
}
