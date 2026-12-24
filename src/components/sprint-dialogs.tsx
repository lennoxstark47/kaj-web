import clsx from 'clsx';
import { useState } from 'react';
import { formErrors } from '../api/errors';
import {
  backlogId,
  useCompleteSprint,
  useSaveSprint,
  useSprints,
  useStartSprint,
  type Sprint,
} from '../api/queries';
import { calendarDayFrom } from '../time';
import { FormDialog } from './dialog';
import { controlStyle, Field, TextField } from './field';
import { Select } from './select';
import { count } from './sprint';
import { useToast } from './toast';

function Dates({
  startsOn,
  endsOn,
  onChange,
  errors,
}: {
  startsOn: string;
  endsOn: string;
  onChange: (dates: { startsOn?: string; endsOn?: string }) => void;
  errors: Record<string, string>;
}) {
  const date = (value: string) => clsx(controlStyle, !value && 'text-text-subtlest');
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Start date" error={errors.startsOn}>
        {(control) => (
          <input
            {...control}
            type="date"
            value={startsOn}
            onChange={(event) => onChange({ startsOn: event.target.value })}
            className={date(startsOn)}
          />
        )}
      </Field>
      <Field label="End date" error={errors.endsOn}>
        {(control) => (
          <input
            {...control}
            type="date"
            value={endsOn}
            onChange={(event) => onChange({ endsOn: event.target.value })}
            className={date(endsOn)}
          />
        )}
      </Field>
    </div>
  );
}

/** "Sprint 8" after "Sprint 7". */
export function nextName(sprints: { name: string }[]) {
  const numbers = sprints.map(({ name }) => Number(/^sprint (\d{1,6})$/i.exec(name)?.[1] ?? 0));
  return `Sprint ${Math.max(0, ...numbers) + 1}`;
}

/** Plans a sprint, or changes one. */
export function SprintForm({ sprint, onClose }: { sprint?: Sprint; onClose: () => void }) {
  const { data: all } = useSprints();
  // Until something is typed, a new sprint is offered the next name.
  const [typed, setTyped] = useState<string | null>(sprint?.name ?? null);
  const name = typed ?? (all ? nextName(all) : '');
  const [goal, setGoal] = useState(sprint?.goal ?? '');
  const [dates, setDates] = useState({
    startsOn: sprint?.startsOn ?? '',
    endsOn: sprint?.endsOn ?? '',
  });
  const save = useSaveSprint();
  const toast = useToast();
  const { fields, form } = formErrors(save.error, ['name', 'goal', 'startsOn', 'endsOn']);
  return (
    <FormDialog
      open
      title={sprint ? `Edit ${sprint.name}` : 'Create sprint'}
      submitLabel={sprint ? 'Save sprint' : 'Create sprint'}
      dirty={typed !== (sprint?.name ?? null) || goal !== (sprint?.goal ?? '')}
      onClose={onClose}
      onSubmit={() =>
        save.mutate(
          {
            id: sprint?.id,
            name,
            goal: goal.trim() || null,
            startsOn: dates.startsOn || null,
            endsOn: dates.endsOn || null,
          },
          {
            onSuccess: (saved) => {
              onClose();
              if (!sprint) toast({ title: `${saved.name} created` });
            },
          },
        )
      }
      busy={save.isPending}
      error={form}
    >
      <TextField
        label="Name"
        autoComplete="off"
        value={name}
        maxLength={60}
        onChange={(event) => setTyped(event.target.value)}
        error={fields.name}
      />
      <Field label="Goal" error={fields.goal} hint="What the team wants to have done. Optional.">
        {(control) => (
          <textarea
            {...control}
            value={goal}
            maxLength={500}
            rows={2}
            onChange={(event) => setGoal(event.target.value)}
            className={clsx(controlStyle, 'field-sizing-content h-auto max-h-40 min-h-16 py-2')}
          />
        )}
      </Field>
      <Dates
        {...dates}
        errors={fields}
        onChange={(changed) => setDates((now) => ({ ...now, ...changed }))}
      />
    </FormDialog>
  );
}

export function StartSprint({ sprint, onClose }: { sprint: Sprint; onClose: () => void }) {
  const [dates, setDates] = useState(() => {
    const startsOn = sprint.startsOn ?? calendarDayFrom(0);
    return { startsOn, endsOn: sprint.endsOn ?? calendarDayFrom(14, startsOn) };
  });
  const [tried, setTried] = useState(false);
  const start = useStartSprint();
  const toast = useToast();
  const { fields, form } = formErrors(start.error, ['startsOn', 'endsOn']);
  const missing = (value: string, message: string) =>
    tried && value === '' ? { value: message } : undefined;
  const startsOn = missing(dates.startsOn, 'Choose a start date')?.value ?? fields.startsOn;
  const endsOn = missing(dates.endsOn, 'Choose an end date')?.value ?? fields.endsOn;
  return (
    <FormDialog
      open
      title={`Start ${sprint.name}`}
      description={`${count(sprint.issues, 'issue')}, ${count(sprint.points.total, 'point')}. The board will show this sprint.`}
      submitLabel="Start sprint"
      onClose={onClose}
      onSubmit={() => {
        setTried(true);
        if (!dates.startsOn || !dates.endsOn) return;
        start.mutate(
          { id: sprint.id, ...dates },
          {
            onSuccess: () => {
              onClose();
              toast({ title: `${sprint.name} started` });
            },
          },
        );
      }}
      busy={start.isPending}
      error={form}
    >
      <Dates
        {...dates}
        errors={{ ...(startsOn && { startsOn }), ...(endsOn && { endsOn }) }}
        onChange={(changed) => setDates((now) => ({ ...now, ...changed }))}
      />
    </FormDialog>
  );
}

/** Screen 24 in Figma. */
export function CompleteSprint({ sprint, onClose }: { sprint: Sprint; onClose: () => void }) {
  const sprints = useSprints();
  const planned = (sprints.data ?? []).filter((item) => item.state === 'planned');
  const [chosen, setChosen] = useState<string | null>(null);
  const to = chosen ?? planned[0]?.id ?? backlogId;
  const complete = useCompleteSprint();
  const toast = useToast();
  const { fields, form } = formErrors(complete.error, ['moveUnfinishedTo']);
  const sum = (finished: boolean) => {
    const rows = sprint.statuses.filter((status) => (status.category === 'done') === finished);
    const total = (what: 'issues' | 'points') => rows.reduce((all, row) => all + row[what], 0);
    return { issues: total('issues'), points: total('points') };
  };
  const finished = sum(true);
  const unfinished = sum(false);
  const row = (label: string, { issues, points }: typeof finished) => (
    <div className="flex justify-between gap-4 text-body-sm">
      <dt className="text-body-sm-strong">{label}</dt>
      <dd className="text-text-subtle tabular-nums">
        {count(issues, 'issue')}, {count(points, 'point')}
      </dd>
    </div>
  );
  return (
    <FormDialog
      open
      width="medium"
      title={`Complete ${sprint.name}`}
      submitLabel="Complete sprint"
      onClose={onClose}
      onSubmit={() =>
        complete.mutate(
          { id: sprint.id, moveUnfinishedTo: to },
          {
            onSuccess: ({ moved, movedTo }) => {
              onClose();
              toast({
                title: `${sprint.name} completed`,
                ...(moved > 0 && {
                  detail: `${count(moved, 'issue')} moved to ${movedTo?.name ?? 'the backlog'}.`,
                }),
              });
            },
          },
        )
      }
      // Until the planned sprints are known, the choice shown could be the wrong one.
      busy={complete.isPending || !sprints.data}
      error={sprints.error?.message ?? form}
    >
      <dl className="flex flex-col gap-2 rounded-6 bg-bg-sunken p-3">
        {row('Finished', finished)}
        {row('Not finished', unfinished)}
      </dl>
      {unfinished.issues > 0 && sprints.data && (
        <Field label="Move unfinished issues to" error={fields.moveUnfinishedTo}>
          {(control) => (
            <Select
              {...control}
              value={to}
              options={[
                ...planned.map(({ id, name }) => ({ value: id, label: name })),
                { value: backlogId, label: 'Backlog' },
              ]}
              onChange={setChosen}
            />
          )}
        </Field>
      )}
      <p className="text-body-sm text-text-subtle">
        Finished issues stay in {sprint.name}. A completed sprint can’t be started again.
      </p>
    </FormDialog>
  );
}
