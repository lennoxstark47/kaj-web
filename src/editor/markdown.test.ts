import type { Node } from '@tiptap/pm/model';
import { DOMParser as FromDom } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import { readMarkdown } from './from-markdown';
import { cleanHtml, looksLikeMarkdown, prefersText, textToSlice } from './paste';
import { plainSchema } from './schema';
import { isSafe, open, writeMarkdown } from './to-markdown';

const schema = plainSchema();
const nothing = open(schema, '');
/** As if all of it was just typed, so nothing is kept from the source. */
const again = (text: string) => writeMarkdown(readMarkdown(schema, text).doc, nothing);
const children = (doc: Node) => {
  const all: Node[] = [];
  doc.forEach((node) => all.push(node));
  return all;
};
const docOf = (nodes: Node[]) => schema.nodes.doc!.create(null, nodes);
/** Changes the blocks of a text, as the editor does. */
const edit = (text: string, change: (blocks: Node[]) => Node[]) => {
  const opened = open(schema, text);
  return writeMarkdown(docOf(change(children(opened.doc))), opened);
};
const para = (text: string) => schema.nodes.paragraph!.create(null, schema.text(text));

/** Written by Claude, by people in the old field, and by phase 15. */
const written = `Setext heading
===
* star lists
* with \`code_here\` and a very_long_name

1) one
2) two
   continued __here__

Two lines
of one paragraph, with <b>HTML</b> and a\\
break.

| Left | Right |
|:-----|------:|
| a \\| b | <br> |

- [ ] open
- [x] done
    - deep

\`\`\`js title="x"
a * b
\`\`\`

<details>
<summary>More</summary>
</details>

See [the docs][1] and note[^n].

[1]: https://example.com "Docs"
[^n]: A footnote.
`;

describe('a text that already exists', () => {
  it('is saved letter for letter when nothing was changed', () => {
    const opened = open(schema, written);
    expect(isSafe(opened)).toBe(true);
    expect(writeMarkdown(opened.doc, opened)).toBe(written);
    // The empty line that the editor keeps at the end.
    const more = docOf([...children(opened.doc), schema.nodes.paragraph!.create()]);
    expect(writeMarkdown(more, opened)).toBe(written);
  });

  it('keeps every other block as it was when one is changed', () => {
    const blocks = children(open(schema, written).doc);
    blocks.forEach((_, index) => {
      const out = edit(written, (all) =>
        all.map((node, at) => (at === index ? para('New.') : node)),
      );
      expect(out).toContain('New.');
      if (index !== 1)
        expect(out).toContain('* star lists\n* with `code_here` and a very_long_name');
      if (index !== 4) expect(out).toContain('| a \\| b | <br> |');
      if (index !== 7) expect(out).toContain('<details>\n<summary>More</summary>\n</details>');
      expect(children(readMarkdown(schema, out).doc)[index]!.textContent).toBe('New.');
    });
  });

  it('is not swallowed by a block that was never closed', () => {
    const out = edit('Text\n\n```\ncode', (all) => [...all, para('After')]);
    expect(out).toBe('Text\n\n```\ncode\n```\n\nAfter');
  });

  it('keeps lists apart that stand next to each other', () => {
    const list = children(readMarkdown(schema, '- new').doc)[0]!;
    const out = edit('- a\n- b\n\nText', (all) => [all[0]!, list, all[1]!]);
    expect(out).toBe('- a\n- b\n\n* new\n\nText');
  });

  it('is not written twice where the parser is unsure', () => {
    const out = edit('[foo]: /url\nbar\n===\n[foo]', (all) => [para('New'), ...all]);
    expect(out.match(/\[foo\]: \/url/g)).toHaveLength(1);
  });

  it('is only edited as source when the editor would lose something', () => {
    expect(isSafe(open(schema, '\\[foo]\n\n[foo]: /url "title"'))).toBe(false);
  });
});

describe('what is written new', () => {
  it.each([
    '# Heading\n\nText with **bold**, *italic*, ~~gone~~ and `code`.',
    '**bold *both*** and ***all***',
    '**`code`** and [a **bold** link](https://example.com "Title")',
    '- a\n  - b\n    1. c\n- d',
    '- [ ] open\n- [x] done\n- plain',
    '3. three\n4. four',
    '- first\n\n  second paragraph\n\n  ```sh\n  npm test\n  ```',
    '> quote\n>\n> - with a list',
    '| a | b |\n| :- | -: |\n| 1<br>2 | `x \\| y` |',
    '```\nplain\n```',
    '![shot \\[1\\].png](kajfile:0f8fad5b-d9cb-469f-a165-70867728950e)',
    'one\\\ntwo',
    '---',
    '**ধাপ** এক\n\n- দুই',
    '😀 **emoji**',
  ])('says the same: %j', (text) => {
    const { doc } = readMarkdown(schema, text);
    expect(readMarkdown(schema, again(text)).doc.eq(doc)).toBe(true);
  });

  it.each([
    'snake_case_name and other_name',
    '2 * 3 * 4 = 24',
    'https://example.com/a_b?c=d&e=f and www.example.com',
    'someone@example.com, [draft] (maybe), 5 < 6 > 4, a|b, ~5 min, #12, 100%!',
    'List<String> and <b>not bold</b>',
    'C:\\Users\\me and \\d+',
    'Done when: it works.',
  ])('has no backslash that is not needed: %s', (text) => {
    const doc = docOf([para(text)]);
    expect(writeMarkdown(doc, nothing)).toBe(text);
  });

  it.each(['- not a list', '1. not a list', '# not a heading', '*not italic*', '[x](y)', '[ ] a'])(
    'stays text where a sign would change it: %s',
    (text) => {
      const out = writeMarkdown(docOf([para(text)]), nothing);
      const [first] = children(readMarkdown(schema, out).doc);
      expect([first!.type.name, first!.textContent]).toEqual(['paragraph', text]);
      expect(first!.childCount).toBe(1);
    },
  );

  it('puts spaces beside bold text, not in it', () => {
    const bold = [schema.marks.bold!.create()];
    const doc = docOf([
      schema.nodes.paragraph!.create(null, [
        schema.text('a'),
        schema.text(' bold ', bold),
        schema.text('b '),
      ]),
    ]);
    expect(writeMarkdown(doc, nothing)).toBe('a **bold** b');
  });
});

describe('text from elsewhere', () => {
  const pasted = (html: string) => {
    const cleaned = cleanHtml(html, () => 'uploading:1');
    const body = new DOMParser().parseFromString(cleaned.html, 'text/html').body;
    return writeMarkdown(FromDom.fromSchema(schema).parse(body), nothing);
  };

  it('from Word: lists in levels, headings, tables with joined cells', () => {
    const item = (level: number, sign: string, text: string) =>
      `<p class=MsoListParagraphCxSpFirst style='text-indent:-18.0pt;mso-list:l0 level${level} lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${sign}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]><span lang=EN-US>${text}<o:p></o:p></span></p>`;
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta name=Generator content="Microsoft Word 15"><style><!-- p {margin:0} --></style></head><body lang=EN-US><!--StartFragment-->
      <h1><b>Refunds<o:p></o:p></b></h1><p class=MsoNormal>Customers get&nbsp;their <b>money</b> back.<o:p></o:p></p><p class=MsoNormal><o:p>&nbsp;</o:p></p>
      ${item(1, '·', 'Show the total')}${item(2, '1.', 'before tax')}${item(2, '2.', 'after tax')}${item(1, '·', 'Send an email')}
      <table class=MsoTableGrid border=1><tr><td colspan=2><p class=MsoNormal><b>Case</b></p></td><td><p class=MsoNormal>Result</p></td></tr><tr><td rowspan=2><p>Early</p></td><td><p>a</p><p>b</p></td><td><ul><li>x</li><li>y</li></ul></td></tr><tr><td>c</td><td>d</td></tr></table><!--EndFragment--></body></html>`;
    expect(pasted(html)).toBe(
      `# Refunds

Customers get their **money** back.

- Show the total
  1. before tax
  2. after tax
- Send an email

| Case | | Result |
| - | - | - |
| Early | a<br>b | • x<br>• y |
| | c | d |`,
    );
  });

  it('from Google Docs: not everything is bold', () => {
    const html = `<meta charset='utf-8'><b style="font-weight:normal;" id="docs-internal-guid-1"><h2 dir="ltr"><span style="font-size:16pt;font-weight:700;">Plan</span></h2><p dir="ltr"><span style="font-weight:400;">Say </span><span style="font-weight:700;">this</span><span style="font-style:italic;"> now</span></p><ul><li dir="ltr" aria-level="1"><p dir="ltr" role="presentation"><span>One</span></p></li><ul><li dir="ltr" aria-level="2"><p><span>Two</span></p></li></ul></ul></b>`;
    expect(pasted(html)).toBe('## Plan\n\nSay **this** *now*\n\n- One\n  - Two');
  });

  it('from Jira: checklists, panels, code and links', () => {
    const html = `<h3 data-pm-slice="1 1 []">Acceptance</h3><div data-node-type="actionList" data-task-list-local-id=""><div data-task-local-id="1" data-task-state="DONE">Log in</div><div data-task-local-id="2" data-task-state="TODO">Log <strong>out</strong></div></div><div data-panel-type="info"><div><p>Mind the date</p></div></div><pre><code class="language-js"><span data-ds--line-number="1">1</span>const a = 1;\nconst b = 2;</code></pre><p>See <a href="https://x.atlassian.net/browse/AB-1" data-card-appearance="inline">AB-1</a></p>`;
    expect(pasted(html)).toBe(
      '### Acceptance\n\n- [x] Log in\n- [ ] Log **out**\n\n> Mind the date\n\n```js\nconst a = 1;\nconst b = 2;\n```\n\nSee [AB-1](https://x.atlassian.net/browse/AB-1)',
    );
  });

  it('from a web page: no pictures from other servers, nothing that runs', () => {
    const html = `<div onclick="x()"><script>alert(1)</script><p>Hi <img src="https://other.example/a.png" alt="Map"> <a href="javascript:alert(1)">there</a></p><iframe src="https://evil.example"></iframe><table><tr><td><p>Only a box</p></td></tr></table></div>`;
    expect(pasted(html)).toBe('Hi [Map](https://other.example/a.png) there\n\nOnly a box');
  });

  it('takes pictures out of the text, and counts those it can not reach', () => {
    const { pictures, lost, html } = cleanHtml(
      `<p><img src="data:image/png;base64,iVBORw0KGgo=" alt="Chart"><img src="file:///C:/Temp/image001.png"></p>`,
      () => 'uploading:7',
    );
    expect(pictures.map(({ name, size }) => [name, size])).toEqual([['Chart.png', 8]]);
    expect(lost).toBe(1);
    expect(html).toContain('uploading:7');
  });

  it('is read as Markdown when it is', () => {
    const slice = textToSlice(schema, '## Plan\r\n- one\r\n- **two**');
    expect(slice.content.childCount).toBe(2);
    expect(looksLikeMarkdown('Dear all,\nthe price is 5 * 3.')).toBe(false);
    const lines = textToSlice(schema, 'Name: Asha\nPhone: 12\n\nThanks');
    expect(
      writeMarkdown(
        docOf(
          children(
            docOf([...Array(lines.content.childCount).keys()].map((n) => lines.content.child(n))),
          ),
        ),
        nothing,
      ),
    ).toBe('Name: Asha\\\nPhone: 12\n\nThanks');
  });

  it('prefers the plain text of a code editor and of a chat without form', () => {
    const code = `<meta charset='utf-8'><div style="color: #ccc;font-family: Menlo, Monaco, 'Courier New', monospace;white-space: pre;"><div><span># Title</span></div></div>`;
    expect(prefersText(code, '# Title')).toBe(true);
    expect(prefersText('<p>- one</p><p>- two</p>', '- one\n- two')).toBe(true);
    expect(prefersText('<ul><li>one</li></ul>', '- one')).toBe(false);
    expect(prefersText('<p>Plain words</p>', 'Plain words')).toBe(false);
  });
});
