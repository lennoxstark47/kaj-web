import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';

const kinds = {
  primary:
    'bg-brand-600 text-bg-surface hover:bg-brand-700 active:bg-brand-800 disabled:bg-bg-neutral',
  secondary:
    'border border-line-medium bg-bg-surface text-text-default hover:bg-bg-hover active:border-brand-600 active:bg-brand-100 active:text-brand-700 disabled:border-transparent disabled:bg-bg-neutral',
  subtle:
    'text-text-subtle hover:bg-bg-neutral active:bg-brand-100 active:text-brand-700 disabled:bg-transparent',
};

type Props = ComponentProps<'button'> & {
  kind?: keyof typeof kinds;
  icon?: LucideIcon;
  /** Work is running. The button keeps focus and ignores more clicks. */
  busy?: boolean;
};

export function Button({
  kind = 'primary',
  icon: Icon,
  busy,
  className,
  children,
  onClick,
  ...rest
}: Props) {
  return (
    <button
      type="button"
      aria-disabled={busy || undefined}
      onClick={busy ? (event) => event.preventDefault() : onClick}
      className={clsx(
        'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-6 px-3 text-body-md-strong whitespace-nowrap disabled:text-line-strong',
        kinds[kind],
        busy && 'opacity-70',
        className,
      )}
      {...rest}
    >
      {Icon && <Icon size={16} aria-hidden />}
      {children}
    </button>
  );
}

/** A link that looks like a button, such as a file to download. */
export function ButtonLink({
  kind = 'secondary',
  className,
  children,
  ...rest
}: ComponentProps<'a'> & { kind?: keyof typeof kinds }) {
  return (
    <a
      className={clsx(
        'inline-flex h-8 shrink-0 items-center justify-center rounded-6 px-3 text-body-md-strong whitespace-nowrap',
        kinds[kind],
        className,
      )}
      {...rest}
    >
      {children}
    </a>
  );
}

type IconButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  icon: LucideIcon;
  /** Read by screen readers and shown on hover. */
  label: string;
};

export function IconButton({ icon: Icon, label, className, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={clsx(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-6 text-text-subtle hover:bg-bg-neutral data-[state=open]:bg-brand-100',
        className,
      )}
      {...rest}
    >
      <Icon size={16} aria-hidden />
    </button>
  );
}
