import clsx from 'clsx';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { formErrors } from '../api/errors';
import {
  backlogId,
  useAddress,
  useCreateIssue,
  useProject,
  useProjectMembers,
  useProjects,
  useSprints,
  useSuggestions,
  type IssueType,
  type Priority,
} from '../api/queries';
import { issuePath } from '../components/copy';
import { FormDialog } from '../components/dialog';
import { controlStyle, Field, TextField } from '../components/field';
import { issueTypes, priorities } from '../components/issue';
import { MarkdownField } from '../components/markdown-field';
import { Select } from '../components/select';
import { SuggestionsPanel } from '../components/suggestion';
import { useToast } from '../components/toast';
import { useLater } from '../use-later';

/** What the dialog starts with. A subtask always comes from its parent's page. */
export type IssueStart = {
  type?: IssueType;
  parent?: { key: string; title: string };
  sprintId?: string;
};

const none = 'none';
const choices = <T extends string>(names: Record<T, string>, only = Object.keys(names) as T[]) =>
  only.map((value) => ({ value, label: names[value] }));

export const splitLabels = (text: string) =>
  text
    .split(',')
    .map((label) => label.trim())
    .filter(Boolean);

/** An empty box means no points. Undefined means it isn't a whole number from 0 to 999. */
export function readPoints(text: string) {
  if (text.trim() === '') return null;
  return /^\d{1,3}$/.test(text.trim()) ? Number(text) : undefined;
}
export const pointsHelp = 'Enter a whole number from 0 to 999';

export function CreateIssue({ start, onClose }: { start: IssueStart; onClose: () => void }) {
  const address = useAddress();
  const { data: all = [] } = useProjects();
  const projects = all.filter((project) => project.permissions.includes('issue.write'));
  const here = projects.find((project) => project.key === address.key) ?? projects[0];
  const [projectKey, setProjectKey] = useState(here?.key ?? '');
  const project = useProject(projectKey);
  const members = useProjectMembers(projectKey);
  const [type, setType] = useState<IssueType>(start.type ?? 'story');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignee, setAssignee] = useState(none);
  const [priority, setPriority] = useState<Priority>('medium');
  const [epic, setEpic] = useState(start.parent?.key ?? none);
  const [sprint, setSprint] = useState(start.sprintId ?? backlogId);
  const sprints = useSprints(projectKey);
  const [labels, setLabels] = useState('');
  const [points, setPoints] = useState('');
  const [dueOn, setDueOn] = useState('');
  const create = useCreateIssue();
  const toast = useToast();
  const navigate = useNavigate();
  const isSubtask = start.type === 'subtask';
  const { fields, form } = formErrors(create.error, [
    'type',
    'title',
    'description',
    'assigneeId',
    'priority',
    'parent',
    'sprintId',
    'points',
    'dueOn',
  ]);
  const [tried, setTried] = useState(false);
  const pointsWanted = readPoints(points);
  const suggests = project.data?.permissions.includes('suggestion.view') ?? false;
  const settled = useLater(`${title.trim()}\n${labels}`);
  const [settledTitle = '', settledLabels = ''] = settled.split('\n');
  // A letter or two is like nothing.
  const about =
    suggests && type !== 'epic' && settledTitle.length > 2
      ? {
          title: settledTitle,
          type,
          parent: epic === none ? null : epic,
          labels: splitLabels(settledLabels).slice(0, 20),
        }
      : null;
  const suggestions = useSuggestions(projectKey, about);
  const submit = () => {
    setTried(true);
    if (pointsWanted === undefined) return;
    create.mutate(
      {
        project: projectKey,
        type,
        title,
        description,
        assigneeId: assignee === none ? null : assignee,
        priority,
        parent: type === 'epic' || epic === none ? null : epic,
        sprintId: isSubtask || type === 'epic' || sprint === backlogId ? null : sprint,
        labels: splitLabels(labels),
        points: pointsWanted,
        dueOn: dueOn || null,
      },
      {
        onSuccess: (issue) => {
          onClose();
          toast({
            title: 'Issue created',
            detail: `${issue.key} ${issue.title}`,
            action: {
              label: 'View issue',
              run: () => void navigate(issuePath(address.workspace, issue.key)),
            },
          });
        },
      },
    );
  };

  return (
    <FormDialog
      open
      width="wide"
      dirty={title !== '' || description !== ''}
      title={isSubtask ? 'Add subtask' : 'Create issue'}
      submitLabel={isSubtask ? 'Add subtask' : 'Create issue'}
      onClose={onClose}
      onSubmit={submit}
      busy={create.isPending}
      error={project.error?.message ?? members.error?.message ?? sprints.error?.message ?? form}
      aside={
        suggests && (
          <SuggestionsPanel
            project={project.data?.name ?? projectKey}
            data={about ? suggestions.data : undefined}
            waiting={
              type === 'epic'
                ? "An epic isn't taken by one person. Its issues are."
                : suggestions.isError
                  ? "Suggestions didn't load. You can create the issue without them."
                  : 'Write a title to see who could take it, and issues like it.'
            }
            assignee={assignee === none ? null : assignee}
            points={pointsWanted}
            onAssign={setAssignee}
            onPoints={(next) => setPoints(String(next))}
          />
        )
      }
    >
      {isSubtask ? (
        <p className="text-text-subtle">
          Part of {start.parent?.key} {start.parent?.title}
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project">
            {(control) => (
              <Select
                {...control}
                value={projectKey}
                options={projects.map((item) => ({
                  value: item.key,
                  label: `${item.name} (${item.key})`,
                }))}
                onChange={(key) => {
                  setProjectKey(key);
                  // People, epics and sprints belong to one project.
                  setAssignee(none);
                  setEpic(none);
                  setSprint(backlogId);
                }}
              />
            )}
          </Field>
          <Field label="Type" error={fields.type}>
            {(control) => (
              <Select
                {...control}
                value={type}
                options={choices(issueTypes, ['epic', 'story', 'task', 'bug'])}
                onChange={setType}
              />
            )}
          </Field>
        </div>
      )}
      <TextField
        data-start
        label="Title"
        autoComplete="off"
        value={title}
        maxLength={255}
        onChange={(event) => setTitle(event.target.value)}
        error={fields.title}
      />
      <MarkdownField
        label="Description"
        value={description}
        onChange={setDescription}
        error={fields.description}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Assignee" error={fields.assigneeId}>
          {(control) => (
            <Select
              {...control}
              value={assignee}
              options={[
                { value: none, label: 'Unassigned' },
                ...(members.data ?? []).map(({ id, name }) => ({ value: id, label: name })),
              ]}
              onChange={setAssignee}
            />
          )}
        </Field>
        <Field label="Priority" error={fields.priority}>
          {(control) => (
            <Select
              {...control}
              value={priority}
              options={choices(priorities)}
              onChange={setPriority}
            />
          )}
        </Field>
        {!isSubtask && type !== 'epic' && (
          <Field label="Epic" error={fields.parent}>
            {(control) => (
              <Select
                {...control}
                value={epic}
                options={[
                  { value: none, label: 'None' },
                  ...(project.data?.epics ?? []).map(({ key, title: name }) => ({
                    value: key,
                    label: name,
                  })),
                ]}
                onChange={setEpic}
              />
            )}
          </Field>
        )}
        {!isSubtask && type !== 'epic' && (
          <Field label="Sprint" error={fields.sprintId}>
            {(control) => (
              <Select
                {...control}
                value={sprint}
                options={[
                  { value: backlogId, label: 'Backlog' },
                  ...(sprints.data ?? [])
                    .filter((item) => item.state !== 'completed')
                    .map(({ id, name }) => ({ value: id, label: name })),
                ]}
                onChange={setSprint}
              />
            )}
          </Field>
        )}
        <TextField
          label="Labels"
          autoComplete="off"
          value={labels}
          placeholder="Separate with commas"
          onChange={(event) => setLabels(event.target.value)}
        />
        <TextField
          label="Points"
          autoComplete="off"
          inputMode="numeric"
          value={points}
          onChange={(event) => setPoints(event.target.value)}
          error={tried && pointsWanted === undefined ? pointsHelp : fields.points}
        />
        <Field label="Due date" error={fields.dueOn}>
          {(control) => (
            <input
              {...control}
              type="date"
              value={dueOn}
              onChange={(event) => setDueOn(event.target.value)}
              className={clsx(controlStyle, !dueOn && 'text-text-subtlest')}
            />
          )}
        </Field>
      </div>
    </FormDialog>
  );
}
