import clsx from 'clsx';
import { useState } from 'react';
import {
  useConnectGithub,
  useDisconnectGithub,
  useFinishGithub,
  useGithub,
  useProjects,
  useWorkspace,
  type Github,
  type ProjectSummary,
  type Workspace,
} from '../../api/queries';
import { Button, ButtonLink } from '../../components/button';
import { agoInText, useMinute } from '../../components/claude-note';
import { CodeBlock } from '../../components/code-block';
import { FormDialog } from '../../components/dialog';
import { Abilities, Ability, Step, Steps } from '../../components/guide';
import { Mark } from '../../components/identity';
import { TextLabel } from '../../components/issue';
import { LoadProblem } from '../../components/notes';
import { GithubMark } from '../../components/pull-request';
import { AdminNeeded } from '../../components/role-needed';
import { useToast } from '../../components/toast';
import { dayOf } from '../../time';
import { useTitle } from '../../use-title';
import { WorkspaceSegments } from '../people';
import { ChooseRepositories } from './choose';
import { labelsFor } from './labels';
import { rememberWorkspace } from './return';

type Account = Github['accounts'][number];

export function GithubSettings() {
  const { data: workspace } = useWorkspace();
  useTitle('GitHub', workspace?.name);
  if (!workspace?.permissions.includes('workspace.integrations')) {
    return <AdminNeeded workspace={workspace} />;
  }
  return <GithubPage workspace={workspace} />;
}

function GithubPage({ workspace }: { workspace: Workspace }) {
  const github = useGithub();
  const projects = useProjects();
  const connect = useConnectGithub();
  const finish = useFinishGithub(workspace.slug);
  const toast = useToast();
  const failed = [github, projects].find((query) => query.error && !query.data);
  if (failed?.error) {
    return <LoadProblem error={failed.error} retry={() => void failed.refetch()} />;
  }
  if (!github.data || !projects.data) return null;
  const { available, accounts } = github.data;
  const connected = accounts.length > 0;
  const open = {
    onSuccess: ({ url }: { url: string }) => {
      rememberWorkspace(workspace.slug);
      window.location.assign(url);
    },
    onError: (error: Error) =>
      toast({ problem: true, title: "GitHub didn't open", detail: error.message }),
  };
  return (
    <div className="flex flex-col gap-6 p-8">
      <WorkspaceSegments />
      <div className="flex items-center gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <h1 className="text-title-lg">GitHub</h1>
          <p className="text-text-subtle">
            {connected
              ? 'Pull requests, their commits and their checks show on the issues they belong to.'
              : 'Show pull requests, their commits and their checks on the issues they belong to.'}
          </p>
        </div>
        {available && (
          <Button
            kind={connected ? 'secondary' : 'primary'}
            busy={connect.isPending}
            onClick={() => connect.mutate(undefined, open)}
          >
            {connected ? 'Connect another account' : 'Connect GitHub'}
          </Button>
        )}
      </div>
      {!available && (
        <p className="rounded-6 bg-bg-neutral px-3 py-2">
          GitHub isn’t set up on this Kaj server. Whoever runs the server can add it in its
          settings.
          {connected && ' Until then, nothing here is updated.'}
        </p>
      )}
      {connected ? (
        <>
          <Accounts github={github.data} workspace={workspace} />
          <Projects github={github.data} projects={projects.data} />
        </>
      ) : (
        available && <BeforeConnecting />
      )}
      {available && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-text-subtle">
            Asked an owner to approve Kaj, or stopped halfway? Continue here once it’s approved.
          </p>
          <Button
            kind="secondary"
            busy={finish.isPending}
            onClick={() => finish.mutate(undefined, open)}
          >
            Finish connecting
          </Button>
        </div>
      )}
    </div>
  );
}

function BeforeConnecting() {
  return (
    <div className="flex flex-col items-stretch gap-6 lg:flex-row lg:items-start">
      <Steps>
        <Step number={1} title="Choose repositories on GitHub">
          <p className="text-text-subtle">
            GitHub asks which account and which repositories Kaj may read. You can change this
            later. If the account isn’t yours, GitHub asks its owners to approve it first.
          </p>
        </Step>
        <Step number={2} title="Choose which projects use them">
          <p className="text-text-subtle">
            Back in Kaj, pick the repositories of each project. Its developers and project managers
            see the pull requests.
          </p>
        </Step>
        <Step number={3} title="Put the issue key in the branch name">
          <p className="text-text-subtle">
            The pull request then shows on the issue. “Copy branch name” in the issue menu gives you
            one.
          </p>
          <CodeBlock what="Branch name">med-42-split-one-order-across-two-pharmacies</CodeBlock>
        </Step>
      </Steps>
      <Abilities
        title="What Kaj can do"
        note="GitHub’s permission to read pull requests also allows reading the lines they change. Kaj never asks for them. Viewers don’t see any of this."
      >
        <Ability title="Read pull requests">
          Title, description, branch, commits, reviews and state.
        </Ability>
        <Ability title="Read checks">Whether tests pass.</Ability>
        <Ability never title="Never">
          Change anything on GitHub, or ask for your code.
        </Ability>
      </Abilities>
    </div>
  );
}

function Accounts({ github, workspace }: { github: Github; workspace: Workspace }) {
  useMinute();
  const [leaving, setLeaving] = useState<Account | null>(null);
  return (
    <section aria-labelledby="accounts" className="flex flex-col gap-3">
      <h2 id="accounts" className="text-title-sm">
        Accounts
      </h2>
      <ul className="rounded-8 border border-line">
        {github.accounts.map((account) => {
          const count = github.repositories.filter((one) => one.accountId === account.id).length;
          return (
            <li
              key={account.id}
              className="flex min-h-15 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2 last:border-b-0"
            >
              <GithubMark />
              <div className="flex min-w-40 flex-1 flex-col">
                <span className="truncate text-body-md-strong" title={account.name}>
                  {account.name}
                </span>
                <span className="text-body-sm text-text-subtle">
                  {count === 1 ? '1 repository' : `${count} repositories`} · connected by{' '}
                  {account.connectedBy.name}, {dayOf(account.connectedAt)}
                </span>
              </div>
              <span className={account.paused ? 'text-orange-600' : 'text-text-subtle'}>
                {account.paused ? 'Paused on GitHub' : `Updated ${agoInText(account.readAt)}`}
              </span>
              {account.manageUrl && (
                <ButtonLink
                  kind="subtle"
                  href={account.manageUrl}
                  aria-label={`Manage on GitHub: ${account.name}`}
                  // GitHub comes back to Kaj after a change, in this tab.
                  onClick={() => rememberWorkspace(workspace.slug)}
                >
                  Manage on GitHub
                </ButtonLink>
              )}
              <Button
                kind="secondary"
                aria-label={`Disconnect ${account.name}`}
                onClick={() => setLeaving(account)}
              >
                Disconnect
              </Button>
            </li>
          );
        })}
      </ul>
      {leaving && <Disconnect account={leaving} onClose={() => setLeaving(null)} />}
    </section>
  );
}

function Disconnect({ account, onClose }: { account: Account; onClose: () => void }) {
  const disconnect = useDisconnectGithub();
  const toast = useToast();
  return (
    <FormDialog
      open
      title={`Disconnect ${account.name}`}
      description="Kaj is uninstalled from this account on GitHub, and can’t read it any more. Its pull requests stay on issues as they are now. If you connect it again, each project uses the same repositories as before."
      submitLabel="Disconnect"
      onClose={onClose}
      onSubmit={() =>
        disconnect.mutate(account.id, {
          onSuccess: () => {
            onClose();
            toast({ title: `${account.name} disconnected` });
          },
        })
      }
      busy={disconnect.isPending}
      error={disconnect.error?.message}
    />
  );
}

function Projects({ github, projects }: { github: Github; projects: ProjectSummary[] }) {
  const [choosing, setChoosing] = useState<ProjectSummary | null>(null);
  const names = labelsFor(github.repositories);
  return (
    <section aria-labelledby="projects" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="projects" className="text-title-sm">
          Projects
        </h2>
        <p className="text-text-subtle">
          {projects.length > 0
            ? 'A project shows only pull requests from the repositories you choose for it.'
            : 'No projects yet. Create one, then choose its repositories here.'}
        </p>
      </div>
      {projects.length > 0 && (
        <ul className="rounded-8 border border-line">
          {projects.map((project) => {
            const used = github.repositories.filter((one) => one.projects.includes(project.key));
            return (
              <li
                key={project.id}
                className="flex min-h-13 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2 last:border-b-0"
              >
                <Mark id={project.key} name={project.name} size={20} />
                <span className="w-50 truncate text-body-md-strong" title={project.name}>
                  {project.name}
                </span>
                <span
                  className={clsx(
                    'flex min-w-40 flex-1 flex-wrap gap-1.5',
                    used.length === 0 && 'text-text-subtle',
                  )}
                >
                  {used.length === 0
                    ? 'No repositories yet'
                    : used.map((one) => <TextLabel key={one.id}>{names.get(one.id)!}</TextLabel>)}
                </span>
                <Button
                  kind="secondary"
                  aria-label={`Choose repositories for ${project.name}`}
                  onClick={() => setChoosing(project)}
                >
                  Choose repositories
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {choosing && (
        <ChooseRepositories
          project={choosing}
          projects={projects}
          repositories={github.repositories}
          onClose={() => setChoosing(null)}
        />
      )}
    </section>
  );
}
