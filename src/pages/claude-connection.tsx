import clsx from 'clsx';
import { Check, Plus, Terminal, X, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { formErrors } from '../api/errors';
import {
  useAllowClaude,
  useCreateToken,
  useProjects,
  useRevokeToken,
  useTokens,
  useWorkspace,
  type AccessToken,
  type Workspace,
} from '../api/queries';
import { Button } from '../components/button';
import { agoInText, useMinute } from '../components/claude-note';
import { CodeBlock } from '../components/code-block';
import { FormDialog } from '../components/dialog';
import { Field, TextField } from '../components/field';
import { LoadProblem } from '../components/notes';
import { Select } from '../components/select';
import { useToast } from '../components/toast';
import { dayOf } from '../time';
import { useTitle } from '../use-title';

const command = (token: string) =>
  `claude mcp add --transport http kaj ${window.location.origin}/mcp --header "Authorization: Bearer ${token}"`;

export function ClaudeConnection() {
  const { data: workspace } = useWorkspace();
  const tokens = useTokens();
  const [creating, setCreating] = useState(false);
  useTitle('Claude connection', workspace?.name);
  if (!workspace) return null;
  if (tokens.error && !tokens.data) {
    return <LoadProblem error={tokens.error} retry={() => void tokens.refetch()} />;
  }
  if (!tokens.data) return null;
  const on = workspace.mcpEnabled;
  const isAdmin = workspace.permissions.includes('workspace.mcp');
  return (
    <div className="flex flex-col gap-6 p-8">
      <div className="flex items-center gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <h1 className="text-title-lg">Claude connection</h1>
          <p className="text-text-subtle">
            Let Claude read and update your projects in {workspace.name}. It acts as you, with your
            access.
          </p>
        </div>
        {on && (
          <Button icon={Plus} onClick={() => setCreating(true)}>
            Create token
          </Button>
        )}
      </div>
      {!on && (
        <p className="rounded-6 bg-bg-neutral px-3 py-2">
          Claude is turned off in {workspace.name}. Access tokens don't work until{' '}
          {isAdmin ? 'you turn it on again' : 'a workspace admin turns it on again'}.
        </p>
      )}
      <div className="flex flex-col items-stretch gap-6 lg:flex-row lg:items-start">
        <Steps />
        <Abilities />
      </div>
      <Tokens tokens={tokens.data} />
      {isAdmin && <Allow workspace={workspace} />}
      {creating && <CreateToken onClose={() => setCreating(false)} />}
    </div>
  );
}

function Steps() {
  const { data: projects } = useProjects();
  const project = projects?.find(({ sprint }) => sprint);
  return (
    <ol aria-label="How to connect" className="min-w-0 flex-1 rounded-8 border border-line">
      <Step number={1} title="Create an access token">
        <p className="text-text-subtle">
          Kaj shows the token once. Choose read only if Claude should not change anything.
        </p>
      </Step>
      <Step number={2} title="Run this in your terminal">
        <CodeBlock what="Command">{command('YOUR_TOKEN')}</CodeBlock>
      </Step>
      <Step number={3} title="Ask Claude something">
        <CodeBlock what="Prompt">
          {project
            ? `What is left in the current ${project.name} sprint?`
            : 'What is assigned to me in Kaj?'}
        </CodeBlock>
      </Step>
    </ol>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4 border-b border-line p-5 last:border-b-0">
      <span
        aria-hidden
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-body-md-strong text-brand-700"
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3 pt-1">
        <h2 className="text-body-md-strong">{title}</h2>
        {children}
      </div>
    </li>
  );
}

function Abilities() {
  return (
    <section
      aria-labelledby="abilities"
      className="flex flex-col gap-4 rounded-8 bg-bg-sunken p-5 lg:w-85 lg:shrink-0"
    >
      <h2 id="abilities" className="text-title-sm">
        What Claude can do
      </h2>
      <ul className="flex flex-col gap-4">
        <Ability icon={Check} tone="text-green-600" title="Read">
          Projects, issues, sprints, comments and history.
        </Ability>
        <Ability icon={Check} tone="text-green-600" title="Change">
          Create and update issues, comment, run sprints and create projects.
        </Ability>
        <Ability icon={X} tone="text-red-600" title="Never">
          Delete anything, manage members or create tokens.
        </Ability>
      </ul>
      <p className="text-body-sm text-text-subtle">Issues Claude reads are sent to Anthropic.</p>
    </section>
  );
}

function Ability({
  icon: Icon,
  tone,
  title,
  children,
}: {
  icon: LucideIcon;
  tone: string;
  title: string;
  children: string;
}) {
  return (
    <li className="flex gap-3">
      <Icon size={16} aria-hidden className={clsx('mt-0.5 shrink-0', tone)} />
      <div className="flex flex-col gap-1">
        <span className="text-body-md-strong">{title}</span>
        <span className="text-text-subtle">{children}</span>
      </div>
    </li>
  );
}

const accessLabel = (canChange: boolean) => (canChange ? 'Read and change' : 'Read only');

function Tokens({ tokens }: { tokens: AccessToken[] }) {
  useMinute();
  const [revoking, setRevoking] = useState<AccessToken | null>(null);
  return (
    <section aria-labelledby="tokens" className="flex flex-col gap-3">
      <h2 id="tokens" className="text-title-sm">
        Your tokens
      </h2>
      {tokens.length === 0 ? (
        <p className="text-text-subtle">
          No tokens yet. Claude can't open Kaj for you until you create one.
        </p>
      ) : (
        <ul className="rounded-8 border border-line">
          {tokens.map((token) => (
            <li
              key={token.id}
              className="flex min-h-13 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2 last:border-b-0"
            >
              <Terminal size={16} aria-hidden className="shrink-0 text-text-subtle" />
              <span className="min-w-40 flex-1 truncate text-body-md-strong" title={token.name}>
                {token.name}
              </span>
              <span className="w-35">{accessLabel(token.canChange)}</span>
              <span className="w-35 text-text-subtle">
                {token.lastUsedAt ? `Used ${agoInText(token.lastUsedAt)}` : 'Never used'}
              </span>
              <span className={clsx('w-35', token.expired ? 'text-red-600' : 'text-text-subtle')}>
                {token.expired ? 'Expired' : `Expires ${dayOf(token.expiresAt)}`}
              </span>
              <Button
                kind="secondary"
                aria-label={`Revoke ${token.name}`}
                onClick={() => setRevoking(token)}
              >
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}
      {revoking && <RevokeToken token={revoking} onClose={() => setRevoking(null)} />}
    </section>
  );
}

function RevokeToken({ token, onClose }: { token: AccessToken; onClose: () => void }) {
  const revoke = useRevokeToken();
  const toast = useToast();
  return (
    <FormDialog
      open
      title="Revoke token"
      description={`Claude loses access at once wherever "${token.name}" is used. You can't undo this, but you can create a new token.`}
      submitLabel="Revoke token"
      onClose={onClose}
      onSubmit={() =>
        revoke.mutate(token.id, {
          onSuccess: () => {
            onClose();
            toast({ title: `${token.name} revoked` });
          },
        })
      }
      busy={revoke.isPending}
      error={revoke.error?.message}
    />
  );
}

const lifetimes = [
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '365', label: '1 year' },
] as const;
const access = [
  { value: 'change', label: accessLabel(true) },
  { value: 'read', label: accessLabel(false) },
] as const;

function CreateToken({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [scope, setScope] = useState<'change' | 'read'>('change');
  const [days, setDays] = useState<(typeof lifetimes)[number]['value']>('90');
  const create = useCreateToken();
  const { fields, form } = formErrors(create.error, ['name']);
  if (create.data) {
    const { token } = create.data;
    return (
      <FormDialog
        open
        width="wide"
        dirty
        title="Token created"
        description="Copy it now. Kaj keeps no copy and can't show it again."
        submitLabel="Done"
        onClose={onClose}
        onSubmit={onClose}
      >
        <div className="flex flex-col gap-1">
          <h3 className="text-body-sm-strong text-text-subtle">Access token</h3>
          <CodeBlock what="Token">{token}</CodeBlock>
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="text-body-sm-strong text-text-subtle">
            Or run this in your terminal. The token is already in it.
          </h3>
          <CodeBlock what="Command">{command(token)}</CodeBlock>
        </div>
      </FormDialog>
    );
  }
  return (
    <FormDialog
      open
      title="Create token"
      submitLabel="Create token"
      onClose={onClose}
      onSubmit={() =>
        create.mutate({ name, canChange: scope === 'change', expiresInDays: Number(days) })
      }
      busy={create.isPending}
      error={form}
    >
      <TextField
        label="Name"
        autoComplete="off"
        maxLength={60}
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={fields.name}
        hint="Where you will use it, such as Work laptop."
      />
      <Field
        label="Claude can"
        hint={
          scope === 'change'
            ? 'Everything you can do with projects, issues and comments, except delete.'
            : 'Read what you can read. Nothing can be changed with this token.'
        }
      >
        {(control) => (
          <Select {...control} value={scope} options={[...access]} onChange={setScope} />
        )}
      </Field>
      <Field label="Works for">
        {(control) => (
          <Select {...control} value={days} options={[...lifetimes]} onChange={setDays} />
        )}
      </Field>
    </FormDialog>
  );
}

/** For workspace admins only. */
function Allow({ workspace }: { workspace: Workspace }) {
  const allow = useAllowClaude();
  const toast = useToast();
  const on = workspace.mcpEnabled;
  const set = async (next: boolean) => {
    try {
      await allow.mutateAsync(next);
    } catch (error) {
      return toast({
        problem: true,
        title: "This didn't change",
        detail: (error as Error).message,
      });
    }
    if (next) return toast({ title: 'Claude can connect again' });
    toast({
      title: 'Claude turned off',
      detail: 'Every token in this workspace stopped working.',
      action: { label: 'Undo', run: () => void set(true) },
    });
  };
  return (
    <section aria-labelledby="allow" className="flex items-center gap-4 border-t border-line pt-6">
      <div className="flex flex-1 flex-col gap-1">
        <h2 id="allow" className="text-title-sm">
          Claude in this workspace
        </h2>
        <p className="text-text-subtle">
          {on
            ? `Everyone in ${workspace.name} can connect Claude with their own access.`
            : `Nobody in ${workspace.name} can connect Claude.`}
        </p>
      </div>
      <Button kind="secondary" busy={allow.isPending} onClick={() => void set(!on)}>
        {on ? 'Turn off for everyone' : 'Turn on'}
      </Button>
    </section>
  );
}
