import clsx from 'clsx';
import { Search as SearchIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useIssueList, useMembers, useProjects } from '../api/queries';
import { issuePath } from '../components/copy';
import { Avatar, Mark } from '../components/identity';
import { TypeIcon } from '../components/issue';
import { menuStyle } from '../components/menu';

type Result = { id: string; to: string; group: string; show: ReactNode };
const label = 'Search issues, projects or people';

/** The search in the top bar. Enter opens the marked result, which is all matching issues at first. */
export function GlobalSearch({ workspace }: { workspace: string }) {
  const navigate = useNavigate();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [marked, setMarked] = useState(0);
  const [settled, setSettled] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text.trim()), 200);
    return () => clearTimeout(timer);
  }, [text]);
  const wanted = text.trim();
  const shown = open && wanted !== '';
  const issues = useIssueList(
    { query: settled, sort: 'relevance', limit: 6 },
    shown && settled !== '',
  );
  const { data: projects = [] } = useProjects();
  const { data: members = [] } = useMembers(shown);
  const has = (name: string) => name.toLocaleLowerCase().includes(wanted.toLocaleLowerCase());
  const base = `/w/${workspace}`;
  const results: Result[] = [
    {
      id: 'all',
      group: '',
      to: `${base}/issues?${new URLSearchParams({ q: wanted }).toString()}`,
      show: (
        <>
          <SearchIcon size={16} aria-hidden className="shrink-0 text-text-subtle" />
          <span className="truncate">All issues matching “{wanted}”</span>
        </>
      ),
    },
    // An answer to what was typed a moment ago is kept while the next one is on its way.
    ...(settled === '' ? [] : (issues.data?.pages[0]?.issues ?? [])).map((issue) => ({
      id: issue.key,
      group: 'Issues',
      to: issuePath(workspace, issue.key),
      show: (
        <>
          <TypeIcon type={issue.type} named />
          <span className="shrink-0 text-body-sm-strong text-text-subtlest">{issue.key}</span>
          <span className="truncate">{issue.title}</span>
        </>
      ),
    })),
    ...projects
      .filter(({ name, key }) => has(name) || has(key))
      .slice(0, 4)
      .map(({ name, key }) => ({
        id: `project-${key}`,
        group: 'Projects',
        to: `${base}/${key}`,
        show: (
          <>
            <Mark id={key} name={name} size={20} />
            <span className="truncate">{name}</span>
          </>
        ),
      })),
    ...members
      .filter(({ name, active }) => active && has(name))
      .slice(0, 4)
      .map((person) => ({
        id: `person-${person.id}`,
        group: 'People',
        to: `${base}/issues?${new URLSearchParams([
          ['status', 'open'],
          ['assignee', person.id],
        ]).toString()}`,
        show: (
          <>
            <Avatar id={person.id} name={person.name} size={20} />
            <span className="truncate">{person.name}</span>
          </>
        ),
      })),
  ];
  const at = Math.min(marked, results.length - 1);
  const go = (result: Result) => {
    setOpen(false);
    setText('');
    void navigate(result.to);
  };
  const pressed = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return setOpen(false);
    if (!shown || event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') return go(results[at]!);
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const next = at + (event.key === 'ArrowDown' ? 1 : -1);
    setMarked((next + results.length) % results.length);
  };
  useEffect(() => {
    document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: 'nearest' });
  }, [id, at]);
  return (
    <div
      ref={box}
      role="search"
      className="relative min-w-0 flex-1"
      onBlur={(event) => !box.current!.contains(event.relatedTarget) && setOpen(false)}
    >
      <SearchIcon
        size={16}
        aria-hidden
        className="pointer-events-none absolute top-2 left-[9px] text-text-subtlest"
      />
      <input
        type="search"
        role="combobox"
        aria-label={label}
        aria-expanded={shown}
        aria-controls={`${id}-results`}
        aria-autocomplete="list"
        aria-activedescendant={shown ? `${id}-${at}` : undefined}
        placeholder={label}
        autoComplete="off"
        value={text}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
          setMarked(0);
        }}
        onKeyDown={pressed}
        className="h-8 w-full rounded-6 border border-line-strong bg-bg-surface pr-2 pl-8 text-body-md hover:bg-bg-hover focus:border-brand-600 focus:bg-bg-surface focus:shadow-[inset_0_0_0_1px_var(--color-brand-600)] focus:outline-none"
      />
      {shown && (
        <div
          id={`${id}-results`}
          role="listbox"
          aria-label="Results"
          // Pressing a result must not take focus from the box, which would close the list first.
          onMouseDown={(event) => event.preventDefault()}
          className={clsx(menuStyle, 'absolute top-9 right-0 left-0 max-h-[70vh] min-w-70')}
        >
          {[...new Set(results.map(({ group }) => group))].map((group) => (
            <div key={group} role="group" aria-label={group || 'Everything'}>
              {group && (
                <div aria-hidden className="p-2 text-body-sm-strong text-text-subtlest">
                  {group}
                </div>
              )}
              {results.map(
                (result, index) =>
                  result.group === group && (
                    <div
                      key={result.id}
                      id={`${id}-${index}`}
                      role="option"
                      aria-selected={index === at}
                      onMouseMove={() => setMarked(index)}
                      onClick={() => go(result)}
                      className={clsx(
                        'flex h-9 cursor-pointer items-center gap-3 rounded-6 px-2',
                        index === at && 'bg-bg-hover',
                      )}
                    >
                      {result.show}
                    </div>
                  ),
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
