import type { Rule, RuleChoices } from '../../api/queries';

/* A rule as a sentence, so that people can check what it does without opening it. */

type Trigger = Rule['trigger'];
type Condition = Rule['conditions'][number];
type Action = Rule['actions'][number];
export type RuleField = Extract<Trigger, { kind: 'field' }>['field'];

export const typeNames = {
  epic: 'Epic',
  story: 'Story',
  task: 'Task',
  bug: 'Bug',
  subtask: 'Subtask',
} as const;
export const priorityNames = {
  urgent: 'Urgent',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
} as const;
export const categoryNames = { todo: 'To do', active: 'In progress', done: 'Done' } as const;
export const fieldNames: Record<RuleField, string> = {
  assignee: 'Assignee',
  priority: 'Priority',
  points: 'Story points',
  estimate: 'Time estimate',
  due: 'Due date',
  labels: 'Labels',
  sprint: 'Sprint',
  epic: 'Epic',
  type: 'Type',
};

const listed = (parts: string[]) =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
const a = (word: string) => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word.toLowerCase()}`;

export function namesIn(choices: RuleChoices) {
  return {
    status: (id: string) =>
      choices.statuses.find((status) => status.id === id)?.name ?? 'a removed status',
    label: (id: string) =>
      `“${choices.labels.find((label) => label.id === id)?.name ?? 'removed'}”`,
    person: (id: string) =>
      choices.people.find((person) => person.id === id)?.name ?? 'someone who left',
    epic: (id: string) => choices.epics.find((epic) => epic.id === id)?.key ?? 'an archived epic',
  };
}
type Names = ReturnType<typeof namesIn>;

function whenWords(trigger: Trigger, names: Names) {
  const into = 'branch' in trigger && trigger.branch ? ` into ${trigger.branch}` : '';
  switch (trigger.kind) {
    case 'created':
      return 'When an issue is created';
    case 'status':
      return `When the status changes${trigger.from ? ` from ${names.status(trigger.from)}` : ''}${trigger.to ? ` to ${names.status(trigger.to)}` : ''}`;
    case 'field':
      return `When the ${fieldNames[trigger.field].toLowerCase()} ${trigger.field === 'points' || trigger.field === 'labels' ? 'change' : 'changes'}`;
    case 'comment':
      return 'When a comment is added';
    case 'subtasks':
      return 'When all subtasks are finished';
    case 'pull_opened':
      return `When a pull request is opened${into}`;
    case 'pull_merged':
      return `When ${trigger.every ? 'every' : 'a'} pull request is merged${into}`;
    case 'checks_failed':
      return 'When checks fail on a pull request';
  }
}

function ifWords({ field, is, value }: Condition, names: Names) {
  const isOrNot = is === 'is' ? 'is' : 'isn’t';
  switch (field) {
    case 'type':
      return `it ${isOrNot} ${a(typeNames[value])}`;
    case 'status':
      return `its status ${isOrNot} ${names.status(value)}`;
    case 'category':
      return `its kind of status ${isOrNot} ${categoryNames[value]}`;
    case 'priority':
      return `its priority ${isOrNot} ${priorityNames[value]}`;
    case 'assignee':
      return value === null
        ? 'nobody is assigned'
        : `its assignee ${isOrNot} ${names.person(value)}`;
    case 'label':
      if (value === null) return 'it has no labels';
      return `it ${is === 'is' ? 'has' : 'doesn’t have'} label ${names.label(value)}`;
    case 'epic':
      return value === null ? 'it is in no epic' : `it ${isOrNot} in ${names.epic(value)}`;
    case 'sprint':
      return `it ${isOrNot} in the active sprint`;
  }
}

function thenWords(action: Action, names: Names) {
  switch (action.kind) {
    case 'status':
      return `move the issue to ${names.status(action.statusId)}`;
    case 'assign':
      if (action.to === 'nobody') return 'unassign it';
      return `assign ${action.to === 'reporter' ? 'the reporter' : names.person(action.to)}`;
    case 'priority':
      return `set its priority to ${priorityNames[action.priority]}`;
    case 'add_label':
      return `add label ${names.label(action.labelId)}`;
    case 'remove_label':
      return `remove label ${names.label(action.labelId)}`;
    case 'sprint':
      return `move it to the ${action.to === 'active' ? 'active sprint' : 'backlog'}`;
    case 'comment':
      return 'add a comment';
  }
}

/** "When every pull request is merged into main, if it isn’t an epic, move the issue to Done". */
export function sentenceOf(
  { trigger, conditions, actions }: Pick<Rule, 'trigger' | 'conditions' | 'actions'>,
  choices: RuleChoices,
) {
  const names = namesIn(choices);
  return [
    whenWords(trigger, names),
    ...(conditions.length > 0
      ? [`if ${listed(conditions.map((one) => ifWords(one, names)))}`]
      : []),
    listed(actions.map((one) => thenWords(one, names))),
  ].join(', ');
}
