import { describe, expect, it } from 'vitest';
import { nodeSize, overlaps, type Box } from './arrange';
import { alongPath, chipHeight, iconWidth, placeChips, type Chip } from './labels';

const boxOf = ({ x, y, width }: Chip): Box => ({
  x: x - width / 2,
  y: y - chipHeight / 2,
  width,
  height: chipHeight,
});

describe('alongPath', () => {
  it('follows lines and curves from one end to the other', () => {
    const points = alongPath('M 0 0 L 100 0 C 150 0 150 80 200 80');
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points).toContainEqual({ x: 100, y: 0 });
    expect(points.at(-1)).toEqual({ x: 200, y: 80 });
  });
});

describe('placeChips', () => {
  it('puts a name in the middle when nothing is there', () => {
    const path = 'M 0 0 L 300 0';
    const move = { id: 'a', path, label: { x: 150, y: 0 }, width: 60, least: 48 };
    expect(placeChips([move], [], [path]).get('a')).toEqual({ x: 150, y: 0, width: 60 });
  });

  it('slides one of two names whose arrows cross', () => {
    const [flat, steep] = ['M 0 0 L 400 0', 'M 200 -200 L 200 200'];
    const label = { x: 200, y: 0 };
    const chips = placeChips(
      [
        { id: 'flat', path: flat, label, width: 80, least: 48 },
        { id: 'steep', path: steep, label, width: 80, least: 48 },
      ],
      [],
      [flat, steep],
    );
    expect(overlaps(boxOf(chips.get('flat')!), boxOf(chips.get('steep')!), 0)).toBe(false);
  });

  it('keeps a name off a status that is in the middle', () => {
    const path = 'M 0 0 L 800 0';
    const box = { x: 400 - nodeSize.width / 2, y: -nodeSize.height / 2, ...nodeSize };
    const move = { id: 'a', path, label: { x: 400, y: 0 }, width: 80, least: 48 };
    expect(overlaps(boxOf(placeChips([move], [box], [path]).get('a')!), box, 0)).toBe(false);
  });

  it('cuts a long name when only a short one fits between two statuses', () => {
    const path = 'M 0 0 L 128 0';
    const boxes = [
      { x: -168, y: -24, ...nodeSize },
      { x: 128, y: -24, ...nodeSize },
    ];
    const move = { id: 'a', path, label: { x: 64, y: 0 }, width: 200, least: 48 };
    const chip = placeChips([move], boxes, [path]).get('a')!;
    expect(chip.width).toBeLessThan(200);
    for (const box of boxes) expect(overlaps(boxOf(chip), box, 0)).toBe(false);
  });

  /** Two statuses in a row with this much room between them, and the name of the move that joins them. */
  const between = (gap: number, width: number, backwards = false) => {
    const path = backwards ? `M ${gap} 0 L 0 0` : `M 0 0 L ${gap} 0`;
    const boxes = [
      { x: -168, y: -24, ...nodeSize },
      { x: gap, y: -24, ...nodeSize },
    ];
    const move = { id: 'a', path, label: { x: gap / 2, y: 0 }, width, least: 48 };
    const chip = placeChips([move], boxes, [path]).get('a')!;
    return { box: boxOf(chip), boxes, head: { from: backwards ? 0 : gap - 11, width: 11 } };
  };

  it.each([
    [112, 110, false],
    [92, 110, false],
    [84, 200, true],
    [68, 200, false],
  ])('makes a name fit %i px and leaves the arrowhead in sight', (gap, width, backwards) => {
    const { box, boxes, head } = between(gap, width, backwards);
    expect(box.width).toBeGreaterThanOrEqual(48);
    for (const other of boxes) expect(overlaps(box, other, 0)).toBe(false);
    expect(box.x >= head.from + head.width || box.x + box.width <= head.from).toBe(true);
  });

  it('shows an icon where no name fits, and goes above the statuses where nothing does', () => {
    const icon = between(56, 110);
    expect(icon.box.width).toBe(iconWidth);
    for (const other of icon.boxes) expect(overlaps(icon.box, other, 0)).toBe(false);

    const above = between(16, 110);
    expect(above.box.width).toBe(110);
    for (const other of above.boxes) expect(overlaps(above.box, other, 0)).toBe(false);
  });
});
