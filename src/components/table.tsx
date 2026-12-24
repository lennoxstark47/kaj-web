import clsx from 'clsx';
import type { ReactNode } from 'react';

/** The bordered table used on list screens. It scrolls sideways when there is no room. */
export function Table({
  label,
  head,
  children,
  minWidth = 'min-w-190',
}: {
  label: string;
  head: ReactNode;
  children: ReactNode;
  minWidth?: string;
}) {
  return (
    <div className="overflow-x-auto rounded-8 border border-line">
      <table
        aria-label={label}
        className={clsx('w-full table-fixed border-collapse text-left', minWidth)}
      >
        <thead className="bg-bg-sunken text-body-sm-strong text-text-subtle">
          <tr className="h-9 border-b border-line">{head}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export const Th = ({ children, className }: { children?: ReactNode; className?: string }) => (
  <th scope="col" className={clsx('px-4 text-body-sm-strong', className)}>
    {children}
  </th>
);

export const rowStyle = 'border-b border-line last:border-b-0';
