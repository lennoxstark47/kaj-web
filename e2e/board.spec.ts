import type { Locator, Page } from '@playwright/test';
import { expect, restingBox, signIn, test } from './helpers';

/** Each test uses its own project, because they run at the same time. */
async function newProject(page: Page, key: string, titles: string[]) {
  const headers = { 'x-kaj-request': '1' };
  const post = async (path: string, data: object) => {
    const response = await page.request.post(`/api/v1/w/shebok${path}`, { headers, data });
    expect(response.status(), await response.text()).toBe(201);
    return (await response.json()) as { key: string };
  };
  await post('/projects', { name: `Board ${key}`, key });
  for (const title of titles) await post('/issues', { project: key, type: 'task', title });
}
const column = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const cards = (page: Page, name: string) => column(page, name).locator('[data-card]');
const keysIn = (page: Page, name: string) =>
  cards(page, name).evaluateAll((all) => all.map((card) => (card as HTMLElement).dataset.card));
const card = (page: Page, key: string) => page.locator(`[data-card="${key}"]`);
const said = (page: Page) => page.locator('[data-board-status]');

async function drag(page: Page, from: Locator, x: number, y: number, release = true) {
  const box = await restingBox(from);
  await page.mouse.move(box.x + box.width / 2, box.y + 14);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 10, box.y + 24, { steps: 3 });
  await page.mouse.move(x, y, { steps: 10 });
  if (release) await page.mouse.up();
}

test('a card moves by mouse, and a second browser shows it within 10 seconds', async ({
  page,
  browser,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'MSE', ['One', 'Two', 'Three']);
  await page.goto('/w/shebok/MSE/board');
  await expect(cards(page, 'To do')).toHaveCount(3);
  const other = await (await browser.newContext()).newPage();
  await signIn(other, 'priya');
  await other.goto('/w/shebok/MSE/board');
  await expect(cards(other, 'To do')).toHaveCount(3);
  await other.evaluate(() => {
    const seen = window as unknown as { slid: string[] };
    seen.slid = [];
    Element.prototype.animate = new Proxy(Reflect.get(Element.prototype, 'animate'), {
      apply(animate, card: HTMLElement, args) {
        seen.slid.push(card.dataset.card ?? '');
        return Reflect.apply(animate, card, args) as Animation;
      },
    });
  });

  const target = (await column(page, 'In review').boundingBox())!;
  await drag(page, card(page, 'MSE-2'), target.x + 100, target.y + 200, false);
  await expect(page.locator('[data-line]')).toHaveCount(1);
  await expect(page.locator('[data-dragged]')).toHaveCount(1);
  const moved = page.waitForResponse((r) => r.url().endsWith('/MSE-2/move'));
  await page.mouse.up();
  await expect(cards(page, 'In review')).toHaveCount(1);
  expect((await moved).status()).toBe(200);
  await expect(page).toHaveURL('/w/shebok/MSE/board'); // The drop didn't open the card.
  await expect(cards(other, 'In review')).toHaveCount(1, { timeout: 10_500 });
  expect(await keysIn(other, 'To do')).toEqual(['MSE-1', 'MSE-3']);
  // The moved card slides there, and the one below it slides up. Nothing else moves.
  const slid = await other.evaluate(() => (window as unknown as { slid: string[] }).slid);
  expect(slid.sort()).toEqual(['MSE-2', 'MSE-3']);

  // Order inside a column: the last card to the top.
  const first = await restingBox(card(page, 'MSE-1'));
  const saved = page.waitForResponse((r) => r.url().endsWith('/MSE-3/move'));
  await drag(page, card(page, 'MSE-3'), first.x + 100, first.y + 4);
  await expect.poll(() => keysIn(page, 'To do')).toEqual(['MSE-3', 'MSE-1']);
  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(cards(page, 'To do')).toHaveCount(2);
  expect(await keysIn(page, 'To do')).toEqual(['MSE-3', 'MSE-1']);

  // Escape puts it back.
  await drag(page, card(page, 'MSE-1'), target.x + 100, target.y + 300, false);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await keysIn(page, 'To do')).toEqual(['MSE-3', 'MSE-1']);
});

test('a card moves by keyboard, and every step is announced', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'KBD', ['One', 'Two', 'Three']);
  await page.goto('/w/shebok/KBD/board');
  const link = page.getByRole('link', { name: 'Two' });
  await link.focus();
  await expect(link).toHaveAccessibleDescription(/Press Space to pick up/);
  await page.keyboard.press('Space');
  await expect(said(page)).toContainText('Picked up KBD-2. To do, position 2 of 3.');
  await page.keyboard.press('ArrowUp');
  await expect(said(page)).toHaveText('To do, position 1 of 3.');
  await page.keyboard.press('ArrowDown');
  await expect(said(page)).toHaveText('To do, position 2 of 3.');
  await page.keyboard.press('ArrowRight');
  await expect(said(page)).toHaveText('In progress, position 1 of 1.');
  await expect(column(page, 'In progress').locator('[data-line]')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(said(page)).toHaveText('Moved KBD-2 to In progress, position 1 of 1.');
  await expect(cards(page, 'In progress')).toHaveCount(1);
  await expect(link).toBeFocused();

  // Cancelled, then moved within its column.
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(said(page)).toHaveText('KBD-2 is back in In progress, position 1 of 1.');
  await page.getByRole('link', { name: 'Three' }).focus();
  await page.keyboard.press('Space');
  const saved = page.waitForResponse((r) => r.url().endsWith('/KBD-3/move'));
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  await expect.poll(() => keysIn(page, 'To do')).toEqual(['KBD-3', 'KBD-1']);
  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(cards(page, 'To do')).toHaveCount(2);
  expect(await keysIn(page, 'To do')).toEqual(['KBD-3', 'KBD-1']);
  expect(await keysIn(page, 'In progress')).toEqual(['KBD-2']);

  // Enter still opens the card.
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/w/shebok/KBD/issues/KBD-2');
});

test('filters narrow the board and stay in the address', async ({ page }) => {
  await signIn(page, 'priya');
  await page.goto('/w/shebok/MED/board');
  await page.getByRole('button', { name: 'Assignee' }).click();
  await page.getByLabel('Find a person').fill('pri');
  await expect(page.getByRole('menuitemcheckbox')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemcheckbox', { name: /Priya Sen \(you\)/ })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('menuitemcheckbox', { name: /Priya Sen/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Assignee: 1 chosen' })).toBeFocused();
  await expect(page).toHaveURL(/assignee=[0-9a-f-]+$/);
  await expect(page.getByRole('link', { name: 'Split one order' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Write refund policy copy' })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('link', { name: 'Split one order' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Write refund policy copy' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL('/w/shebok/MED/board');
  await page.getByRole('button', { name: 'Type' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Subtask' }).click();
  await expect(page.getByRole('link', { name: 'Refund only the missing items' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Split one order' })).toHaveCount(0);
});

test('the card menu assigns, changes status and archives with Undo', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'MNU', ['Only']);
  await page.goto('/w/shebok/MNU/board');
  const open = async () => {
    await card(page, 'MNU-1').hover();
    await page.getByRole('button', { name: 'Actions for MNU-1' }).click();
  };
  await open();
  await page.getByRole('menuitem', { name: 'Assign to me' }).click();
  await expect(card(page, 'MNU-1')).toContainText('Priya Sen');
  await open();
  await page.getByRole('menuitem', { name: 'Change status' }).click();
  await page.getByRole('menuitemradio', { name: 'Done' }).click();
  await expect(cards(page, 'Done')).toHaveCount(1);
  await open();
  await page.getByRole('menuitem', { name: 'Archive issue' }).click();
  await expect(card(page, 'MNU-1')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(cards(page, 'Done')).toHaveCount(1);
});

test('a viewer sees the board but nothing that changes it', async ({ page }) => {
  await signIn(page, 'farah');
  await page.goto('/w/shebok/MED/board');
  await expect(page.getByRole('link', { name: 'Split one order' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Create/ })).toHaveCount(1); // Create project
  const target = (await column(page, 'Done').boundingBox())!;
  const before = await keysIn(page, 'In review');
  await drag(page, cards(page, 'In review').first(), target.x + 100, target.y + 200);
  expect(await keysIn(page, 'In review')).toEqual(before);
  await page.goto('/w/shebok/MED/board');
  await page.getByRole('link', { name: 'Split one order' }).focus();
  await page.keyboard.press('Space');
  await expect(said(page)).toHaveText('');
});

test('the board stays quick with 500 open issues', async ({ page }) => {
  // Loaded by kaj-api/scripts/e2e-server.ts.
  await signIn(page, 'east');
  const times: Record<string, number> = {};
  const time = async (name: string, work: () => Promise<unknown>) => {
    const started = Date.now();
    await work();
    times[name] = Date.now() - started;
  };
  await time('answer', () => page.request.get('/api/v1/w/east/projects/BIG/board'));
  await time('open', async () => {
    await page.goto('/w/east/BIG/board');
    await expect(page.locator('[data-card]')).toHaveCount(500);
  });
  await time('search', async () => {
    await page.getByLabel('Search board').fill('Issue 49');
    await expect(page.locator('[data-card]')).toHaveCount(11);
  });
  await page.getByLabel('Search board').fill('');
  await expect(page.locator('[data-card]')).toHaveCount(500);

  // The longest time between two frames while a card is dragged across the board.
  await page.evaluate(() => {
    const seen = window as unknown as { slowest: number };
    seen.slowest = 0;
    let last = performance.now();
    const frame = (now: number) => {
      seen.slowest = Math.max(seen.slowest, now - last);
      last = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  const target = (await column(page, 'In review').boundingBox())!;
  const before = await cards(page, 'In review').count();
  await drag(page, cards(page, 'To do').first(), target.x + 100, target.y + 300, false);
  times.frame = Math.round(
    await page.evaluate(() => (window as unknown as { slowest: number }).slowest),
  );
  await time('drop', async () => {
    await page.mouse.up();
    await expect(cards(page, 'In review')).toHaveCount(before + 1);
  });
  test.info().annotations.push({ type: 'ms', description: JSON.stringify(times) });
  // Wide limits, because other tests share the computer. The usual times are far below them.
  expect(times.answer).toBeLessThan(1000);
  expect(times.open).toBeLessThan(5000);
  expect(times.search).toBeLessThan(1500);
  expect(times.frame).toBeLessThan(500);
  expect(times.drop).toBeLessThan(1500);
});
