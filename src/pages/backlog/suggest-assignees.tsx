import clsx from 'clsx';
import { useState } from 'react';
import { useAssignIssues, useListSuggestions, type ListSuggestions } from '../../api/queries';
import { FormDialog } from '../../components/dialog';
import { Checkbox } from '../../components/field';
import { Avatar, Unassigned } from '../../components/identity';
import { TypeIcon } from '../../components/issue';
import { Select } from '../../components/select';
import { count } from '../../components/sprint';
import { dashed, WithoutAi } from '../../components/suggestion';
import { rowStyle, Table, Th } from '../../components/table';
import { useToast } from '../../components/toast';

type Row = ListSuggestions['issues'][number];
/** Who gets an issue, and whether it is ticked. */
export type Pick = { person: string | null; on: boolean };
const nobody = 'nobody';

/** Weak suggestions are shown but not ticked, so that nobody accepts a guess without looking. */
export const firstPick = ({ suggested, little }: Suggesting): Pick => ({
  person: suggested?.id ?? null,
  on: suggested !== null && !little,
});
type Suggesting = { suggested: { id: string } | null; little: boolean };

/** The points each person would have open, for those who would get something. */
export function pointsAfter(
  people: ListSuggestions['people'],
  chosen: { person: string; points: number | null }[],
) {
  return people.flatMap((person) => {
    const own = chosen.filter((one) => one.person === person.id);
    if (own.length === 0) return [];
    const more = own.reduce((total, one) => total + (one.points ?? 0), 0);
    return [
      {
        ...person,
        after: person.openPoints + more,
        unpointed: own.filter((one) => one.points === null).length,
      },
    ];
  });
}

/** Every open issue in one list that nobody has, with someone who could take it. */
export function SuggestAssignees({
  list,
  sprintId,
  onClose,
}: {
  /** "Backlog", or the name of a sprint. */
  list: string;
  sprintId: string | null;
  onClose: () => void;
}) {
  const { data, error } = useListSuggestions(sprintId);
  const assign = useAssignIssues();
  const toast = useToast();
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [done, setDone] = useState<string[]>([]);
  const [refused, setRefused] = useState<{ key: string; message: string }[]>([]);

  const rows = (data?.issues ?? []).filter((row) => !done.includes(row.key));
  const pickOf = (row: Row) => picks[row.key] ?? firstPick(row);
  const pick = (row: Row, next: Pick) => setPicks((all) => ({ ...all, [row.key]: next }));
  const chosen = rows.flatMap((row) => {
    const { person, on } = pickOf(row);
    return on && person ? [{ row, person }] : [];
  });
  const possible = rows.filter((row) => pickOf(row).person !== null);
  const all = possible.length > 0 && chosen.length === possible.length;
  const after = pointsAfter(
    data?.people ?? [],
    chosen.map(({ row, person }) => ({ person, points: row.points })),
  );
  const submit = () =>
    assign.mutate(
      chosen.map(({ row, person }) => ({
        key: row.key,
        version: row.version,
        assigneeId: person,
      })),
      {
        onSuccess: (problems) => {
          const well = chosen.filter(({ row }) => !problems.some((one) => one.key === row.key));
          if (well.length > 0) toast({ title: `${count(well.length, 'issue')} assigned` });
          if (problems.length === 0) return onClose();
          setDone((before) => [...before, ...well.map(({ row }) => row.key)]);
          setRefused(problems);
        },
      },
    );

  return (
    <FormDialog
      open
      width="table"
      title="Suggest assignees"
      submitLabel={chosen.length === 0 ? 'Assign' : `Assign ${count(chosen.length, 'issue')}`}
      submitDisabled={chosen.length === 0}
      busy={assign.isPending}
      dirty={Object.keys(picks).length > 0}
      onClose={onClose}
      onSubmit={submit}
      error={
        error?.message ??
        (refused.length > 0
          ? refused.map(({ key, message }) => `${key}: ${message}`).join(' ')
          : undefined)
      }
    >
      {data && (
        <>
          <p className="text-text-subtle">
            {data.total === 0
              ? `Every issue in ${list} has someone.`
              : `${count(data.total, 'issue')} in ${list} ${data.total === 1 ? 'has' : 'have'} nobody. Nothing changes until you choose Assign.`}
            {data.total > data.issues.length && ` The first ${data.issues.length} are here.`}
          </p>
          {rows.length > 0 && (
            <Table
              label="Issues that nobody has"
              minWidth="min-w-180"
              head={
                <>
                  <Th className="w-10 pr-0">
                    <Checkbox
                      label="Every issue that has a suggestion"
                      checked={all}
                      disabled={possible.length === 0}
                      onChange={() =>
                        possible.forEach((row) =>
                          pick(row, { person: pickOf(row).person, on: !all }),
                        )
                      }
                    />
                  </Th>
                  <Th className="pl-3">Issue</Th>
                  <Th className="w-52">Suggested</Th>
                  <Th className="w-66">Because</Th>
                </>
              }
            >
              {rows.map((row) => (
                <IssueLine
                  key={row.key}
                  row={row}
                  pick={pickOf(row)}
                  people={data.people}
                  onPick={(next) => pick(row, next)}
                />
              ))}
            </Table>
          )}
          {after.length > 0 && (
            <section aria-label="Open points" className="flex flex-col gap-2">
              <h3 className="text-body-md-strong">
                Open points, if you assign{' '}
                {chosen.length === 1 ? 'this one' : `these ${chosen.length}`}
              </h3>
              <ul className="flex flex-wrap gap-x-6 gap-y-2">
                {after.map((person) => (
                  <li key={person.id} className="flex items-center gap-2">
                    <Avatar id={person.id} name={person.name} />
                    {person.name}
                    <span className="text-body-md-strong tabular-nums">
                      {person.openPoints} to {person.after}
                    </span>
                    {person.unpointed > 0 && (
                      <span className="text-body-sm text-text-subtle">
                        and {person.unpointed} without points
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <WithoutAi icon />
        </>
      )}
    </FormDialog>
  );
}

function IssueLine({
  row,
  pick,
  people,
  onPick,
}: {
  row: Row;
  pick: Pick;
  people: ListSuggestions['people'];
  onPick: (next: Pick) => void;
}) {
  const { person, on } = pick;
  const details = [
    row.key,
    row.parent?.title,
    row.points !== null && count(row.points, 'point'),
  ].filter(Boolean);
  const isSuggested = person !== null && person === row.suggested?.id;
  return (
    <tr className={rowStyle}>
      <td className="py-2 pl-4 align-middle">
        <Checkbox
          label={`Assign ${row.key}`}
          checked={on}
          disabled={person === null}
          onChange={() => onPick({ person, on: !on })}
        />
      </td>
      <td className="py-2 pr-4 pl-3">
        <div className="flex gap-2">
          <span className="flex h-5 items-center">
            <TypeIcon type={row.type} named />
          </span>
          <div className="min-w-0">
            <p title={row.title} className="truncate">
              {row.title}
            </p>
            <p className="truncate text-body-sm text-text-subtle">{details.join(' · ')}</p>
          </div>
        </div>
      </td>
      <td className="px-4 py-2">
        <Select
          aria-label={`Assignee for ${row.key}`}
          value={person ?? nobody}
          options={[
            { value: nobody, label: 'Nobody yet', icon: <Unassigned /> },
            ...people.map(({ id, name }) => ({
              value: id,
              label: name,
              icon: <Avatar id={id} name={name} />,
            })),
          ]}
          // Someone who is chosen by hand is meant, so the row is ticked too.
          onChange={(id) =>
            onPick(id === nobody ? { person: null, on: false } : { person: id, on: true })
          }
          className={clsx('px-2!', isSuggested && dashed)}
        />
      </td>
      <td className="px-4 py-2 text-body-sm text-text-subtle">{because(row, person)}</td>
    </tr>
  );
}

function because({ suggested, little }: Row, person: string | null) {
  if (person !== null && person !== suggested?.id) return 'Your choice';
  if (!suggested) return 'No finished issue is like this one';
  return little ? `Little to go on: ${suggested.reason}` : suggested.reason;
}
