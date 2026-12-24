import clsx from 'clsx';

/** Time against its estimate. The numbers beside it say the same, so it is hidden from screen readers. */
export function TimeBar({
  logged,
  adding = 0,
  estimate,
  className,
}: {
  logged: number;
  /** Shown darker at the end, for an entry that isn't saved yet. */
  adding?: number;
  estimate: number | null;
  className?: string;
}) {
  if (!estimate) return null;
  const total = logged + adding;
  const whole = Math.max(total, estimate);
  const part = (minutes: number) => ({ width: `${(100 * minutes) / whole}%` });
  const before = Math.min(logged, estimate);
  const now = Math.min(total, estimate);
  return (
    <div
      aria-hidden
      className={clsx('flex h-1.5 w-full overflow-hidden rounded-full bg-line', className)}
    >
      <div className="bg-brand-600" style={part(before)} />
      <div className="bg-brand-700" style={part(now - before)} />
      <div className="bg-chart-over" style={part(total - now)} />
    </div>
  );
}
