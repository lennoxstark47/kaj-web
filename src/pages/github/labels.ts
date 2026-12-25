import { shortRepository } from '../../components/pull-request';

/** "web-shop", or with its account when two accounts have a repository of that name. */
export function labelsFor(repositories: { id: string; name: string }[]) {
  const seen = new Map<string, number>();
  for (const { name } of repositories)
    seen.set(shortRepository(name), (seen.get(shortRepository(name)) ?? 0) + 1);
  return new Map(
    repositories.map(({ id, name }) => [
      id,
      seen.get(shortRepository(name)) === 1 ? shortRepository(name) : name,
    ]),
  );
}
