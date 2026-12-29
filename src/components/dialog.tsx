import clsx from 'clsx';
import { X } from 'lucide-react';
import { Dialog as Radix } from 'radix-ui';
import { useRef, type FormEvent, type ReactNode } from 'react';
import { Button } from './button';
import { ErrorNote } from './notes';

type Props = {
  title: string;
  description?: ReactNode;
  open: boolean;
  onClose: () => void;
  onSubmit: () => void;
  submitLabel: string;
  busy?: boolean;
  /** A problem that isn't about one field. */
  error?: string | undefined;
  children?: ReactNode;
  /** 480 px unless told otherwise. */
  width?: 'medium' | 'wide' | 'table';
  /** Beside the form, or under it on a small screen. It makes the dialog wider. */
  aside?: ReactNode;
  /** Something was typed, so a click outside doesn't throw it away. */
  dirty?: boolean;
  /** Nothing to submit yet, such as a name still empty. */
  submitDisabled?: boolean;
  /** On the left of the buttons, such as Remove. */
  extra?: ReactNode;
};

const widths = {
  small: 'max-w-120',
  medium: 'max-w-130',
  wide: 'max-w-160',
  table: 'max-w-220',
};

/** The button to return to. A menu item is gone by then, so use the button that opened its menu. */
function controlBehind(element: Element | null): HTMLElement | null {
  const menu = element?.closest('[role="menu"]');
  const button = menu ? document.querySelector(`[aria-controls="${menu.id}"]`) : element;
  return button instanceof HTMLElement ? button : null;
}

/** A dialog with a form in it. Enter submits, Escape closes, and focus returns to the button. */
export function FormDialog({
  title,
  description,
  open,
  onClose,
  onSubmit,
  submitLabel,
  busy,
  error,
  children,
  width,
  dirty,
  submitDisabled,
  extra,
  aside,
}: Props) {
  const content = useRef<HTMLDivElement>(null);
  const openedFrom = useRef<HTMLElement | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy && !submitDisabled) onSubmit();
  };
  return (
    <Radix.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-40 bg-bg-scrim/50" />
        <Radix.Content
          ref={content}
          onOpenAutoFocus={(event) => {
            openedFrom.current = controlBehind(document.activeElement);
            // Start in the first field, not on the Close button.
            const find = (what: string) => content.current?.querySelector<HTMLElement>(what);
            const first = find('[data-start]') ?? find('form :is(input, [role="combobox"])');
            if (!first) return;
            event.preventDefault();
            first.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // Unless what came of the dialog has the focus already, such as the thing it added.
            if (document.activeElement !== document.body) return;
            openedFrom.current?.focus();
          }}
          onInteractOutside={(event) => dirty && event.preventDefault()}
          className={clsx(
            'fixed top-1/2 left-1/2 z-40 flex max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-12 bg-bg-raised shadow-modal focus-visible:shadow-modal',
            aside ? 'max-w-250' : widths[width ?? 'small'],
          )}
          {...(description ? {} : { 'aria-describedby': undefined })}
        >
          <div className="flex items-center px-6 py-5">
            <Radix.Title className="flex-1 text-title-md">{title}</Radix.Title>
            <Radix.Close
              aria-label="Close"
              className="-m-1 rounded-4 p-1 text-text-subtle hover:bg-bg-neutral"
            >
              <X size={16} aria-hidden />
            </Radix.Close>
          </div>
          <form onSubmit={submit} noValidate className="flex min-h-0 flex-col">
            {/* On a small screen both scroll together, and beside each other each on its own. */}
            <div
              className={clsx(
                'flex min-h-0 flex-col overflow-y-auto',
                aside && 'lg:flex-row lg:overflow-hidden',
              )}
            >
              <div
                className={clsx(
                  'flex min-w-0 flex-1 flex-col gap-4 px-6 pt-1 pb-6',
                  aside && 'lg:overflow-y-auto',
                )}
              >
                {description && (
                  <Radix.Description className="text-text-subtle">{description}</Radix.Description>
                )}
                {children}
                {error && <ErrorNote>{error}</ErrorNote>}
              </div>
              {aside && (
                // Beside the form it is as high as the form and scrolls. If it made the dialog grow,
                // the buttons would move away from under a mouse that is about to press one.
                <div className="border-t border-line bg-bg-sunken lg:relative lg:w-90 lg:shrink-0 lg:border-l">
                  <div className="p-4 lg:absolute lg:inset-0 lg:overflow-y-auto">{aside}</div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-line px-6 py-4">
              {extra && <div className="mr-auto">{extra}</div>}
              <Button kind="subtle" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" busy={busy ?? false} disabled={submitDisabled ?? false}>
                {submitLabel}
              </Button>
            </div>
          </form>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
