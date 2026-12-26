import type { Page } from '@playwright/test';
import { chooseWithEnter, expect, restingBox, signIn, test } from './helpers';

/** Each test uses its own project, because they run at the same time. */
async function newProject(page: Page, key: string, titles: string[]) {
  const headers = { 'x-kaj-request': '1' };
  const post = async (path: string, data: object) => {
    const response = await page.request.post(`/api/v1/w/shebok${path}`, { headers, data });
    expect(response.status(), await response.text()).toBe(201);
    return (await response.json()) as { key: string };
  };
  await post('/projects', { name: `Settings ${key}`, key });
  for (const title of titles) await post('/issues', { project: key, type: 'task', title });
}

const column = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const cards = (page: Page, name: string) => column(page, name).locator('[data-card]');
const card = (page: Page, key: string) => page.locator(`[data-card="${key}"]`);
const said = (page: Page) => page.locator('[data-board-status]');
const area = (page: Page, name: string) => page.getByRole('list', { name, exact: true });

/** Builds Backlog, Doing (In progress and Blocked), Review, Done with the keyboard only. */
async function shapeWithKeyboard(page: Page, key: string) {
  await page.goto(`/w/shebok/${key}/settings/board`);
  await expect(page.getByRole('region', { name: 'To do', exact: true })).toBeVisible();

  // A new status, Blocked.
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Add status' }).focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.getByRole('textbox', { name: 'Name' }).fill('Blocked');
  await chooseWithEnter(page, 'Category', 'In progress');
  await dialog.getByRole('button', { name: 'Add status' }).press('Enter');
  await expect(dialog).toBeHidden();
  // Closing gives the button back the focus, which would otherwise close the next menu again.
  await expect(page.getByRole('button', { name: 'Add status' })).toBeFocused();
  await expect(page.getByRole('row', { name: /Blocked/ })).toBeVisible();

  // Rename the four columns.
  for (const [was, now] of [
    ['To do', 'Backlog'],
    ['In progress', 'Doing'],
    ['In review', 'Review'],
  ] as const) {
    await page
      .getByRole('button', { name: `Actions for ${was}`, exact: true })
      .first()
      .press('Enter');
    await page.getByRole('menuitem', { name: 'Rename column' }).press('Enter');
    await expect(dialog).toBeVisible();
    await page.getByRole('textbox', { name: 'Name' }).fill(now);
    await page.getByRole('button', { name: 'Save name' }).press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('region', { name: now, exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: `Actions for ${now}`, exact: true }).first(),
    ).toBeFocused();
  }

  // Blocked joined the first column. Move it to Doing.
  await page.getByRole('button', { name: 'Actions for Blocked' }).first().press('Enter');
  await page.getByRole('menuitem', { name: 'Move to column' }).press('ArrowRight');
  await page.getByRole('menuitemradio', { name: 'Doing' }).press('Enter');
  await expect(column(page, 'Doing').getByText('Blocked')).toBeVisible();
  await expect(page.getByRole('menu')).toHaveCount(0);

  // A card limit on Doing.
  await page.getByRole('button', { name: 'Actions for Doing' }).press('Enter');
  await page.getByRole('menuitem', { name: 'Card limits' }).press('Enter');
  await expect(dialog).toBeVisible();
  await page.getByRole('textbox', { name: 'Smallest' }).fill('1');
  await page.getByRole('textbox', { name: 'Largest' }).fill('2');
  await page.getByRole('button', { name: 'Save limits' }).press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Actions for Doing' })).toBeFocused();
  await expect(column(page, 'Doing').getByText('1 to 2 cards')).toBeVisible();

  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/board-settings') && r.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Save changes' }).press('Enter');
  expect((await saved).status()).toBe(200);
  await expect(page.getByText('Board saved').first()).toBeVisible();
}

test('a project manager builds a board with the keyboard only, and it holds', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'BSS', ['Alpha', 'Beta', 'Gamma']);
  await shapeWithKeyboard(page, 'BSS');

  await page.reload();
  await expect(page.getByRole('region', { name: 'Backlog', exact: true })).toBeVisible();
  await expect(column(page, 'Doing').getByText('In progress')).toBeVisible();
  await expect(column(page, 'Doing').getByText('Blocked')).toBeVisible();

  await page.goto('/w/shebok/BSS/board');
  await expect(column(page, 'Backlog')).toBeVisible();
  await expect(column(page, 'Doing')).toBeVisible();
  await expect(column(page, 'Review')).toBeVisible();
  await expect(cards(page, 'Backlog')).toHaveCount(3);
});

test('a card moves to the second status of a column, by mouse and by keyboard', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'BST', ['Alpha', 'Beta']);
  await shapeWithKeyboard(page, 'BST');
  await page.goto('/w/shebok/BST/board');
  await expect(cards(page, 'Backlog')).toHaveCount(2);

  // By keyboard: right twice is In progress, then Blocked.
  const link = page.getByRole('link', { name: 'Alpha' });
  await link.focus();
  await page.keyboard.press('Space');
  await expect(said(page)).toContainText('Picked up BST-1. Backlog, position 1 of 2.');
  await page.keyboard.press('ArrowRight');
  await expect(said(page)).toHaveText('Doing, In progress, position 1 of 1.');
  await page.keyboard.press('ArrowRight');
  await expect(said(page)).toHaveText('Doing, Blocked, position 1 of 1.');
  await expect(area(page, 'Doing, Blocked').locator('[data-line]')).toBeVisible();
  const moved = page.waitForResponse((r) => r.url().endsWith('/BST-1/move'));
  await page.keyboard.press('Space');
  await expect(said(page)).toHaveText('Moved BST-1 to Doing, Blocked, position 1 of 1.');
  expect((await moved).status()).toBe(200);
  await expect(cards(page, 'Doing')).toHaveCount(1);
  await page.reload();
  await expect(cards(page, 'Doing')).toHaveCount(1);
  // Doing shows two statuses, so its card says which one. Backlog shows one, so its card doesn't.
  await expect(card(page, 'BST-1').getByText('Blocked')).toBeVisible();
  await expect(card(page, 'BST-2').getByText('To do')).toHaveCount(0);
  // Over its smallest now, so the column says nothing.
  await expect(column(page, 'Doing').getByText('cards, ')).toHaveCount(0);

  // By mouse: the second card into In progress, the first area of the same column.
  const target = (await column(page, 'Doing').boundingBox())!;
  const from = await restingBox(card(page, 'BST-2'));
  await page.mouse.move(from.x + from.width / 2, from.y + 14);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + 24, { steps: 3 });
  await page.mouse.move(target.x + 100, target.y + 70, { steps: 10 });
  await expect(area(page, 'Doing, In progress')).toBeVisible();
  await expect(area(page, 'Doing, In progress').locator('[data-line]')).toBeVisible();
  const second = page.waitForResponse((r) => r.url().endsWith('/BST-2/move'));
  await page.mouse.up();
  expect((await second).status()).toBe(200);
  await expect(cards(page, 'Doing')).toHaveCount(2);
  await page.reload();
  await expect(cards(page, 'Doing')).toHaveCount(2);
  await expect(card(page, 'BST-2').getByText('In progress')).toBeVisible();
  await expect(cards(page, 'Backlog')).toHaveCount(0);
  // Both cards are in Doing, so it is over its largest of 2? No: exactly 2, which is within.
  await expect(column(page, 'Doing').getByText('cards, ')).toHaveCount(0);

  // A third card makes it say so.
  const headers = { 'x-kaj-request': '1' };
  await page.request.post('/api/v1/w/shebok/issues', {
    headers,
    data: { project: 'BST', type: 'task', title: 'Gamma' },
  });
  await page.goto('/w/shebok/BST/board');
  await expect(cards(page, 'Backlog')).toHaveCount(1);
  const link3 = page.getByRole('link', { name: 'Gamma' });
  await link3.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(column(page, 'Doing').getByText('3 cards, limit 2')).toBeVisible();
});

test('a status off the board keeps its issues out of it, and says how many', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'BSO', ['Alpha', 'Beta']);
  await page.goto('/w/shebok/BSO/settings/board');
  await expect(page.getByRole('region', { name: 'To do', exact: true })).toBeVisible();

  // Take In review off the board, then put an issue in it.
  await column(page, 'In review')
    .getByRole('button', { name: 'Actions for In review' })
    .last()
    .click();
  await page.getByRole('menuitem', { name: 'Move to column' }).hover();
  await page.getByRole('menuitemradio', { name: 'Not on the board' }).click();
  await expect(column(page, 'In review').getByText('No status. Nothing shows here.')).toBeVisible();
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/board-settings') && r.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await saved).status()).toBe(200);

  await page.goto('/w/shebok/BSO/issues/BSO-1');
  await page.getByRole('button', { name: /Status/ }).click();
  await page.getByRole('menuitemradio', { name: 'In review' }).click();
  // Saved. Leaving the page before that would cancel it.
  await expect(page.getByRole('button', { name: /In review/ })).toBeVisible();
  await page.goto('/w/shebok/BSO/board');
  await expect(page.getByText('1 issue is in statuses that aren’t on this board.')).toBeVisible();
  await expect(page.locator('[data-card]')).toHaveCount(1);
  await page.getByRole('link', { name: 'View it' }).click();
  await expect(page).toHaveURL(/\/issues\?status=In\+review/);
  await expect(page.getByRole('link', { name: 'Alpha' })).toBeVisible();
});

test('removing a status asks where its issues go, and history says who moved them', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'BSR', ['Alpha']);
  await page.goto('/w/shebok/BSR/issues/BSR-1');
  await page.getByRole('button', { name: /Status/ }).click();
  await page.getByRole('menuitemradio', { name: 'In review' }).click();
  await expect(page.getByRole('button', { name: /In review/ })).toBeVisible();

  await page.goto('/w/shebok/BSR/settings/board');
  await column(page, 'In review')
    .getByRole('button', { name: 'Actions for In review' })
    .last()
    .click();
  await page.getByRole('menuitem', { name: 'Remove status' }).click();
  await expect(page.getByText('1 issue is in In review. Choose where they go.')).toBeVisible();
  await page.getByLabel('Move them to').click();
  await page.getByRole('option', { name: /^In progress/ }).click();
  await page.getByRole('button', { name: 'Remove status' }).click();
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/board-settings') && r.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await saved).status()).toBe(200);

  await page.goto('/w/shebok/BSR/issues/BSR-1');
  await expect(page.getByRole('button', { name: /In progress/ })).toBeVisible();
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByText('Priya Sen').first()).toBeVisible();
  await expect(page.getByText('In review').first()).toBeVisible();
});

test('Escape puts a lifted card back, and the focus stays on it', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'BSK', ['Alpha', 'Beta']);
  await shapeWithKeyboard(page, 'BSK');
  await page.goto('/w/shebok/BSK/board');

  const link = page.getByRole('link', { name: 'Alpha' });
  await link.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await expect(said(page)).toHaveText('Doing, In progress, position 1 of 1.');
  await page.keyboard.press('Escape');
  await expect(said(page)).toContainText('BSK-1 is back in Backlog');
  // Cancelling draws the column again, so the card's link is a new element: focus has to follow.
  await expect(link).toBeFocused();
  await expect(cards(page, 'Backlog')).toHaveCount(2);
  await expect(cards(page, 'Doing')).toHaveCount(0);
});

test('an empty name saves nothing, and the last Done status stays', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'BSD', []);
  await page.goto('/w/shebok/BSD/settings/board');
  const dialog = page.getByRole('dialog');
  await expect(page.getByRole('region', { name: 'To do', exact: true })).toBeVisible();

  // The last of each is the statuses table; the first is the column of the same name.
  await page.getByRole('button', { name: 'Actions for To do', exact: true }).last().press('Enter');
  await page.getByRole('menuitem', { name: 'Rename status' }).press('Enter');
  await expect(dialog).toBeVisible();
  await page.getByRole('textbox', { name: 'Name' }).fill('   ');
  await expect(dialog.getByRole('button', { name: 'Save name' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Name' }).fill('Ready');
  await dialog.getByRole('button', { name: 'Save name' }).press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('row', { name: /Ready/ })).toBeVisible();

  // Done is the only status of its category, so it can't be removed at all.
  await page.getByRole('button', { name: 'Actions for Done', exact: true }).last().press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Remove status' })).toBeDisabled();
  await expect(page.getByText('A project keeps at least one Done status.')).toBeVisible();
});

test('issues on their way to a status that is removed next are asked about again', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'BSX', ['Alpha']);
  await page.goto('/w/shebok/BSX/issues/BSX-1');
  await page.getByRole('button', { name: /^Status/ }).click();
  await page.getByRole('menuitemradio', { name: 'In progress' }).click();
  await expect(page.getByRole('button', { name: 'Status: In progress' })).toBeVisible();

  await page.goto('/w/shebok/BSX/settings/board');
  const remove = async (name: string, to: string) => {
    await page
      .getByRole('row', { name: new RegExp(`^${name}`) })
      .getByRole('button', { name: `Actions for ${name}` })
      .click();
    await page.getByRole('menuitem', { name: 'Remove status' }).click();
    const dialog = page.getByRole('dialog', { name: `Remove ${name}?` });
    await dialog.getByRole('combobox', { name: 'Move them to' }).click();
    await page.getByRole('option', { name: new RegExp(`^${to}`) }).click();
    await dialog.getByRole('button', { name: 'Remove status' }).click();
    await expect(dialog).toBeHidden();
  };
  await remove('In progress', 'In review');
  // In review has no issues of its own, but one is on its way there.
  await remove('In review', 'Done');
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/board-settings') && r.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await saved).status()).toBe(200);
  await page.goto('/w/shebok/BSX/issues/BSX-1');
  await expect(page.getByRole('button', { name: 'Status: Done' })).toBeVisible();
});
