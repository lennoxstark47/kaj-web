import { Switch as Radix } from 'radix-ui';

type Props = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
  /** A switch needs a name: a label for its id, or this. */
  'aria-label'?: string;
  'aria-describedby'?: string;
};

export function Switch({ checked, onChange, ...rest }: Props) {
  return (
    <Radix.Root
      type="button"
      checked={checked}
      onCheckedChange={onChange}
      {...rest}
      className="flex h-5 w-9 shrink-0 items-center rounded-full bg-line-strong px-0.5 data-[state=checked]:bg-brand-600"
    >
      <Radix.Thumb className="size-4 rounded-full bg-bg-surface transition-transform data-[state=checked]:translate-x-4" />
    </Radix.Root>
  );
}
