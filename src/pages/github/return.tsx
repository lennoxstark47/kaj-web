import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { ApiError } from '../../api/client';
import { useGithubConfirm, useGithubSignIn } from '../../api/queries';
import { LoadProblem } from '../../components/notes';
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
      <Stopped title="An owner has to connect this account" workspace={workspace}>
        GitHub sent the owners of that account a request. Approving it doesn’t connect it to Kaj.
        Ask an owner to decline it, and then to connect GitHub here themselves. They need to be a
        workspace admin in Kaj.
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
  return <Waiting />;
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
  return <Waiting />;
}

const again =
  'Kaj is installed on that GitHub account but can’t use it yet. Uninstall it there, then connect again.';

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
  return (
    <Stopped title="GitHub isn’t connected" workspace={workspace}>
      {error.message}
      {['github_expired', 'github_unavailable'].includes(code) && ` ${again}`}
    </Stopped>
  );
}

function Waiting() {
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

/** Someone installed the app from GitHub's own pages, or in another tab. */
const Unknown = () => (
  <Stopped title="Start from Kaj" workspace={null}>
    Kaj can’t tell which workspace this is for. Open Workspace settings, then GitHub, and connect
    from there. If Kaj is already installed on that GitHub account, uninstall it first.
  </Stopped>
);
