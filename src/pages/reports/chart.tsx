import clsx from 'clsx';
import { ChartColumn, Table2 } from 'lucide-react';
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { IconButton } from '../../components/button';

export type TableData = { head: string[]; rows: (string | number)[][] };

/** One question and its answer, as a chart or as a table with the same numbers. */
export function ChartCard({
  title,
  subtitle,
  empty,
  table,
  children,
  className,
}: {
  title: string;
  subtitle?: ReactNode;
  /** What will fill the chart, when there is nothing in it yet. */
  empty?: string | false | undefined;
  table?: TableData;
  children: ReactNode;
  className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={clsx('flex min-w-0 flex-col rounded-8 border border-line p-5', className)}
    >
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 id={id} className="text-title-sm">
            {title}
          </h2>
          {!empty && subtitle && <p className="text-body-sm text-text-subtle">{subtitle}</p>}
        </div>
        {!empty && table && (
          <IconButton
            icon={asTable ? ChartColumn : Table2}
            label={asTable ? `Show ${title} as a chart` : `Show ${title} as a table`}
            onClick={() => setAsTable(!asTable)}
            className="-mt-1.5 -mr-1.5"
          />
        )}
      </div>
      {empty ? (
        <p className="flex min-h-30 flex-1 items-center justify-center px-4 text-center text-text-subtle">
          {empty}
        </p>
      ) : asTable && table ? (
        <DataTable label={title} {...table} />
      ) : (
        children
      )}
    </section>
  );
}

function DataTable({ label, head, rows }: TableData & { label: string }) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={`${label}, table`}
      className="mt-4 max-h-90 overflow-auto rounded-8 border border-line"
    >
      <table aria-label={label} className="w-full border-collapse tabular-nums">
        <thead className="bg-bg-sunken text-body-sm-strong text-text-subtle">
          <tr className="h-9 border-b border-line">
            {head.map((name, index) => (
              <th
                key={name}
                scope="col"
                className={clsx('px-3 text-body-sm-strong', index ? 'text-right' : 'text-left')}
              >
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...cells]) => (
            <tr key={name} className="h-9 border-b border-line last:border-b-0">
              <th scope="row" className="px-3 text-left font-normal">
                {name}
              </th>
              {cells.map((cell, index) => (
                <td key={index} className="px-3 text-right whitespace-nowrap">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type Fact = { label: string; value: string; key?: 'main' | 'over' | 'planned' | 'plan' };
const keyStyles = {
  main: 'bg-chart-main',
  over: 'bg-chart-over',
  planned: 'bg-line-medium',
  plan: 'border-t-[1.5px] border-dashed border-text-subtlest',
};

/**
 * The parts of a chart that say more on hover or focus. Tab reaches the chart once, and the arrow
 * keys go through its parts. Escape hides the tooltip.
 */
export function useMarks(length: number, start = 0) {
  const [active, setActive] = useState<number | null>(null);
  const [current, setCurrent] = useState(start);
  const stop = Math.min(current, length - 1);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') return setActive(null);
    const to = {
      ArrowRight: stop + 1,
      ArrowDown: stop + 1,
      ArrowLeft: stop - 1,
      ArrowUp: stop - 1,
      Home: 0,
      End: length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const marks = event.currentTarget.closest('[data-chart]')!.querySelectorAll('[data-mark]');
    (marks[Math.min(Math.max(to, 0), length - 1)] as HTMLElement | undefined)?.focus();
  };
  return {
    active: active !== null && active < length ? active : null,
    mark: (index: number, title: string, facts: Fact[]) => ({
      'data-mark': true,
      role: 'img',
      'aria-label': [title, ...facts.map(({ label, value }) => `${label} ${value}`)].join(', '),
      tabIndex: index === stop ? 0 : -1,
      onPointerEnter: () => setActive(index),
      onPointerLeave: () => setActive(null),
      onFocus: () => {
        setCurrent(index);
        setActive(index);
      },
      onBlur: () => setActive(null),
      onKeyDown,
    }),
  };
}

/** Values first, then what they are. Its text is in the mark's name too, so screen readers skip it. */
export function Tip({
  title,
  facts,
  className,
  style,
}: {
  title: string;
  facts: Fact[];
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      aria-hidden
      data-tip
      style={style}
      className={clsx(
        'pointer-events-none absolute z-10 flex w-max max-w-70 flex-col gap-1 rounded-6 bg-bg-raised px-3 py-2 text-body-sm shadow-overlay',
        className,
      )}
    >
      <span className="text-text-subtle">{title}</span>
      {facts.map(({ label, value, key }) => (
        <span key={label} className="flex items-center gap-2">
          {key && (
            <span
              className={clsx(
                'w-3 shrink-0',
                key !== 'plan' && 'h-0.5 rounded-full',
                keyStyles[key],
              )}
            />
          )}
          <span className="text-body-sm-strong tabular-nums">{value}</span>
          <span className="text-text-subtle">{label}</span>
        </span>
      ))}
    </div>
  );
}

export function Legend({
  items,
}: {
  items: { label: string; look: 'main' | 'over' | 'planned' | 'tick' }[];
}) {
  return (
    <ul className="flex gap-4 pt-4 text-body-sm text-text-subtle">
      {items.map(({ label, look }) => (
        <li key={label} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={
              look === 'tick'
                ? 'h-3 w-0.5 bg-text-default'
                : clsx('rounded-2 size-2.5', keyStyles[look])
            }
          />
          {label}
        </li>
      ))}
    </ul>
  );
}

/** Lines across for the axis, with their numbers on the left. */
export function Grid({ ticks }: { ticks: number[] }) {
  const top = ticks[ticks.length - 1]!;
  return ticks.map((tick) => (
    <div
      key={tick}
      aria-hidden
      style={{ bottom: `${(100 * tick) / top}%` }}
      className={clsx(
        'absolute inset-x-0 border-t',
        tick === 0 ? 'border-line-medium' : 'border-line',
      )}
    >
      <span className="absolute right-full -translate-y-1/2 pr-2 text-body-sm text-text-subtle tabular-nums">
        {tick}
      </span>
    </div>
  ));
}
