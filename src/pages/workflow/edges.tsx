import {
  EdgeLabelRenderer,
  useReactFlow,
  type ConnectionLineComponentProps,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import clsx from 'clsx';
import { ListChecks, Tag, TextCursorInput, UserRound, type LucideIcon } from 'lucide-react';
import { createContext, use, useState, type PointerEvent as Press } from 'react';
import type { Box, Point } from './arrange';
import { fieldName } from './dialogs';
import type { DraftMove } from './draft';
import { chipHeight, iconWidth, type Chip } from './labels';
import type { CanvasNode } from './nodes';
import type { Route } from './routes-between';

/** How loud an arrow is. Strong and quiet are for when a status is selected. */
export type Tone = 'normal' | 'strong' | 'quiet' | 'marked';
export type MoveEdge = Edge<
  {
    path: string;
    end: Point;
    move: DraftMove;
    chip: Chip | undefined;
    tone: Tone;
    /** It has the focus, and it came there with the keyboard. */
    focused: boolean;
  },
  'move'
>;
export type StartEdge = Edge<{ path: string; tone: Tone }, 'start'>;
export type CanvasEdge = MoveEdge | StartEdge;

/** What the arrows need to know about the rest of the canvas while one is drawn. */
export type Drawing = {
  /** An arrow is in the air, so pointing at others means nothing. */
  busy: boolean;
  /** Every status, by id. */
  boxes: Map<string, Box>;
  /** How an arrow between two statuses would run. */
  wayOf: (from: string | null, to: string) => Route | null;
  /** Null when an arrow may go there, otherwise why not. */
  whyNot: (from: string | null, to: string) => string | null;
  /** An end of a move was picked up. The end that stays is given. */
  onPick: (id: string, stays: { from: string | null } | { to: string }) => void;
  /** It was dropped on a status, or on nothing. */
  onDrop: (id: string, end: 'from' | 'to', status: string | null) => void;
};
export const DrawingContext = createContext<Drawing | null>(null);

export const statusAt = (boxes: Map<string, Box>, { x, y }: Point): string | null =>
  [...boxes].findLast(
    ([, box]) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height,
  )?.[0] ?? null;

/**
 * The status an arrow would end at: the one under the pointer, or the one whose dot is close by.
 * The library also speaks of Start and of the "Any status" labels here, but those are no statuses.
 */
export const endAt = (
  boxes: Map<string, Box>,
  at: Point,
  near: { id: string } | null,
): string | null => statusAt(boxes, at) ?? (near && boxes.has(near.id) ? near.id : null);

const strokes: Record<Tone, string> = {
  normal: 'stroke-line-strong',
  strong: 'stroke-text-default',
  quiet: 'stroke-line-strong opacity-30',
  marked: 'stroke-brand-600',
};
const heads: Record<Tone, string> = {
  normal: 'fill-line-strong',
  strong: 'fill-text-default',
  quiet: 'fill-line-strong',
  marked: 'fill-brand-600',
};
const headOf = (tone: Tone) => `url(#move-${tone})`;

/** The arrowheads. One for each colour, because a head can't take the colour of its line everywhere. */
export function Arrowheads() {
  return (
    <svg aria-hidden className="absolute size-0">
      <defs>
        {(Object.keys(heads) as Tone[]).map((tone) => (
          <marker
            key={tone}
            id={`move-${tone}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="9"
            markerHeight="9"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M0.5 0.5 L9.5 5 L0.5 9.5 Z" className={heads[tone]} />
          </marker>
        ))}
      </defs>
    </svg>
  );
}

export function rulesOf(move: DraftMove): { icon: LucideIcon; text: string }[] {
  return [
    ...(move.who === 'anyone'
      ? []
      : [
          {
            icon: UserRound,
            text: move.who === 'managers' ? 'Project managers only' : 'Only the assignee',
          },
        ]),
    ...(move.requiredFields.length > 0
      ? [
          {
            icon: TextCursorInput,
            text: `Must be filled in: ${move.requiredFields.map(fieldName).join(', ')}`,
          },
        ]
      : []),
    ...(move.subtasksDone ? [{ icon: ListChecks, text: 'Every subtask must be finished' }] : []),
  ];
}

let ruler: CanvasRenderingContext2D | null | undefined;
/** How wide the chip of a move would be with its whole name. 0 when it has nothing to say. */
export function chipWidth(move: DraftMove): number {
  const name = move.name?.trim() ?? '';
  const icons = rulesOf(move).length;
  if (!name && icons === 0) return 0;
  ruler ??= document.createElement('canvas').getContext('2d');
  if (ruler) ruler.font = "500 12px 'Inter Variable', 'Anek Bangla Variable', sans-serif";
  const text = name ? Math.ceil(ruler?.measureText(name).width ?? name.length * 7) + 2 : 0;
  const between = name ? icons : icons - 1;
  return Math.min(200, 12 + text + icons * 14 + between * 4);
}
/** The narrowest a chip may be while it still shows some of the name. */
export const leastWidth = (move: DraftMove) => (rulesOf(move).length > 0 ? 66 : 48);

function MoveArrow({ id, data, selected }: EdgeProps<MoveEdge>) {
  const [near, setNear] = useState(false);
  const drawing = use(DrawingContext);
  const { path, end, move, chip, focused } = data!;
  const tone = selected || focused || (near && !drawing?.busy) ? 'marked' : data!.tone;
  const { held, pick } = usePickUp(id, move);
  const start = startOf(path);
  const name = move.name?.trim();
  const rules = rulesOf(move);
  const cut = chip !== undefined && chip.width < chipWidth(move);
  const iconOnly = cut && chip.width <= iconWidth;
  // Where the name has to be cut, one icon stands for all its rules, so more of the name shows.
  const icons =
    cut && rules.length > 1
      ? [{ icon: ListChecks, text: 'rules' }]
      : iconOnly && rules.length === 0
        ? [{ icon: Tag, text: 'name' }]
        : rules;
  if (held) return <Loose {...held} move={move} />;
  return (
    // The name is drawn elsewhere on the page, but pointing at it still counts as being here.
    <g onMouseEnter={() => setNear(true)} onMouseLeave={() => setNear(false)}>
      {/* A ring with a gap, as everywhere else. A shadow can't be drawn round a line. */}
      {focused && (
        <>
          <path
            d={path}
            className="fill-none stroke-brand-600 stroke-[10] [stroke-linecap:round]"
          />
          <path
            d={path}
            className="fill-none stroke-bg-surface stroke-[6] [stroke-linecap:round]"
          />
        </>
      )}
      <path
        d={path}
        markerEnd={headOf(tone)}
        className={clsx(
          'fill-none transition-[stroke,opacity]',
          tone === 'marked' ? 'stroke-2' : 'stroke-[1.5]',
          strokes[tone],
        )}
      />
      <path d={path} className="fill-none stroke-transparent stroke-[20]" />
      {selected &&
        drawing &&
        [
          { at: start, which: 'from' as const },
          { at: end, which: 'to' as const },
        ].map(({ at, which }) => (
          <g
            key={which}
            data-end={which}
            className="nodrag nopan [pointer-events:all] cursor-move touch-none"
            onPointerDown={(event) => pick(event, which)}
          >
            <title>Drag to another status</title>
            <circle cx={at.x} cy={at.y} r={12} className="fill-transparent" />
            <circle
              cx={at.x}
              cy={at.y}
              r={5}
              className="fill-bg-surface stroke-brand-600 stroke-2"
            />
          </g>
        ))}
      {chip && (
        <EdgeLabelRenderer>
          <div
            title={[name, ...rules.map(({ text }) => text)].filter(Boolean).join('\n')}
            style={{
              transform: `translate(-50%, -50%) translate(${chip.x}px, ${chip.y}px)`,
              width: chip.width,
              height: chipHeight,
            }}
            className={clsx(
              'nodrag nopan pointer-events-auto absolute flex cursor-pointer items-center justify-center gap-1 rounded-6 px-1.5 text-body-sm-strong transition-opacity',
              tone === 'marked'
                ? 'z-1001 bg-brand-100 text-brand-700 shadow-[0_0_0_1px_var(--color-brand-600)]'
                : 'bg-bg-surface',
              // Not see-through when quiet, or the arrow behind it would strike the name out.
              tone === 'quiet' && 'text-text-subtlest shadow-[0_0_0_1px_var(--color-line)]',
              (tone === 'normal' || tone === 'strong') &&
                'text-text-subtle shadow-[0_0_0_1px_var(--color-line-medium)]',
              focused && 'shadow-focus!',
            )}
          >
            {name && !iconOnly && <span className="truncate">{name}</span>}
            {icons.map(({ icon: Icon, text }) => (
              <Icon key={text} size={14} aria-hidden className="shrink-0" />
            ))}
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  );
}

function StartArrow({ data }: EdgeProps<StartEdge>) {
  const tone = data!.tone;
  return (
    <path
      d={data!.path}
      markerEnd={headOf(tone)}
      className={clsx('fill-none stroke-[1.5] transition-opacity', strokes[tone])}
    />
  );
}

export const edgeTypes = { move: MoveArrow, start: StartArrow };

function startOf(path: string): Point {
  const [x, y] = path.slice(1).trim().split(' ').map(Number);
  return { x: x!, y: y! };
}

/** An end that is being dragged, and where the pointer is. */
type Held = { which: 'from' | 'to'; at: Point };

/**
 * Dragging an end of an arrow to another status. The library can do this too, but it puts the grips
 * in the middle of a side, and these arrows start and end where there is room.
 */
function usePickUp(id: string, move: DraftMove) {
  const [held, setHeld] = useState<Held | null>(null);
  const { screenToFlowPosition } = useReactFlow();
  const drawing = use(DrawingContext);
  const pick = (press: Press, which: Held['which']) => {
    if (press.button !== 0 || !drawing) return;
    press.stopPropagation();
    const stop = new AbortController();
    const at = (event: PointerEvent) =>
      screenToFlowPosition({ x: event.clientX, y: event.clientY });
    let moved = false;
    const listen = <K extends 'pointermove' | 'pointerup' | 'pointercancel' | 'keydown'>(
      what: K,
      then: (event: WindowEventMap[K]) => void,
    ) => window.addEventListener(what, then, { signal: stop.signal, capture: true });
    const end = (status: string | null) => {
      stop.abort();
      setHeld(null);
      if (moved) drawing.onDrop(id, which, status);
    };
    listen('pointermove', (event) => {
      if (!moved) {
        if (Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) < 4) return;
        moved = true;
        drawing.onPick(id, which === 'to' ? { from: move.fromStatusId } : { to: move.toStatusId });
      }
      setHeld({ which, at: at(event) });
    });
    listen('pointerup', (event) => end(statusAt(drawing.boxes, at(event))));
    listen('pointercancel', () => end(null));
    listen('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      end(null);
    });
  };
  return { held, pick };
}

/** The arrow while one of its ends is in the air. */
function Loose({ which, at, move }: Held & { move: DraftMove }) {
  const { boxes } = use(DrawingContext)!;
  const stays = boxes.get(which === 'to' ? (move.fromStatusId ?? '') : move.toStatusId);
  const over = statusAt(boxes, at);
  const from = which === 'to' ? move.fromStatusId : over;
  const to = which === 'to' ? over : move.toStatusId;
  return <Sketch from={from} to={to} stays={stays} at={at} backwards={which === 'from'} />;
}

/** A dashed line for a move that isn't made yet. Over a status it shows how the arrow would run. */
function Sketch({
  from,
  to,
  stays,
  at,
  backwards = false,
}: {
  from: string | null;
  to: string | null;
  stays: Box | undefined;
  at: Point;
  backwards?: boolean;
}) {
  const { wayOf, whyNot } = use(DrawingContext)!;
  const fits = to !== null && (from !== null || !backwards) && whyNot(from, to) === null;
  const way = fits ? wayOf(from, to) : null;
  let path: string;
  if (way) {
    path = way.path;
  } else {
    const edge = stays ? nearestEdge(stays, at) : at;
    const [a, b] = backwards ? [at, edge] : [edge, at];
    path = `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  }
  return (
    <path
      d={path}
      markerEnd={headOf('marked')}
      className="pointer-events-none fill-none stroke-brand-600 stroke-2 [stroke-dasharray:5_4]"
    />
  );
}

/** Where a line from the middle of a box to a point leaves the box. */
function nearestEdge(box: Box, to: Point): Point {
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const dx = to.x - middle.x;
  const dy = to.y - middle.y;
  const part = Math.min(
    1,
    dx === 0 ? 1 : box.width / 2 / Math.abs(dx),
    dy === 0 ? 1 : box.height / 2 / Math.abs(dy),
  );
  return { x: middle.x + dx * part, y: middle.y + dy * part };
}

export function NewArrow({ fromNode, toX, toY, toNode }: ConnectionLineComponentProps<CanvasNode>) {
  const { boxes } = use(DrawingContext)!;
  const at = { x: toX, y: toY };
  return (
    <Sketch
      from={fromNode.id}
      to={endAt(boxes, at, toNode)}
      stays={boxes.get(fromNode.id)}
      at={at}
    />
  );
}
