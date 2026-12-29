import type { NewRule, RuleChoices } from '../../api/queries';

export type ReadyMade = { name: string; rule: NewRule; needsGithub: boolean };

/**
 * Rules to start from. A project may have renamed its statuses, so they are found by kind and place:
 * the first under way, the second for a review, and the first that is done. The last one under way
 * can be for work that failed, so it isn't used. The person confirms them.
 */
export function readyMade({ statuses }: RuleChoices): ReadyMade[] {
  const active = statuses.filter((status) => status.category === 'active');
  const [first, second] = active;
  const review = active.find((status) => /review/i.test(status.name) && status !== first) ?? second;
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
    ...(review
      ? [
          make(`Subtasks finished means ${review.name}`, {
            trigger: { kind: 'subtasks' },
            actions: [to(review)],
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
