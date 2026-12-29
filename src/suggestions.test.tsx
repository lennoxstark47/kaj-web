import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SuggestedPerson, Suggestions } from './api/queries';
import { BeforeYouStart, listKeys, sayPointsFrom, SuggestionsPanel } from './components/suggestion';
import { sayTime } from './duration';
import { firstPick, pointsAfter } from './pages/backlog/suggest-assignees';

afterEach(cleanup);

const kofi: SuggestedPerson = {
  id: 'kofi',
  name: 'Kofi Mensah',
  openPoints: 0,
  issues: ['SIM-7'],
  reason: 'Finished the only issue like this one. It needed a second try.',
  short: '1 like it, fixed once',
};
const done = (key: string, fixed = 0): Suggestions['alike'][number] => ({
  key,
  type: 'task',
  title: `Title of ${key}`,
  tries: fixed ? 'Fixed once' : 'First try',
  fixed,
  minutes: null,
  points: 3,
});
const empty: Suggestions = {
  finished: 5,
  little: true,
  person: null,
  others: [],
  alike: [],
  open: [],
  points: null,
  mistakes: [],
};

const show = (data: Suggestions | undefined, form: { assignee?: string; points?: number } = {}) => {
  const [onAssign, onPoints] = [vi.fn(), vi.fn()];
  render(
    <MemoryRouter initialEntries={['/w/shebok/SIM/board']}>
      <Routes>
        <Route
          path="/w/:workspace/:key/board"
          element={
            <SuggestionsPanel
              project="Simulation"
              data={data}
              waiting="Write a title"
              assignee={form.assignee ?? null}
              points={form.points ?? null}
              onAssign={onAssign}
              onPoints={onPoints}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return { onAssign, onPoints };
};

describe('the panel beside a new issue', () => {
  it('waits for a title', () => {
    show(undefined);
    expect(screen.getByText('Write a title')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('fills nothing in until a button is pressed', async () => {
    const { onAssign, onPoints } = show({
      ...empty,
      person: kofi,
      alike: [done('SIM-7', 1)],
      points: { points: 3, from: ['SIM-7'] },
    });
    expect(onAssign).not.toHaveBeenCalled();
    expect(onPoints).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Assign Kofi Mensah' }));
    expect(onAssign).toHaveBeenCalledWith('kofi');
    await userEvent.click(screen.getByRole('button', { name: 'Use 3 points' }));
    expect(onPoints).toHaveBeenCalledWith(3);
  });

  it('says what is taken, and does nothing twice', async () => {
    const { onAssign } = show(
      { ...empty, person: kofi, alike: [done('SIM-7')] },
      { assignee: 'kofi' },
    );
    const button = screen.getByRole('button', { name: 'Assigned Kofi Mensah' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button);
    expect(onAssign).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<Suggestions>, string]>([
    ['nothing is finished', { finished: 0 }, 'Nothing is finished in Simulation yet.'],
    ['nothing is alike', {}, 'No finished issue is like this one.'],
    [
      'there is little to go on',
      { person: kofi, alike: [done('SIM-7')] },
      'Simulation has 5 finished issues. Suggestions get better as more are finished.',
    ],
    [
      'whoever finished it is gone',
      { alike: [done('SIM-7')] },
      "Finished, by someone who can't take it now",
    ],
  ])('says so when %s', (_when, fields, text) => {
    show({ ...empty, ...fields });
    expect(screen.getByText(text, { exact: false })).toBeInTheDocument();
  });

  it('says nothing about little when there is enough', () => {
    const issues = ['SIM-7', 'SIM-8', 'SIM-9'];
    const alike = issues.map((key) => done(key));
    show({ ...empty, little: false, person: { ...kofi, issues }, alike });
    expect(screen.queryByText('Little to go on')).toBeNull();
  });
});

describe('before you start', () => {
  const mistake = { issue: { key: 'SIM-7', title: 'Sort' }, text: '<b>Twice</b>', from: 'comment' };
  it.each([
    [[done('SIM-7', 1)], 'The only finished issue like this one had to be fixed.'],
    [
      [done('SIM-7', 1), done('SIM-8'), done('SIM-9', 2)],
      '2 of 3 finished issues like this one had to be fixed.',
    ],
  ])('counts what had to be fixed, and quotes it as text', (alike, text) => {
    render(
      <MemoryRouter>
        <BeforeYouStart
          data={{ ...empty, alike, mistakes: [mistake] as Suggestions['mistakes'] }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText(text, { exact: false })).toBeInTheDocument();
    expect(screen.getByText('“<b>Twice</b>”')).toBeInTheDocument();
  });
});

describe('words', () => {
  it('for several keys', () => {
    expect(listKeys(['A-1'])).toBe('A-1');
    expect(listKeys(['A-1', 'A-2', 'A-3'])).toBe('A-1, A-2 and A-3');
  });
  it('for where the points come from', () => {
    const issues = ['A-1', 'A-2'];
    expect(sayPointsFrom(['A-1'], { ...kofi, issues })).toBe('As on A-1');
    expect(sayPointsFrom(['A-2', 'A-1'], { ...kofi, issues })).toBe('As on the 2 issues above');
    expect(sayPointsFrom(['A-1', 'A-9'], { ...kofi, issues })).toBe('As on A-1 and A-9');
    expect(sayPointsFrom(issues, null)).toBe('As on A-1 and A-2');
  });
  it('for time', () => {
    expect([210, 120, 45, 0].map(sayTime)).toEqual(['3 h 30 min', '2 h', '45 min', '0 min']);
  });
});

describe('a whole list', () => {
  it('ticks a suggestion, but not a weak one or none', () => {
    const suggested = { id: 'kofi' };
    expect(firstPick({ suggested, little: false })).toEqual({ person: 'kofi', on: true });
    expect(firstPick({ suggested, little: true })).toEqual({ person: 'kofi', on: false });
    expect(firstPick({ suggested: null, little: true })).toEqual({ person: null, on: false });
  });
  it('adds up the points each person would have', () => {
    const people = [
      { id: 'tom', name: 'Tom', openPoints: 8 },
      { id: 'priya', name: 'Priya', openPoints: 9 },
    ];
    const chosen = [
      { person: 'tom', points: 5 },
      { person: 'tom', points: null },
    ];
    expect(pointsAfter(people, chosen)).toEqual([{ ...people[0], after: 13, unpointed: 1 }]);
  });
});
