import { describe, expect, it } from 'vitest';
import { pointOptions, pointValue, pointsHint } from './story-points';

const labels = (current?: number | null) => pointOptions(current).map(({ label }) => label);

describe('story points', () => {
  it('offers the six values and none', () => {
    expect(labels()).toEqual(['None', '1', '2', '3', '5', '8', '13']);
    expect(labels(null)).toEqual(labels());
    expect(labels(5)).toEqual(labels());
  });

  it('also offers an older value while the issue has it', () => {
    expect(labels(4)).toEqual(['None', '4', '1', '2', '3', '5', '8', '13']);
    expect(labels(0)).toContain('0');
  });

  it('reads a choice, and sends nothing but the six values', () => {
    expect(pointValue('13')).toBe(13);
    expect(pointValue('none')).toBeNull();
    expect(pointValue('4')).toBeNull();
  });

  it('says that 13 is too big, but not for an epic', () => {
    expect(pointsHint(13, 'story')).toBe('13 is too big for one issue. Break it down.');
    expect(pointsHint(13, 'epic')).toBeUndefined();
    expect(pointsHint(8, 'story')).toBeUndefined();
    expect(pointsHint(null, 'story')).toBeUndefined();
  });
});
