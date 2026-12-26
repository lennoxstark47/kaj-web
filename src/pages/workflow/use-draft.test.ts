import { describe, expect, it } from 'vitest';
import { change, renameStatus, startHistory, undo, type Draft } from './draft';
import { nodeSize } from './arrange';
import { beside, keepPlaces, shownPlaces } from './places';
import { current, isChanged } from './use-draft';

const status = (id: string, category: 'todo' | 'active' | 'done') => ({
  id,
  isNew: false,
  name: id,
  category,
  issues: 0,
  x: null,
  y: null,
});
const server: Draft = {
  settingsVersion: 1,
  workflow: 'restricted',
  statuses: [status('a', 'todo'), status('b', 'active'), status('c', 'done')],
  moves: [
    {
      name: null,
      fromStatusId: 'a',
      toStatusId: 'b',
      who: 'anyone',
      requiredFields: [],
      subtasksDone: false,
    },
  ],
  removed: [],
};
const newer: Draft = { ...server, settingsVersion: 2 };
const renamed = (draft: Draft) => renameStatus(draft, 'b', 'Doing');
const edited = {
  base: server,
  history: change(startHistory(server), keepPlaces(server, renamed(server))),
};

describe('the unsaved changes', () => {
  it('stay when the server answers again', () => {
    expect(isChanged(edited)).toBe(true);
    expect(current(edited, newer)).toBe(edited);
  });

  it('make way for the server once everything is undone', () => {
    const undone = { ...edited, history: undo(edited.history) };
    expect(isChanged(undone)).toBe(false);
    expect(current(undone, server)).toBe(undone); // Redo still works.
    expect(current(undone, newer).history.now).toBe(newer);
  });

  it('do not include places that were only worked out', () => {
    const placed = change(startHistory(server), keepPlaces(server, server));
    expect(isChanged({ base: server, history: placed })).toBe(false);
  });
});

describe('places', () => {
  it('stay as they were on screen while something else changes', () => {
    const before = shownPlaces(server);
    const after = keepPlaces(server, { ...server, moves: [] });
    for (const { id, x, y } of after.statuses) expect({ x, y }).toEqual(before.get(id));
  });

  it('are found for a new status without moving the others', () => {
    const before = shownPlaces(server);
    const added = { ...server, statuses: [...server.statuses, status('d', 'active')] };
    const after = keepPlaces(server, added);
    for (const { id, x, y } of after.statuses.slice(0, 3)) {
      expect({ x, y }).toEqual(before.get(id));
    }
    expect(after.statuses[3]!.x).not.toBeNull();
  });

  it('of a new status is on the side of the pointer, also when nothing was ever placed', () => {
    const from = shownPlaces(server).get('a')!;
    const right = from.x + nodeSize.width;
    expect(beside(server, 'a', { x: right + 64, y: from.y + 200 }).x).toBe(right + 64);
    expect(beside(server, 'a', { x: from.x - 64, y: from.y }).x).toBe(from.x - 64 - nodeSize.width);
    const below = { x: from.x + nodeSize.width / 2, y: from.y + 200 };
    expect(beside(server, 'a', below)).toEqual({
      x: from.x,
      y: from.y + 200 - nodeSize.height / 2,
    });
  });
});
