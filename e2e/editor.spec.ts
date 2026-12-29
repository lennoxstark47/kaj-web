import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, paste, signIn, test, write } from './helpers';

/* The editor of descriptions and comments, and files on issues. */

const headers = { 'x-kaj-request': '1' };
const base = '/api/v1/w/shebok';

type Issue = { key: string; description: string; attachments: { id: string; name: string }[] };
async function openIssue(page: Page, fields: object = {}) {
  const made = await page.request.post(`${base}/issues`, {
    headers,
    data: { project: 'PHR', type: 'task', title: 'Written well', ...fields },
  });
  expect(made.status(), await made.text()).toBe(201);
  const { key } = (await made.json()) as Issue;
  await page.goto(`/w/shebok/PHR/issues/${key}`);
  return key;
}
const read = async (page: Page, key: string) =>
  (await (await page.request.get(`${base}/issues/${key}`)).json()) as Issue;
async function edit(page: Page) {
  await page
    .getByRole('button', { name: /^(Edit|Add a) description$/ })
    .first()
    .click();
  const field = page.getByRole('textbox', { name: 'Description' });
  await expect(field).toBeFocused();
  return field;
}
const save = async (page: Page) => {
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Description' })).toBeHidden();
};
const accessible = async (page: Page) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
};
/** A picture that a browser can show, with as many bytes after it as wanted. */
const picture = (more = 0) =>
  Buffer.concat([
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    ),
    Buffer.alloc(more, 1),
  ]);
const shot = (more = 0) => ({ name: 'image.png', type: 'image/png', data: picture(more) });
const loaded = (image: Locator) =>
  expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
/** Files from the computer, let go over an element. */
const drop = async (to: Locator, name: string, text: string) => {
  const data = await to.page().evaluateHandle(
    ([name, text]) => {
      const all = new DataTransfer();
      all.items.add(new File([text!], name!));
      return all;
    },
    [name, text],
  );
  const box = (await to.boundingBox())!;
  const at = { dataTransfer: data, clientX: box.x + 20, clientY: box.y + 10 };
  await to.dispatchEvent('dragover', at);
  await to.dispatchEvent('drop', at);
};

test('what is typed as Markdown is formatted, and kept as Markdown', async ({ page }) => {
  await signIn(page, 'arif');
  const key = await openIssue(page);
  const field = await edit(page);
  const lines = [
    '# Refunds',
    'Pay **all** of it *back* with `refund_job`, not ~~half~~.',
    '- one',
    'two',
    '',
    '[ ] tick me',
    '[x] done',
  ];
  for (const line of lines) {
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.press('Enter');
  await page.keyboard.type('> said Asha');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('| Case | Result |');
  await page.keyboard.press('Enter');
  await page.keyboard.type('|---|---|');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Early');
  await page.keyboard.press('Tab');
  await page.keyboard.type('All');
  await expect(field.getByRole('table')).toBeVisible();
  await accessible(page);
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(field).toBeHidden();
  expect((await read(page, key)).description).toBe(
    [
      '# Refunds',
      'Pay **all** of it *back* with `refund_job`, not ~~half~~.',
      '- one\n- two',
      '* [ ] tick me\n* [x] done',
      '> said Asha',
      '| Case | Result |\n| - | - |\n| Early | All |',
    ].join('\n\n'),
  );
  await accessible(page);
});

test('every button works with the keyboard, and the source can be edited', async ({ page }) => {
  await signIn(page, 'arif');
  const key = await openIssue(page);
  const field = await edit(page);
  const tools = page.getByRole('toolbar', { name: 'Description, format' });
  await page.keyboard.type('Something to do');
  // One stop for Tab, and then the arrow keys.
  await page.keyboard.press('Shift+Tab');
  await expect(tools.getByRole('button', { name: /^Text style/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Heading 2' }).press('Enter');
  await expect(field.getByRole('heading', { level: 2 })).toHaveText('Something to do');
  await expect(field).toBeFocused();
  await page.keyboard.press('Enter');
  for (const name of ['Bold', 'Italic', 'Strikethrough', 'Code']) {
    await tools.getByRole('button', { name, exact: true }).click();
    await page.keyboard.type(name);
    await tools.getByRole('button', { name, exact: true }).click();
    await page.keyboard.type(' ');
  }
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+Shift+9');
  await page.keyboard.type('first');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('inside');
  await page.keyboard.press('ControlOrMeta+Alt+Enter');
  await expect(field.getByRole('checkbox', { name: 'Done', exact: true })).toHaveCount(1);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('See ');
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Address').fill('javascript:alert(1)');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Enter an address')).toBeVisible();
  await page.getByLabel('Address').fill('example.com/a');
  await page.getByLabel('Text', { exact: true }).fill('the page');
  await page.keyboard.press('Enter');
  await expect(field).toBeFocused();
  await page.keyboard.type(' too');
  await tools.getByRole('button', { name: 'Divider' }).click();
  await tools.getByRole('button', { name: 'Code block' }).click();
  await page.keyboard.type('a * b');

  await page.getByRole('button', { name: 'Markdown' }).click();
  const source = page.getByRole('textbox', { name: 'Description' });
  await expect(source).toHaveValue(
    [
      '## Something to do',
      '**Bold** *Italic* ~~Strikethrough~~ `Code`',
      '- [ ] first\n  - [x] inside',
      'See [the page](https://example.com/a) too',
      '---',
      '```\na * b\n```',
    ].join('\n\n'),
  );
  await source.fill('Only **this**');
  await page.getByRole('button', { name: 'Markdown' }).click();
  await expect(field.locator('strong')).toHaveText('this');
  await save(page);
  expect((await read(page, key)).description).toBe('Only **this**');
});

test('one changed word leaves the rest of a description exactly as it was', async ({ page }) => {
  await signIn(page, 'arif');
  const before =
    '* star\n* list\n\nChange me\n\n| a|b |\n|---|:-:|\n| 1 | snake_case |\n\n<details>\n<b>raw</b>\n</details>\n';
  const key = await openIssue(page, { description: before });
  // Pressing the text itself opens it too.
  await page.getByText('Change me').click();
  const field = page.getByRole('textbox', { name: 'Description' });
  await field.getByText('Change me').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' now');
  await save(page);
  expect((await read(page, key)).description).toBe(before.replace('Change me', 'Change me now'));
});

test('a checklist is ticked without opening the editor', async ({ page }) => {
  await signIn(page, 'arif');
  const key = await openIssue(page, {
    description: 'Do:\n\n- [ ] one\n- [ ] two\n  - [ ] three\n',
  });
  await page.getByRole('checkbox').nth(2).click();
  await expect(page.getByRole('checkbox', { name: 'Done', exact: true })).toHaveCount(1);
  await expect
    .poll(async () => (await read(page, key)).description)
    .toBe('Do:\n\n- [ ] one\n- [ ] two\n  - [x] three\n');
});

test('a tick shows at once, also while it is being saved', async ({ page }) => {
  await signIn(page, 'arif');
  const key = await openIssue(page, { description: '- [ ] one\n- [ ] two\n' });
  let answer = () => {};
  const waiting = new Promise<void>((resolve) => (answer = resolve));
  await page.route(`**/issues/${key}`, async (route) => {
    if (route.request().method() === 'PATCH') await waiting;
    await route.continue();
  });
  const [first, second] = [page.getByRole('checkbox').first(), page.getByRole('checkbox').nth(1)];
  await first.click();
  await expect(first).toBeChecked();
  await expect(second).not.toBeChecked();
  answer();
  await expect(first).toBeEnabled();
  await expect(first).toBeChecked();
  await second.click();
  await expect(second).toBeChecked();
  await expect.poll(async () => (await read(page, key)).description).toBe('- [x] one\n- [x] two\n');
});

test("a tick that can't be saved is taken back", async ({ page }) => {
  await signIn(page, 'arif');
  const key = await openIssue(page, { description: '- [ ] one\n' });
  await page.route(`**/issues/${key}`, (route) =>
    route.request().method() === 'PATCH' ? route.abort() : route.continue(),
  );
  await page.getByRole('checkbox').click();
  await expect(page.getByRole('region', { name: 'Description' }).getByRole('alert')).toBeVisible();
  await expect(page.getByRole('checkbox')).not.toBeChecked();
});

test('selected words become a link, and stay one', async ({ page }) => {
  await signIn(page, 'arif');
  const key = await openIssue(page, { description: 'See the page' });
  const field = await edit(page);
  const link = page
    .getByRole('toolbar', { name: 'Description, format' })
    .getByRole('button', { name: 'Link' });
  await field.getByText('See the page').dblclick();
  const word = await page.evaluate(() => getSelection()!.toString().trim());
  await link.click();
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue(word);
  await page.getByLabel('Address').fill('https://example.com');
  await page.getByRole('button', { name: 'Add link' }).click();
  await expect(field.getByRole('link', { name: word })).toBeVisible();
  // Another address for it, with the cursor somewhere in the link.
  await field.getByRole('link', { name: word }).click();
  await link.click();
  await page.getByLabel('Address').fill('https://example.com/b');
  await page.getByRole('button', { name: 'Save link' }).click();
  // What is written after it isn't part of it.
  await expect(field).toBeFocused();
  await page.keyboard.type('!');
  await save(page);
  expect((await read(page, key)).description).toBe(
    'See the page'.replace(word, `[${word}](https://example.com/b)!`),
  );
});

test('a large screenshot is pasted, shown, opened and deleted', async ({ page }) => {
  await signIn(page, 'arif');
  const key = await openIssue(page, { description: 'Look here:' });
  const field = await edit(page);
  await field.getByText('Look here:').click();
  await page.keyboard.press('End');
  await paste(field, { files: [shot(9_000_000)] });
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await expect(field.getByRole('img')).toBeVisible();
  await loaded(field.getByRole('img'));
  await page.keyboard.type('And below.');
  await save(page);
  const { description, attachments } = await read(page, key);
  const [file] = attachments;
  expect(file!.name).toMatch(/^Screenshot \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.png$/);
  expect(description).toBe(`Look here:\n\n![${file!.name}](kajfile:${file!.id})\n\nAnd below.`);

  const text = page.getByRole('region', { name: 'Description' });
  await loaded(text.getByRole('img'));
  await text.getByRole('button', { name: /^Open Screenshot/ }).click();
  const preview = page.getByRole('dialog', { name: file!.name });
  await loaded(preview.getByRole('img'));
  await accessible(page);
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();

  const files = page.getByRole('region', { name: 'Attachments' });
  await expect(files).toContainText('9.0 MB, Arif Hossain');
  await files.getByRole('button', { name: /^Delete/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete file' }).click();
  await expect(files).toBeHidden();
  await page.reload();
  await expect(text).toContainText('isn’t available');
  await expect(page.getByRole('region', { name: 'Activity' })).toContainText('deleted a file');
});

test('files are attached by button, by dropping and by pasting beside the text', async ({
  page,
}) => {
  await signIn(page, 'arif');
  const key = await openIssue(page);
  const names = ['রিপোর্ট ১ [final] (2).pdf', 'page.html'];
  await page
    .getByLabel('Choose files to attach')
    .first()
    .setInputFiles([
      { name: names[0]!, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') },
      { name: names[1]!, mimeType: 'text/html', buffer: Buffer.from('<script>alert(1)</script>') },
      { name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') },
      { name: 'cat.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') },
    ]);
  const files = page.getByRole('region', { name: 'Attachments' });
  await expect(files).toContainText("Kaj doesn't take .exe files.");
  await expect(files).toContainText("This isn't really a .png file");
  await files.getByRole('button', { name: 'Dismiss setup.exe' }).click();
  await files.getByRole('button', { name: 'Dismiss cat.png' }).click();
  await drop(page.getByRole('heading', { level: 1 }), 'dropped.csv', 'a,b');
  await paste(page.getByRole('heading', { level: 1 }), { files: [shot()] });
  await expect(files.getByRole('listitem')).toHaveCount(4);
  await accessible(page);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    files.getByRole('link', { name: 'page.html', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('page.html');

  // Into the text, as a link with its name.
  const field = await edit(page);
  await drop(field, 'notes [1].txt', 'text');
  await expect(field.getByRole('link', { name: 'notes [1].txt' })).toBeVisible();
  await save(page);
  const saved = await read(page, key);
  expect(saved.description).toMatch(/^\[notes \\?\[1\\?\]\.txt\]\(kajfile:[0-9a-f-]{36}\)$/);
  expect(saved.attachments.map(({ name }) => name)).toEqual(
    expect.arrayContaining([...names, 'dropped.csv', 'notes [1].txt']),
  );
  await expect(
    page.getByRole('region', { name: 'Description' }).getByRole('link', { name: 'notes [1].txt' }),
  ).toBeVisible();
});

test('an issue is created with a picture in its description', async ({ page }) => {
  await signIn(page, 'arif');
  await page.goto('/w/shebok/PHR/board');
  await page.getByRole('banner').getByRole('button', { name: 'Create' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create issue' });
  await dialog.getByLabel('Title').fill('With two pictures');
  const field = dialog.getByRole('textbox', { name: 'Description' });
  await write(field, '## Seen\n- on the phone');
  await paste(field, { files: [shot(), shot(5_000_000)] });
  await expect(field.getByRole('img')).toHaveCount(2);
  const files = dialog.getByRole('list', { name: 'Attached files' });
  await expect(files.getByRole('listitem')).toHaveCount(2);
  await accessible(page);
  // Taking one away takes it out of the text too.
  await files
    .getByRole('button', { name: /^Delete/ })
    .first()
    .click();
  await expect(field.getByRole('img')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Create issue' }).click();
  await page.getByRole('button', { name: 'View issue' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('With two pictures');
  await loaded(page.getByRole('region', { name: 'Description' }).getByRole('img'));
  await expect(page.getByRole('region', { name: 'Attachments' }).getByRole('listitem')).toHaveCount(
    1,
  );
});

test('text from Word keeps its form, and comments have the same editor', async ({ page }) => {
  await signIn(page, 'arif');
  await openIssue(page);
  const field = page.getByRole('textbox', { name: 'Add a comment' });
  await field.click();
  await expect(page.getByRole('toolbar', { name: 'Add a comment, format' })).toBeVisible();
  const item = (sign: string, text: string) =>
    `<p class=MsoListParagraph style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>${sign}</span>${text}<o:p></o:p></p>`;
  await paste(field, {
    text: 'Plan',
    html: `<html><body><!--StartFragment--><h2>Plan</h2>${item('·', 'One')}${item('·', '<b>Two</b>')}<table><tr><td>A</td><td>B</td></tr><tr><td>1</td><td>2</td></tr></table><!--EndFragment--></body></html>`,
    // Word sends a picture of the text along.
    files: [shot()],
  });
  await expect(field.getByRole('img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add comment' }).click();
  const comment = page.getByRole('region', { name: 'Activity' }).getByRole('listitem').first();
  await expect(comment.getByRole('listitem')).toHaveText(['One', 'Two']);
  await expect(comment.getByRole('table')).toBeVisible();
  await expect(field).toHaveText('');
});

test('a viewer opens files, and can not add or delete them', async ({ page, browser }) => {
  await signIn(page, 'priya');
  const made = await page.request.post(`${base}/issues`, {
    headers,
    data: { project: 'MED', type: 'task', title: 'For Farah', description: '- [ ] theirs' },
  });
  const { key } = (await made.json()) as Issue;
  await page.goto(`/w/shebok/MED/issues/${key}`);
  await page.getByLabel('Choose files to attach').first().setInputFiles({
    name: 'plan.png',
    mimeType: 'image/png',
    buffer: picture(),
  });
  await expect(page.getByRole('button', { name: 'Delete plan.png' })).toBeVisible();

  const farah = await (await browser.newContext()).newPage();
  await signIn(farah, 'farah');
  await farah.goto(`/w/shebok/MED/issues/${key}`);
  const files = farah.getByRole('region', { name: 'Attachments' });
  await files.getByRole('button', { name: 'plan.png' }).click();
  await loaded(farah.getByRole('dialog').getByRole('img'));
  await farah.keyboard.press('Escape');
  await expect(files.getByRole('button', { name: /Delete|Add/ })).toHaveCount(0);
  await expect(farah.getByRole('button', { name: 'Attach', exact: true })).toHaveCount(0);
  await expect(farah.getByRole('checkbox', { name: 'Not done' })).toBeDisabled();
  const comment = farah.getByRole('textbox', { name: 'Add a comment' });
  await comment.click();
  await paste(comment, { files: [shot()] });
  await expect(farah.getByRole('alert')).toHaveText('Files can’t be added here.');
});
