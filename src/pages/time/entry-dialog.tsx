import clsx from 'clsx';
import { useState } from 'react';
import { formErrors } from '../../api/errors';
import {
  useIssue,
  useLogTime,
  useRemoveTime,
  useUpdateTime,
  type TimeEntry,
} from '../../api/queries';
import { Button } from '../../components/button';
import { FormDialog } from '../../components/dialog';
import { controlStyle, Field, TextField } from '../../components/field';
import { IssuePicker, type PickedIssue } from '../../components/issue-picker';
import { TimeBar } from '../../components/time-bar';
import { useToast } from '../../components/toast';
import { durationProblem, readDuration, sayHours, writeDuration } from '../../duration';
import { calendarDayFrom } from '../../time';

type Props = {
  project: string;
  onClose: () => void;
  /** The issue to start with. */
  issue?: PickedIssue;
  /** An entry to correct, instead of a new one. */
  entry?: TimeEntry;
  /** Today in the workspace, which can be another day here. */
  today?: string;
};

/** Logs time, or corrects an entry. */
export function EntryDialog({ project, onClose, issue, entry, today = calendarDayFrom(0) }: Props) {
  const [picked, setPicked] = useState<PickedIssue | null>(entry?.issue ?? issue ?? null);
  const [spent, setSpent] = useState(entry ? writeDuration(entry.minutes) : '');
  const [workedOn, setWorkedOn] = useState(entry?.workedOn ?? today);
  const [note, setNote] = useState(entry?.note ?? '');
  const [tried, setTried] = useState(false);
  const log = useLogTime();
  const update = useUpdateTime();
  const remove = useRemoveTime();
  const toast = useToast();
  const onIssue = useIssue(picked?.key ?? '');
  const minutes = readDuration(spent);
  const { fields, form } = formErrors(log.error ?? update.error, ['minutes', 'workedOn', 'note']);
  const busy = log.isPending || update.isPending || remove.isPending;

  const submit = () => {
    setTried(true);
    if (!picked || minutes === undefined || !workedOn) return;
    const values = { minutes, workedOn, note };
    if (entry) {
      update.mutate(
        { id: entry.id, ...values },
        {
          onSuccess: () => {
            onClose();
            toast({ title: 'Time saved' });
          },
        },
      );
    } else {
      log.mutate(
        { issue: picked.key, ...values },
        {
          onSuccess: ({ logged }) => {
            onClose();
            const estimate = logged.estimateMinutes;
            toast({
              title: `${sayHours(minutes)} logged on ${picked.key}`,
              detail: `${sayHours(logged.minutes)} logged in all${estimate ? `, ${sayHours(estimate)} estimated` : ''}`,
            });
          },
        },
      );
    }
  };
  const logged = (onIssue.data?.time?.minutes ?? 0) - (entry?.minutes ?? 0);
  const estimate = onIssue.data?.estimateMinutes ?? null;
  return (
    <FormDialog
      open
      width="medium"
      dirty={spent !== '' || note !== ''}
      title={entry ? 'Edit time' : 'Log time'}
      description={
        entry && !entry.own
          ? `This is ${entry.person.name}’s time. Your change is kept in history.`
          : undefined
      }
      submitLabel={entry ? 'Save changes' : 'Log time'}
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      error={form ?? remove.error?.message}
      extra={
        entry && (
          <Button
            kind="subtle"
            onClick={() =>
              !busy &&
              remove.mutate(entry.id, {
                onSuccess: () => {
                  onClose();
                  toast({ title: 'Time removed', detail: 'It stays in history.' });
                },
              })
            }
          >
            Remove
          </Button>
        )
      }
    >
      {entry ? (
        <div className="flex flex-col gap-1">
          <span className="text-body-sm-strong text-text-subtle">Issue</span>
          <span className="truncate">
            {entry.issue.key} {entry.issue.title}
          </span>
        </div>
      ) : (
        <Field label="Issue" error={tried && !picked ? 'Choose an issue' : undefined}>
          {(control) => (
            <IssuePicker {...control} project={project} value={picked} onChange={setPicked} />
          )}
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          {...(entry || issue ? { 'data-start': true } : {})}
          label="Time spent"
          autoComplete="off"
          placeholder="1h 30m"
          value={spent}
          onChange={(event) => setSpent(event.target.value)}
          error={tried && minutes === undefined ? durationProblem(spent) : fields.minutes}
        />
        <Field label="Date" error={tried && !workedOn ? 'Enter a date' : fields.workedOn}>
          {(control) => (
            <input
              {...control}
              type="date"
              value={workedOn}
              max={today}
              onChange={(event) => setWorkedOn(event.target.value)}
              className={clsx(controlStyle)}
            />
          )}
        </Field>
      </div>
      <TextField
        label="What did you do? (optional)"
        autoComplete="off"
        value={note}
        maxLength={1000}
        onChange={(event) => setNote(event.target.value)}
        error={fields.note}
      />
      {onIssue.data && picked && (
        <div className="flex flex-col gap-2 rounded-6 bg-bg-sunken p-3">
          <p className="flex gap-2 text-body-sm tabular-nums">
            <span className="flex-1 text-body-sm-strong">
              {sayHours(logged + (minutes ?? 0))} logged after{' '}
              {entry ? 'this change' : 'this entry'}
            </span>
            <span className="text-text-subtle">
              {estimate ? `${sayHours(estimate)} estimated` : 'No estimate'}
            </span>
          </p>
          <TimeBar logged={logged} adding={minutes ?? 0} estimate={estimate} />
        </div>
      )}
    </FormDialog>
  );
}
