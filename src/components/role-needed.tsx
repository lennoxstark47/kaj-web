import { useProjectMembers, type Workspace } from '../api/queries';
import { PageNote } from './notes';

/** For a page someone opened by its address, and their role doesn't allow. */
export function RoleNeeded({ role, page }: { role: string; page: string }) {
  const { data: members } = useProjectMembers();
  if (!members) return null;
  const managers = members.filter((member) => member.role === 'manager');
  const who = [...managers.map((member) => member.name), 'a workspace admin'].join(' or ');
  return (
    <PageNote title={`You need the ${role} role to open ${page}`}>
      {who[0]!.toUpperCase() + who.slice(1)} can change your role.
    </PageNote>
  );
}

/** The same, for a page of the whole workspace. */
export function AdminNeeded({ workspace }: { workspace: Workspace | undefined }) {
  return (
    <PageNote title="You need to be a workspace admin to open this page">
      Any admin of {workspace?.name} can change your role.
    </PageNote>
  );
}
