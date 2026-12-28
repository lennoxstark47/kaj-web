import { getSchema, mergeAttributes, Node, type Extensions } from '@tiptap/core';
import { Code } from '@tiptap/extension-code';
import { Image } from '@tiptap/extension-image';
import { ListItem } from '@tiptap/extension-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import type { Schema } from '@tiptap/pm/model';
import { StarterKit } from '@tiptap/starter-kit';

/*
 * What a text can hold while it is edited: exactly what Markdown can say, because Markdown is what Kaj
 * keeps. Underline, colours and joined cells are missing for that reason.
 */

/** An item of a list. "checked" is empty for a plain one, and yes or no for one of a checklist. */
const Item = ListItem.extend({
  // Markdown lets an item begin with anything, such as a block of code.
  content: 'block+',
  addAttributes() {
    return {
      checked: {
        default: null,
        // The next item isn't done because this one is.
        keepOnSplit: false,
        parseHTML: (element) => {
          const box = element.querySelector(
            ':scope > input[type=checkbox], :scope > p > input[type=checkbox], :scope > label input[type=checkbox]',
          );
          if (box) return box.hasAttribute('checked');
          return { true: true, false: false }[element.dataset.checked ?? ''] ?? null;
        },
        renderHTML: ({ checked }) => (checked === null ? {} : { 'data-checked': String(checked) }),
      },
    };
  },
  renderHTML: ({ HTMLAttributes }) => ['li', mergeAttributes(HTMLAttributes), 0],
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      // What follows an item of a checklist is one too, and isn't done yet.
      Enter: () =>
        this.editor.commands.splitListItem(
          this.name,
          this.editor.getAttributes(this.name).checked === null ? {} : { checked: false },
        ),
      // Where an item begins, Tab moves it in. Anywhere else it leaves the text, as in every field.
      Tab: () => {
        const { empty, $from } = this.editor.state.selection;
        return (!empty || $from.parentOffset === 0) && this.editor.commands.sinkListItem(this.name);
      },
    };
  },
});

/** Markdown that Kaj doesn't format, such as HTML and footnotes. It stays as it is, and can be edited. */
const Raw = Node.create({
  name: 'raw',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,
  parseHTML: () => [{ tag: 'pre[data-raw]', preserveWhitespace: 'full' }],
  renderHTML: () => ['pre', { 'data-raw': '' }, 0],
});

/** A cell is one line of text in Markdown. */
const oneLine = { content: 'paragraph' };

/** Its address isn't written as "src", or the browser would load it as soon as it is copied or read. */
const Picture = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      src: {
        default: null,
        parseHTML: (element) => element.dataset.address ?? element.getAttribute('src'),
        renderHTML: ({ src }) => ({ 'data-address': src as string }),
      },
    };
  },
  parseHTML: () => [{ tag: 'img[src], img[data-address]' }],
});

const isFile = (address: string) => address.startsWith('kajfile:');

export const content: Extensions = [
  StarterKit.configure({
    code: false,
    listItem: false,
    underline: false,
    trailingNode: { node: 'paragraph' },
    link: {
      openOnClick: false,
      defaultProtocol: 'https',
      HTMLAttributes: { target: null, rel: null, class: null },
      isAllowedUri: (address, { defaultValidate }) => isFile(address) || defaultValidate(address),
      shouldAutoLink: (address) => /^(?:https?:\/\/|www\.)/i.test(address),
    },
  }),
  // Bold code and code in a link are fine in Markdown.
  Code.extend({ excludes: '' }),
  Item,
  Raw,
  Picture.configure({ inline: true }),
  Table.configure({ resizable: false }),
  TableRow,
  TableHeader.extend(oneLine),
  TableCell.extend(oneLine),
];

let made: Schema | undefined;
/** For reading and writing Markdown without an editor. */
export const plainSchema = () => (made ??= getSchema(content));
