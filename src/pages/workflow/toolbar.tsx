import clsx from 'clsx';
import { List, Plus, Redo2, TriangleAlert, Undo2, Workflow, type LucideIcon } from 'lucide-react';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Button, IconButton } from '../../components/button';
import { Menu, MenuHeading, MenuItem } from '../../components/menu';
import type { Draft, StatusNote } from './draft';

export type View = 'diagram' | 'list';

/** One of a few, as buttons in a row. The arrow keys go from one to the next. */
function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: LucideIcon }[];
  onChange: (value: T) => void;
}) {
  const group = useRef<HTMLDivElement>(null);
  const pressed = (event: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const at = options.findIndex((option) => option.value === value);
    const next = (at + by + options.length) % options.length;
    onChange(options[next]!.value);
    group.current!.querySelectorAll<HTMLElement>('[role="radio"]')[next]!.focus();
  };
  return (
    <div
      ref={group}
      role="radiogroup"
      aria-label={label}
      onKeyDown={pressed}
      className="flex shrink-0 gap-0.5 rounded-6 bg-bg-neutral p-0.5"
    >
      {options.map(({ value: option, label: text, icon: Icon }) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          tabIndex={value === option ? 0 : -1}
          onClick={() => onChange(option)}
          title={text}
          className={clsx(
            'flex h-7 items-center gap-1.5 rounded-4 px-2.5 text-body-sm-strong',
            value === option
              ? 'bg-bg-surface text-brand-700 shadow-raised focus-visible:shadow-focus'
              : 'text-text-subtle hover:text-text-default',
          )}
        >
          {Icon && <Icon size={16} aria-hidden />}
          {/* The icons are enough where there is little room. */}
          <span className={clsx(Icon && '@max-4xl:sr-only')}>{text}</span>
        </button>
      ))}
    </div>
  );
}

/** What there is to do with the unsaved changes. */
export type ChangesProps = {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  changed: boolean;
  saving: boolean;
  onDiscard: () => void;
  onSave: () => void;
};

export function Changes({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  changed,
  saving,
  onDiscard,
  onSave,
}: ChangesProps) {
  /** Not "disabled", because that would take the focus away from whoever just pressed it. */
  const only = (when: boolean, onClick: () => void) =>
    when ? { onClick } : { 'aria-disabled': true };
  const faded = 'aria-disabled:cursor-default aria-disabled:bg-transparent!';
  const pale = clsx(faded, 'aria-disabled:text-line-medium');
  return (
    <div className="ml-auto flex items-center gap-2">
      <div className="flex">
        <IconButton icon={Undo2} label="Undo" className={pale} {...only(canUndo, onUndo)} />
        <IconButton icon={Redo2} label="Redo" className={pale} {...only(canRedo, onRedo)} />
      </div>
      {/* Always there, so that nothing moves when a change begins or ends. */}
      <Button
        kind="subtle"
        className={clsx(faded, 'aria-disabled:text-line-strong')}
        {...only(changed, onDiscard)}
      >
        Discard
      </Button>
      <Button
        busy={saving}
        className={clsx(!changed && 'cursor-default bg-bg-neutral! text-line-strong!')}
        {...(saving ? {} : only(changed, onSave))}
      >
        Save changes
      </Button>
    </div>
  );
}

export function Toolbar({
  workflow,
  onWorkflow,
  view,
  onView,
  onAddStatus,
  onAddMove,
  children,
}: {
  workflow: Draft['workflow'];
  onWorkflow: (workflow: Draft['workflow']) => void;
  view: View;
  onView: (view: View) => void;
  onAddStatus: () => void;
  /** Left out where the list has its own button, or where every move is allowed. */
  onAddMove: (() => void) | undefined;
  /** At the other end of the row. */
  children?: ReactNode;
}) {
  return (
    <div className="@container shrink-0 px-8 py-3 max-md:px-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Choices
            label="Workflow"
            value={workflow}
            onChange={onWorkflow}
            options={[
              { value: 'open', label: 'Open' },
              { value: 'restricted', label: 'Restricted' },
            ]}
          />
          <Choices
            label="Show as"
            value={view}
            onChange={onView}
            options={[
              { value: 'diagram', label: 'Diagram', icon: Workflow },
              { value: 'list', label: 'List', icon: List },
            ]}
          />
          <Button kind="secondary" icon={Plus} onClick={onAddStatus}>
            Add status
          </Button>
          {onAddMove && (
            <Button kind="secondary" icon={Plus} onClick={onAddMove}>
              Add move
            </Button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

/** The warnings, behind their number. Choosing one goes to its status. */
export function Warnings({
  notes,
  onChoose,
}: {
  notes: StatusNote[];
  onChoose: (statusId: string) => void;
}) {
  if (notes.length === 0) return null;
  const count = notes.length === 1 ? '1 warning' : `${notes.length} warnings`;
  return (
    <Menu
      label={count}
      className="max-h-(--radix-dropdown-menu-content-available-height) max-w-90 min-w-60"
      trigger={
        <button
          type="button"
          className="flex h-8 items-center gap-1.5 rounded-6 bg-bg-raised px-2.5 text-body-sm-strong text-text-subtle shadow-raised hover:bg-bg-hover focus-visible:shadow-focus"
        >
          <TriangleAlert size={16} aria-hidden className="text-orange-600" />
          {count}
        </button>
      }
    >
      <MenuHeading>You can save with these</MenuHeading>
      {notes.map(({ statusId, text }) => (
        <MenuItem key={text} onSelect={() => onChoose(statusId)} className="h-auto! min-h-9 py-1.5">
          {text}
        </MenuItem>
      ))}
    </Menu>
  );
}
