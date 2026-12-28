import type { DraftChoices, DraftedProject } from '../../api/queries';

export type Ticket = DraftedProject['tickets'][number];
export type LeftOut = DraftedProject['leftOut'][number];
export type Source = Ticket['sources'][number];
export type Question = DraftedProject['questions'][number];

/** "Clinic booking brief.pdf" is "Clinic booking brief" beside a page. */
export const documentName = (name: string) => name.replace(/\.[a-z0-9]{1,8}$/i, '');

/** The document and the place in it, apart, so that the place never disappears when it is cut. */
export function whereFrom(source: Source, documents: DraftedProject['documents']) {
  const name = documentName(documents[source.document]?.name ?? '');
  return { name, place: source.page === null ? (source.under ?? '') : `p. ${source.page}` };
}

export const inOneLine = ({ name, place }: { name: string; place: string }) =>
  place === '' ? name : `${name}, ${place}`;

const count = (number: number, what: string) => `${number} ${what}${number === 1 ? '' : 's'}`;

/** What will be created with these choices. */
export function kept(draft: DraftedProject, choices: DraftChoices) {
  const tickets = [
    ...draft.tickets.filter(({ id }) => !choices.unticked.includes(id)),
    ...draft.leftOut.filter(({ id }) => choices.added.includes(id)),
  ];
  const different = (of: (one: Ticket) => string | null) =>
    new Set(tickets.map(of).filter((id) => id !== null)).size;
  return {
    issues: tickets.length,
    epics: different(({ epic }) => epic),
    sprints: different(({ sprint }) => sprint),
  };
}

/** "26 issues in 4 epics and 3 sprints" */
export function sayKept({ issues, epics, sprints }: ReturnType<typeof kept>) {
  const inside = [
    ...(epics > 0 ? [count(epics, 'epic')] : []),
    ...(sprints > 0 ? [count(sprints, 'sprint')] : []),
  ].join(' and ');
  return `${count(issues, 'issue')}${inside === '' || issues === 0 ? '' : ` in ${inside}`}`;
}

/** "Drafted by AI from 3 documents", or without AI. */
export const sayFrom = ({ byAi, documents }: DraftedProject) =>
  `Drafted ${byAi ? 'by' : 'without'} AI from ${count(documents.length, 'document')}.`;

export const reasons: Record<LeftOut['why'], string> = {
  later: 'Kept for later',
  done: 'Already ticked',
  no_work: 'AI saw no work in it',
  too_many: 'Kaj drafts 200 issues at most',
};

export const workflowNames: Record<DraftedProject['workflow'][number]['id'], string> = {
  managers_finish: 'Only project managers move work to Done',
  review_first: 'Work goes through In review before Done',
  subtasks_first: 'All subtasks are finished before an issue goes to Done',
};

/** "Page 3 of Brief has no text", for pages that Kaj can't see into. */
export function sayWithoutText(documents: DraftedProject['documents']) {
  return documents.flatMap(({ name, withoutText }) => {
    if (withoutText.length === 0) return [];
    const shown = withoutText
      .slice(0, 8)
      .join(', ')
      .replace(/, (\d+)$/, ' and $1');
    const more = withoutText.length > 8 ? ' and more' : '';
    return withoutText.length === 1
      ? [`Page ${shown} of ${documentName(name)} has no text, so Kaj couldn’t read it.`]
      : [`Pages ${shown}${more} of ${documentName(name)} have no text, so Kaj couldn’t read them.`];
  });
}

const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((one) => one !== id) : [...list, id];

/** The choices after one was changed. */
export const choose = {
  tick: (now: DraftChoices, id: string) => ({ ...now, unticked: toggle(now.unticked, id) }),
  add: (now: DraftChoices, id: string) => ({ ...now, added: toggle(now.added, id) }),
  dismiss: (now: DraftChoices, id: string) => ({ ...now, dismissed: toggle(now.dismissed, id) }),
  answer: (now: DraftChoices, id: string, answer: string): DraftChoices => ({
    ...now,
    answers: Object.fromEntries([
      ...Object.entries(now.answers).filter(([one]) => one !== id),
      ...(answer === '' ? [] : [[id, answer] as const]),
    ]),
  }),
};
