import clsx from 'clsx';
import { Switch } from 'radix-ui';
import { useId, useState } from 'react';
import { useAddress, useUpdateProject } from '../api/queries';
import { Button } from '../components/button';
import { ErrorNote } from '../components/notes';
import { RoleNeeded } from '../components/role-needed';
import { Segments } from '../components/segments';
import { useToast } from '../components/toast';
import { dayOf } from '../time';
import { useTitle } from '../use-title';
import { useCurrentProject } from './project';

export function SettingsSegments() {
  const { workspace, key } = useAddress();
  const base = `/w/${workspace}/${key}/settings`;
  return (
    <Segments
      label="Settings"
      options={[
        { to: `${base}/members`, label: 'Members' },
        { to: `${base}/board`, label: 'Board' },
        { to: `${base}/workflow`, label: 'Workflow' },
        { to: `${base}/time`, label: 'Time' },
      ]}
    />
  );
}

export function TimeSettings() {
  const project = useCurrentProject();
  useTitle('Time settings', project.name);
  const now = { shared: project.time.sharedFrom !== null, approval: project.time.approval };
  const [shared, setShared] = useState(now.shared);
  const [approval, setApproval] = useState(now.approval);
  const update = useUpdateProject();
  const toast = useToast();
  const id = useId();
  if (!project.permissions.includes('project.settings')) {
    return <RoleNeeded role="project manager" page="Settings" />;
  }
  const changes = {
    ...(shared !== now.shared && { timeShared: shared }),
    ...(approval !== now.approval && { timesheetApproval: approval }),
  };
  const save = () => {
    if (Object.keys(changes).length === 0) return toast({ title: 'Nothing to save' });
    update.mutate(changes, { onSuccess: () => toast({ title: 'Time settings saved' }) });
  };
  return (
    <form
      className="flex flex-col gap-8 px-8 pt-6 pb-8"
      onSubmit={(event) => {
        event.preventDefault();
        if (!update.isPending) save();
      }}
    >
      <SettingsSegments />
      <fieldset className="flex max-w-180 flex-col">
        <legend className="text-title-sm">Who can see time entries</legend>
        <p className="pt-1 pb-3 text-text-subtle">
          Totals on an issue are always visible to people who can log time. When only one person
          works on it, that is their time.
        </p>
        <div className="flex flex-col gap-3">
          {[
            {
              value: false,
              label: 'Only the person who logged it',
              detail: 'Project managers and workspace admins can see everyone’s.',
            },
            {
              value: true,
              label: 'Everyone who can log time in this project',
              detail: project.time.sharedFrom
                ? `Applies to time logged since ${dayOf(project.time.sharedFrom)}. Earlier entries stay private.`
                : 'Applies to time logged from the moment you turn it on. Earlier entries stay private.',
            },
          ].map(({ value, label, detail }) => (
            <label
              key={label}
              className={clsx(
                'flex cursor-pointer gap-3 rounded-6 border px-4 py-3 has-focus-visible:shadow-focus',
                shared === value ? 'border-brand-600 bg-brand-50' : 'border-line hover:bg-bg-hover',
              )}
            >
              <input
                type="radio"
                name={`${id}-shared`}
                checked={shared === value}
                onChange={() => setShared(value)}
                aria-describedby={`${id}-${String(value)}`}
                className="mt-0.5 size-4 shrink-0 accent-brand-600 focus-visible:shadow-none"
              />
              <span className="flex flex-col gap-1">
                <span className="text-body-md-strong">{label}</span>
                <span id={`${id}-${String(value)}`} className="text-text-subtle">
                  {detail}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <section aria-label="Timesheet approval" className="flex max-w-180 flex-col">
        <h2 className="text-title-sm">Timesheet approval</h2>
        <p className="pt-1 pb-3 text-text-subtle">Check each person’s week before it is final.</p>
        <div className="flex items-center gap-10 rounded-6 border border-line px-4 py-3">
          <div className="flex flex-1 flex-col gap-1">
            <label htmlFor={`${id}-approval`} className="text-body-md-strong">
              Approve timesheets each week
            </label>
            <p id={`${id}-approval-note`} className="text-text-subtle">
              People submit their week, and a project manager approves it or returns it with a
              reason. Approved weeks can’t be changed.
            </p>
          </div>
          <Switch.Root
            id={`${id}-approval`}
            type="button"
            checked={approval}
            onCheckedChange={setApproval}
            aria-describedby={`${id}-approval-note`}
            className="flex h-5 w-9 shrink-0 items-center rounded-full bg-line-strong px-0.5 data-[state=checked]:bg-brand-600"
          >
            <Switch.Thumb className="size-4 rounded-full bg-bg-surface transition-transform data-[state=checked]:translate-x-4" />
          </Switch.Root>
        </div>
      </section>
      {update.error && <ErrorNote>{update.error.message}</ErrorNote>}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" busy={update.isPending}>
          Save changes
        </Button>
        <p className="text-body-sm text-text-subtle">
          Everyone in the project sees a notice when these change.
        </p>
      </div>
    </form>
  );
}
