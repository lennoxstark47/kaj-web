import { Fragment, type Mark, type Node, type Schema } from '@tiptap/pm/model';
import type { BlockContent, ListItem, PhrasingContent, RootContent, TableRow } from 'mdast';
import { markdown, readMarkdown, type Block } from './from-markdown';

/*
 * What the editor shows, to Markdown. Two things matter more than a tidy result: a block that nobody
 * edited is saved letter for letter, and Claude, the search and the ticket check read this text too, so
 * it has no marks or backslashes that don't change what it means.
 */

type Leaf = { node: PhrasingContent; marks: Mark[]; text: boolean };

/** While a file is on its way, its place in the text says so. See uploads.ts. */
export const underway = 'uploading:';
export const arrived = new Map<string, string>();

/** The spaces at the edges of bold text belong beside it. "**this **" is only stars. */
function splitSpaces(leaf: Leaf): Leaf[] {
  if (!leaf.text || leaf.marks.length === 0 || leaf.node.type !== 'text') return [leaf];
  const [, before, middle, after] = /^(\s*)(.*?)(\s*)$/s.exec(leaf.node.value)!;
  const part = (value: string, marks: Mark[]): Leaf[] =>
    value ? [{ node: { type: 'text', value }, marks, text: true }] : [];
  return [...part(before!, leaf.marks), ...part(middle!, leaf.marks), ...part(after!, leaf.marks)];
}
const isSpace = ({ node, text }: Leaf) => text && node.type === 'text' && node.value.trim() === '';

const wrappers: Record<string, (children: PhrasingContent[], mark: Mark) => PhrasingContent> = {
  link: (children, { attrs }) => ({
    type: 'link',
    url: (attrs.href as string | null) ?? '',
    title: attrs.title as string | null,
    children: children,
  }),
  bold: (children) => ({ type: 'strong', children }),
  italic: (children) => ({ type: 'emphasis', children }),
  strike: (children) => ({ type: 'delete', children }),
};
const order = Object.keys(wrappers);

/** Neighbours with the same mark share one pair of signs, the longest run outside. */
function nest(leaves: Leaf[]): PhrasingContent[] {
  const out: PhrasingContent[] = [];
  const push = (node: PhrasingContent) => {
    const last = out.at(-1);
    if (node.type === 'text' && last?.type === 'text') last.value += node.value;
    else out.push(node.type === 'text' ? { ...node } : node);
  };
  for (let at = 0; at < leaves.length;) {
    const leaf = leaves[at]!;
    let best: { mark: Mark; end: number } | undefined;
    if (!isSpace(leaf)) {
      for (const mark of leaf.marks) {
        let end = at + 1;
        while (end < leaves.length && mark.isInSet(leaves[end]!.marks)) end += 1;
        while (isSpace(leaves[end - 1]!)) end -= 1;
        if (!best || end > best.end) best = { mark, end };
      }
    }
    if (!best) {
      push(leaf.node);
      at += 1;
      continue;
    }
    const { mark, end } = best;
    const inside = leaves
      .slice(at, end)
      .map((one) => ({ ...one, marks: one.marks.filter((other) => !other.eq(mark)) }));
    push(wrappers[mark.type.name]!(nest(inside), mark));
    at = end;
  }
  return out;
}

/** oneLine: in a table or a heading, where the end of a line can only be written as HTML. */
function inline(parent: Node, oneLine = false): PhrasingContent[] {
  const leaves: Leaf[] = [];
  parent.forEach((node) => {
    const marks = node.marks
      .filter(({ type }) => type.name in wrappers)
      .sort((a, b) => order.indexOf(a.type.name) - order.indexOf(b.type.name));
    const add = (made: PhrasingContent, text = false) => leaves.push({ node: made, marks, text });
    if (node.isText) {
      const code = node.marks.some(({ type }) => type.name === 'code');
      if (code) add({ type: 'inlineCode', value: node.text! });
      else add({ type: 'text', value: node.text!.replace(/[\n\u00a0]/g, ' ') }, true);
    } else if (node.type.name === 'hardBreak') {
      add(oneLine ? { type: 'html', value: '<br>' } : { type: 'break' });
    } else if (node.type.name === 'image') {
      const src = node.attrs.src as string;
      const url = src.startsWith(underway) ? arrived.get(src) : src;
      if (url === undefined) return;
      const { alt, title } = node.attrs as { alt: string | null; title: string | null };
      add({ type: 'image', url, alt, title });
    }
  });
  const isEmpty = (leaf: Leaf | undefined) =>
    leaf !== undefined &&
    (isSpace(leaf) || leaf.node.type === 'break' || (oneLine && leaf.node.type === 'html'));
  const split = leaves.flatMap(splitSpaces);
  // Spaces and empty lines at the edges mean nothing in Markdown.
  while (isEmpty(split[0])) split.shift();
  while (isEmpty(split.at(-1))) split.pop();
  return trimEdges(nest(split));
}
/** Also where text without marks begins or ends with a space, or stands beside the end of a line. */
function trimEdges(nodes: PhrasingContent[]) {
  nodes.forEach((node, index) => {
    if (node.type !== 'text') return;
    const [before, after] = [nodes[index - 1], nodes[index + 1]];
    if (!before || before.type === 'break') node.value = node.value.trimStart();
    if (!after || after.type === 'break') node.value = node.value.trimEnd();
  });
  return nodes.filter((node) => node.type !== 'text' || node.value !== '');
}

const childrenOf = (node: Node): RootContent[] => {
  const all: RootContent[] = [];
  node.forEach((child) => all.push(...block(child)));
  return all;
};

function block(node: Node): RootContent[] {
  switch (node.type.name) {
    case 'paragraph': {
      const children = inline(node);
      return children.length > 0 ? [{ type: 'paragraph', children }] : [];
    }
    case 'heading': {
      const children = inline(node, true);
      const depth = node.attrs.level as 1;
      return children.length > 0 ? [{ type: 'heading', depth, children }] : [];
    }
    case 'horizontalRule':
      return [{ type: 'thematicBreak' }];
    case 'blockquote':
      return [{ type: 'blockquote', children: childrenOf(node) as BlockContent[] }];
    case 'codeBlock': {
      const [, lang, meta] = /^(\S*)\s*(.*)$/s.exec((node.attrs.language as string | null) ?? '')!;
      return [{ type: 'code', lang: lang || null, meta: meta || null, value: node.textContent }];
    }
    case 'raw':
      return node.textContent.trim() ? [{ type: 'html', value: node.textContent }] : [];
    case 'bulletList':
    case 'orderedList': {
      const items: ListItem[] = [];
      node.forEach((item) => {
        const children = childrenOf(item) as BlockContent[];
        // Lists right under a line are the only thing that can't be mistaken for more of that line.
        const tight = children
          .slice(1)
          .every(({ type }) => type === 'list' && children[0]!.type === 'paragraph');
        const checked = item.attrs.checked as boolean | null;
        items.push({ type: 'listItem', spread: !tight, checked, children });
      });
      const ordered = node.type.name === 'orderedList';
      const start = ordered ? (node.attrs.start as number) : null;
      return [{ type: 'list', ordered, start, spread: false, children: items }];
    }
    case 'table': {
      const rows: TableRow[] = [];
      node.forEach((row) => {
        const cells: TableRow['children'] = [];
        row.forEach((cell) =>
          cells.push({ type: 'tableCell', children: inline(cell.firstChild!, true) }),
        );
        rows.push({ type: 'tableRow', children: cells });
      });
      const align: ('left' | 'right' | 'center' | null)[] = [];
      node.firstChild!.forEach((cell) => align.push((cell.attrs.align as 'left' | null) ?? null));
      return [{ type: 'table', align, children: rows }];
    }
    default:
      return [];
  }
}

const escapes = /\\([!-/:-@[-`{-~])|<(https?:\/\/[^\s<>]+)>/g;

/**
 * The writer puts a backslash wherever one might be needed, such as in snake\_case. Each is taken out
 * again if the text then still means the same.
 */
function relax(schema: Schema, text: string) {
  const found = [...text.matchAll(escapes)].map(({ index, 0: all, 1: sign, 2: address }) => ({
    index,
    length: all.length,
    plain: (sign ?? address)!,
  }));
  if (found.length === 0) return text;
  const { doc } = readMarkdown(schema, text);
  const without = (which: typeof found) => {
    let out = '';
    let at = 0;
    for (const { index, length, plain } of which) {
      out += text.slice(at, index) + plain;
      at = index + length;
    }
    return out + text.slice(at);
  };
  const same = (which: typeof found) => readMarkdown(schema, without(which)).doc.eq(doc);
  // All at once mostly works. Otherwise halves, until the few that are needed are found.
  let gone: typeof found = [];
  let tries = 0;
  const attempt = (some: typeof found) => {
    if (some.length === 0 || (tries += 1) > 60) return;
    const next = [...gone, ...some].sort((a, b) => a.index - b.index);
    if (same(next)) gone = next;
    else if (some.length > 1) {
      const half = some.length >> 1;
      attempt(some.slice(0, half));
      attempt(some.slice(half));
    }
  };
  attempt(found);
  return without(gone);
}

const written = new WeakMap<Node, string>();
/** Typing changes one block at a time, so the others are remembered. */
function writeBlock(node: Node, avoid: string[]): string {
  const isList = node.type.name.endsWith('List');
  const known = written.get(node);
  if (known !== undefined && !(isList && avoid.some((marker) => markerOf(known) === marker))) {
    return known;
  }
  let text = markdown.stringify({ type: 'root', children: block(node) }).trimEnd();
  text = relax(node.type.schema, text);
  if (isList) text = withMarker(text, avoid);
  let waiting = false;
  node.descendants((child) => {
    if (child.type.name === 'image' && String(child.attrs.src).startsWith(underway)) waiting = true;
  });
  if (!waiting) written.set(node, text);
  return text;
}

/** Two lists in a row would become one, unless they are written with different signs. */
const markerOf = (text: string) =>
  /^\s*(?:([-*+])|\d+([.)]))(?=\s|$)/.exec(text)?.slice(1).join('') ?? '';
function withMarker(text: string, avoid: string[]) {
  const now = markerOf(text);
  if (!avoid.includes(now)) return text;
  const next = (/[.)]/.test(now) ? ['.', ')'] : ['-', '*', '+']).find(
    (one) => !avoid.includes(one),
  );
  if (!next) return text;
  // Only the items of the list itself begin at the edge, and a block of code in one is indented.
  return text.replace(/^(\d*)[-*+.)](?=\s|$)/gm, (_all, number: string) => number + next);
}

/** What a text was when it was opened, to save what stays the same letter for letter. */
export type Opened = { text: string; doc: Node; blocks: Block[] };

export const open = (schema: Schema, text: string): Opened => ({
  text,
  ...readMarkdown(schema, text),
});

/** Whether the editor can hold everything in this text. If not, only its source should be edited. */
export function isSafe({ doc }: Opened) {
  const again = readMarkdown(doc.type.schema, writeAll(childNodes(doc))).doc;
  return again.eq(trimmed(doc));
}
const writeAll = (nodes: Node[]) => {
  const out: string[] = [];
  for (const node of nodes) {
    const text = writeBlock(node, [markerOf(out.at(-1) ?? '')]);
    if (text) out.push(text);
  }
  return out.join('\n\n');
};
/** Without empty lines at the edges, which Markdown can't say. A text that was read can have them in HTML. */
function trimmed(node: Node): Node {
  if (!node.isTextblock || node.type.spec.code) {
    const inside: Node[] = [];
    node.forEach((child) => inside.push(trimmed(child)));
    return node.isLeaf || node.type.spec.code ? node : node.copy(Fragment.from(inside));
  }
  const inside: Node[] = [];
  node.forEach((child) => inside.push(child));
  while (inside[0]?.type.name === 'hardBreak') inside.shift();
  while (inside.at(-1)?.type.name === 'hardBreak') inside.pop();
  return node.copy(Fragment.from(inside));
}

const childNodes = (doc: Node) => {
  const all: Node[] = [];
  doc.forEach((node) => all.push(node));
  return all;
};

/** The Markdown of a text now, given what it was when it was opened. */
export function writeMarkdown(doc: Node, opened: Opened): string {
  const now = childNodes(doc);
  const before = opened.blocks.filter(({ nodes }) => nodes.length > 0);
  const isEmpty = (node: Node) => node.type.name === 'paragraph' && node.childCount === 0;
  // An empty line at the end is only a place to type.
  while (now.length > before.length && isEmpty(now.at(-1)!)) now.pop();
  const same = (index: number, at: number) => {
    const old = before[at]?.nodes[0];
    return old !== undefined && (old === now[index] || old.eq(now[index]!));
  };
  /** For each block now, which one it was. */
  const was = new Array<number | undefined>(now.length).fill(undefined);
  let start = 0;
  while (start < now.length && start < before.length && same(start, start)) {
    was[start] = start;
    start += 1;
  }
  let end = 0;
  while (
    end < now.length - start &&
    end < before.length - start &&
    same(now.length - 1 - end, before.length - 1 - end)
  ) {
    end += 1;
    was[now.length - end] = before.length - end;
  }
  if (start === now.length && now.length === before.length) return opened.text;
  // In a few odd texts the parser says that two blocks share a place. Then nothing is copied from it.
  if (before.some(({ from }, at) => at > 0 && from < before[at - 1]!.to)) {
    was.fill(undefined);
    start = now.length;
    end = 0;
  }
  const places = new Map(before.map(({ nodes }, at) => [nodes[0]!, at]));
  let next = start;
  for (let index = start; index < now.length - end; index += 1) {
    const at = places.get(now[index]!);
    if (at === undefined || at < next || at >= before.length - end) continue;
    was[index] = at;
    next = at + 1;
  }

  const slice = (at: number) => opened.text.slice(before[at]!.from, before[at]!.to);
  let out = '';
  let last: number | undefined;
  now.forEach((node, index) => {
    const at = was[index];
    const follows = at !== undefined && at > 0 && last === at - 1;
    let text: string | undefined;
    if (at !== undefined) {
      text = slice(at);
      const isLast = index === now.length - 1;
      // What was indented counted on what stood before it, and what ended the text may not be closed.
      if (/^\s/.test(text) && !follows && !(at === 0 && index === 0)) text = undefined;
      else if (node.type.name === 'codeBlock' && !/^\s{0,3}(?:```|~~~)/.test(text))
        text = undefined;
      else if (at === before.length - 1 && !isLast && !isClosed(doc.type.schema, text))
        text = undefined;
      else if (
        node.type.name.endsWith('List') &&
        !follows &&
        markerOf(text) === markerOf(lastBlock(out))
      ) {
        text = undefined;
      }
    }
    const verbatim = text !== undefined;
    if (text === undefined) {
      const after = was[index + 1];
      const near = node.type.name.endsWith('List')
        ? [markerOf(lastBlock(out)), after === undefined ? '' : markerOf(slice(after))]
        : [];
      text = writeBlock(node, near);
    }
    if (!text) return;
    if (out === '')
      out = verbatim && at === 0 ? opened.text.slice(0, before[0]!.from) + text : text;
    else if (verbatim && follows)
      out += opened.text.slice(before[at - 1]!.to, before[at]!.from) + text;
    else out += `\n\n${text}`;
    last = verbatim ? at : undefined;
  });
  return last === before.length - 1 ? out + opened.text.slice(before.at(-1)!.to) : out;
}
/** The start of the list that a text ends with, or nothing if it ends with something else. */
function lastBlock(text: string) {
  if (!text) return '';
  const node = markdown.parse(text).children.at(-1);
  return node?.type === 'list' ? text.slice(node.position!.start.offset) : '';
}
/** Whether something that follows would be a block of its own. */
const isClosed = (schema: Schema, text: string) =>
  readMarkdown(schema, `${text}\n\nx`).doc.lastChild?.textContent === 'x';
