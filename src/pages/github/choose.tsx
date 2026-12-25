import { useState } from 'react';
import { useChooseRepositories, type Github, type ProjectSummary } from '../../api/queries';
import { FormDialog } from '../../components/dialog';
import { Checkbox } from '../../components/field';
import { Search } from '../../components/search';
import { useToast } from '../../components/toast';

type Repository = Github['repositories'][number];

/** Which repositories one project uses. */
export function ChooseRepositories({
  project,
  projects,
  repositories,
  onClose,
}: {
  project: ProjectSummary;
  projects: ProjectSummary[];
  repositories: Repository[];
  onClose: () => void;
}) {
  const [before] = useState(
    () =>
      new Set(
        repositories.filter((one) => one.projects.includes(project.key)).map((one) => one.id),
      ),
  );
  const [chosen, setChosen] = useState(before);
  const [search, setSearch] = useState('');
  const choose = useChooseRepositories();
  const toast = useToast();
  const added = [...chosen].filter((id) => !before.has(id));
  const changed = added.length > 0 || chosen.size !== before.size;
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  };
  const save = () => {
    if (!changed) return onClose();
    // One that went away on GitHub meanwhile can't be chosen any more.
    const still = repositories.filter((one) => chosen.has(one.id)).map((one) => one.id);
    choose.mutate(
      { key: project.key, repositories: still },
      {
        onSuccess: () => {
          onClose();
          toast({
            title: `Repositories of ${project.name} saved`,
            ...(added.length > 0 && {
              detail: 'Open pull requests show on their issues in a moment.',
            }),
          });
        },
      },
    );
  };
  const words = search.trim().toLowerCase();
  const shown = repositories.filter((one) => one.name.toLowerCase().includes(words));
  const nameOf = new Map(projects.map(({ key, name }) => [key, name]));
  const about = (one: Repository) => {
    const others = one.projects
      .filter((key) => key !== project.key)
      .map((key) => nameOf.get(key) ?? key);
    return [
      one.private ? 'Private' : 'Public. Anyone can open a pull request in it',
      others.length > 0 && `also used by ${others.join(', ')}`,
    ]
      .filter(Boolean)
      .join(' · ');
  };
  return (
    <FormDialog
      open
      width="medium"
      title={`Repositories for ${project.name}`}
      description={`A pull request shows on an issue when its branch, title or description has the issue’s key, such as ${project.key}-42.`}
      submitLabel="Save changes"
      dirty={changed}
      onClose={onClose}
      onSubmit={save}
      busy={choose.isPending}
      error={choose.error?.message}
    >
      {repositories.length === 0 ? (
        <p>Kaj can’t read any repository yet. Add some with “Manage on GitHub”.</p>
      ) : (
        <>
          {/* Enter here means "search", which has happened already. */}
          <div onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}>
            <Search label="Search repositories" value={search} onChange={setSearch} />
          </div>
          {shown.length === 0 ? (
            <p role="status" className="text-text-subtle">
              No repositories match “{search.trim()}”.
            </p>
          ) : (
            <ul className="rounded-8 border border-line">
              {shown.map((one) => (
                <li key={one.id} className="border-b border-line last:border-b-0">
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-bg-hover">
                    <Checkbox checked={chosen.has(one.id)} onChange={() => toggle(one.id)} />
                    <span className="flex min-w-0 flex-col">
                      <span className="wrap-anywhere">{one.name}</span>
                      <span className="text-body-sm text-text-subtle">{about(one)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </FormDialog>
  );
}
