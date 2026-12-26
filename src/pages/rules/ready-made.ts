import type { NewRule, RuleChoices } from '../../api/queries';

export type ReadyMade = { name: string; rule: NewRule; needsGithub: boolean };

/**
 * Rules to start from. A project may have renamed its statuses, so they are found by kind and place:
 * the first under way, the last under way, and the first that is done. The person confirms them.
 */
export function readyMade({ statuses }: RuleChoices): ReadyMade[] {
  const active = statuses.filter((status) => status.category === 'active');
  const [first] = active;
  const last = active.length > 1 ? active.at(-1) : undefined;
  const done = statuses.find((status) => status.category === 'done');
  const to = (status: { id: string }) => ({ kind: 'status' as const, statusId: status.id });
  const make = (name: string, rule: Omit<NewRule, 'name'>, needsGithub = false) => ({
    name,
    rule: { name, ...rule },
    needsGithub,
  });
  return [
    ...(first
      ? [
          make(
            `Pull request opened means ${first.name}`,
            { trigger: { kind: 'pull_opened' }, actions: [to(first)] },
            true,
          ),
        ]
      : []),
    ...(done
      ? [
          make(
            `Merged means ${done.name}`,
            { trigger: { kind: 'pull_merged', every: true }, actions: [to(done)] },
            true,
          ),
        ]
      : []),
    ...(last
      ? [
          make(`Subtasks finished means ${last.name}`, {
            trigger: { kind: 'subtasks' },
            actions: [to(last)],
          }),
        ]
      : []),
    make('Urgent bugs go in the sprint', {
      trigger: { kind: 'created' },
      conditions: [
        { field: 'type', is: 'is', value: 'bug' },
        { field: 'priority', is: 'is', value: 'urgent' },
      ],
      actions: [{ kind: 'sprint', to: 'active' }],
    }),
    ...(first
      ? [
          make(
            `Failed checks go back to ${first.name}`,
            {
              trigger: { kind: 'checks_failed' },
              actions: [to(first), { kind: 'comment', body: 'Checks failed on {pull request}.' }],
            },
            true,
          ),
        ]
      : []),
  ];
}
