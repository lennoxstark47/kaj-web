import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';
import { Popover as Radix } from 'radix-ui';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useIssueList, type IssueType } from '../api/queries';
import { controlStyle } from './field';
import { TypeIcon } from './issue';
import { menuStyle } from './menu';
import { Search } from './search';

export type PickedIssue = { key: string; title: string };
const all: IssueType[] = ['epic', 'story', 'task', 'bug', 'subtask'];

/** Chooses one issue of a project. Your own open ones first, and any other by typing. */
export function IssuePicker({
  project,
  value,
  onChange,
  ...control
}: {
  project: string;
  value: PickedIssue | null;
  onChange: (issue: PickedIssue) => void;
  id: string;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 200);
    return () => clearTimeout(timer);
  }, [text]);
  const list = useIssueList(
    query
      ? { project, query, type: all, sort: 'relevance' }
      : { project, assignee: ['me'], category: ['todo', 'active'], type: all, sort: 'updated' },
    open,
  );
  const found = list.data?.pages[0]?.issues.slice(0, 20) ?? [];
  const walk = (event: KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    const items = [...panel.current!.querySelectorAll<HTMLElement>('input, [role="option"]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'ArrowDown' ? at + 1 : at - 1;
    items[Math.min(Math.max(next, 0), items.length - 1)]?.focus();
  };
  return (
    <Radix.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setText('');
      }}
    >
      <Radix.Trigger
        {...control}
        className={clsx(controlStyle, 'inline-flex items-center justify-between gap-2 text-left')}
      >
        {value ? (
          <span className="truncate">
            {value.key} {value.title}
          </span>
        ) : (
          <span className="text-text-subtlest">Choose an issue</span>
        )}
        <ChevronDown size={16} aria-hidden className="shrink-0 text-text-subtle" />
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          ref={panel}
          align="start"
          sideOffset={4}
          collisionPadding={8}
          aria-label="Choose an issue"
          onKeyDown={walk}
          className={clsx(
            menuStyle,
            'flex max-h-80 w-(--radix-popover-trigger-width) flex-col focus-visible:shadow-overlay',
          )}
        >
          <div className="px-1 pt-1 pb-2">
            <Search label="Find an issue" value={text} onChange={setText} />
          </div>
          {found.length > 0 ? (
            <div role="listbox" aria-label="Issues" className="min-h-0 overflow-y-auto">
              {found.map((issue) => (
                <button
                  key={issue.key}
                  type="button"
                  role="option"
                  aria-selected={issue.key === value?.key}
                  title={issue.title}
                  onClick={() => {
                    onChange({ key: issue.key, title: issue.title });
                    setOpen(false);
                  }}
                  className="flex h-9 w-full items-center gap-3 rounded-6 px-2 text-left hover:bg-bg-hover focus:bg-bg-hover focus-visible:shadow-none"
                >
                  <TypeIcon type={issue.type} named />
                  <span className="shrink-0 text-body-sm-strong text-text-subtlest">
                    {issue.key}
                  </span>
                  <span className="min-w-0 truncate">{issue.title}</span>
                </button>
              ))}
            </div>
          ) : (
            list.isSuccess && (
              <p className="p-2 text-text-subtle">
                {query ? 'Nothing matches' : 'Type a word or a key, such as ' + project + '-1'}
              </p>
            )
          )}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
