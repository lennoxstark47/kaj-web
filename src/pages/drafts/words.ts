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
  not_sure: 'It may ask for nothing',
  too_many: 'Kaj drafts 200 issues at most',
};

/** "Glossary, p. 13: 12 sentences" */
export function sayAside(one: DraftedProject['setAside'][number], draft: DraftedProject) {
  const name =
    draft.documents.length > 1 ? documentName(draft.documents[one.document]?.name ?? '') : null;
  const place = [
    ...(name ? [name] : []),
    one.under ?? 'Without a heading',
    ...(one.page === null ? [] : [`p. ${one.page}`]),
  ].join(', ');
  return `${place}: ${count(one.sentences, 'sentence')}`;
}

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

/* As in kaj-api/src/services/ai/text.ts, which leaves such an issue's "Done when" out by the same rule. */
const inWords: Record<string, string> = {
  ...Object.fromEntries(
    'one two three four five six seven eight nine ten eleven twelve'
      .split(' ')
      .map((word, index) => [word, String(index + 1)]),
  ),
  fifteen: '15',
  twenty: '20',
  thirty: '30',
  forty: '40',
  fifty: '50',
  sixty: '60',
};
/** The digits of any script as 0 to 9. "১২" and "12" are the same. */
const plainDigits = (text: string) =>
  text.replace(/\p{Nd}/gu, (digit) => {
    const code = digit.codePointAt(0)!;
    let zero = code;
    while (code - zero < 9 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero -= 1;
    return String(code - zero);
  });
/** The numbers in a text. "two hours" and "2 hours" say the same. */
const numbersIn = (text: string) =>
  new Set(
    (
      plainDigits(text)
        .toLowerCase()
        .match(/\d+(?:[.,:]\d+)*|\p{L}+/gu) ?? []
    ).flatMap((word) => (/^\d/.test(word) ? [word] : (inWords[word] ?? []))),
  );

/**
 * The issues that an answer speaks against, when it is about numbers: after "24 hours", the issue that
 * comes from "up to 48 hours". None if no other issue says what the answer says, or the project would
 * lose that work. In any other words only the person can tell.
 */
export function against(question: Question, tickets: Ticket[], answer: string) {
  const each = question.sources.map(({ text }) => numbersIn(text));
  const about = (text: string) =>
    [...numbersIn(text)].filter(
      (number) => each.some((all) => all.has(number)) && !each.every((all) => all.has(number)),
    );
  const said = about(answer);
  const agrees = (one: Ticket) => {
    const mine = one.sources
      .filter(({ text }) => question.sources.some((source) => source.text === text))
      .flatMap(({ text }) => about(text));
    return mine.length === 0 || said.length === 0
      ? null
      : mine.some((number) => said.includes(number));
  };
  const asked = tickets.filter(({ id }) => question.tickets.includes(id));
  return asked.some((one) => agrees(one) === true)
    ? asked.filter((one) => agrees(one) === false).map(({ id }) => id)
    : [];
}

/** Those of them that say nothing else, so that nothing is lost when they aren't created. */
const needless = (question: Question, tickets: Ticket[], answer: string) => {
  const ids = against(question, tickets, answer);
  const asked = new Set(question.sources.map(({ text }) => text));
  return tickets
    .filter(({ id, sources }) => ids.includes(id) && sources.every(({ text }) => asked.has(text)))
    .map(({ id }) => id);
};

const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((one) => one !== id) : [...list, id];

/** The choices after one was changed. */
export const choose = {
  tick: (now: DraftChoices, id: string) => ({ ...now, unticked: toggle(now.unticked, id) }),
  add: (now: DraftChoices, id: string) => ({ ...now, added: toggle(now.added, id) }),
  /** An answer that was dismissed no longer speaks against an issue. */
  dismiss: (now: DraftChoices, question: Question, tickets: Ticket[]): DraftChoices => {
    const dismissed = toggle(now.dismissed, question.id);
    const spoken = needless(question, tickets, now.answers[question.id] ?? '');
    const others = now.unticked.filter((id) => !spoken.includes(id));
    return {
      ...now,
      dismissed,
      unticked: dismissed.includes(question.id) ? others : [...others, ...spoken],
    };
  },
  /** Unticks what no longer holds, and ticks again what only the last answer spoke against. */
  answer: (
    now: DraftChoices,
    question: Question,
    tickets: Ticket[],
    answer: string,
  ): DraftChoices => {
    const before = now.answers[question.id] ?? '';
    if (answer === before) return now;
    const last = needless(question, tickets, before);
    const next = needless(question, tickets, answer);
    return {
      ...now,
      unticked: [...now.unticked.filter((id) => !last.includes(id) && !next.includes(id)), ...next],
      answers: Object.fromEntries([
        ...Object.entries(now.answers).filter(([one]) => one !== question.id),
        ...(answer === '' ? [] : [[question.id, answer] as const]),
      ]),
    };
  },
};
