import '@xyflow/react/dist/base.css';
import {
  Background,
  ConnectionMode,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useReactFlowStoreApi,
  useViewport,
  type EdgeChangeset,
  type FinalConnectionState,
  type NodeChangeset,
} from '@xyflow/react';
import clsx from 'clsx';
import { Expand, Minus, Network, Plus, Scan, Shrink } from 'lucide-react';
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { IconButton } from '../../components/button';
import {
  anyPlace,
  grid,
  nodeSize,
  pillSize,
  startPlace,
  startSize,
  type Box,
  type Point,
} from './arrange';
import {
  canConnect,
  moveId,
  placeStatuses,
  sayMove,
  type Draft,
  type DraftMove,
  type StatusNote,
} from './draft';
import {
  Arrowheads,
  chipWidth,
  DrawingContext,
  edgeTypes,
  endAt,
  leastWidth,
  NewArrow,
  rulesOf,
  type CanvasEdge,
  type Drawing,
  type Tone,
} from './edges';
import { alongPath, placeChips } from './labels';
import {
  dot,
  nodeTypes,
  pillBounds,
  startBounds,
  startId,
  statusBounds,
  type CanvasNode,
} from './nodes';
import { shownPlaces } from './places';
import { routeBetween, type Route } from './routes-between';
import { sayIssues, type Selected } from './shared';
import type { Edit } from './use-draft';
import { viewFor } from './view';

type Props = {
  draft: Draft;
  notes: StatusNote[];
  selected: Selected;
  onSelect: Dispatch<SetStateAction<Selected>>;
  onEdit: Edit;
  onArrange: () => void;
  /** An arrow was drawn from one status to another. */
  onConnect: (from: string, to: string) => void;
  /** An arrow was dropped where nothing is. */
  onConnectNew: (from: string, at: Point) => void;
  /** An end of a move was dragged to another status. */
  onRepoint: (id: string, end: 'from' | 'to', status: string) => void;
  /** Enter on what is already selected goes on to its details. */
  onOpenDetails: () => void;
  fullScreen: boolean;
  onFullScreen: () => void;
  /** Shown over the top of the drawing. */
  children?: ReactNode;
};

export default function Canvas(props: Props) {
  return (
    <ReactFlowProvider>
      <Stage {...props} />
    </ReactFlowProvider>
  );
}

const pillId = (status: string) => `any-status-to-${status}`;
const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const time = () => (isStill() ? 0 : 200);
/** "readable" is the least at which the drawing opens. People can go further out by themselves. */
const zooms = { least: 0.15, readable: 0.6, most: 2 };

/**
 * The library says what is no longer selected apart from what is, and in either order. So letting go
 * of one thing only counts while it is still the one selected.
 */
const turned = (was: Selected, kind: 'status' | 'move', id: string, on: boolean): Selected =>
  on ? { kind, id } : was?.kind === kind && was.id === id ? null : was;

/** Read out by screen readers. The library's own sentences speak of nodes and edges. */
const words = {
  'node.a11yDescription.default':
    'Press Enter to select the status, and Enter again to go to its details. When it is selected, the arrow keys move it, Delete removes it and Escape clears the selection.',
  'node.a11yDescription.ariaLiveMessage': ({ x, y }: { x: number; y: number }) =>
    `Moved to ${x} across, ${y} down.`,
  'edge.a11yDescription.default':
    'Press Enter to select the move, and Enter again to go to its details. When it is selected, Delete removes it and Escape clears the selection.',
};

/** Arrows already worked out. Finding a way round every status takes time, and most don't change. */
const known = new Map<string, Route>();
function routeFor(from: Box, to: Box, others: Box[], opposite: boolean): Route {
  const key = JSON.stringify([from, to, others, opposite]);
  let route = known.get(key);
  if (!route) {
    if (known.size > 4000) known.clear();
    route = routeBetween(from, to, others, { opposite });
    known.set(key, route);
  }
  return route;
}

const pairOf = ({ fromStatusId, toStatusId }: Pick<DraftMove, 'fromStatusId' | 'toStatusId'>) =>
  [fromStatusId, toStatusId].sort().join();
const isIn = ({ x, y }: Point, box: Box) =>
  x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;

/**
 * The room between two neighbours in a row that a move connects. Its arrow and its name fill it, so
 * the arrows to other rows have to leave somewhere else instead of running through them.
 */
function lanesOf(moves: DraftMove[], boxes: Map<string, Box>): Map<string, Box> {
  const lanes = new Map<string, Box>();
  for (const move of moves) {
    if (move.fromStatusId === null) continue;
    const [a, b] = [boxes.get(move.fromStatusId)!, boxes.get(move.toStatusId)!].sort(
      (one, two) => one.x - two.x,
    ) as [Box, Box];
    const left = a.x + a.width;
    const width = b.x - left;
    if (width < 40 || width > 240 || Math.abs(a.y - b.y) > nodeSize.height / 2) continue;
    const y = Math.max(a.y, b.y);
    const lane = {
      x: left + 4,
      y: y + 4,
      width: width - 8,
      height: Math.min(a.y, b.y) + nodeSize.height - y - 8,
    };
    lanes.set(pairOf(move), lane);
  }
  return lanes;
}

type Layout = {
  boxes: Map<string, Box>;
  pills: Map<string, Box>;
  start: Point | null;
  starts: { id: string; to: string; route: Route }[];
  routes: Map<string, Route>;
  /** How the arrow of a move would run, for one that isn't made yet. */
  wayOf: ((from: string | null, to: string) => Route) | null;
};

/** Where everything goes. An open workflow has only its statuses. */
function layOut(
  { workflow, statuses, moves }: Pick<Draft, 'workflow' | 'statuses' | 'moves'>,
  places: Map<string, Point>,
): Layout {
  const boxes = new Map(statuses.map(({ id }) => [id, { ...places.get(id)!, ...nodeSize }]));
  const none = { boxes, pills: new Map(), start: null, starts: [], routes: new Map(), wayOf: null };
  if (workflow === 'open') return none;

  const todo = statuses.filter(({ category }) => category === 'todo').map(({ id }) => id);
  const start = todo.length > 0 ? startPlace(places, todo) : null;
  const startBox = start && { ...start, ...startSize };
  const pills = new Map<string, Box>();
  for (const { fromStatusId, toStatusId } of moves) {
    if (fromStatusId !== null) continue;
    const others = [...boxes].flatMap(([id, box]) => (id === toStatusId ? [] : [box]));
    const taken = [...others, ...pills.values(), ...(startBox ? [startBox] : [])];
    pills.set(toStatusId, { ...anyPlace(boxes.get(toStatusId)!, taken), ...pillSize });
  }

  const inTheWay = (from: string | null, to: string) => [
    ...[...boxes].flatMap(([id, box]) => (id === from || id === to ? [] : [box])),
    ...[...pills].flatMap(([id, box]) => (from === null && id === to ? [] : [box])),
    ...(startBox && from !== startId ? [startBox] : []),
  ];
  const ids = new Set(moves.map(moveId));
  const lanes = lanesOf(moves, boxes);
  const wayOf = (from: string | null, to: string): Route => {
    const ends = { fromStatusId: from, toStatusId: to };
    const opposite = from !== null && ids.has(moveId({ fromStatusId: to, toStatusId: from }));
    // The label of a new move from any status is only placed once the move is there.
    const leaves = from === null ? pills.get(to) : boxes.get(from);
    const arrives = boxes.get(to)!;
    if (!leaves) return routeFor(arrives, arrives, [], false);
    const others = inTheWay(from, to);
    const clear = [...lanes].flatMap(([pair, lane]) => (pair === pairOf(ends) ? [] : [lane]));
    const route = routeFor(leaves, arrives, [...others, ...clear], opposite);
    // Where there is no way round every lane, crossing one is better than a long detour.
    const crosses = alongPath(route.path).some((point) => clear.some((lane) => isIn(point, lane)));
    return crosses ? routeFor(leaves, arrives, others, opposite) : route;
  };
  const routes = new Map(
    moves.map((move) => [moveId(move), wayOf(move.fromStatusId, move.toStatusId)]),
  );
  const starts = start
    ? todo.map((to) => {
        const circle = { ...dot, x: start.x + dot.x, y: start.y + dot.y };
        const route = routeFor(circle, boxes.get(to)!, inTheWay(startId, to), false);
        return { id: `${startId}>${to}`, to, route };
      })
    : [];
  return { boxes, pills, start, starts, routes, wayOf };
}

function Stage({
  draft,
  notes,
  selected,
  onSelect,
  onEdit,
  onArrange,
  onConnect,
  onConnectNew,
  onRepoint,
  onOpenDetails,
  fullScreen,
  onFullScreen,
  children,
}: Props) {
  const flow = useReactFlow<CanvasNode, CanvasEdge>();
  const { optionsStore } = useReactFlowStoreApi();
  const frame = useRef<HTMLDivElement>(null);
  /** The arrow being drawn: what stays, and which move it was if it is an old one. */
  const [drawn, setDrawn] = useState<{ from?: string | null; to?: string; was?: string } | null>(
    null,
  );
  /** The status being dragged. The draft only changes when it is let go. */
  const [dragged, setDragged] = useState<{ id: string; at: Point } | null>(null);
  /** The arrow that has the focus, when the keyboard brought it there. */
  const [focused, setFocused] = useState<string | null>(null);
  const { workflow, statuses, moves } = draft;
  const open = workflow === 'open';

  const places = useMemo(() => shownPlaces(draft), [draft]);
  const layout = useMemo(
    () =>
      layOut(
        { workflow, statuses, moves },
        dragged ? new Map(places).set(dragged.id, dragged.at) : places,
      ),
    [workflow, statuses, moves, places, dragged],
  );
  const { boxes, pills, start, starts, routes, wayOf } = layout;
  const chips = useMemo(
    () =>
      placeChips(
        open
          ? []
          : moves.flatMap((move) => {
              const id = moveId(move);
              const { path, label } = routes.get(id)!;
              const width = chipWidth(move);
              const pill = move.fromStatusId === null ? pills.get(move.toStatusId) : undefined;
              const least = leastWidth(move);
              return width > 0 ? [{ id, path, label, width, least, pill }] : [];
            }),
        [...boxes.values(), ...pills.values()],
        [...routes.values(), ...starts.map(({ route }) => route)].map(({ path }) => path),
      ),
    [open, moves, routes, starts, boxes, pills],
  );

  const drawing = useMemo<Drawing>(() => {
    const without = (id?: string) => ({
      ...draft,
      moves: draft.moves.filter((move) => moveId(move) !== id),
    });
    return {
      busy: drawn !== null,
      boxes,
      wayOf: (from, to) => (from === null ? null : (wayOf?.(from, to) ?? null)),
      whyNot: (from, to) => canConnect(without(drawn?.was), from, to),
      onPick: (was, stays) => setDrawn({ ...stays, was }),
      onDrop: (id, end, status) => {
        setDrawn(null);
        if (status) onRepoint(id, end, status);
      },
    };
  }, [draft, boxes, wayOf, drawn, onRepoint]);

  const targetOf = (id: string) => {
    if (!drawn) return null;
    const { from, to } = drawn;
    if (id === from || id === to) return null;
    const refused = to === undefined ? drawing.whyNot(from ?? null, id) : drawing.whyNot(id, to);
    return refused === null ? ('can' as const) : ('cannot' as const);
  };
  const about = selected?.kind === 'status' ? selected.id : null;
  const toneOf = (from: string | null, to: string): Tone => {
    if (drawn) return 'quiet';
    if (!about) return 'normal';
    return from === about || to === about ? 'strong' : 'quiet';
  };
  const isSelected = (kind: 'status' | 'move', id: string) =>
    selected?.kind === kind && selected.id === id;

  const nodes: CanvasNode[] = [
    ...statuses.map((status): CanvasNode => {
      const { id, name, category, issues } = status;
      const about = notes.filter((note) => note.statusId === id).map(({ text }) => text);
      return {
        ...statusBounds,
        id,
        type: 'status',
        position: boxes.get(id)!,
        selected: isSelected('status', id),
        connectable: !open,
        ariaRole: 'button',
        ariaLabel: [`Status ${name}, ${sayIssues(issues)}`, ...about].join('. '),
        className: 'group/status rounded-8',
        domAttributes: {
          'aria-roledescription': undefined,
          'aria-pressed': isSelected('status', id),
        },
        data: { name, category, issues, notes: about, target: targetOf(id) },
      };
    }),
    ...(start
      ? [
          {
            ...startBounds,
            id: startId,
            type: 'start' as const,
            position: start,
            draggable: false,
            selectable: false,
            focusable: false,
            connectable: false,
            domAttributes: { 'aria-roledescription': undefined, 'aria-describedby': undefined },
            data: {
              quiet: drawn !== null || (about !== null && !starts.some(({ to }) => to === about)),
            },
          },
        ]
      : []),
    ...[...pills].map(([to, box]): CanvasNode => {
      const id = moveId({ fromStatusId: null, toStatusId: to });
      return {
        ...pillBounds,
        id: pillId(to),
        type: 'any',
        position: box,
        selected: isSelected('move', id),
        draggable: false,
        selectable: false,
        focusable: false,
        connectable: false,
        // The arrow says the same, and it can be reached with the keyboard.
        domAttributes: {
          'aria-hidden': true,
          'aria-roledescription': undefined,
          'aria-describedby': undefined,
        },
        data: {
          name: statuses.find((status) => status.id === to)?.name ?? '',
          quiet: toneOf(null, to) === 'quiet',
        },
      };
    }),
  ];

  const edges: CanvasEdge[] = [
    ...starts.map(({ id, to, route }): CanvasEdge => ({
      id,
      type: 'start',
      source: startId,
      target: to,
      selectable: false,
      focusable: false,
      ariaLabel: `New issues can start in ${statuses.find((s) => s.id === to)?.name ?? ''}`,
      domAttributes: { 'aria-roledescription': undefined },
      data: { path: route.path, tone: toneOf(startId, to) },
    })),
    ...(open ? [] : moves).map((move): CanvasEdge => {
      const id = moveId(move);
      const { path, end } = routes.get(id)!;
      const { fromStatusId: from, toStatusId: to } = move;
      const name = move.name?.trim();
      const said = [sayMove(move, statuses), ...(name ? [name] : [])].join(', ');
      return {
        id,
        type: 'move',
        source: from ?? pillId(to),
        target: to,
        selected: isSelected('move', id),
        // Above the statuses, so that its ends can be picked up.
        zIndex: isSelected('move', id) ? 1000 : 0,
        ariaRole: 'button',
        ariaLabel: [said, ...rulesOf(move).map(({ text }) => text)].join('. '),
        className: 'group/move',
        domAttributes: {
          'aria-roledescription': undefined,
          'aria-pressed': isSelected('move', id),
        },
        data: {
          path,
          end,
          move,
          chip: chips.get(id),
          tone: toneOf(from, to),
          focused: focused === id,
        },
      };
    }),
  ];

  // ---- The view ----

  const fit = (duration: number, least: number) => {
    const { clientWidth: width, clientHeight: height } = frame.current!;
    const all: Box[] = [...boxes.values(), ...pills.values()];
    if (start) all.push({ ...start, ...startSize });
    // The top of an arc is where its name goes, so this keeps the arcs in view too.
    for (const { label } of routes.values()) all.push({ ...label, width: 0, height: 0 });
    for (const { x, y, width } of chips.values())
      all.push({ x: x - width / 2, y: y - 11, width, height: 22 });
    if (all.length === 0 || width === 0) return;
    const first = start ? { ...start, ...startSize } : all[0]!;
    void flow.setViewport(viewFor(all, first, { width, height }, least), { duration });
  };
  // Fitting waits until what changed is drawn.
  const [wanted, setWanted] = useState<{ least: number } | null>(null);
  const fitSoon = (least = zooms.readable) => setWanted({ least });
  const fitNow = useEffectEvent((least: number) => fit(time(), least));
  useEffect(() => {
    if (wanted) fitNow(wanted.least);
  }, [wanted, fullScreen]);
  // Start and the arrows take more room than the statuses alone.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current !== open) fitNow(zooms.readable);
    wasOpen.current = open;
  }, [open]);

  /** Moves the view only as far as needed, for something chosen in the panel or hidden behind it. */
  const show = ({ kind, id }: NonNullable<Selected>) => {
    if (!frame.current) return;
    const chip = chips.get(id) ?? routes.get(id)?.label;
    const name = chip && { x: chip.x - 60, y: chip.y - 11, width: 120, height: 22 };
    // A move from any status is short, so its label and where it leads are shown with its name.
    const any = moves.find((move) => move.fromStatusId === null && moveId(move) === id)?.toStatusId;
    const around = any ? [name, pills.get(any), boxes.get(any)] : [name];
    const all = (kind === 'status' ? [boxes.get(id)] : around).filter((box) => box !== undefined);
    if (all.length === 0) return;
    const left = Math.min(...all.map((box) => box.x));
    const top = Math.min(...all.map((box) => box.y));
    const box = {
      x: left,
      y: top,
      width: Math.max(...all.map((box) => box.x + box.width)) - left,
      height: Math.max(...all.map((box) => box.y + box.height)) - top,
    };
    const { x, y, zoom } = flow.getViewport();
    const { clientWidth, clientHeight } = frame.current;
    const shift = (from: number, size: number, room: number, before: number, after: number) => {
      if (from < before) return before - from;
      if (from + size > room - after) return Math.max(before - from, room - after - from - size);
      return 0;
    };
    const dx = shift(box.x * zoom + x, box.width * zoom, clientWidth, 24, 24);
    const dy = shift(box.y * zoom + y, box.height * zoom, clientHeight, 48, 64);
    if (dx || dy) void flow.setViewport({ x: x + dx, y: y + dy, zoom }, { duration: time() });
  };
  const showSelected = useEffectEvent(() => selected && show(selected));
  useEffect(() => void showSelected(), [selected]);

  /** The library does this for a status, but not for an arrow. */
  const gotFocus = ({ target }: FocusEvent) => {
    const id = target.getAttribute('data-id');
    if (!id || !target.matches('.react-flow__edge:focus-visible')) return;
    setFocused(id);
    show({ kind: 'move', id });
  };

  // ---- What people do ----

  /**
   * Escape gives up what is in the air. The library only stops when the button is let go, so what it
   * still says until then is ignored.
   */
  const gaveUp = useRef(false);
  const inTheAir = dragged !== null || (drawn !== null && drawn.was === undefined);
  useEffect(() => {
    if (!inTheAir) return;
    const listen = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      gaveUp.current = true;
      optionsStore.getState().cancelConnection();
      setDrawn(null);
      setDragged(null);
    };
    window.addEventListener('keydown', listen, { capture: true });
    return () => window.removeEventListener('keydown', listen, { capture: true });
  }, [inTheAir, optionsStore]);

  // A run of arrow keys is one step to undo, until there is a pause.
  const runs = useRef(0);
  const lastKey = useRef(0);
  const nodesChanged = (changes: NodeChangeset<CanvasNode>) => {
    for (const { id, selected: on } of changes.getByType('select')) {
      onSelect((was) => turned(was, 'status', id, on));
    }
    for (const { id, position, dragging } of changes.getByType('position')) {
      if (!position) continue;
      if (dragging) {
        if (!gaveUp.current) setDragged({ id, at: position });
        continue;
      }
      // A drag has ended, or an arrow key was pressed.
      const ignored = gaveUp.current;
      gaveUp.current = false;
      setDragged(null);
      const was = places.get(id);
      if (ignored || (was?.x === position.x && was.y === position.y)) continue;
      const now = Date.now();
      if (dragged || now - lastKey.current > 1000) runs.current += 1;
      lastKey.current = dragged ? 0 : now;
      onEdit((now) => placeStatuses(now, new Map([[id, position]])), `place:${id}:${runs.current}`);
    }
  };
  const edgesChanged = (changes: EdgeChangeset<CanvasEdge>) => {
    for (const { id, selected: on } of changes.getByType('select')) {
      onSelect((was) => turned(was, 'move', id, on));
    }
  };

  const connectEnded = (
    event: MouseEvent | TouchEvent,
    { fromNode, toNode }: FinalConnectionState,
  ) => {
    setDrawn(null);
    if (gaveUp.current) {
      gaveUp.current = false;
      return;
    }
    if (!fromNode) return;
    const point = 'changedTouches' in event ? event.changedTouches[0]! : event;
    const at = flow.screenToFlowPosition({ x: point.clientX, y: point.clientY });
    const over = endAt(boxes, at, toNode);
    // Letting go where it began means nothing was meant.
    if (over === fromNode.id) return;
    if (over) return onConnect(fromNode.id, over);
    // Nothing can lead to Start or to an "Any status" label, and there is no room for a status.
    const others = [...pills.values(), ...(start ? [{ ...start, ...startSize }] : [])];
    if (toNode || others.some((box) => isIn(at, box))) return;
    const frameAt = frame.current!.getBoundingClientRect();
    const outside =
      point.clientX < frameAt.left ||
      point.clientX > frameAt.right ||
      point.clientY < frameAt.top ||
      point.clientY > frameAt.bottom;
    if (!outside) onConnectNew(fromNode.id, at);
  };

  const switchFullScreen = () => {
    onFullScreen();
    fitSoon();
  };

  const pressed = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      // Handled here so that focus stays on the status or arrow. The library would drop it, or
      // select what has the focus.
      event.stopPropagation();
      if (selected) onSelect(null);
      else if (fullScreen) switchFullScreen();
    }
    if (!selected) return;
    const on = (event.target as Element).getAttribute('data-id');
    if (event.key === 'Enter' && on === selected.id) {
      event.preventDefault();
      event.stopPropagation();
      onOpenDetails();
    }
  };

  return (
    <div
      ref={frame}
      data-canvas
      tabIndex={-1}
      onKeyDownCapture={pressed}
      onFocus={gotFocus}
      onBlur={() => setFocused(null)}
      className={clsx(
        'relative min-h-0 min-w-0 flex-1 bg-bg-sunken focus-visible:shadow-none',
        !fullScreen && 'max-md:min-h-80',
      )}
    >
      <Arrowheads />
      <DrawingContext value={drawing}>
        <ReactFlow<CanvasNode, CanvasEdge>
          aria-label="Workflow diagram"
          ariaLabelConfig={words}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={nodesChanged}
          onEdgesChange={edgesChanged}
          onInit={() => fit(0, zooms.readable)}
          onNodeClick={(_, node) => {
            if (node.type !== 'any') return;
            onSelect({ kind: 'move', id: edges.find((edge) => edge.source === node.id)!.id });
          }}
          onConnectStart={(_, { nodeId }) => setDrawn({ from: nodeId })}
          onConnectEnd={connectEnded}
          isValidConnection={({ source, target }) => drawing.whyNot(source, target) === null}
          connectionLineComponent={NewArrow}
          connectionMode={ConnectionMode.Loose}
          connectOnClick={false}
          selectNodesOnDrag={false}
          elevateEdgesOnSelect={false}
          snapToGrid
          snapGrid={[grid, grid]}
          minZoom={zooms.least}
          maxZoom={zooms.most}
          panOnScroll
          zoomOnDoubleClick={false}
          deleteKeyCode={null}
          selectionKeyCode={null}
          multiSelectionKeyCode={null}
        >
          <Background gap={grid * 2} size={1.5} />
        </ReactFlow>
      </DrawingContext>
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-start gap-2 *:pointer-events-auto">
        {children}
      </div>
      <Controls
        onFit={() => fitSoon(zooms.least)}
        onArrange={() => {
          onArrange();
          fitSoon();
        }}
        fullScreen={fullScreen}
        onFullScreen={switchFullScreen}
      />
    </div>
  );
}

function Controls({
  onFit,
  onArrange,
  fullScreen,
  onFullScreen,
}: {
  onFit: () => void;
  onArrange: () => void;
  fullScreen: boolean;
  onFullScreen: () => void;
}) {
  const { zoomIn, zoomOut, zoomTo } = useReactFlow();
  const { zoom } = useViewport();
  const divider = <span aria-hidden className="mx-1 h-5 w-px bg-line" />;
  return (
    <div
      role="group"
      aria-label="View"
      className="absolute bottom-3 left-3 z-10 flex items-center rounded-8 bg-bg-raised p-1 shadow-raised"
    >
      <IconButton
        icon={Minus}
        label="Zoom out"
        disabled={zoom <= zooms.least}
        className="disabled:text-line-strong"
        onClick={() => void zoomOut({ duration: time() })}
      />
      <button
        type="button"
        title="Zoom to 100%"
        onClick={() => void zoomTo(1, { duration: time() })}
        className="h-8 w-12 rounded-6 text-body-sm-strong text-text-subtle tabular-nums hover:bg-bg-neutral"
      >
        {Math.round(zoom * 100)}%
      </button>
      <IconButton
        icon={Plus}
        label="Zoom in"
        disabled={zoom >= zooms.most}
        className="disabled:text-line-strong"
        onClick={() => void zoomIn({ duration: time() })}
      />
      {divider}
      <IconButton icon={Scan} label="Fit to screen" onClick={onFit} />
      <button
        type="button"
        title="Put every status in a tidy place"
        onClick={onArrange}
        className="flex h-8 items-center gap-1.5 rounded-6 px-2 text-body-sm-strong text-text-subtle hover:bg-bg-neutral"
      >
        <Network size={16} aria-hidden />
        Arrange
      </button>
      {divider}
      <IconButton
        icon={fullScreen ? Shrink : Expand}
        label={fullScreen ? 'Leave full screen' : 'Full screen'}
        onClick={onFullScreen}
      />
    </div>
  );
}
