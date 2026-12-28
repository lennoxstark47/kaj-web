import { Fragment, Slice, type Node, type Schema } from '@tiptap/pm/model';
import { readMarkdown } from './from-markdown';

/*
 * Text from elsewhere. Word, Google Docs, Jira and web pages each have their own HTML, and here it is
 * brought down to what Markdown can say before the editor reads it.
 */

const unwrap = (element: Element) => element.replaceWith(...element.childNodes);
const rename = (element: Element, tag: string) => {
  const next = element.ownerDocument.createElement(tag);
  next.append(...element.childNodes);
  element.replaceWith(next);
  return next;
};

/** A list from Word is a row of paragraphs that only look like one. */
function readWordLists(body: HTMLElement) {
  const levelOf = (element: Element | null) => {
    const found = /mso-list:\s*l\d+\s+level(\d+)/i.exec(element?.getAttribute('style') ?? '');
    return found ? Number(found[1]) : 0;
  };
  for (const first of body.querySelectorAll<HTMLElement>('p, h1, h2, h3, h4, h5, h6')) {
    if (!first.isConnected || levelOf(first) === 0) continue;
    // The lists that are open, from the outside in, with the level of each.
    const lists: { level: number; list: HTMLElement }[] = [];
    let next: Element | null = first;
    const place = body.ownerDocument.createComment('');
    first.before(place);
    while (next && levelOf(next) > 0) {
      const level = levelOf(next);
      const following: Element | null = next.nextElementSibling;
      const sign = [...next.querySelectorAll('span')].find((span) =>
        /mso-list:\s*ignore/i.test(span.getAttribute('style') ?? ''),
      );
      const ordered = /^\W*(?:\d+|[a-z]|[ivxlc]+)[.)]/i.test(sign?.textContent.trim() ?? '');
      sign?.remove();
      while (lists.length > 0 && lists.at(-1)!.level > level) lists.pop();
      if (lists.length === 0 || lists.at(-1)!.level < level) {
        const list = body.ownerDocument.createElement(ordered ? 'ol' : 'ul');
        const parent = lists.at(-1)?.list.lastElementChild;
        if (parent) parent.append(list);
        else place.before(list);
        lists.push({ level, list });
      }
      const item = body.ownerDocument.createElement('li');
      const text = body.ownerDocument.createElement('p');
      text.append(...next.childNodes);
      item.append(text);
      lists.at(-1)!.list.append(item);
      next.remove();
      next = following;
    }
    place.remove();
  }
}

/** Checklists of Jira and Confluence. */
function readTasks(body: HTMLElement) {
  for (const task of body.querySelectorAll<HTMLElement>('[data-task-state]')) {
    const item = task.tagName === 'LI' ? task : rename(task, 'li');
    item.setAttribute('data-checked', String(task.dataset.taskState === 'DONE'));
    item.querySelectorAll('input').forEach((box) => box.remove());
    const list = item.parentElement!;
    if (list.tagName !== 'UL') rename(list, 'ul');
  }
}

/** In Markdown a table has one line in each cell, a first row of headings, and no joined cells. */
function readTables(body: HTMLElement) {
  const document = body.ownerDocument;
  // The innermost first. One inside another becomes text.
  for (const table of [...body.querySelectorAll('table')].reverse()) {
    if (table.parentElement?.closest('table')) {
      for (const row of table.querySelectorAll('tr')) {
        row.querySelectorAll('td, th').forEach((cell) => cell.append(' '));
        row.append(document.createElement('br'));
      }
      table.replaceWith(
        ...[...table.querySelectorAll('td, th')].flatMap((cell) => [...cell.childNodes]),
      );
      continue;
    }
    const grid: (HTMLElement | null)[][] = [];
    const rows = [...table.querySelectorAll('tr')];
    rows.forEach((row, y) => {
      const line = (grid[y] ??= []);
      let x = 0;
      for (const cell of row.querySelectorAll<HTMLTableCellElement>('td, th')) {
        while (x in line) x += 1;
        const [wide, high] = [Math.min(cell.colSpan, 50), Math.min(cell.rowSpan, rows.length - y)];
        for (let down = 0; down < Math.max(high, 1); down += 1) {
          for (let right = 0; right < wide; right += 1) {
            (grid[y + down] ??= [])[x + right] = down + right === 0 ? cell : null;
          }
        }
        x += wide;
      }
    });
    const width = Math.max(0, ...grid.map((line) => line.length));
    // A table with one cell is a box around text, as emails and web pages have.
    if (width * grid.length <= 1) {
      table.replaceWith(...(grid[0]?.[0]?.childNodes ?? []));
      continue;
    }
    const plain = document.createElement('table');
    grid.forEach((line, y) => {
      const row = plain.insertRow();
      for (let x = 0; x < width; x += 1) {
        const cell = document.createElement(y === 0 ? 'th' : 'td');
        const text = document.createElement('p');
        const from = line[x];
        if (from) text.append(...inOneLine(from));
        // A first row is bold already.
        if (y === 0) text.querySelectorAll('b, strong').forEach(unwrap);
        cell.append(text);
        row.append(cell);
      }
    });
    table.replaceWith(plain);
  }
}

/** Paragraphs and lists in a cell, as lines with an end between them. */
function inOneLine(cell: HTMLElement): ChildNode[] {
  const document = cell.ownerDocument;
  for (const item of cell.querySelectorAll('li')) {
    const list = item.parentElement;
    const sign = list?.tagName === 'OL' ? `${[...list.children].indexOf(item) + 1}. ` : '• ';
    item.prepend(sign);
  }
  const blocks = 'p, div, li, ul, ol, h1, h2, h3, h4, h5, h6, pre, blockquote';
  for (const block of [...cell.querySelectorAll(blocks)].reverse()) {
    block.before(document.createElement('br'));
    block.after(document.createElement('br'));
    unwrap(block);
  }
  cell.normalize();
  const isEnd = (node: ChildNode | null | undefined) => node?.nodeName === 'BR';
  const isBlank = (node: ChildNode) => node.nodeType === 3 && node.textContent!.trim() === '';
  for (const node of [...cell.childNodes]) {
    if (isBlank(node) && (isEnd(node.previousSibling) || isEnd(node.nextSibling))) node.remove();
  }
  for (const node of [...cell.childNodes]) {
    if (isEnd(node) && (!node.previousSibling || isEnd(node.previousSibling))) node.remove();
  }
  while (isEnd(cell.lastChild)) cell.lastChild!.remove();
  return [...cell.childNodes];
}

export type Pasted = {
  html: string;
  /** Pictures that came inside the text, in the order of their places. */
  pictures: File[];
  /** Pictures that only the other program can reach. */
  lost: number;
};

/** place names a picture that has to be uploaded first. */
export function cleanHtml(html: string, place: ((file: File) => string) | null): Pasted {
  const document = new DOMParser().parseFromString(html, 'text/html');
  const { body } = document;
  const pictures: File[] = [];
  let lost = 0;
  body
    .querySelectorAll('style, script, meta, link, title, noscript, iframe, object, svg, button')
    .forEach((one) => one.remove());
  // Numbers beside lines of code, and what only a screen reader hears.
  body
    .querySelectorAll(
      '[data-ds--line-number], .linenumber, .react-syntax-highlighter-line-number, .Apple-interchange-newline',
    )
    .forEach((one) => one.remove());
  const comments = document.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
  const all: Comment[] = [];
  while (comments.nextNode()) all.push(comments.currentNode as Comment);
  all.forEach((one) => one.remove());
  for (const one of body.querySelectorAll('*')) {
    one.removeAttribute('data-pm-slice');
    // Word's own tags, such as <o:p>.
    if (one.tagName.includes(':')) unwrap(one);
  }
  // Google Docs puts all of it into a <b> that isn't bold.
  body.querySelectorAll<HTMLElement>('b, strong').forEach((one) => {
    if (/^(?:normal|400)$/.test(one.style.fontWeight)) unwrap(one);
  });
  readWordLists(body);
  readTasks(body);
  body.querySelectorAll('[data-panel-type]').forEach((one) => rename(one, 'blockquote'));
  body
    .querySelectorAll('h1 b, h1 strong, h2 b, h2 strong, h3 b, h3 strong, h4 b, h4 strong')
    .forEach(unwrap);
  body
    .querySelectorAll<HTMLElement>(':is(h1,h2,h3,h4,h5,h6) [style]')
    .forEach((one) => (one.style.fontWeight = ''));

  for (const picture of body.querySelectorAll('img')) {
    const address = picture.dataset.address ?? picture.getAttribute('src') ?? '';
    const alt = picture.getAttribute('alt')?.trim() ?? '';
    // From another text in Kaj.
    if (picture.dataset.address) continue;
    if (/^data:image\/(?:png|jpeg|gif|webp);base64,/.test(address) && place) {
      const file = fromData(address, alt);
      if (file) {
        pictures.push(file);
        picture.setAttribute('src', place(file));
        picture.setAttribute('alt', file.name);
        continue;
      }
    }
    if (/^https?:/i.test(address)) {
      // Showing it would tell another server who reads the issue, so it is a link.
      const link = document.createElement('a');
      link.href = address;
      link.textContent = alt || 'Picture';
      if (picture.closest('a')) picture.replaceWith(alt);
      else picture.replaceWith(link);
      continue;
    }
    lost += 1;
    picture.remove();
  }
  readTables(body);
  body.querySelectorAll('p, div').forEach((one) => {
    if (one.textContent.trim() === '' && !one.querySelector('img, hr, input, table')) one.remove();
  });
  return { html: body.innerHTML, pictures, lost };
}

function fromData(address: string, name: string) {
  const [, type, data] = /^data:(image\/\w+);base64,(.*)$/s.exec(address) ?? [];
  if (!type || !data) return null;
  try {
    const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
    const ending = type.slice('image/'.length).replace('jpeg', 'jpg');
    const plain = name.replace(/\.\w{3,4}$/, '').slice(0, 80);
    return new File([bytes], plain ? `${plain}.${ending}` : `image.${ending}`, { type });
  } catch {
    return null;
  }
}

const signs = [
  /^#{1,6} \S/m,
  /^\s*[-*+] \S/m,
  /^\s*\d+[.)] \S/m,
  /^\s*(?:```|~~~)/m,
  /^\s*>\s?\S/m,
  /^\s*\|.*\|\s*$/m,
  /\*\*[^\s*][^*\n]*\*\*/,
  /~~\S[^~\n]*~~/,
  /`[^`\n]+`/,
  /!?\[[^\]\n]+\]\([^)\s]+\)/,
  /^(?:-{3,}|\*{3,})$/m,
];
export const looksLikeMarkdown = (text: string) => signs.some((sign) => sign.test(text));

/**
 * Whether the plain text is the better one of the two: when a code editor copied colours along, or when
 * the HTML has no form of its own, and what it says is Markdown.
 */
export function prefersText(html: string, text: string) {
  if (!text.trim()) return false;
  if (!html.trim()) return true;
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  const only = body.children.length === 1 ? (body.children[0] as HTMLElement) : null;
  // VS Code and its relatives.
  if (
    only?.tagName === 'DIV' &&
    /pre/.test(only.style.whiteSpace) &&
    /mono|courier|consol|menlo/i.test(only.style.fontFamily)
  )
    return true;
  if (!looksLikeMarkdown(text)) return false;
  // A file that a browser shows as plain text.
  if (only?.tagName === 'PRE' && only.style.whiteSpace === 'pre-wrap') return true;
  const formed =
    'b, strong, i, em, s, del, a[href], ul, ol, li, table, h1, h2, h3, h4, h5, h6, pre, code, img, input, blockquote, hr, [data-task-state], [style*="mso-list"], [style*="bold"], [style*="font-weight: 7"], [style*="font-weight:7"]';
  return body.querySelector(formed) === null;
}

const slice = (nodes: Node[]) => {
  const open = (node: Node | undefined) => (node?.type.name === 'paragraph' ? 1 : 0);
  return new Slice(Fragment.from(nodes), open(nodes[0]), open(nodes.at(-1)));
};

/** Plain text, read as Markdown if it is. Otherwise each line stays a line. */
export function textToSlice(schema: Schema, text: string, asItIs = false): Slice {
  const plain = text.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '');
  if (!asItIs && looksLikeMarkdown(plain)) {
    const nodes: Node[] = [];
    readMarkdown(schema, plain).doc.forEach((node) => nodes.push(node));
    return slice(nodes);
  }
  const paragraphs = plain.split(/\n[ \t]*\n+/).map((lines) => {
    const inside = lines
      .split('\n')
      .flatMap((line, index) => [
        ...(index > 0 ? [schema.nodes.hardBreak!.create()] : []),
        ...(line ? [schema.text(line.replace(/\t/g, '    '))] : []),
      ]);
    return schema.nodes.paragraph!.create(null, inside);
  });
  return slice(paragraphs);
}
