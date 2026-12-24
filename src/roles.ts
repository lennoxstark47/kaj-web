import type { ProjectRole, WorkspaceRole } from './api/queries';

/** Names for showing and choosing roles. What a role allows comes from the server's permissions. */
export const projectRoles: { value: ProjectRole; label: string }[] = [
  { value: 'manager', label: 'Project manager' },
  { value: 'developer', label: 'Developer' },
  { value: 'viewer', label: 'Viewer' },
];
export const workspaceRoles: { value: WorkspaceRole; label: string }[] = [
  { value: 'member', label: 'Member' },
  { value: 'admin', label: 'Admin' },
];
export const workspaceRoleLabel = (role: WorkspaceRole) =>
  workspaceRoles.find((option) => option.value === role)!.label;
