import { Extension, InputRule, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorView, NodeView } from '@tiptap/pm/view';
import { readMarkdown } from './from-markdown';

/* What the keys and signs do that Tiptap doesn't know by itself. */

/** The items of the innermost list that the selection is in. */
function itemsIn(editor: Editor) {
  const { $from, $to, from, to } = editor.state.selection;
  const { doc } = editor.state;
  for (let depth = $from.sharedDepth($to.pos); depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === 'listItem') return [{ node, pos: $from.before(depth) }];
    if (!node.type.name.endsWith('List')) continue;
    const items: { node: PMNode; pos: number }[] = [];
    doc.nodesBetween(from, to, (child, pos, parent) => {
      if (parent === node) items.push({ node: child, pos });
    });
    return items;
  }
  return [];
}
const setChecked = (editor: Editor, checked: boolean | null) =>
  editor.commands.command(({ tr }) => {
    for (const { node, pos } of itemsIn(editor)) {
      // One that is done stays done when its neighbours become part of the checklist.
      if (checked !== null && node.attrs.checked !== null) continue;
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked });
    }
    return true;
  });
const isChecklist = (editor: Editor) => {
  const items = itemsIn(editor);
  return items.length > 0 && items.every(({ node }) => node.attrs.checked !== null);
};

export const listNow = (editor: Editor) => {
  if (isChecklist(editor)) return 'check';
  // The innermost list counts.
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const { name } = $from.node(depth).type;
    if (name === 'orderedList') return 'ordered';
    if (name === 'bulletList') return 'bullet';
  }
  return null;
};
/** Pressing what it is already makes it plain text again. */
export function toggleList(editor: Editor, wanted: 'bullet' | 'ordered' | 'check') {
  const now = listNow(editor);
  if (now === 'check' && wanted === 'bullet') return setChecked(editor, null);
  if (wanted === 'check' && now !== null && now !== 'check') return setChecked(editor, false);
  const name = wanted === 'ordered' ? 'orderedList' : 'bulletList';
  if (now === 'check' && wanted === 'ordered') setChecked(editor, null);
  if (now === 'check' && wanted === 'check') {
    setChecked(editor, null);
    return listNow(editor) === 'ordered'
      ? editor.chain().focus().toggleOrderedList().run()
      : editor.chain().focus().toggleBulletList().run();
  }
  editor.chain().focus().toggleList(name, 'listItem').run();
  return wanted === 'check' ? setChecked(editor, false) : true;
}

/** "| a | b |", and under it "|---|---|" and Enter, become a table. */
function finishTable(editor: Editor) {
  const { $from, empty } = editor.state.selection;
  const { parent, depth } = $from;
  if (!empty || parent.type.name !== 'paragraph' || depth < 1) return false;
  if (!/^\|?(?:\s*:?-+:?\s*\|)+(?:\s*:?-+:?\s*)?$/.test(parent.textContent)) return false;
  const around = $from.node(depth - 1);
  const above = around.maybeChild($from.index(depth - 1) - 1);
  if (above?.type.name !== 'paragraph' || !above.textContent.includes('|')) return false;
  const width = above.textContent.replace(/^\s*\||\|\s*$/g, '').split('|').length;
  const row = `|${'  |'.repeat(width)}`;
  const { doc } = readMarkdown(
    editor.schema,
    `${above.textContent}\n${parent.textContent}\n${row}`,
  );
  const table = doc.firstChild;
  if (table?.type.name !== 'table') return false;
  const from = $from.before(depth) - above.nodeSize;
  return (
    editor
      .chain()
      .command(({ tr }) => {
        tr.replaceWith(from, $from.after(depth), table);
        return true;
      })
      // Into the first cell under the headings.
      .setTextSelection(from + 1 + table.firstChild!.nodeSize + 3)
      .run()
  );
}

export const behaviour = (on: { submit: () => void; link: () => void }) =>
  Extension.create({
    name: 'behaviour',
    // Before what Tiptap does with the same keys.
    priority: 1000,
    addKeyboardShortcuts() {
      const { editor } = this;
      return {
        'Mod-Enter': () => {
          on.submit();
          return true;
        },
        'Mod-k': () => {
          on.link();
          return true;
        },
        'Mod-Shift-7': () => toggleList(editor, 'ordered'),
        'Mod-Shift-8': () => toggleList(editor, 'bullet'),
        'Mod-Shift-9': () => toggleList(editor, 'check'),
        'Mod-Alt-Enter': () => {
          const items = itemsIn(editor);
          if (items.length === 0 || items.some(({ node }) => node.attrs.checked === null))
            return false;
          const done = !items.every(({ node }) => node.attrs.checked === true);
          return editor.commands.command(({ tr }) => {
            for (const { node, pos } of items) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked: done });
            }
            return true;
          });
        },
        // A cell has one paragraph, so its lines have an end between them.
        Enter: () =>
          editor.isActive('table') ? editor.commands.setHardBreak() : finishTable(editor),
      };
    },
    addInputRules() {
      const { editor } = this;
      return [
        // "[ ] " begins a checklist, by itself or after "- ".
        new InputRule({
          find: /^\[([ xX])\]\s$/,
          handler: ({ range, match, chain, state }) => {
            const { $from } = state.selection;
            if ($from.parent.type.name !== 'paragraph') return null;
            const checked = match[1] !== ' ';
            const inItem = $from.depth > 1 && $from.node(-1).type.name === 'listItem';
            chain()
              .deleteRange(range)
              .command(({ commands }) => inItem || commands.wrapInList('bulletList'))
              .command(({ commands }) => commands.updateAttributes('listItem', { checked }))
              .run();
            return undefined;
          },
        }),
        new InputRule({
          find: /(?:^|[^!])(\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\))$/,
          handler: ({ range, match, state: { tr } }) => {
            const from = range.to - (match[1]!.length - 1);
            const link = editor.schema.marks.link!.create({ href: match[3] });
            tr.replaceWith(from, range.to, editor.schema.text(match[2]!, [link]));
            tr.removeStoredMark(link);
          },
        }),
      ];
    },
  });

/** An item of a checklist has a real checkbox, so that it can be ticked and read out. */
export function itemView(
  node: PMNode,
  view: EditorView,
  getPos: () => number | undefined,
): NodeView {
  const dom = document.createElement('li');
  if (node.attrs.checked === null) {
    return {
      dom,
      contentDOM: dom,
      update: (next) => next.type === node.type && next.attrs.checked === null,
    };
  }
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.contentEditable = 'false';
  box.tabIndex = -1;
  const contentDOM = document.createElement('div');
  const show = (checked: boolean) => {
    box.checked = checked;
    box.setAttribute('aria-label', checked ? 'Done' : 'Not done');
    dom.dataset.checked = String(checked);
  };
  show(node.attrs.checked as boolean);
  box.addEventListener('mousedown', (event) => event.preventDefault());
  box.addEventListener('change', () => {
    const pos = getPos();
    const now = pos === undefined ? null : view.state.doc.nodeAt(pos);
    if (now)
      view.dispatch(
        view.state.tr.setNodeMarkup(pos!, undefined, { ...now.attrs, checked: box.checked }),
      );
  });
  dom.append(box, contentDOM);
  return {
    dom,
    contentDOM,
    update: (next) => {
      if (next.type !== node.type || next.attrs.checked === null) return false;
      show(next.attrs.checked as boolean);
      return true;
    },
    stopEvent: (event) => event.target === box,
    ignoreMutation: (change) =>
      change.type !== 'selection' && (change.target === box || change.target === dom),
  };
}
