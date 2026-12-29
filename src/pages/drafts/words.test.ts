import { describe, expect, it } from 'vitest';
import type { DraftedProject } from '../../api/queries';
import { nextMonday } from '../create-project';
import {
  against,
  choose,
  inOneLine,
  kept,
  sayAside,
  sayFrom,
  sayKept,
  sayWithoutText,
  whereFrom,
  type Question,
} from './words';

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
  setAside: [],
  questions: [],
  deadline: null,
  workflow: [],
};
const question = (tickets: string[], ...texts: string[]): Question => ({
  id: 'q1',
  kind: 'conflict',
  question: 'How late can a patient cancel?',
  detail: 'The documents say two things.',
  sources: texts.map((text) => ({ ...source, text })),
  tickets,
});
const nothing = { unticked: [], added: [], dismissed: [], answers: {} };

describe('the words of a draft', () => {
  it('says where the other sentences are', () => {
    const one = { document: 0, page: 13, under: 'Glossary', sentences: 12 };
    expect(sayAside(one, draft)).toBe('Glossary, p. 13: 12 sentences');
    const two = { ...draft, documents: [...draft.documents, ...draft.documents] };
    expect(sayAside({ ...one, page: null, under: null, sentences: 1 }, two)).toBe(
      'Clinic booking brief, Without a heading: 1 sentence',
    );
  });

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
    const asked = question(['t1'], 'Two hours', '24 hours');
    const answered = choose.answer(nothing, asked, draft.tickets, 'Two hours');
    expect(answered).toEqual({ ...nothing, answers: { q1: 'Two hours' } });
    expect(choose.answer(answered, asked, draft.tickets, '')).toEqual(nothing);
  });

  describe('an answer about two numbers', () => {
    const from = (id: string, text: string) => ({
      ...ticket(id, null, null),
      sources: [{ ...source, text }],
    });
    const [early, late, other] = [
      from('t1', 'Free until two hours before.'),
      from('t2', 'Free up to 24 hours before.'),
      from('t3', 'Patients get an SMS.'),
    ];
    const tickets = [early, late, other];
    const asked = question(['t1', 't2'], early.sources[0]!.text, late.sources[0]!.text);

    it('speaks against the issue that says the other one', () => {
      expect(against(asked, tickets, '2 hours before')).toEqual(['t2']);
      expect(against(asked, tickets, 'Two hours')).toEqual(['t2']);
      expect(against(asked, tickets, '২৪ ঘণ্টা')).toEqual(['t1']);
      // Nothing in the documents says it, or it isn't about numbers.
      expect(against(asked, tickets, '12 hours')).toEqual([]);
      expect(against(asked, tickets, 'As late as they like')).toEqual([]);
      expect(against(asked, tickets, '')).toEqual([]);
    });

    it('speaks against none when that work would be lost', () => {
      const only = question(['t2'], early.sources[0]!.text, late.sources[0]!.text);
      expect(against(only, tickets, 'Two hours')).toEqual([]);
    });

    it('leaves an issue ticked that also says something else', () => {
      const more = {
        ...late,
        sources: [...late.sources, { ...source, text: 'After that they pay half.' }],
      };
      expect(against(asked, [early, more], 'Two hours')).toEqual(['t2']);
      expect(choose.answer(nothing, asked, [early, more], 'Two hours').unticked).toEqual([]);
    });

    it('unticks that issue, and ticks it again when the answer changes or is dismissed', () => {
      const before = { ...nothing, unticked: ['t3'] };
      const first = choose.answer(before, asked, tickets, 'Two hours');
      expect(first.unticked).toEqual(['t3', 't2']);
      expect(choose.answer(first, asked, tickets, '24 hours').unticked).toEqual(['t3', 't1']);
      expect(choose.answer(first, asked, tickets, 'Both').unticked).toEqual(['t3']);
      const dismissed = choose.dismiss(first, asked, tickets);
      expect(dismissed).toMatchObject({ unticked: ['t3'], dismissed: ['q1'] });
      expect(choose.dismiss(dismissed, asked, tickets)).toEqual(first);
      // Ticked after all, and the same answer saved again.
      const both = choose.tick(first, 't2');
      expect(choose.answer(both, asked, tickets, 'Two hours')).toEqual(both);
    });
  });

  it('starts the first sprint on a Monday that is still to come', () => {
    expect(new Date(`${nextMonday()}T00:00`).getDay()).toBe(1);
    expect(new Date(`${nextMonday()}T00:00`).getTime()).toBeGreaterThan(Date.now());
  });
});
