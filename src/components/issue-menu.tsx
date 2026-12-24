import { Archive, Columns3, Link, Terminal, Tags, User } from 'lucide-react';
import {
  useArchiveIssue,
  useMe,
  useMoveIssue,
  useUpdateIssue,
  type IssueType,
  type Project,
} from '../api/queries';
import { useAddress } from '../api/queries';
import { issuePath, useCopy, useCopyLink } from './copy';
import { issueTypes, StatusLabel, TypeIcon } from './issue';
import { MenuChoice, MenuDivider, MenuItem, SubMenu } from './menu';
import { useToast } from './toast';

/** Archives with a message that offers Undo, so it needs no question first. */
export function useArchiveWithUndo() {
  const archive = useArchiveIssue();
  const toast = useToast();
  const setArchived = async (key: string, archived: boolean) => {
    try {
      await archive.mutateAsync({ key, archived });
    } catch (error) {
      toast({ problem: true, title: `${key} didn't change`, detail: (error as Error).message });
      return;
    }
    if (!archived) return toast({ title: `${key} restored` });
    toast({
      title: `${key} archived`,
      detail: 'It no longer appears on the board. Nothing was deleted.',
      action: { label: 'Undo', run: () => void setArchived(key, false) },
    });
  };
  return setArchived;
}

/** Someone can be given an issue only if they are in its project. An admin outside it can't. */
export const canBeAssigned = (project: Project) => project.role !== null;

/** What the issue menu holds, on a card and on the Issue screen. Moving to a sprint joins in phase 4. */
export function IssueMenuItems({
  issue,
  project,
  inBoard,
}: {
  issue: { key: string; version: number; type: IssueType; assignee: { id: string } | null };
  project: Project;
  /** The status, when this is a card. The Issue screen has its own button for it. */
  inBoard?: { statusId: string };
}) {
  const { workspace } = useAddress();
  const { data: me } = useMe();
  const update = useUpdateIssue(issue.key);
  const move = useMoveIssue();
  const setArchived = useArchiveWithUndo();
  const copyLink = useCopyLink();
  const copy = useCopy();
  const toast = useToast();
  const onError = (error: Error) =>
    toast({ problem: true, title: `${issue.key} didn't change`, detail: error.message });
  const change = (changes: Parameters<typeof update.mutate>[0]) =>
    update.mutate({ version: issue.version, ...changes }, { onError });
  const canWrite = project.permissions.includes('issue.write');
  return (
    <>
      <MenuItem icon={Link} onSelect={() => void copyLink(issuePath(workspace, issue.key))}>
        Copy link
      </MenuItem>
      <MenuItem
        icon={Terminal}
        onSelect={() => void copy(`Work on ${issue.key} in Kaj.`, 'Prompt')}
      >
        Copy prompt for Claude
      </MenuItem>
      {canWrite && (
        <>
          <MenuDivider />
          {me && canBeAssigned(project) && issue.assignee?.id !== me.id && (
            <MenuItem icon={User} onSelect={() => change({ assigneeId: me.id })}>
              Assign to me
            </MenuItem>
          )}
          {inBoard ? (
            <SubMenu icon={Columns3} label="Change status">
              <MenuChoice
                value={inBoard.statusId}
                onChange={(statusId) =>
                  move.mutate({ key: issue.key, statusId, place: {} }, { onError })
                }
                options={project.statuses.map((status) => ({
                  value: status.id,
                  label: status.name,
                  show: <StatusLabel status={status} all={project.statuses} />,
                }))}
              />
            </SubMenu>
          ) : (
            issue.type !== 'subtask' && (
              <SubMenu icon={Tags} label="Change type">
                <MenuChoice
                  value={issue.type}
                  onChange={(type) => change({ type })}
                  options={(['epic', 'story', 'task', 'bug'] as const).map((type) => ({
                    value: type,
                    label: issueTypes[type],
                    show: (
                      <>
                        <TypeIcon type={type} />
                        {issueTypes[type]}
                      </>
                    ),
                  }))}
                />
              </SubMenu>
            )
          )}
          <MenuDivider />
          <MenuItem icon={Archive} danger onSelect={() => void setArchived(issue.key, true)}>
            Archive issue
          </MenuItem>
        </>
      )}
    </>
  );
}
