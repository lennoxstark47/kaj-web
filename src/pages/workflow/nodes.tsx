import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import clsx from 'clsx';
import { TriangleAlert } from 'lucide-react';
import type { StatusCategory } from '../../api/queries';
import { nodeSize, pillSize, startSize } from './arrange';
import { sayIssues } from './shared';

/** While an arrow is being drawn: whether it may end here. */
export type Target = 'can' | 'cannot' | null;

export type StatusNode = Node<
  {
    name: string;
    category: StatusCategory;
    issues: number;
    /** What is wrong with it, in words. */
    notes: string[];
    target: Target;
  },
  'status'
>;
export type StartNode = Node<{ quiet: boolean }, 'start'>;
export type AnyNode = Node<{ name: string; quiet: boolean }, 'any'>;
export type CanvasNode = StatusNode | StartNode | AnyNode;

export const startId = 'start';
/** The circle inside the box that Start takes up. Its arrows leave from here. */
export const dot = { x: 12, y: 12, width: 16, height: 16 };

const knob = 10;
const sides = [
  { id: 'top', position: Position.Top, x: nodeSize.width / 2, y: 0 },
  { id: 'right', position: Position.Right, x: nodeSize.width, y: nodeSize.height / 2 },
  { id: 'bottom', position: Position.Bottom, x: nodeSize.width / 2, y: nodeSize.height },
  { id: 'left', position: Position.Left, x: 0, y: nodeSize.height / 2 },
];
/** Sizes are fixed, so everything can be drawn in its place at once, without measuring first. */
export const statusBounds = {
  ...nodeSize,
  measured: nodeSize,
  handles: sides.map(({ x, y, ...side }) => ({
    ...side,
    type: 'source' as const,
    x: x - knob / 2,
    y: y - knob / 2,
    width: knob,
    height: knob,
  })),
};
const middleOf = (size: typeof nodeSize) => ({
  ...size,
  measured: size,
  handles: [
    {
      id: 'middle',
      type: 'source' as const,
      position: Position.Right,
      x: size.width / 2,
      y: size.height / 2,
    },
  ],
});
export const startBounds = middleOf(startSize);
export const pillBounds = middleOf(pillSize);

const bars: Record<StatusCategory, string> = {
  todo: 'bg-line-strong',
  active: 'bg-blue-600',
  done: 'bg-green-600',
};

function StatusBox({ data, selected, isConnectable }: NodeProps<StatusNode>) {
  const { name, category, issues, notes, target } = data;
  return (
    <>
      <div
        className={clsx(
          'flex h-full items-center gap-2 overflow-hidden rounded-8 pr-3 transition-[background-color,opacity]',
          selected
            ? 'bg-brand-50 shadow-[0_0_0_2px_var(--color-brand-600)]'
            : target === 'can'
              ? 'bg-bg-raised shadow-[0_0_0_1.5px_var(--color-brand-600)] group-hover/status:bg-brand-100 group-hover/status:shadow-[0_0_0_2px_var(--color-brand-600)]'
              : 'bg-bg-raised shadow-raised group-hover/status:bg-brand-50',
          target === 'cannot' && 'opacity-40',
        )}
      >
        <span aria-hidden className={clsx('h-full w-1 shrink-0', bars[category])} />
        <span className="flex min-w-0 flex-1 flex-col pl-1">
          <span className="truncate text-body-md-strong" title={name}>
            {name.trim() || 'No name'}
          </span>{' '}
          <span className="text-body-sm text-text-subtlest tabular-nums">{sayIssues(issues)}</span>
        </span>
        {/* The name that a screen reader gives the whole status has the warnings in it. */}
        {notes.length > 0 && (
          <span title={notes.join(' ')} className="shrink-0 text-orange-600">
            <TriangleAlert size={16} aria-hidden />
          </span>
        )}
      </div>
      {isConnectable &&
        sides.map(({ id, position }) => (
          <Handle
            key={id}
            id={id}
            type="source"
            position={position}
            title="Drag to another status to add a move"
            className={clsx(
              // The dot is small, so a wider area around it takes the pointer.
              'size-2.5! rounded-full border-[1.5px] border-brand-600 bg-bg-surface! transition-opacity before:absolute before:-inset-1.5 before:rounded-full hover:bg-brand-600!',
              target === null
                ? 'group-hover/status:opacity-100 group-focus-visible/status:opacity-100'
                : 'pointer-events-none!',
              selected && target === null ? 'opacity-100' : 'opacity-0',
            )}
          />
        ))}
    </>
  );
}

/** Arrows are drawn only between nodes that have one of these, so it is there but never shows. */
const anchor = (
  <Handle
    id="middle"
    type="source"
    position={Position.Right}
    isConnectable={false}
    className="invisible"
  />
);

function StartDot({ data }: NodeProps<StartNode>) {
  return (
    <div className="relative h-full" title="New issues start in a To do status">
      {anchor}
      <span
        aria-hidden
        className={clsx(
          'absolute top-3 left-3 size-4 rounded-full',
          data.quiet ? 'bg-line-medium' : 'bg-text-default',
        )}
      />
      <span
        className={clsx(
          'absolute top-7.5 left-1/2 -translate-x-1/2 text-body-sm-strong',
          data.quiet ? 'text-text-subtlest' : 'text-text-subtle',
        )}
      >
        Start
      </span>
    </div>
  );
}

function AnyPill({ data, selected }: NodeProps<AnyNode>) {
  return (
    <div
      title={`Any status can move to ${data.name}`}
      className={clsx(
        'flex h-full cursor-pointer items-center justify-center rounded-full text-body-sm-strong',
        selected
          ? 'bg-brand-100 text-brand-700 shadow-[0_0_0_2px_var(--color-brand-600)]'
          : data.quiet
            ? 'bg-bg-surface text-text-subtlest shadow-[0_0_0_1px_var(--color-line)]'
            : 'bg-bg-raised text-text-subtle shadow-raised hover:bg-brand-50',
      )}
    >
      {anchor}
      Any status
    </div>
  );
}

export const nodeTypes = { status: StatusBox, start: StartDot, any: AnyPill };
