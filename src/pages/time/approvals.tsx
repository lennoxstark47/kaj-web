import { useState, type ReactNode } from 'react';
import { formErrors } from '../../api/errors';
import { useChangeSheet, useMe, useTimeWeek, type TimeWeek } from '../../api/queries';
import { Button } from '../../components/button';
import { FormDialog } from '../../components/dialog';
import { controlStyle, Field } from '../../components/field';
import { Avatar } from '../../components/identity';
import { LoadProblem, PageNote } from '../../components/notes';
import { RoleNeeded } from '../../components/role-needed';
import { useToast } from '../../components/toast';
import { sayHours } from '../../duration';
import { calendarDayFrom } from '../../time';
import { useTitle } from '../../use-title';
import { useCurrentProject } from '../project';
import { LockLine, TimeSegments, useSheetAction, useWeekInAddress, WeekSwitch } from './index';
import { IssueName, PersonName, WeekStatusLabel, WeekTable } from './tables';
import { mondayOf, ownLast, weekName } from './week';

type Person = TimeWeek['people'][number];

export function Approvals() {
  const project = useCurrentProject();
  useTitle('Approvals', project.name);
  const allowed = project.permissions.includes('timesheet.decide');
  const { week, setWeek } = useWeekInAddress();
  // Without a week in the address: the oldest one that waits, or last week.
  const now = useTimeWeek(undefined, allowed && project.time.approval);
  const usual =
    now.data && (now.data.waiting[0]?.week ?? calendarDayFrom(-7, mondayOf(now.data.today)));
  // Stays there when its last timesheet is approved, instead of jumping to another week.
  const [start, setStart] = useState<string>();
  if (usual && !start) setStart(usual);
  const wanted = week ?? start;
  const query = useTimeWeek(wanted, wanted !== undefined);
  const sheet = useSheetAction();
  const [asking, setAsking] = useState<{ what: 'return' | 'reopen'; row: Person } | null>(null);
  const { data: me } = useMe();

  if (!allowed) return <RoleNeeded role="project manager" page="Approvals" />;
  if (!project.time.approval) {
    return (
      <PageNote title="This project doesn’t approve timesheets">
        A project manager can turn it on under Settings, Time.
      </PageNote>
    );
  }
  const error = now.error ?? query.error;
  if (error && !query.data) {
    return <LoadProblem error={error} retry={() => void query.refetch()} />;
  }
  const data = query.data;
  if (!data) return null;
  const name = weekName(data.week, data.today);
  const waiting = data.waiting.find((item) => item.week === data.week)?.count ?? 0;
  const anyApproved = data.people.some((row) => row.sheet?.status === 'approved');
  const elsewhere = data.waiting.find((item) => item.week !== data.week);
  return (
    <div className="flex flex-col gap-5 px-8 pt-4 pb-8">
      <TimeSegments data={data} />
      <div className="flex flex-wrap items-center gap-2">
        <WeekSwitch week={data.week} today={data.today} onChange={setWeek} />
        <p role="status" className="ml-auto text-text-subtle">
          {waiting === 0 ? 'None waiting for you' : `${waiting} waiting for you`}
        </p>
        {waiting === 0 && elsewhere && (
          <Button kind="secondary" onClick={() => setWeek(elsewhere.week)}>
            Go to {weekName(elsewhere.week, data.today)}
          </Button>
        )}
      </div>
      <WeekTable
        week={data}
        first="Person"
        empty="Nobody in this project logs time."
        after={{ label: 'Status', width: 'w-84' }}
        rows={ownLast(data.people).map((row) => ({
          id: row.person.id,
          name: <PersonName person={row.person} />,
          days: row.days,
          minutes: row.minutes,
          inside: row.issues.map((issue) => ({
            id: issue.key,
            name: <IssueName issue={issue} />,
            days: issue.days,
            minutes: issue.minutes,
          })),
          note: row.sheet?.decidedBy && row.sheet.reason && (
            <>
              <span className="pr-3 text-body-sm text-text-subtle">
                {row.sheet.decidedBy.id === me?.id
                  ? 'Your reason'
                  : `${row.sheet.decidedBy.name}’s reason`}
              </span>
              {row.sheet.reason}
            </>
          ),
          after: row.sheet && (
            <span className="flex items-center gap-2">
              <WeekStatusLabel status={row.sheet.status} reopened={row.sheet.decidedBy !== null} />
              <span className="ml-auto flex items-center gap-2">
                {row.sheet.status === 'submitted' &&
                  (row.own ? (
                    <Quiet>{whoApprovesMine(data)}</Quiet>
                  ) : (
                    <>
                      <Button
                        kind="subtle"
                        aria-label={`Return ${row.person.name}'s week`}
                        onClick={() => setAsking({ what: 'return', row })}
                      >
                        Return
                      </Button>
                      <Button
                        kind="secondary"
                        aria-label={`Approve ${row.person.name}'s week`}
                        busy={sheet.busy}
                        onClick={() =>
                          sheet.run(
                            { what: 'approve', week: data.week, user: row.person.id },
                            `${row.person.name}’s week approved`,
                          )
                        }
                      >
                        Approve
                      </Button>
                    </>
                  ))}
                {row.sheet.status === 'approved' &&
                  (row.own ? (
                    <Quiet>Approved by {row.sheet.decidedBy?.name}</Quiet>
                  ) : (
                    <Button
                      kind="secondary"
                      aria-label={`Reopen ${row.person.name}'s week`}
                      onClick={() => setAsking({ what: 'reopen', row })}
                    >
                      Reopen
                    </Button>
                  ))}
                {(row.sheet.status === 'returned' ||
                  (row.sheet.status === 'open' && row.sheet.decidedBy)) && (
                  <Quiet>Waiting for {row.own ? 'you' : firstName(row.person)} to correct it</Quiet>
                )}
              </span>
            </span>
          ),
        }))}
      />
      <LockLine>
        Approved weeks are locked. {anyApproved ? 'Reopen' : 'Return'} a week, with a reason, if
        something needs to change.
      </LockLine>
      {asking && (
        <GiveReason {...asking} week={data.week} name={name} onClose={() => setAsking(null)} />
      )}
    </div>
  );
}

/** Nobody approves their own week. */
function whoApprovesMine({ approvers }: TimeWeek) {
  const manager = approvers.find((person) => person.manager);
  if (manager) return `${manager.name} can approve yours`;
  return approvers.length > 0 ? 'An admin will approve yours' : 'Nobody else can approve yours yet';
}

const firstName = ({ name }: { name: string }) => name.split(' ')[0];
const Quiet = ({ children }: { children: ReactNode }) => (
  <span className="text-body-sm text-text-subtle">{children}</span>
);

/** Returns or reopens a week. Both unlock it, and both say why. */
function GiveReason({
  what,
  row: { person, minutes },
  week,
  name,
  onClose,
}: {
  what: 'return' | 'reopen';
  row: Person;
  week: string;
  name: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const change = useChangeSheet();
  const toast = useToast();
  const { fields, form } = formErrors(change.error, ['reason']);
  const title = what === 'return' ? 'Return week' : 'Reopen week';
  const submit = () => {
    setTried(true);
    if (!reason.trim()) return;
    change.mutate(
      { what, week, user: person.id, reason },
      {
        onSuccess: () => {
          onClose();
          toast({
            title: `${person.name}’s week ${what === 'return' ? 'returned' : 'reopened'}`,
          });
        },
      },
    );
  };
  return (
    <FormDialog
      open
      width="medium"
      dirty={reason !== ''}
      title={title}
      submitLabel={title}
      onClose={onClose}
      onSubmit={submit}
      busy={change.isPending}
      error={form}
    >
      <div className="flex items-center gap-3 rounded-6 bg-bg-sunken p-3 text-body-sm">
        <Avatar id={person.id} name={person.name} />
        <span className="flex-1 text-body-sm-strong">{person.name}</span>
        <span className="text-text-subtle tabular-nums">
          {name}, {sayHours(minutes)}
        </span>
      </div>
      <Field
        label="Reason"
        error={tried && !reason.trim() ? 'Say what needs to change' : fields.reason}
      >
        {(control) => (
          <textarea
            {...control}
            data-start
            rows={4}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className={`${controlStyle} h-24 resize-none py-2`}
          />
        )}
      </Field>
      <p className="text-body-sm text-text-subtle">
        {firstName(person)} will see this reason, and can correct the week and submit it again.
      </p>
    </FormDialog>
  );
}
