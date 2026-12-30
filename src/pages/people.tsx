import { Copy, Ellipsis, Plus, UserCheck, UserMinus, X } from 'lucide-react';
import { useState } from 'react';
import { formErrors } from '../api/errors';
import { useMatchPlaceholder } from '../api/moves';
import {
  useInvitations,
  useAddress,
  useInvite,
  useMembers,
  useUpdateMember,
  useWithdrawInvitation,
  useWorkspace,
  type Invitation,
  type Member,
  type WorkspaceRole,
} from '../api/queries';
import { Button, IconButton } from '../components/button';
import { FormDialog } from '../components/dialog';
import { controlStyle, Field, TextField } from '../components/field';
import { Avatar } from '../components/identity';
import { Menu, MenuItem } from '../components/menu';
import { LoadProblem } from '../components/notes';
import { AdminNeeded } from '../components/role-needed';
import { Segments } from '../components/segments';
import { Select } from '../components/select';
import { rowStyle, Table, Th } from '../components/table';
import { useToast } from '../components/toast';
import { workspaceRoleLabel, workspaceRoles } from '../roles';
import { useTitle } from '../use-title';

export function WorkspaceSegments() {
  const base = `/w/${useAddress().workspace}/settings`;
  return (
    <Segments
      label="Workspace settings"
      options={[
        { to: `${base}/people`, label: 'People' },
        { to: `${base}/github`, label: 'GitHub' },
        { to: `${base}/email`, label: 'Email' },
        { to: `${base}/ai`, label: 'AI' },
      ]}
    />
  );
}

export function People() {
  const { data: workspace } = useWorkspace();
  useTitle('People', workspace?.name);
  if (!workspace?.permissions.includes('people.manage')) {
    return <AdminNeeded workspace={workspace} />;
  }
  return <PeopleLists workspaceName={workspace.name} />;
}

function PeopleLists({ workspaceName }: { workspaceName: string }) {
  const members = useMembers();
  const invitations = useInvitations();
  /** The address to begin with, or null while the dialog is closed. */
  const [inviting, setInviting] = useState<string | null>(null);
  const [matching, setMatching] = useState<Member | null>(null);
  const failed = [members, invitations].find((query) => query.error && !query.data);
  if (failed?.error)
    return <LoadProblem error={failed.error} retry={() => void failed.refetch()} />;
  if (!members.data || !invitations.data) return null;
  const people = members.data.filter((member) => !member.placeholder);
  const placeholders = members.data.filter((member) => member.placeholder);
  return (
    <div className="flex flex-col gap-6 p-8">
      <WorkspaceSegments />
      <div className="flex items-center gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <h1 className="text-title-lg">People</h1>
          <p className="text-text-subtle">Everyone who can sign in to {workspaceName}.</p>
        </div>
        <Button icon={Plus} onClick={() => setInviting('')}>
          Invite person
        </Button>
      </div>
      <Table
        label="People"
        head={
          <>
            <Th>Person</Th>
            <Th className="w-[190px]">Status</Th>
            <Th className="w-50">Role in the workspace</Th>
            <Th className="w-14">
              <span className="sr-only">Actions</span>
            </Th>
          </>
        }
      >
        {people.map((member) => (
          <PersonRow key={member.id} member={member} />
        ))}
      </Table>
      {invitations.data.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-title-sm">Waiting to join</h2>
          <Table
            label="Invitations"
            head={
              <>
                <Th>Email</Th>
                <Th className="w-[190px]">Link</Th>
                <Th className="w-50">Role in the workspace</Th>
                <Th className="w-14">
                  <span className="sr-only">Actions</span>
                </Th>
              </>
            }
          >
            {invitations.data.map((invitation) => (
              <InvitationRow key={invitation.id} invitation={invitation} />
            ))}
          </Table>
        </section>
      )}
      {placeholders.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-title-sm">Not here yet</h2>
            <p className="text-text-subtle">
              They come from imported projects and can’t sign in. When one of them has joined, say
              who they are, and everything of theirs moves to that person.
            </p>
          </div>
          <Table
            label="Not here yet"
            head={
              <>
                <Th>Person</Th>
                <Th className="w-[340px]">
                  <span className="sr-only">Actions</span>
                </Th>
              </>
            }
          >
            {placeholders.map((member) => (
              <PlaceholderRow
                key={member.id}
                member={member}
                invited={invitations.data.some(({ email }) => email === member.email)}
                here={people.some(({ email }) => email === member.email)}
                onInvite={() => setInviting(member.email ?? '')}
                onMatch={() => setMatching(member)}
              />
            ))}
          </Table>
        </section>
      )}
      {inviting !== null && <InvitePerson email={inviting} onClose={() => setInviting(null)} />}
      {matching && (
        <MatchPerson placeholder={matching} people={people} onClose={() => setMatching(null)} />
      )}
    </div>
  );
}

function PersonRow({ member }: { member: Member }) {
  const update = useUpdateMember();
  const toast = useToast();
  const problem = (error: Error) =>
    toast({ problem: true, title: `${member.name}'s access didn't change`, detail: error.message });
  const setActive = (active: boolean): Promise<void> =>
    update.mutateAsync({ id: member.id, active }).then(
      () =>
        toast(
          active
            ? { title: `${member.name} can sign in here again` }
            : {
                title: `${member.name} deactivated`,
                detail: 'They lost access at once. Their work is kept.',
                action: { label: 'Undo', run: () => void setActive(true) },
              },
        ),
      problem,
    );
  return (
    <tr className={`${rowStyle} h-15`}>
      <td className="px-4">
        <div className="flex items-center gap-3">
          <Avatar id={member.id} name={member.name} size={32} />
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-body-md-strong">{member.name}</span>
            <span className="truncate text-body-sm text-text-subtle">{member.email}</span>
          </div>
        </div>
      </td>
      <td className="px-4 text-text-subtle">{member.active ? 'Active' : 'Deactivated'}</td>
      <td className="px-4">
        {member.active ? (
          <Select
            look="compact"
            aria-label={`Role for ${member.name}`}
            value={member.role}
            options={workspaceRoles}
            onChange={(role) => update.mutate({ id: member.id, role }, { onError: problem })}
          />
        ) : (
          <span className="text-text-subtle">{workspaceRoleLabel(member.role)}</span>
        )}
      </td>
      <td>
        <Menu
          align="end"
          label={`Actions for ${member.name}`}
          trigger={<IconButton icon={Ellipsis} label={`Actions for ${member.name}`} />}
        >
          {member.active ? (
            <MenuItem icon={UserMinus} onSelect={() => void setActive(false)}>
              Deactivate
            </MenuItem>
          ) : (
            <MenuItem icon={UserCheck} onSelect={() => void setActive(true)}>
              Reactivate
            </MenuItem>
          )}
        </Menu>
      </td>
    </tr>
  );
}

function PlaceholderRow({
  member,
  invited,
  here,
  onInvite,
  onMatch,
}: {
  member: Member;
  invited: boolean;
  /** Someone in the workspace has the same address. */
  here: boolean;
  onInvite: () => void;
  onMatch: () => void;
}) {
  return (
    <tr className={`${rowStyle} h-15`}>
      <td className="px-4">
        <div className="flex items-center gap-3">
          <Avatar id={member.id} name={member.name} size={32} />
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-body-md-strong">{member.name}</span>
            <span className="truncate text-body-sm text-text-subtle">
              {member.email}
              {here ? ', has joined' : invited ? ', invited' : ''}
            </span>
          </div>
        </div>
      </td>
      <td className="px-4">
        <div className="flex justify-end gap-2">
          {!here && !invited && (
            <Button kind="subtle" aria-label={`Invite ${member.name}`} onClick={onInvite}>
              Invite
            </Button>
          )}
          <Button kind="secondary" aria-label={`Say who ${member.name} is`} onClick={onMatch}>
            Say who this is
          </Button>
        </div>
      </td>
    </tr>
  );
}

function MatchPerson({
  placeholder,
  people,
  onClose,
}: {
  placeholder: Member;
  people: Member[];
  onClose: () => void;
}) {
  const match = useMatchPlaceholder();
  const toast = useToast();
  const [person, setPerson] = useState(
    () => people.find(({ email }) => email === placeholder.email)?.id ?? '',
  );
  const { fields, form } = formErrors(match.error, ['person']);
  // Awaited, not given to mutate(), which forgets what to say once this row has left the page.
  const save = async () => {
    const name = people.find(({ id }) => id === person)!.name;
    try {
      await match.mutateAsync({ id: placeholder.id, person });
    } catch {
      return; // Shown in the dialog.
    }
    onClose();
    toast({ title: `${placeholder.name} is ${name}`, detail: 'Everything of theirs moved.' });
  };
  return (
    <FormDialog
      open
      title={`Who is ${placeholder.name}?`}
      description="Their issues, comments, time and history move to this person. This can’t be undone."
      submitLabel="Move everything"
      onClose={onClose}
      onSubmit={() => void save()}
      busy={match.isPending}
      submitDisabled={person === ''}
      error={form}
    >
      <Field label="Person" error={fields.person}>
        {(control) => (
          <Select
            {...control}
            value={person}
            placeholder="Choose a person"
            options={people.map(({ id, name }) => ({
              value: id,
              label: name,
              icon: <Avatar id={id} name={name} />,
            }))}
            onChange={setPerson}
          />
        )}
      </Field>
    </FormDialog>
  );
}

const aboutEmail = ({ emailState, emailedBy }: Invitation) =>
  emailState === 'sent'
    ? `Email sent by ${emailedBy}`
    : emailState === 'waiting'
      ? 'Email waiting to be sent'
      : 'Email not sent. Check the address, or send a new link yourself.';

function InvitationRow({ invitation }: { invitation: Invitation }) {
  const withdraw = useWithdrawInvitation();
  const toast = useToast();
  const until = new Date(invitation.expiresAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
  });
  return (
    <tr className={`${rowStyle} h-15`}>
      <td className="px-4">
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-body-md-strong" title={invitation.email}>
            {invitation.email}
          </span>
          {/* Empty when this server can't send email, or for one from before Kaj kept track. */}
          {invitation.emailState && (
            <span className="text-body-sm text-text-subtle">{aboutEmail(invitation)}</span>
          )}
        </div>
      </td>
      <td className="px-4 text-text-subtle">
        {invitation.expired ? 'Expired' : `Works until ${until}`}
      </td>
      <td className="px-4 text-text-subtle">{workspaceRoleLabel(invitation.role)}</td>
      <td>
        <IconButton
          icon={X}
          label={`Withdraw the invitation for ${invitation.email}`}
          onClick={() =>
            withdraw.mutate(invitation.id, {
              onSuccess: () => toast({ title: 'Invitation withdrawn', detail: invitation.email }),
              onError: (error) =>
                toast({ problem: true, title: 'Invitation not withdrawn', detail: error.message }),
            })
          }
        />
      </td>
    </tr>
  );
}

function InvitePerson({ email: known, onClose }: { email: string; onClose: () => void }) {
  const [email, setEmail] = useState(known);
  const [role, setRole] = useState<WorkspaceRole>('member');
  const [copied, setCopied] = useState(false);
  const invite = useInvite();
  const { fields, form } = formErrors(invite.error, ['email']);

  if (invite.data) {
    const { url, emailState } = invite.data;
    const copy = () =>
      navigator.clipboard.writeText(url).then(
        () => setCopied(true),
        () => setCopied(false),
      );
    return (
      <FormDialog
        open
        title="Invitation created"
        description={
          emailState
            ? `We’re emailing ${invite.data.email}. You can also send them this link yourself.`
            : `Send this link to ${invite.data.email}. Kaj did not email it.`
        }
        submitLabel="Done"
        onClose={onClose}
        onSubmit={onClose}
      >
        <Field label="Invitation link" hint="Shown only once. It works once, for seven days.">
          {(control) => (
            <div className="flex items-center gap-2">
              <input
                {...control}
                readOnly
                value={url}
                onFocus={(event) => event.target.select()}
                className={controlStyle}
              />
              <Button kind="secondary" icon={Copy} className="h-9" onClick={() => void copy()}>
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
          )}
        </Field>
        <span role="status" className="sr-only">
          {copied && 'Link copied'}
        </span>
      </FormDialog>
    );
  }
  return (
    <FormDialog
      open
      title="Invite person"
      submitLabel="Create invitation"
      onClose={onClose}
      onSubmit={() => invite.mutate({ email, role })}
      busy={invite.isPending}
      error={form}
    >
      <TextField
        label="Email"
        type="email"
        autoComplete="off"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={fields.email}
      />
      <Field
        label="Role in the workspace"
        hint={
          role === 'admin'
            ? 'Admins can open every project and manage people.'
            : 'Members open the projects they are added to, and can create their own.'
        }
      >
        {(control) => (
          <Select {...control} value={role} options={workspaceRoles} onChange={setRole} />
        )}
      </Field>
    </FormDialog>
  );
}
