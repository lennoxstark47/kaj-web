import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, signIn, test, write } from './helpers';

/* What could be clearer in a new issue: screens 46 and 47, and the switch for a project. */

const headers = { 'x-kaj-request': '1' };
const base = '/api/v1/w/shebok';

/** A project of its own for each test. Nadia manages it. */
async function newProject(page: Page, key: string) {
  await signIn(page, 'nadia');
  const data = { name: `Ticket check ${key}`, key };
  const made = await page.request.post(`${base}/projects`, { headers, data });
  expect(made.ok(), await made.text()).toBe(true);
}
async function openForm(page: Page, key: string) {
  await page.goto(`/w/shebok/${key}/board`);
  await page.getByRole('banner').getByRole('button', { name: 'Create' }).click();
  const dialog = page.getByRole('dialog');
  return {
    dialog,
    title: dialog.getByLabel('Title'),
    description: dialog.getByRole('textbox', { name: 'Description' }),
    panel: dialog.getByRole('region', { name: 'Suggestions' }),
    subtasks: dialog.getByRole('list', { name: 'Subtasks' }),
    create: dialog.getByRole('button', { name: 'Create issue' }),
  };
}
const accessible = async (page: Page) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
};
const rough = 'Give the money back.\n- Show the total\n- Send an email\n- Tell the pharmacy';

test('a badly written issue is made clear with only what the check offers', async ({ page }) => {
  await newProject(page, 'TCA');
  const { dialog, title, description, panel, subtasks, create } = await openForm(page, 'TCA');
  await title.fill('Refunds for cancelled orders');
  await write(description, rough);
  await expect(panel).not.toContainText('Make it clearer');
  await description.blur();
  await expect(panel).toContainText('How will you know it’s finished?');
  await expect(panel).toContainText('This looks like 3 pieces of work');
  await accessible(page);

  await panel.getByRole('button', { name: 'Add line' }).click();
  await expect(description).toBeFocused();
  await expect(panel).not.toContainText('How will you know it’s finished?');
  await expect(panel).toContainText('This looks like 3 pieces of work');
  // The cursor is where the sentence goes on.
  await page.keyboard.type('the customer has the full amount back.');
  await expect(description.getByRole('listitem')).toHaveCount(3);
  await expect(description.locator('> p').last()).toHaveText(
    'Done when: the customer has the full amount back.',
  );
  await panel.getByRole('button', { name: 'Add 3 subtasks' }).click();
  await expect(subtasks.getByRole('listitem')).toHaveText([
    'Show the total',
    'Send an email',
    'Tell the pharmacy',
  ]);
  await expect(panel).toContainText('Clear enough to start');
  await expect(panel.getByRole('status').filter({ hasText: 'Clear enough' })).toHaveCount(1);
  await accessible(page);

  await subtasks.getByRole('button', { name: 'Remove Send an email' }).click();
  await expect(subtasks.getByRole('button', { name: 'Remove Tell the pharmacy' })).toBeFocused();
  await create.click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByText('Refunds for cancelled orders, with 2 subtasks').first(),
  ).toBeVisible();
  await page.getByRole('button', { name: 'View issue' }).click();
  // The description has all three, so look at the links to subtasks.
  const made = (title: string) => page.getByRole('main').getByRole('link', { name: title });
  await expect(made('Show the total')).toBeVisible();
  await expect(made('Tell the pharmacy')).toBeVisible();
  await expect(made('Send an email')).toHaveCount(0);
});

test('an issue is created in one click, without reading a finding', async ({ page }) => {
  await newProject(page, 'TCB');
  const { dialog, title, description, panel, create } = await openForm(page, 'TCB');
  await title.fill('Improve it');
  await write(description, 'Make it better, etc.');
  // Leaving the description asks for the check, and its answer must not move the button.
  const before = await create.boundingBox();
  await description.blur();
  await expect(panel).toContainText('can mean many things');
  expect(await create.boundingBox()).toEqual(before);
  await description.focus();
  await create.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Improve it', { exact: false }).first()).toBeVisible();
});

test('a button stays under the mouse while it is pressed', async ({ page }) => {
  await newProject(page, 'TCF');
  const { title, description, panel, subtasks } = await openForm(page, 'TCF');
  await title.fill('Refunds for cancelled orders');
  await write(description, rough);
  await description.blur();
  await panel.getByRole('button', { name: 'Add line' }).click();
  await page.keyboard.type('the money is back.');
  // Slowly, so that an answer would come between down and up.
  let asked = 0;
  page.on('request', (request) => (asked += Number(request.url().endsWith('/ticket-check'))));
  const button = panel.getByRole('button', { name: 'Add 3 subtasks' });
  const before = (await button.boundingBox())!;
  await page.mouse.move(before.x + 20, before.y + 10);
  await page.mouse.down();
  await expect(description).not.toBeFocused();
  await page.waitForTimeout(600);
  expect(asked).toBe(0);
  expect(await button.boundingBox()).toEqual(before);
  await page.mouse.up();
  await expect(subtasks.getByRole('listitem')).toHaveCount(3);
  await expect(panel).toContainText('Clear enough to start');
  expect(asked).toBeGreaterThan(0);
});

test('an issue is created although the check fails or never answers', async ({ page }) => {
  await newProject(page, 'TCC');
  for (const [name, answer] of [
    ['Broken check', 'fail'],
    ['Slow check', 'wait'],
  ] as const) {
    await page.route('**/ticket-check', (route) =>
      answer === 'fail' ? route.fulfill({ status: 500, body: '{}' }) : undefined,
    );
    const { dialog, title, description, panel, create } = await openForm(page, 'TCC');
    await title.fill(name);
    await write(description, 'Short');
    await description.blur();
    await expect(panel).not.toContainText('Make it clearer');
    await create.click();
    await expect(dialog).toBeHidden();
    await page.unroute('**/ticket-check');
  }
});

test('everything works with the keyboard, and the focus is never lost', async ({ page }) => {
  await newProject(page, 'TCD');
  const { title, description, panel, subtasks } = await openForm(page, 'TCD');
  await title.fill('Improve refunds');
  await write(description, rough);
  await description.press('Tab');
  await expect(panel).toContainText('“improve” can mean many things');
  const group = panel.getByRole('group');

  await panel.getByRole('button', { name: 'Show the word' }).press('Enter');
  await expect(title).toBeFocused();
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('Improve');

  await panel
    .getByRole('button', { name: 'Dismiss: “improve” can mean many things' })
    .press('Enter');
  await expect(group).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(panel.getByRole('button', { name: 'Add line' })).toBeFocused();
  await panel.getByRole('button', { name: 'Add 3 subtasks' }).press('Space');
  await expect(group).toBeFocused();
  for (const name of ['Show the total', 'Send an email', 'Tell the pharmacy']) {
    await subtasks.getByRole('button', { name: `Remove ${name}` }).press('Enter');
  }
  await expect(subtasks).toBeHidden();
  await expect(description).toBeFocused();

  // What was dismissed stays away, also after the text has changed.
  await page.keyboard.type('\nImprove it.');
  await description.press('Tab');
  await expect(panel).toContainText('pieces of work');
  await expect(panel).not.toContainText('can mean many things');
});

test('a project manager turns the check off, and history says so', async ({ page }) => {
  await newProject(page, 'TCE');
  await page.goto('/w/shebok/TCE/settings/rules');
  const toggle = page.getByRole('switch', { name: 'Say what could be clearer' });
  await expect(toggle).toBeChecked();
  await accessible(page);
  await toggle.click();
  await expect(page.getByText('The check of new issues is off').first()).toBeVisible();
  await expect(toggle).not.toBeChecked();
  const { title, description, panel, create } = await openForm(page, 'TCE');
  await title.fill('Improve it');
  await write(description, 'Etc.');
  await description.blur();
  await expect(panel).toContainText('Nothing is finished in Ticket check TCE yet');
  await expect(panel).not.toContainText('clearer');
  await create.click();
  await page.goto('/w/shebok/TCE/activity');
  await expect(page.getByRole('main')).toContainText('turned the check of new issues off');
});
