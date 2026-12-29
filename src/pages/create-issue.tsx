import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { formErrors } from '../api/errors';
import { useDeleteAttachment, useUploads } from '../api/files';
import {
  backlogId,
  useAddress,
  useCreateIssue,
  useProject,
  useProjectMembers,
  useProjects,
  useSprints,
  useSuggestions,
  useTicketCheck,
  useTranslatedCheck,
  useWorkspace,
  useWriteForMe,
  type Attachment,
  type IssueType,
  type Priority,
  type TicketFinding,
} from '../api/queries';
import { AttachmentList } from '../components/attachments';
import { issuePath } from '../components/copy';
import { FormDialog } from '../components/dialog';
import { controlStyle, Field, TextField } from '../components/field';
import { issueTypes, priorities } from '../components/issue';
import { findWord } from '../components/find-word';
import { withoutFile } from '../components/plain-field';
import { MarkdownField, type MarkdownHandle } from '../components/markdown-field';
import { ErrorNote } from '../components/notes';
import { Select } from '../components/select';
import { SuggestionsPanel } from '../components/suggestion';
import {
  NewSubtasks,
  OtherLanguage,
  TicketCheckPart,
  type AskAi,
} from '../components/ticket-check';
import { useToast } from '../components/toast';
import { useAfterPress } from '../use-after-press';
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

const sayWith = (subtasks: number) =>
  subtasks === 0 ? '' : `, with ${subtasks} ${subtasks === 1 ? 'subtask' : 'subtasks'}`;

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
  // Files belong to a project, and go with the issue once it is created.
  const uploads = useUploads(projectKey, null);
  const [files, setFiles] = useState<Attachment[]>([]);
  const forget = useDeleteAttachment(null);
  const upload = uploads.add;
  const addFile =
    upload &&
    (async (file: File) => {
      const added = await upload(file);
      setFiles((all) => [...all, added]);
      return added;
    });
  const cancel = () => {
    // Nobody will use them any more. If this fails, Kaj erases them by itself in a few days.
    for (const { id } of files) void forget(id).catch(() => undefined);
    onClose();
  };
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
    'subtasks',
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
  // What could be clearer, once the person has left the description. Not while they type.
  const field = useRef<MarkdownHandle>(null);
  const titleBox = useRef<HTMLInputElement>(null);
  const [described, setDescribed] = useState(false);
  const [text, setText] = useState<{ title: string; description: string } | null>(null);
  const [dismissed, setDismissed] = useState<TicketFinding['kind'][]>([]);
  /** Its line was added. It stays away until the person has left again and there is a new answer. */
  const [added, setAdded] = useState<{ kind: TicketFinding['kind']; left: boolean } | null>(null);
  const [subtasks, setSubtasks] = useState<string[]>([]);
  const canSplit = !isSubtask && type !== 'epic';
  const checks = suggests && canSplit && (project.data?.ticketCheck ?? false);
  const readText = () => {
    // Back in the description already, because the button that was pressed put a line there.
    if (field.current?.focused()) return;
    setAdded(added && { ...added, left: true });
    setText(title.trim() === '' ? null : { title: title.trim(), description });
  };
  const latest = useRef(readText);
  useEffect(() => {
    latest.current = readText;
  });
  const afterPress = useAfterPress();
  const leave = () => afterPress(() => latest.current());
  const unwanted = subtasks.length > 0 ? [...dismissed, 'pieces' as const] : dismissed;
  const check = useTicketCheck(
    projectKey,
    checks && text ? { type, ...text, dismissed: unwanted } : null,
  );
  // With AI, only after a button was pressed. What it said belongs to the text that it was asked about.
  const workspace = useWorkspace();
  const canAsk = (workspace.data?.ai && project.data?.permissions.includes('ai.use')) ?? false;
  const asIs = JSON.stringify([projectKey, type, text]);
  const translated = useTranslatedCheck(projectKey);
  const [translatedFor, setTranslatedFor] = useState('');
  const ofOther = Boolean(check.data?.otherLanguage && translated.data);
  const stale = ofOther && translatedFor !== asIs;
  const translate = () => {
    if (!text) return;
    setTranslatedFor(asIs);
    translated.mutate({ type, ...text, dismissed: unwanted });
  };
  const write = { end: useWriteForMe(projectKey), pieces: useWriteForMe(projectKey) };
  const [writtenFor, setWrittenFor] = useState({ end: '', pieces: '' });
  const asked = (want: 'end' | 'pieces') => {
    const mine = writtenFor[want] === asIs;
    return {
      draft: mine ? write[want].data : undefined,
      error: mine ? write[want].error?.message : undefined,
      busy: mine && write[want].isPending,
    };
  };
  const ai: AskAi | null = canAsk
    ? {
        end: asked('end'),
        pieces: asked('pieces'),
        onAsk: (want) => {
          if (!text) return;
          setWrittenFor({ ...writtenFor, [want]: asIs });
          write[want].mutate({ type, ...text, want });
        },
      }
    : null;
  const checked = checks && text && (ofOther ? translated.data : check.data);
  const finishing =
    added !== null &&
    (!added.left || (ofOther ? stale || translated.isPending : check.isPlaceholderData));
  const findings = (checked ? checked.findings : []).filter(
    ({ kind }) => !unwanted.includes(kind) && !(finishing && kind === added.kind),
  );
  const submit = () => {
    setTried(true);
    if (pointsWanted === undefined || uploads.underway || create.isPending) return;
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
        attachments: files.map(({ id }) => id),
        ...(canSplit && { subtasks: subtasks.map((name) => ({ title: name })) }),
      },
      {
        onSuccess: (issue) => {
          onClose();
          toast({
            title: 'Issue created',
            detail: `${issue.key} ${issue.title}${sayWith(issue.children.length)}`,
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
      dirty={title !== '' || description !== '' || files.length > 0}
      title={isSubtask ? 'Add subtask' : 'Create issue'}
      submitLabel={isSubtask ? 'Add subtask' : 'Create issue'}
      onClose={cancel}
      onSubmit={submit}
      submitDisabled={uploads.underway}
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
            brief={findings.length > 0}
            check={
              checked && (
                <>
                  {/* While a line is being finished, "Clear enough" would come too early. */}
                  {(findings.length > 0 || !(finishing || stale)) && (
                    <TicketCheckPart
                      check={{
                        ...checked,
                        findings,
                        longParagraph: checked.longParagraph && !unwanted.includes('pieces'),
                      }}
                      ai={ai}
                      onAdd={({ kind }, lines) => {
                        field.current?.add(lines);
                        setAdded({ kind, left: false });
                      }}
                      onSplit={setSubtasks}
                      onShow={(words) => {
                        if (field.current?.show(words)) return;
                        const inTitle = findWord(title, words);
                        titleBox.current?.focus();
                        if (inTitle) titleBox.current?.setSelectionRange(inTitle.from, inTitle.to);
                      }}
                      onDismiss={(kind) => setDismissed([...dismissed, kind])}
                      onAgain={ofOther ? translate : readText}
                    />
                  )}
                  {canAsk && check.data?.otherLanguage && (!ofOther || stale) && (
                    <OtherLanguage
                      again={ofOther}
                      busy={translated.isPending}
                      error={translated.error?.message}
                      onCheck={translate}
                    />
                  )}
                </>
              )
            }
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
                // A file is kept with its project, so one that is added settles which it is.
                disabled={files.length > 0 || uploads.underway}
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
        ref={titleBox}
        label="Title"
        autoComplete="off"
        value={title}
        maxLength={255}
        onChange={(event) => setTitle(event.target.value)}
        onBlur={() => described && leave()}
        error={fields.title}
      />
      <MarkdownField
        label="Description"
        value={description}
        onChange={setDescription}
        handle={field}
        onBlur={() => {
          setDescribed(true);
          leave();
        }}
        error={fields.description}
        onSubmit={submit}
        upload={addFile}
      />
      {(files.length > 0 || uploads.uploads.length > 0) && (
        <AttachmentList
          files={files}
          uploads={uploads}
          issue={null}
          onDeleted={({ id }) => {
            setFiles((all) => all.filter((one) => one.id !== id));
            setDescription((now) => withoutFile(now, id));
          }}
        />
      )}
      {canSplit && subtasks.length > 0 && (
        <NewSubtasks
          titles={subtasks}
          onRemove={(index) => setSubtasks(subtasks.filter((_, at) => at !== index))}
          onEmpty={() => field.current?.focusEnd()}
        />
      )}
      {fields.subtasks && <ErrorNote>{fields.subtasks}</ErrorNote>}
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
