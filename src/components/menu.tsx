import clsx from 'clsx';
import { Check, type LucideIcon } from 'lucide-react';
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
};

export function Menu({ trigger, children, align = 'start', className, label }: MenuProps) {
  return (
    <Radix.Root modal={false}>
      <Radix.Trigger asChild>{trigger}</Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          align={align}
          sideOffset={8}
          collisionPadding={8}
          className={clsx(menuStyle, className ?? 'min-w-50')}
          {...(label ? { 'aria-label': label } : {})}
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
    <Radix.Item className={clsx(menuItemStyle, danger && 'text-red-600', className)} {...rest}>
      {Icon && <Icon size={16} aria-hidden className={danger ? undefined : 'text-text-subtle'} />}
      {children}
    </Radix.Item>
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
  options: { value: T; label: string; icon: LucideIcon }[];
};

export function MenuChoice<T extends string>({ value, onChange, options }: ChoiceProps<T>) {
  return (
    <Radix.RadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
      {options.map(({ value: option, label, icon: Icon }) => (
        <Radix.RadioItem key={option} value={option} className={menuItemStyle}>
          <Icon size={16} aria-hidden className="text-text-subtle" />
          <span className="flex-1">{label}</span>
          <Radix.ItemIndicator>
            <Check size={16} aria-hidden className="text-brand-600" />
          </Radix.ItemIndicator>
        </Radix.RadioItem>
      ))}
    </Radix.RadioGroup>
  );
}
