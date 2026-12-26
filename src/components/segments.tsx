import clsx from 'clsx';
import { NavLink } from 'react-router';

/** Pages that share a tab, such as Timesheets and Approvals. */
export function Segments({
  label,
  options,
}: {
  label: string;
  /** within: also current on the pages below its address. */
  options: { to: string; label: string; count?: number; within?: boolean }[];
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <NavLink
          key={option.to}
          to={option.to}
          end={!option.within}
          className={({ isActive }) =>
            clsx(
              'flex h-7 items-center gap-1.5 rounded-4 border px-[11px] text-body-sm-strong',
              isActive
                ? 'border-transparent bg-brand-100 text-brand-700'
                : 'border-line text-text-subtle hover:bg-bg-hover',
            )
          }
        >
          {option.label}
          {option.count ? (
            <span className="tabular-nums">
              {option.count}
              <span className="sr-only"> waiting</span>
            </span>
          ) : null}
        </NavLink>
      ))}
    </nav>
  );
}
