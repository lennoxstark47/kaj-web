import { describe, expect, it } from 'vitest';
import type { DraftedProject } from '../../api/queries';
import { nextMonday } from '../create-project';
import { choose, inOneLine, kept, sayFrom, sayKept, sayWithoutText, whereFrom } from './words';

const source = { document: 0, page: 5, under: 'Booking', text: 'Patients can cancel.' };
const ticket = (id: string, epic: string | null, sprint: string | null) => ({
  id,
  type: 'story' as const,
  title: `Title of ${id}`,
  notes: '',
  doneWhen: null,
  points: 3,
  epic,
  sprint,
  sources: [source],
  byAi: true,
  findings: [],
});
const draft: DraftedProject = {
  byAi: true,
  compared: true,
  documents: [{ name: 'Clinic booking brief.pdf', pages: 14, withoutText: [] }],
  epics: [],
  sprints: [],
  tickets: [ticket('t1', 'e1', 's1'), ticket('t2', 'e2', 's1'), ticket('t3', null, null)],
  leftOut: [{ ...ticket('l1', 'e3', null), why: 'later' }],
  questions: [],
  workflow: [],
};
const nothing = { unticked: [], added: [], dismissed: [], answers: {} };

describe('the words of a draft', () => {
  it('counts what will be created', () => {
    expect(sayKept(kept(draft, nothing))).toBe('3 issues in 2 epics and 1 sprint');
    expect(sayKept(kept(draft, { ...nothing, unticked: ['t1', 't2'] }))).toBe('1 issue');
    expect(sayKept(kept(draft, { ...nothing, added: ['l1'] }))).toBe(
      '4 issues in 3 epics and 1 sprint',
    );
    expect(sayKept({ issues: 0, epics: 0, sprints: 0 })).toBe('0 issues');
    expect(sayFrom(draft)).toBe('Drafted by AI from 1 document.');
  });

  it('says where something comes from, also in a file without pages', () => {
    expect(inOneLine(whereFrom(source, draft.documents))).toBe('Clinic booking brief, p. 5');
    expect(inOneLine(whereFrom({ ...source, page: null }, draft.documents))).toBe(
      'Clinic booking brief, Booking',
    );
    expect(inOneLine(whereFrom({ ...source, page: null, under: null }, draft.documents))).toBe(
      'Clinic booking brief',
    );
  });

  it('names pages without text', () => {
    const about = (withoutText: number[]) =>
      sayWithoutText([{ name: 'Brief.pdf', pages: 20, withoutText }]);
    expect(about([])).toEqual([]);
    expect(about([3])).toEqual(['Page 3 of Brief has no text, so Kaj couldn’t read it.']);
    expect(about([3, 4, 9])).toEqual([
      'Pages 3, 4 and 9 of Brief have no text, so Kaj couldn’t read them.',
    ]);
    expect(about([1, 2, 3, 4, 5, 6, 7, 8, 9])[0]).toContain('7 and 8 and more of Brief');
  });

  it('changes one choice at a time', () => {
    expect(choose.tick(choose.tick(nothing, 't1'), 't1')).toEqual(nothing);
    expect(choose.answer(nothing, 'q1', 'Two hours')).toEqual({
      ...nothing,
      answers: { q1: 'Two hours' },
    });
    expect(choose.answer({ ...nothing, answers: { q1: 'Two hours' } }, 'q1', '')).toEqual(nothing);
  });

  it('starts the first sprint on a Monday that is still to come', () => {
    expect(new Date(`${nextMonday()}T00:00`).getDay()).toBe(1);
    expect(new Date(`${nextMonday()}T00:00`).getTime()).toBeGreaterThan(Date.now());
  });
});
