import type { Mark, Node, Schema } from '@tiptap/pm/model';
import type { Nodes, PhrasingContent, RootContent, TableCell } from 'mdast';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';

/*
 * Markdown to what the editor shows. It is read by the same parser that shows descriptions, so both
 * always agree on what a text means.
 */

export const markdown = unified()
  .use(remarkParse)
  .use(remarkGfm, { tablePipeAlign: false })
  .use(remarkStringify, {
    bullet: '-',
    bulletOther: '*',
    rule: '-',
    fences: true,
    listItemIndent: 'one',
    emphasis: '*',
    strong: '*',
  });

/** Its place in the text, so that what nobody edited can be saved letter for letter. */
export type Block = { nodes: Node[]; from: number; to: number };

/** The end of a line in the source is only a space, and so are the special ones that Word likes. */
const plain = (value: string) => value.replace(/[ \t]*\r?\n[ \t]*/g, ' ').replace(/\u00a0/g, ' ');
const lineBreak = /^<br\s*\/?>$/i;

export function readMarkdown(schema: Schema, text: string): { doc: Node; blocks: Block[] } {
  const tree = markdown.parse(text);
  const addresses = new Map<string, { url: string; title: string | null }>();
  const find = (node: Nodes) => {
    if (node.type === 'definition' && !addresses.has(node.identifier)) {
      addresses.set(node.identifier, { url: node.url, title: node.title ?? null });
    }
    if ('children' in node) node.children.forEach(find);
  };
  find(tree);

  const make = (name: string, attrs: object | null, inside?: Node | Node[]) =>
    schema.nodes[name]!.create(attrs, inside);
  const say = (value: string, marks: readonly Mark[]) => (value ? [schema.text(value, marks)] : []);

  function inline(nodes: PhrasingContent[], marks: readonly Mark[] = []): Node[] {
    const within = (inside: PhrasingContent[], name: string, attrs?: Record<string, unknown>) =>
      inline(inside, schema.marks[name]!.create(attrs).addToSet(marks));
    const image = (src: string, alt?: string | null, title?: string | null) =>
      schema.nodes.image!.create({ src, alt: alt || null, title: title ?? null }, null, marks);
    return nodes.flatMap((node): Node[] => {
      switch (node.type) {
        case 'text':
          return say(plain(node.value), marks);
        case 'strong':
          return within(node.children, 'bold');
        case 'emphasis':
          return within(node.children, 'italic');
        case 'delete':
          return within(node.children, 'strike');
        case 'inlineCode':
          return say(node.value, schema.marks.code!.create().addToSet(marks));
        case 'link':
          return within(node.children, 'link', { href: node.url, title: node.title ?? null });
        case 'linkReference': {
          const { url, title } = addresses.get(node.identifier) ?? { url: '', title: null };
          return within(node.children, 'link', { href: url, title });
        }
        case 'image':
          return [image(node.url, node.alt, node.title)];
        case 'imageReference': {
          const { url, title } = addresses.get(node.identifier) ?? { url: '', title: null };
          return [image(url, node.alt, title)];
        }
        case 'break':
          return [schema.nodes.hardBreak!.create(null, null, marks)];
        case 'footnoteReference':
          return say(`[^${node.label ?? node.identifier}]`, marks);
        case 'html':
          // Kaj shows HTML as the text it is, apart from the end of a line, the only way to have one in
          // a table.
          return lineBreak.test(node.value)
            ? [schema.nodes.hardBreak!.create(null, null, marks)]
            : say(plain(node.value), marks);
        default:
          return [];
      }
    });
  }

  const paragraph = (inside: Node[] = []) => make('paragraph', null, inside);
  /** There has to be a place for the cursor. */
  const filled = (nodes: Node[]) => (nodes.length > 0 ? nodes : [paragraph()]);

  function block(node: RootContent): Node[] {
    switch (node.type) {
      case 'paragraph':
        return [paragraph(inline(node.children))];
      case 'heading':
        return [make('heading', { level: node.depth }, inline(node.children))];
      case 'thematicBreak':
        return [make('horizontalRule', null)];
      case 'blockquote':
        return [make('blockquote', null, filled(node.children.flatMap(block)))];
      case 'code': {
        const language = [node.lang, node.meta].filter(Boolean).join(' ') || null;
        return [make('codeBlock', { language }, say(node.value, []))];
      }
      case 'list': {
        const items = node.children.map((item) =>
          make('listItem', { checked: item.checked ?? null }, filled(item.children.flatMap(block))),
        );
        return node.ordered
          ? [make('orderedList', { start: node.start ?? 1 }, items)]
          : [make('bulletList', null, items)];
      }
      case 'table': {
        const width = Math.max(...node.children.map((row) => row.children.length));
        const rows = node.children.map((row, index) => {
          const cells = Array.from({ length: width }, (_, column) => {
            const cell: TableCell | undefined = row.children[column];
            return make(
              index === 0 ? 'tableHeader' : 'tableCell',
              { align: node.align?.[column] ?? null },
              paragraph(inline(cell?.children ?? [])),
            );
          });
          return make('tableRow', null, cells);
        });
        return [make('table', null, rows)];
      }
      case 'html':
        return [make('raw', null, say(node.value, []))];
      case 'definition':
      case 'footnoteDefinition': {
        const source = markdown.stringify({ type: 'root', children: [node] }).trimEnd();
        return [make('raw', null, say(source, []))];
      }
      default:
        return [];
    }
  }

  const blocks = tree.children.map((node): Block => {
    const start = node.position!.start.offset!;
    // A list or a block of code may be indented as a whole, and the rest of it counts from there.
    const line = text.lastIndexOf('\n', start - 1) + 1;
    const from =
      /^(?:list|code)$/.test(node.type) && text.slice(line, start).trim() === '' ? line : start;
    return { nodes: block(node), from, to: node.position!.end.offset! };
  });
  return { doc: make('doc', null, filled(blocks.flatMap(({ nodes }) => nodes))), blocks };
}
