/** Round steps for an axis from zero, at most four of them: 0, 10, 20, 30. */
export function axisTicks(highest: number) {
  const top = Math.max(highest, 1);
  const size = 10 ** Math.floor(Math.log10(top / 4));
  const step = Math.max(
    1,
    [1, 2, 5, 10].map((n) => n * size).find((candidate) => top / candidate <= 4)!,
  );
  const ticks = [0];
  while (ticks[ticks.length - 1]! < top) ticks.push(ticks[ticks.length - 1]! + step);
  return ticks;
}

/** Which days get a name under the axis: about six, always the first and the last. */
export function namedDays(length: number) {
  const last = length - 1;
  const step = Math.max(1, Math.ceil(last / 5));
  return Array.from({ length }, (_, index) => index).filter(
    (index) => index === last || (index % step === 0 && last - index >= Math.min(step, 2)),
  );
}
