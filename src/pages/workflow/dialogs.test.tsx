import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { AddStatus, RemoveStatus } from '../../components/status-dialogs';
import { MoveDialog } from './dialogs';
import type { DraftMove, DraftStatus } from './draft';
import { MovesList, StatusesList } from './list';

const statuses: DraftStatus[] = [
  { id: 'a', isNew: false, name: 'To do', category: 'todo', issues: 0, x: null, y: null },
  { id: 'b', isNew: false, name: 'Done', category: 'done', issues: 0, x: null, y: null },
];
const move: DraftMove = {
  name: 'Finish',
  fromStatusId: 'a',
  toStatusId: 'b',
  who: 'managers',
  requiredFields: ['points'],
  subtasksDone: true,
};
const nothing = () => {};
afterEach(cleanup);

it('adds a move between two statuses that are already chosen', async () => {
  const onSave = vi.fn();
  render(
    <MoveDialog
      statuses={statuses}
      move={null}
      from="a"
      to="b"
      taken={[]}
      onClose={nothing}
      onSave={onSave}
    />,
  );
  expect(screen.getByRole('combobox', { name: 'From' })).toHaveTextContent('To do');
  expect(screen.getByRole('combobox', { name: 'To' })).toHaveTextContent('Done');
  const name = screen.getByRole('textbox', { name: 'Name' });
  expect(name).toHaveFocus();
  expect(name).toHaveAccessibleDescription('Optional. Shown on the arrow and in the status menu.');
  await userEvent.type(name, ' Finish ');
  await userEvent.click(screen.getByRole('checkbox', { name: 'Story points' }));
  await userEvent.click(screen.getByRole('button', { name: 'Add move' }));
  expect(onSave).toHaveBeenCalledExactlyOnceWith({
    ...move,
    who: 'anyone',
    subtasksDone: false,
  });
});

it('keeps what a move has when it is changed, and gives an emptied name as none', async () => {
  const onSave = vi.fn();
  render(
    <MoveDialog statuses={statuses} move={move} taken={[]} onClose={nothing} onSave={onSave} />,
  );
  await userEvent.clear(screen.getByRole('textbox', { name: 'Name' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save move' }));
  expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...move, name: null });
});

it('refuses a move that is already there', () => {
  render(
    <MoveDialog
      statuses={statuses}
      move={null}
      from="a"
      to="b"
      taken={['a>b']}
      onClose={nothing}
      onSave={nothing}
    />,
  );
  expect(screen.getByText('That move is already in the list.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Add move' })).toBeDisabled();
});

it('lists the moves with their names, and changes or removes one from its menu', async () => {
  const onEdit = vi.fn();
  const onRemove = vi.fn();
  render(
    <MovesList
      statuses={statuses}
      moves={[move]}
      onAdd={nothing}
      onEdit={onEdit}
      onRemove={onRemove}
    />,
  );
  const table = screen.getByRole('table', { name: 'Moves' });
  expect(table).toHaveTextContent('FinishTo doDoneProject managersStory pointsAll finished');
  const actions = screen.getByRole('button', { name: 'Actions for To do to Done' });
  await userEvent.click(actions);
  await userEvent.click(screen.getByRole('menuitem', { name: 'Change move' }));
  expect(onEdit).toHaveBeenCalledExactlyOnceWith('a>b');
  await userEvent.click(actions);
  await userEvent.click(screen.getByRole('menuitem', { name: 'Remove move' }));
  expect(onRemove).toHaveBeenCalledExactlyOnceWith('a>b');
});

it.each([
  [2, '2 issues are in Testing. Choose where they go.'],
  [1, '1 issue is in Testing. Choose where they go.'],
  [0, 'Issues from a status you removed were going to Testing. Choose where they go.'],
])('asks where %i issues of a removed status go', async (issues, words) => {
  const onRemove = vi.fn();
  render(
    <RemoveStatus
      status={{ name: 'Testing', issues }}
      others={statuses}
      onClose={nothing}
      onRemove={onRemove}
    />,
  );
  expect(screen.getByText(words, { exact: false })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Remove status' }));
  expect(onRemove).toHaveBeenCalledExactlyOnceWith('a');
});

it('refuses a new status with a name that is in use', async () => {
  const onAdd = vi.fn();
  render(<AddStatus hint="A hint." taken={['To do', 'Done']} onClose={nothing} onAdd={onAdd} />);
  const name = screen.getByRole('textbox', { name: 'Name' });
  await userEvent.type(name, ' done');
  expect(name).toHaveAccessibleDescription('There is already a status called Done.');
  expect(screen.getByRole('button', { name: 'Add status' })).toBeDisabled();
  await userEvent.type(name, '{Enter}');
  expect(onAdd).not.toHaveBeenCalled();
  await userEvent.type(name, ' again{Enter}');
  expect(onAdd).toHaveBeenCalledExactlyOnceWith('done again', 'active');
});

it('lists the statuses, and edits or removes one from its menu', async () => {
  const onEdit = vi.fn();
  const onRemove = vi.fn();
  render(
    <StatusesList
      statuses={[...statuses, { ...statuses[0]!, id: 'c', name: 'Zebra', issues: 3 }]}
      whyItStays={({ category }) => (category === 'done' ? 'It has to stay.' : null)}
      onEdit={onEdit}
      onRemove={onRemove}
    />,
  );
  expect(screen.getByRole('row', { name: /^Zebra/ })).toHaveTextContent('ZebraTo do3');
  const actions = screen.getByRole('button', { name: 'Actions for Zebra' });
  await userEvent.click(actions);
  await userEvent.click(screen.getByRole('menuitem', { name: 'Edit in diagram' }));
  expect(onEdit).toHaveBeenCalledExactlyOnceWith('c');
  await userEvent.click(actions);
  await userEvent.click(screen.getByRole('menuitem', { name: 'Remove status' }));
  expect(onRemove).toHaveBeenCalledExactlyOnceWith('c');

  await userEvent.click(screen.getByRole('button', { name: 'Actions for Done' }));
  expect(screen.getByRole('menuitem', { name: 'Remove status' })).toHaveAttribute('data-disabled');
  expect(screen.getByText('It has to stay.')).toBeVisible();
});
