import clsx from 'clsx';
import { Check, ChevronDown } from 'lucide-react';
import { Popover as Radix } from 'radix-ui';
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { menuStyle } from './menu';
import { Search } from './search';

export type FilterOption = {
  value: string;
  label: string;
  /** An avatar or icon before the label. */
  mark?: ReactNode;
  count?: number;
};

type Props = {
  label: string;
  options: FilterOption[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
  /** Names the box that narrows the options. Leave out for a short list. */
  find?: string;
  /** Names a choice that is there from the start, so it doesn't look like a filter someone added. */
  usual?: string;
  /** Shown instead of the label while nothing is chosen. */
  face?: ReactNode;
};

const itemStyle =
  'flex w-full items-center gap-3 rounded-6 px-2 text-left hover:bg-bg-hover focus:bg-bg-hover focus-visible:shadow-none';

/**
 * Choosing several. Each choice applies at once and the menu stays open. A panel holding a menu,
 * because a menu itself may not contain a box to type in.
 */
export function FilterMenu({ label, options, chosen, onChange, find, face, usual }: Props) {
  const [search, setSearch] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const wanted = search.trim().toLocaleLowerCase();
  const shown = options.filter((option) => option.label.toLocaleLowerCase().includes(wanted));
  const active = chosen.length > 0;
  const toggle = (value: string) =>
    onChange(
      chosen.includes(value) ? chosen.filter((other) => other !== value) : [...chosen, value],
    );
  const walk = (event: KeyboardEvent) => {
    const typing = event.target instanceof HTMLInputElement;
    if (!['ArrowDown', 'ArrowUp', ...(typing ? [] : ['Home', 'End'])].includes(event.key)) return;
    event.preventDefault();
    const items = [...panel.current!.querySelectorAll<HTMLElement>('input, [role^="menuitem"]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key]!;
    items[Math.min(Math.max(next, 0), items.length - 1)]?.focus();
  };
  return (
    <Radix.Root onOpenChange={() => setSearch('')}>
      <Radix.Trigger
        className={clsx(
          'flex h-8 shrink-0 items-center gap-1 rounded-6 text-body-md-strong whitespace-nowrap',
          active && !usual
            ? 'border border-brand-600 bg-brand-100 pr-2 pl-3 text-brand-700'
            : face
              ? 'px-2 hover:bg-bg-hover data-[state=open]:bg-brand-100'
              : 'border border-line-medium bg-bg-surface pr-2 pl-3 text-text-subtle hover:bg-bg-hover data-[state=open]:bg-brand-100',
        )}
      >
        {usual ? (
          `${label}: ${usual}`
        ) : active ? (
          <span>
            {label}: {chosen.length}
            <span className="sr-only"> chosen</span>
          </span>
        ) : face ? (
          <>
            <span className="sr-only">{label}</span>
            <span aria-hidden>{face}</span>
          </>
        ) : (
          label
        )}
        {(active || !face) && <ChevronDown size={16} aria-hidden />}
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          ref={panel}
          align="start"
          sideOffset={4}
          collisionPadding={8}
          aria-label={label}
          onKeyDown={walk}
          className={clsx(
            menuStyle,
            'flex max-h-(--radix-popover-content-available-height) w-70 flex-col focus-visible:shadow-overlay',
          )}
        >
          {find && (
            <div className="px-1 pt-1 pb-2">
              <Search label={find} value={search} onChange={setSearch} />
            </div>
          )}
          {shown.length === 0 && <p className="p-2 text-text-subtle">Nothing matches</p>}
          {(shown.length > 0 || active) && (
            <div role="menu" aria-label={label} className="flex min-h-0 flex-col">
              <div role="presentation" className="min-h-0 overflow-y-auto">
                {shown.map((option) => {
                  const checked = chosen.includes(option.value);
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={checked}
                      onClick={() => toggle(option.value)}
                      className={clsx(itemStyle, 'h-9')}
                    >
                      <span
                        aria-hidden
                        className={clsx(
                          'flex size-4 shrink-0 items-center justify-center rounded-4 border text-bg-surface',
                          checked
                            ? 'border-brand-600 bg-brand-600'
                            : 'border-line-strong bg-bg-surface',
                        )}
                      >
                        {checked && <Check size={12} strokeWidth={3} />}
                      </span>
                      {option.mark}
                      <span className="min-w-0 flex-1 truncate">{option.label}</span>
                      {option.count !== undefined && (
                        <span className="text-body-sm text-text-subtle tabular-nums">
                          {option.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {active && (
                <>
                  <div role="separator" className="my-1 h-px shrink-0 bg-line" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onChange([]);
                      // This button goes, so keep focus in the panel.
                      panel.current?.focus();
                    }}
                    className={clsx(itemStyle, 'h-8 shrink-0 text-body-sm')}
                  >
                    <span className="flex-1 text-text-subtle">{chosen.length} chosen</span>
                    <span className="text-body-sm-strong text-brand-600">Clear</span>
                  </button>
                </>
              )}
            </div>
          )}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
