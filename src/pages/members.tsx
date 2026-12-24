import { Check, Ellipsis, Plus, UserMinus } from 'lucide-react';
import { useState } from 'react';
import { formErrors } from '../api/errors';
import {
  useMembers,
  useProjectMembers,
  useRemoveProjectMember,
  useSetProjectMember,
  type ProjectMember,
  type ProjectRole,
} from '../api/queries';
import { Button, IconButton } from '../components/button';
import { FormDialog } from '../components/dialog';
import { Field } from '../components/field';
import { Avatar } from '../components/identity';
import { Menu, MenuItem } from '../components/menu';
import { LoadProblem, PageNote } from '../components/notes';
import { Select } from '../components/select';
import { rowStyle, Table, Th } from '../components/table';
import { useToast } from '../components/toast';
import { projectRoles } from '../roles';
import { useTitle } from '../use-title';
import { useCurrentProject } from './project';

export function Members() {
  const project = useCurrentProject();
  useTitle('Members', project.name);
  const members = useProjectMembers();
  const [adding, setAdding] = useState(false);

  if (members.error && !members.data) {
    return <LoadProblem error={members.error} retry={() => void members.refetch()} />;
  }
  if (!members.data) return null;
  if (!project.permissions.includes('project.members')) {
    const managers = members.data.filter((member) => member.role === 'manager');
    return (
      <PageNote title="You need the project manager role to open Settings">
        {managers.map((member) => member.name).join(' or ')} or a workspace admin can change your
        role.
      </PageNote>
    );
  }
  return (
    <div className="flex flex-col gap-6 px-8 pt-6 pb-8">
      <div className="flex">
        <span
          aria-current="page"
          className="flex h-7 items-center rounded-4 bg-brand-100 px-3 text-body-sm-strong text-brand-700"
        >
          Members
        </span>
      </div>
      <div className="flex items-center gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <h2 className="text-title-md">Members</h2>
          <p className="text-text-subtle">
            Only people listed here and workspace admins can open {project.name}.
          </p>
        </div>
        <Button icon={Plus} onClick={() => setAdding(true)}>
          Add person
        </Button>
      </div>
      <Table
        label="Members"
        head={
          <>
            <Th>Person</Th>
            <Th className="w-[190px]">In the workspace</Th>
            <Th className="w-50">Role in this project</Th>
            <Th className="w-14">
              <span className="sr-only">Actions</span>
            </Th>
          </>
        }
      >
        {members.data.map((member) => (
          <Row key={member.id} member={member} />
        ))}
      </Table>
      <RoleTable />
      {adding && <AddPerson current={members.data} onClose={() => setAdding(false)} />}
    </div>
  );
}

function Row({ member }: { member: ProjectMember }) {
  const setMember = useSetProjectMember();
  const removeMember = useRemoveProjectMember();
  const toast = useToast();
  const problem = (error: Error) =>
    toast({ problem: true, title: `${member.name}'s access didn't change`, detail: error.message });
  const remove = () =>
    removeMember.mutate(member.id, {
      onError: problem,
      onSuccess: () =>
        toast({
          title: `${member.name} removed`,
          action: {
            label: 'Undo',
            run: () =>
              void setMember.mutateAsync({ id: member.id, role: member.role }).catch(problem),
          },
        }),
    });
  return (
    <tr className={`${rowStyle} h-14`}>
      <td className="px-4">
        <div className="flex items-center gap-3">
          <Avatar id={member.id} name={member.name} size={32} />
          <span className="truncate text-body-md-strong">{member.name}</span>
        </div>
      </td>
      <td className="px-4 text-text-subtle">
        {member.workspaceRole === 'admin' ? 'Admin, full access' : 'Member'}
      </td>
      <td className="px-4">
        <Select
          look="compact"
          aria-label={`Role for ${member.name}`}
          value={setMember.isPending ? setMember.variables.role : member.role}
          options={projectRoles}
          onChange={(role) => setMember.mutate({ id: member.id, role }, { onError: problem })}
        />
      </td>
      <td>
        <Menu
          align="end"
          label={`Actions for ${member.name}`}
          trigger={<IconButton icon={Ellipsis} label={`Actions for ${member.name}`} />}
        >
          <MenuItem icon={UserMinus} onSelect={remove}>
            Remove from project
          </MenuItem>
        </Menu>
      </td>
    </tr>
  );
}

function AddPerson({ current, onClose }: { current: ProjectMember[]; onClose: () => void }) {
  const people = useMembers();
  const [id, setId] = useState('');
  const [role, setRole] = useState<ProjectRole>('developer');
  const [missing, setMissing] = useState(false);
  const add = useSetProjectMember();
  const toast = useToast();
  const { form } = formErrors(add.error, []);
  const here = new Set(current.map((member) => member.id));
  const others = (people.data ?? []).filter((person) => person.active && !here.has(person.id));
  const everyoneIsHere = people.isSuccess && others.length === 0;
  const submit = () => {
    if (everyoneIsHere) return onClose();
    if (!id) return setMissing(true);
    add.mutate(
      { id, role },
      {
        onSuccess: (person) => {
          onClose();
          toast({ title: `${person.name} added` });
        },
      },
    );
  };
  return (
    <FormDialog
      open
      title="Add person"
      description={
        everyoneIsHere
          ? 'Everyone in the workspace is already in this project. A workspace admin can invite more people.'
          : undefined
      }
      submitLabel={everyoneIsHere ? 'Close' : 'Add person'}
      onClose={onClose}
      onSubmit={submit}
      busy={add.isPending}
      error={people.error?.message ?? form}
    >
      {!everyoneIsHere && (
        <>
          <Field label="Person" error={missing && !id ? 'Choose a person' : undefined}>
            {(control) => (
              <Select
                {...control}
                value={id}
                placeholder="Choose a person"
                options={others.map((person) => ({ value: person.id, label: person.name }))}
                onChange={setId}
              />
            )}
          </Field>
          <Field label="Role in this project">
            {(control) => (
              <Select {...control} value={role} options={projectRoles} onChange={setRole} />
            )}
          </Field>
        </>
      )}
    </FormDialog>
  );
}

// Explains the roles in words. The server decides, from its own table.
const abilities: [text: string, viewer: boolean, developer: boolean][] = [
  ['See issues, the board and history, and comment', true, true],
  ['Create and change issues', false, true],
  ['Log own time', false, true],
  ['Plan, start and complete sprints', false, false],
  ['See reports and everyone’s time, and approve timesheets', false, false],
  ['Change settings, statuses and members', false, false],
];

function RoleTable() {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-title-sm">What each role can do</h2>
      <Table
        label="What each role can do"
        head={
          <>
            <Th>Can do</Th>
            {['Viewer', 'Developer', 'Project manager'].map((role) => (
              <Th key={role} className="w-34 px-0 text-center">
                {role}
              </Th>
            ))}
          </>
        }
      >
        {abilities.map(([text, viewer, developer]) => (
          <tr key={text} className={`${rowStyle} h-10`}>
            <th scope="row" className="px-4 text-body-md">
              {text}
            </th>
            {[viewer, developer, true].map((allowed, column) => (
              <td key={column}>
                {allowed ? (
                  <Check size={16} role="img" aria-label="Yes" className="mx-auto text-green-600" />
                ) : (
                  <span role="img" aria-label="No" className="block text-center text-text-subtlest">
                    –
                  </span>
                )}
              </td>
            ))}
          </tr>
        ))}
      </Table>
    </section>
  );
}
