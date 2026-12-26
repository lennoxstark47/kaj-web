import type { NewRule, Rule, RuleChoices } from '../../api/queries';
import { categoryNames, fieldNames, priorityNames, typeNames, type RuleField } from './words';

/*
 * A rule while it is being written. Every choice is one string, because that is what a select holds,
 * and '' means that nothing is chosen yet.
 */

type Trigger = NewRule['trigger'];
type Condition = NonNullable<NewRule['conditions']>[number];
type Action = NewRule['actions'][number];
export type TriggerKind = Trigger['kind'];
export type ConditionField = Condition['field'];
export type ActionKind = Action['kind'];
export type Comparison = 'is' | 'is_not' | 'empty';

export type DraftCondition = {
  place: string;
  field: ConditionField;
  is: Comparison;
  value: string;
};
export type DraftAction = { place: string; kind: ActionKind; value: string };
export type Draft = {
  name: string;
  trigger: {
    kind: TriggerKind;
    from: string;
    to: string;
    field: RuleField;
    branch: string;
    every: 'every' | 'this';
  };
  conditions: DraftCondition[];
  actions: DraftAction[];
};

/** For a status that may be any, because a select can't have an empty choice. */
export const any = 'any';
/** The most conditions, and the most actions. */
export const most = 5;
let places = 0;
const newPlace = () => `part-${(places += 1)}`;

type Option = { value: string; label: string };
const options = (names: Record<string, string>): Option[] =>
  Object.entries(names).map(([value, label]) => ({ value, label }));
const named = (list: { id: string; name: string }[]): Option[] =>
  list.map(({ id, name }) => ({ value: id, label: name }));

export const triggerKinds: { value: TriggerKind; label: string }[] = [
  { value: 'created', label: 'Issue created' },
  { value: 'status', label: 'Status changed' },
  { value: 'field', label: 'Field changed' },
  { value: 'comment', label: 'Comment added' },
  { value: 'subtasks', label: 'All subtasks finished' },
  { value: 'pull_opened', label: 'Pull request opened' },
  { value: 'pull_merged', label: 'Pull request merged' },
  { value: 'checks_failed', label: 'Checks failed on a pull request' },
];
export const startsFromPull = (kind: TriggerKind) =>
  kind === 'pull_opened' || kind === 'pull_merged' || kind === 'checks_failed';
export const ruleFields = options(fieldNames) as { value: RuleField; label: string }[];

export const conditionFields: { value: ConditionField; label: string }[] = [
  { value: 'type', label: 'Type' },
  { value: 'status', label: 'Status' },
  { value: 'category', label: 'Kind of status' },
  { value: 'priority', label: 'Priority' },
  { value: 'assignee', label: 'Assignee' },
  { value: 'label', label: 'Label' },
  { value: 'epic', label: 'Epic' },
  { value: 'sprint', label: 'Sprint' },
];
const canBeEmpty = (field: ConditionField) =>
  field === 'assignee' || field === 'label' || field === 'epic';
export const comparisons = (field: ConditionField): { value: Comparison; label: string }[] => [
  { value: 'is', label: 'is' },
  { value: 'is_not', label: 'is not' },
  ...(canBeEmpty(field) ? [{ value: 'empty' as const, label: 'is empty' }] : []),
];
export function conditionValues(field: ConditionField, choices: RuleChoices): Option[] {
  switch (field) {
    case 'type':
      return options(typeNames);
    case 'status':
      return named(choices.statuses);
    case 'category':
      return options(categoryNames);
    case 'priority':
      return options(priorityNames);
    case 'assignee':
      return named(choices.people);
    case 'label':
      return named(choices.labels);
    case 'epic':
      return choices.epics.map(({ id, key, title }) => ({ value: id, label: `${key} ${title}` }));
    case 'sprint':
      return [{ value: 'active', label: 'The active sprint' }];
  }
}

export const actionKinds: { value: ActionKind; label: string }[] = [
  { value: 'status', label: 'Change status' },
  { value: 'assign', label: 'Assign' },
  { value: 'priority', label: 'Set priority' },
  { value: 'add_label', label: 'Add label' },
  { value: 'remove_label', label: 'Remove label' },
  { value: 'sprint', label: 'Move' },
  { value: 'comment', label: 'Add a comment' },
];
/** Nothing for a comment, which is written and not chosen. */
export function actionValues(kind: ActionKind, choices: RuleChoices): Option[] {
  switch (kind) {
    case 'status':
      return named(choices.statuses);
    case 'assign':
      return [
        { value: 'reporter', label: 'The reporter' },
        { value: 'nobody', label: 'Nobody' },
        ...named(choices.people),
      ];
    case 'priority':
      return options(priorityNames);
    case 'add_label':
    case 'remove_label':
      return named(choices.labels);
    case 'sprint':
      return [
        { value: 'active', label: 'The active sprint' },
        { value: 'backlog', label: 'The backlog' },
      ];
    case 'comment':
      return [];
  }
}

/** The only choice is made already. Otherwise the person chooses. */
const start = (values: Option[]) => (values.length === 1 ? values[0]!.value : '');
export const newCondition = (field: ConditionField, choices: RuleChoices): DraftCondition => ({
  place: newPlace(),
  field,
  is: 'is',
  value: start(conditionValues(field, choices)),
});
export const newAction = (kind: ActionKind): DraftAction => ({
  place: newPlace(),
  kind,
  value: '',
});

const emptyTrigger: Draft['trigger'] = {
  kind: 'created',
  from: any,
  to: any,
  field: 'priority',
  branch: '',
  every: 'every',
};
export const emptyDraft = (): Draft => ({
  name: '',
  trigger: emptyTrigger,
  conditions: [],
  actions: [newAction('status')],
});

const valueOf = (action: Action) => {
  switch (action.kind) {
    case 'status':
      return action.statusId;
    case 'assign':
    case 'sprint':
      return action.to;
    case 'priority':
      return action.priority;
    case 'add_label':
    case 'remove_label':
      return action.labelId;
    case 'comment':
      return action.body;
  }
};

export function draftOf(rule: Pick<Rule, 'name'> & NewRule): Draft {
  const { trigger } = rule;
  return {
    name: rule.name,
    trigger: {
      ...emptyTrigger,
      kind: trigger.kind,
      ...(trigger.kind === 'status' && { from: trigger.from ?? any, to: trigger.to ?? any }),
      ...(trigger.kind === 'field' && { field: trigger.field }),
      ...((trigger.kind === 'pull_opened' || trigger.kind === 'pull_merged') && {
        branch: trigger.branch ?? '',
      }),
      ...(trigger.kind === 'pull_merged' && { every: trigger.every === false ? 'this' : 'every' }),
    },
    conditions: (rule.conditions ?? []).map(({ field, is, value }) => ({
      place: newPlace(),
      field,
      is: value === null ? 'empty' : is,
      value: value ?? '',
    })),
    actions: rule.actions.map((action) => ({
      place: newPlace(),
      kind: action.kind,
      value: valueOf(action),
    })),
  };
}

function triggerOf({ kind, from, to, field, branch, every }: Draft['trigger']): Trigger {
  const status = (value: string) => (value === any ? null : value);
  const into = branch.trim() || null;
  switch (kind) {
    case 'status':
      return { kind, from: status(from), to: status(to) };
    case 'field':
      return { kind, field };
    case 'pull_opened':
      return { kind, branch: into };
    case 'pull_merged':
      return { kind, branch: into, every: every === 'every' };
    default:
      return { kind };
  }
}

function actionOf({ kind, value }: DraftAction): Action {
  switch (kind) {
    case 'status':
      return { kind, statusId: value };
    case 'assign':
      return { kind, to: value };
    case 'priority':
      return { kind, priority: value as keyof typeof priorityNames };
    case 'add_label':
    case 'remove_label':
      return { kind, labelId: value };
    case 'sprint':
      return { kind, to: value as 'active' | 'backlog' };
    case 'comment':
      return { kind, body: value };
  }
}

/** What the server gets. The choices are checked there again. */
export const bodyOf = (draft: Draft): NewRule => ({
  name: draft.name.trim(),
  trigger: triggerOf(draft.trigger),
  conditions: draft.conditions.map(
    ({ field, is, value }) =>
      ({
        field,
        is: is === 'empty' ? 'is' : is,
        value: is === 'empty' ? null : value,
      }) as Condition,
  ),
  actions: draft.actions.map(actionOf),
});

export type Problem = 'name' | 'conditions' | 'actions';
/** What still has to be filled in, said beside where it is. */
export function missingIn(draft: Draft, choices: RuleChoices): Partial<Record<Problem, string>> {
  const known = (values: Option[], value: string) => values.some((one) => one.value === value);
  const problems: Partial<Record<Problem, string>> = {};
  if (draft.name.trim() === '') problems.name = 'Enter a name';
  if (
    draft.conditions.some(
      ({ field, is, value }) => is !== 'empty' && !known(conditionValues(field, choices), value),
    )
  ) {
    problems.conditions = 'Choose a value for every condition, or remove it';
  }
  if (draft.actions.length === 0) problems.actions = 'Choose what the rule does';
  else if (draft.actions.some(({ kind, value }) => kind === 'comment' && value.trim() === '')) {
    problems.actions = 'Write the comment';
  } else if (
    draft.actions.some(
      ({ kind, value }) => kind !== 'comment' && !known(actionValues(kind, choices), value),
    )
  ) {
    problems.actions = 'Choose a value for every action, or remove it';
  }
  return problems;
}
