import clsx from 'clsx';
import { Check, ChevronDown } from 'lucide-react';
import { Select as Radix } from 'radix-ui';
import type { ReactNode } from 'react';
import { controlStyle } from './field';
import { menuItemStyle, menuStyle } from './menu';

type Props<T extends string> = {
  value: T | '';
  onChange: (value: T) => void;
  /** An icon comes before the label, such as an avatar. */
  options: { value: T; label: string; icon?: ReactNode }[];
  /** "field" in a form, "compact" in a table or toolbar. */
  look?: 'field' | 'compact';
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  'aria-label'?: string;
  'aria-invalid'?: true | undefined;
  'aria-describedby'?: string | undefined;
};

export function Select<T extends string>({
  value,
  onChange,
  options,
  look = 'field',
  placeholder,
  disabled,
  className,
  ...rest
}: Props<T>) {
  return (
    <Radix.Root
      value={value}
      onValueChange={(next) => onChange(next as T)}
      disabled={disabled ?? false}
    >
      <Radix.Trigger
        {...rest}
        className={clsx(
          'inline-flex items-center',
          look === 'field'
            ? clsx(
                controlStyle,
                'justify-between gap-2 text-left data-placeholder:text-text-subtlest',
              )
            : 'h-8 gap-1 rounded-6 border border-line-medium bg-bg-surface pr-2 pl-3 text-body-md-strong whitespace-nowrap text-text-subtle hover:bg-bg-hover disabled:text-line-strong',
          className,
        )}
      >
        {options.find((option) => option.value === value)?.icon}
        <span className="min-w-0 flex-1 truncate">
          <Radix.Value placeholder={placeholder} />
        </span>
        <Radix.Icon asChild>
          <ChevronDown size={16} aria-hidden className="shrink-0 text-text-subtle" />
        </Radix.Icon>
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          position="popper"
          sideOffset={4}
          className={clsx(
            menuStyle,
            'max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width)',
          )}
        >
          <Radix.Viewport>
            {options.map((option) => (
              <Radix.Item key={option.value} value={option.value} className={menuItemStyle}>
                {option.icon}
                <span className="flex-1">
                  <Radix.ItemText>{option.label}</Radix.ItemText>
                </span>
                <Radix.ItemIndicator>
                  <Check size={16} aria-hidden className="text-brand-600" />
                </Radix.ItemIndicator>
              </Radix.Item>
            ))}
          </Radix.Viewport>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
