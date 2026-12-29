import clsx from 'clsx';
import { Check, ChevronRight, type LucideIcon } from 'lucide-react';
import { DropdownMenu as Radix } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';

export const menuStyle = 'z-50 overflow-y-auto rounded-8 bg-bg-raised p-1.5 shadow-overlay';
// Hover and arrow keys share one highlight, so the focus ring isn't needed here.
export const menuItemStyle =
  'flex h-9 cursor-pointer items-center gap-3 rounded-6 px-2 text-body-md text-text-default outline-none select-none focus-visible:shadow-none data-highlighted:bg-bg-hover data-disabled:cursor-default data-disabled:text-line-strong';

type MenuProps = {
  trigger: ReactNode;
  children: ReactNode;
  align?: 'start' | 'end';
  className?: string;
  label?: string;
  onOpenChange?: (open: boolean) => void;
  /** Where the focus goes instead of back to the button. */
  onClosed?: () => void;
};

export function Menu({
  trigger,
  children,
  align = 'start',
  className,
  label,
  onOpenChange,
  onClosed,
}: MenuProps) {
  return (
    <Radix.Root modal={false} {...(onOpenChange ? { onOpenChange } : {})}>
      <Radix.Trigger asChild>{trigger}</Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          align={align}
          sideOffset={4}
          collisionPadding={8}
          className={clsx(menuStyle, className ?? 'min-w-50')}
          {...(label ? { 'aria-label': label } : {})}
          {...(onClosed
            ? {
                onCloseAutoFocus: (event: Event) => {
                  event.preventDefault();
                  onClosed();
                },
              }
            : {})}
        >
          {children}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

type ItemProps = ComponentProps<typeof Radix.Item> & { icon?: LucideIcon; danger?: boolean };

export function MenuItem({ icon: Icon, danger, className, children, ...rest }: ItemProps) {
  return (
    <Radix.Item className={clsx(menuItemStyle, danger && 'text-red-600!', className)} {...rest}>
      {Icon && <Icon size={16} aria-hidden className={danger ? undefined : 'text-text-subtle'} />}
      {children}
    </Radix.Item>
  );
}

/** An item that opens a second menu beside it. */
export function SubMenu({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <Radix.Sub>
      <Radix.SubTrigger className={clsx(menuItemStyle, 'data-[state=open]:bg-bg-hover')}>
        <Icon size={16} aria-hidden className="text-text-subtle" />
        <span className="flex-1">{label}</span>
        <ChevronRight size={16} aria-hidden className="text-text-subtle" />
      </Radix.SubTrigger>
      <Radix.Portal>
        <Radix.SubContent
          sideOffset={8}
          collisionPadding={8}
          className={clsx(menuStyle, 'min-w-50')}
        >
          {children}
        </Radix.SubContent>
      </Radix.Portal>
    </Radix.Sub>
  );
}

export function MenuHeading({ children }: { children: ReactNode }) {
  return (
    <Radix.Label className="p-2 text-body-sm-strong text-text-subtlest">{children}</Radix.Label>
  );
}

export function MenuDivider() {
  return <Radix.Separator className="my-1 h-px bg-line" />;
}

type ChoiceProps<T extends string> = {
  value: T;
  onChange: (value: T) => void;
  /** show replaces the icon and label, for options such as a status or a person. */
  options: {
    value: T;
    label: string;
    icon?: LucideIcon;
    show?: ReactNode;
    /** Can't be chosen, with the reason under it. */
    disabled?: boolean;
    note?: string;
  }[];
};

export function MenuChoice<T extends string>({ value, onChange, options }: ChoiceProps<T>) {
  return (
    <Radix.RadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
      {options.map(({ value: option, label, icon: Icon, show, disabled, note }) => (
        <Radix.RadioItem
          key={option}
          value={option}
          textValue={label}
          disabled={disabled}
          // A note needs a second line, so the fixed height gives way to padding.
          className={clsx(menuItemStyle, note && 'h-auto flex-wrap py-1.5')}
        >
          {Icon && <Icon size={16} aria-hidden className="text-text-subtle" />}
          <span
            className={clsx('flex min-w-0 flex-1 items-center gap-2', disabled && 'opacity-45')}
          >
            {show ?? label}
          </span>
          <Radix.ItemIndicator>
            <Check size={16} aria-hidden className="text-brand-600" />
          </Radix.ItemIndicator>
          {note && <span className="w-full pb-0.5 text-body-sm text-text-subtlest">{note}</span>}
        </Radix.RadioItem>
      ))}
    </Radix.RadioGroup>
  );
}
