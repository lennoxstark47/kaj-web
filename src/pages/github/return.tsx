import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { ApiError } from '../../api/client';
import { useFinishGithub, useGithubConfirm, useGithubSignIn } from '../../api/queries';
import { Button } from '../../components/button';
import { ErrorNote, LoadProblem } from '../../components/notes';
import { useToast } from '../../components/toast';
import { SignedOutPage } from '../../layout/signed-out';
import { useTitle } from '../../use-title';

/*
 * Where GitHub sends an admin back to: first after they chose repositories, then after they signed
 * in there. These addresses are the same for every workspace, so the tab remembers which it was.
 */

const remembered = 'kaj-github-workspace';
export const rememberWorkspace = (slug: string) => sessionStorage.setItem(remembered, slug);
const useRememberedWorkspace = () => useState(() => sessionStorage.getItem(remembered))[0];

const settingsOf = (workspace: string) => `/w/${workspace}/settings/github`;

export function GithubInstalled() {
  useTitle('Connect GitHub');
  const workspace = useRememberedWorkspace();
  const [search] = useSearchParams();
  const state = search.get('state');
  const installationId = Number(search.get('installation_id'));
  if (search.get('setup_action') === 'request') {
    return (
      <Stopped title="An owner has to approve this" workspace={workspace}>
        GitHub sent your request to the owners of that account. They don’t need to use Kaj. When one
        of them has approved it, open Workspace settings, then GitHub, and choose Finish connecting.
        You have 30 days after that.
      </Stopped>
    );
  }
  if (workspace && state && Number.isSafeInteger(installationId) && installationId > 0) {
    return <SignInNext workspace={workspace} state={state} installationId={installationId} />;
  }
  // Back from "Manage on GitHub", with other repositories.
  if (workspace && !state) return <Navigate to={settingsOf(workspace)} replace />;
  return <Unknown />;
}

function SignInNext({
  workspace,
  ...body
}: {
  workspace: string;
  state: string;
  installationId: number;
}) {
  const next = useGithubSignIn(workspace, body);
  const url = next.data?.url;
  useEffect(() => {
    if (url) window.location.assign(url);
  }, [url]);
  if (next.error) {
    return <Problem error={next.error} workspace={workspace} retry={() => void next.refetch()} />;
  }
  return <Connecting />;
}

export function GithubCallback() {
  useTitle('Connect GitHub');
  const workspace = useRememberedWorkspace();
  const [search] = useSearchParams();
  const state = search.get('state');
  const code = search.get('code');
  if (!workspace) return <Unknown />;
  if (search.get('error')) {
    return (
      <Stopped title="GitHub isn’t connected" workspace={workspace}>
        You didn’t finish signing in at GitHub. {again}
      </Stopped>
    );
  }
  if (!state || !code) return <Unknown />;
  return <Finish workspace={workspace} state={state} code={code} />;
}

function Finish({ workspace, ...body }: { workspace: string; state: string; code: string }) {
  const done = useGithubConfirm(workspace, body);
  const navigate = useNavigate();
  const toast = useToast();
  const told = useRef(false);
  useEffect(() => {
    if (!done.data || told.current) return;
    told.current = true;
    toast({
      title: 'GitHub connected',
      detail: 'Now choose which repositories each project uses.',
    });
    void navigate(settingsOf(workspace), { replace: true });
  }, [done.data, navigate, toast, workspace]);
  if (done.error) {
    return <Problem error={done.error} workspace={workspace} retry={() => void done.refetch()} />;
  }
  return <Connecting />;
}

const again = 'To go on, choose Finish connecting in GitHub settings.';

/** Kaj's own messages. For those where the person has to begin again, it says how. */
function Problem({
  error,
  workspace,
  retry,
}: {
  error: Error;
  workspace: string;
  retry: () => void;
}) {
  const code = error instanceof ApiError ? error.code : '';
  // Nothing reached Kaj, so what GitHub sent still works.
  if (code === 'offline') return <LoadProblem error={error} retry={retry} />;
  if (code === 'github_several') {
    const { accounts } = (error as ApiError).details as { accounts: Waiting[] };
    return <ChooseAccount accounts={accounts} workspace={workspace} />;
  }
  return (
    <Stopped title="GitHub isn’t connected" workspace={workspace}>
      {error.message}
      {['github_expired', 'github_unavailable'].includes(code) && ` ${again}`}
    </Stopped>
  );
}

type Waiting = { installationId: number; name: string };

/** Each may belong to another workspace, so the person says which one is for this one. */
function ChooseAccount({ accounts, workspace }: { accounts: Waiting[]; workspace: string }) {
  const finish = useFinishGithub(workspace);
  return (
    <SignedOutPage
      title="Which account?"
      intro="Several GitHub accounts are waiting for you. Choose the one for this workspace. The others stay as they are."
    >
      <ul className="flex flex-col gap-2">
        {accounts.map(({ installationId, name }) => (
          <li key={installationId}>
            <Button
              kind="secondary"
              className="w-full"
              busy={finish.isPending && finish.variables === installationId}
              onClick={() =>
                finish.mutate(installationId, {
                  onSuccess: ({ url }) => window.location.assign(url),
                })
              }
            >
              {name}
            </Button>
          </li>
        ))}
      </ul>
      {finish.error && <ErrorNote>{finish.error.message}</ErrorNote>}
    </SignedOutPage>
  );
}

function Connecting() {
  return (
    <SignedOutPage title="Connecting GitHub">
      <p role="status" className="text-text-subtle">
        This takes a few seconds.
      </p>
    </SignedOutPage>
  );
}

const linkStyle = 'self-start rounded-4 text-body-md-strong text-brand-600 hover:underline';

function Stopped({
  title,
  workspace,
  children,
}: {
  title: string;
  workspace: string | null;
  children: ReactNode;
}) {
  return (
    <SignedOutPage title={title}>
      <p role="alert">{children}</p>
      <Link to={workspace ? settingsOf(workspace) : '/'} className={linkStyle}>
        {workspace ? 'Go to GitHub settings' : 'Go to Kaj'}
      </Link>
    </SignedOutPage>
  );
}

/** An owner approved a request, or someone installed the app from GitHub's own pages or in another tab. */
const Unknown = () => (
  <Stopped title="One more step in Kaj" workspace={null}>
    If you approved this for someone else, you’re done. Tell them to choose Finish connecting in
    Kaj. If it was for you, open Workspace settings, then GitHub, and choose Finish connecting
    there.
  </Stopped>
);
