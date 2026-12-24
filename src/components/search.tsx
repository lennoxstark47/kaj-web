import clsx from 'clsx';
import { Search as SearchIcon } from 'lucide-react';

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
};

export function Search({ label, value, onChange, className }: Props) {
  return (
    <div className={clsx('relative', className)}>
      <SearchIcon
        size={16}
        aria-hidden
        className="pointer-events-none absolute top-2 left-[9px] text-text-subtlest"
      />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 w-full rounded-6 border border-line-strong bg-bg-surface pr-2 pl-8 text-body-md hover:bg-bg-hover focus:border-brand-600 focus:bg-bg-surface focus:shadow-[inset_0_0_0_1px_var(--color-brand-600)] focus:outline-none"
      />
    </div>
  );
}
