import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { Place } from '../../api/queries';
import { useToast } from '../../components/toast';
import { describeSpot, othersIn, placeAt, sameSpot, spotOf, type Lane, type Spot } from './places';
import { useSlide } from './use-slide';

type Item = { key: string };
export type Moving<T extends Item> = {
  card: T;
  from: Spot;
  to: Spot | null;
  by: 'pointer' | 'keys';
};

const arrows = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

type Options<T extends Item> = {
  lanes: Lane<T>[];
  moving: Moving<T> | null;
  setMoving: (moving: Moving<T> | null) => void;
  canMove: boolean;
  /** Where an arrow key goes. */
  step: (lanes: Lane[], key: string, from: Spot, arrow: string) => Spot;
  save: (
    move: { key: string; to: string; place: Place },
    result: { onError: (error: Error) => void },
  ) => void;
  /** When the lanes last came from the server, to slide what others moved. */
  arrival: number;
};

/**
 * Moving issues by mouse, touch and keyboard, on the board and in the backlog. A lane is marked with
 * data-column, an issue with data-card, and its link with data-issue.
 */
export function useMover<T extends Item>({
  lanes,
  moving,
  setMoving,
  canMove,
  step,
  save,
  arrival,
}: Options<T>) {
  const toast = useToast();
  const [said, setSaid] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const refocus = useRef<string | null>(null);
  const ownMove = useSlide(root, arrival);

  const drop = ({ card, from, to }: Moving<T>) => {
    setMoving(null);
    const lane = to && lanes.find((item) => item.id === to.columnId);
    if (!lane || sameSpot(from, to)) {
      setSaid(`${card.key} is back in ${describeSpot(lanes, card.key, from)}.`);
      return;
    }
    setSaid(`Moved ${card.key} to ${describeSpot(lanes, card.key, to)}.`);
    ownMove();
    save(
      { key: card.key, to: lane.id, place: placeAt(othersIn(lane, card.key), to.index) },
      {
        onError: (error) => {
          setSaid(`${card.key} didn't move. ${error.message}`);
          toast({ problem: true, title: `${card.key} didn't move`, detail: error.message });
        },
      },
    );
  };

  // By mouse and touch. The line follows the pointer, not the edge of the card.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );
  const pointing = moving?.by === 'pointer';
  const follow = () => {
    if (moving?.by !== 'pointer') return;
    const to = spotUnder(root.current!, pointer.current);
    if (to ? !moving.to || !sameSpot(to, moving.to) : moving.to) setMoving({ ...moving, to });
  };
  const latest = useRef(follow);
  useLayoutEffect(() => {
    latest.current = follow;
  });
  useEffect(() => {
    const track = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
      latest.current();
    };
    window.addEventListener('pointermove', track);
    return () => window.removeEventListener('pointermove', track);
  }, []);
  const start = (key: string) => {
    const from = spotOf(lanes, key);
    const card = lanes.flatMap((lane) => lane.issues).find((item) => item.key === key);
    if (from && card) setMoving({ card, from, to: from, by: 'pointer' });
  };

  // By keyboard: Space picks up, arrows choose, Space drops and Escape cancels.
  const pressed = (event: KeyboardEvent, card: T) => {
    if (!canMove) return;
    if (moving?.by !== 'keys') {
      if (event.key !== ' ' || moving) return;
      event.preventDefault();
      const from = spotOf(lanes, card.key)!;
      setMoving({ card, from, to: from, by: 'keys' });
      setSaid(
        `Picked up ${card.key}. ${describeSpot(lanes, card.key, from)}. Use the arrow keys to move it, Space to drop it, or Escape to cancel.`,
      );
      return;
    }
    if (event.key === 'Tab') return; // Leaving the card cancels, below.
    event.preventDefault();
    if (event.key === ' ' || event.key === 'Enter') {
      refocus.current = card.key;
      drop(moving);
    } else if (event.key === 'Escape') {
      refocus.current = card.key; // Cancelling draws the lanes again, so focus has to follow too.
      drop({ ...moving, to: null });
    } else if (arrows.includes(event.key)) {
      const to = step(lanes, card.key, moving.to!, event.key);
      setMoving({ ...moving, to });
      setSaid(`${describeSpot(lanes, card.key, to)}.`);
    }
  };
  const blurred = () => {
    if (moving?.by === 'keys') drop({ ...moving, to: null });
  };
  const handlers = useRef({ pressed, blurred });
  useLayoutEffect(() => {
    handlers.current = { pressed, blurred };
  });
  // These never change, so moving one card doesn't draw every other card again.
  const onKeyDown = useCallback(
    (event: KeyboardEvent, card: T) => handlers.current.pressed(event, card),
    [],
  );
  const onBlur = useCallback(() => handlers.current.blurred(), []);

  // A card that changed lane is a new element, so focus follows it there.
  useEffect(() => {
    if (!refocus.current || moving) return;
    const link = root.current?.querySelector<HTMLElement>(`[data-issue="${refocus.current}"]`);
    refocus.current = null;
    link?.focus();
    link?.scrollIntoView({ block: 'nearest' });
  }, [lanes, moving]);
  useEffect(() => {
    if (moving?.by === 'keys') {
      root.current?.querySelector('[data-line]')?.scrollIntoView({ block: 'nearest' });
    }
  }, [moving]);
  // Picking a card up can draw the lanes around it again, which leaves its link a new element and
  // the focus nowhere. Removing an element fires no blur, so the move is still on: follow it.
  useEffect(() => {
    if (moving?.by !== 'keys') return;
    const link = root.current?.querySelector<HTMLElement>(`[data-issue="${moving.card.key}"]`);
    if (link && document.activeElement !== link) link.focus();
  }, [moving, lanes]);

  return {
    root,
    said,
    pointing,
    onKeyDown,
    onBlur,
    /** Where the line goes in a lane. Null while the issue is elsewhere or over its own place. */
    lineIn: (laneId: string) =>
      moving?.to?.columnId === laneId && !sameSpot(moving.to, moving.from) ? moving.to.index : null,
    stateOf: (key: string) =>
      key !== moving?.card.key
        ? ('resting' as const)
        : pointing
          ? ('dragged' as const)
          : ('lifted' as const),
    drag: {
      sensors,
      onDragStart: (event: { active: { id: string | number } }) => start(String(event.active.id)),
      onDragMove: follow,
      onDragEnd: () => moving && drop(moving),
      onDragCancel: () => moving && drop({ ...moving, to: null }),
    },
  };
}

/** Everything around the lanes: what screen readers hear, and what is under the pointer. */
export function MovingArea({
  mover: { drag, said },
  children,
  overlay,
}: {
  mover: Pick<ReturnType<typeof useMover>, 'drag' | 'said'>;
  children: ReactNode;
  /** The issue being dragged, or nothing. */
  overlay: ReactNode;
}) {
  return (
    <DndContext
      {...drag}
      accessibility={{
        // Each step is said below instead, in words about lanes and positions.
        announcements: {
          onDragStart: () => undefined,
          onDragOver: () => undefined,
          onDragEnd: () => undefined,
          onDragCancel: () => undefined,
        },
        screenReaderInstructions: { draggable: '' },
      }}
    >
      <p id="board-keys" className="sr-only">
        Press Space to pick up this issue, then the arrow keys to move it. Press Space to drop it,
        or Escape to cancel.
      </p>
      <p role="status" aria-live="assertive" data-board-status className="sr-only">
        {said}
      </p>
      {children}
      <DragOverlay dropAnimation={null}>{overlay}</DragOverlay>
    </DndContext>
  );
}

export const DropLine = () => (
  <li aria-hidden data-line className="h-[3px] shrink-0 rounded-full bg-brand-600" />
);

/** The lane under the pointer, and how many of its issues are above it. */
function spotUnder(root: HTMLElement, { x, y }: { x: number; y: number }): Spot | null {
  const lanes = [...root.querySelectorAll<HTMLElement>('[data-column]')];
  const under = (margin: number) =>
    lanes.find((lane) => {
      const box = lane.getBoundingClientRect();
      const above = y < box.top - margin;
      return x >= box.left && x <= box.right && !above && y <= box.bottom + margin;
    });
  // Just outside counts too, but never instead of the lane that is really there.
  const lane = under(0) ?? under(40);
  if (!lane) return null;
  const cards = [...lane.querySelectorAll('[data-card]')];
  const below = cards.findIndex((card) => {
    const { top, height } = card.getBoundingClientRect();
    return y < top + height / 2;
  });
  return { columnId: lane.dataset.column!, index: below < 0 ? cards.length : below };
}
