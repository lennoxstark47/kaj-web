import type { Locator, Page } from '@playwright/test';
import { expect, restingBox, signIn, test } from './helpers';

const headers = { 'x-kaj-request': '1' };
/** Each test uses its own project, because they run at the same time. */
async function newProject(page: Page, key: string, titles: string[], sprints: string[] = []) {
  const post = async (path: string, data: object) => {
    const response = await page.request.post(`/api/v1/w/shebok${path}`, { headers, data });
    expect(response.status(), await response.text()).toBe(201);
  };
  await post('/projects', { name: `Sprint ${key}`, key });
  for (const name of sprints) await post(`/projects/${key}/sprints`, { name });
  for (const [index, title] of titles.entries()) {
    await post('/issues', { project: key, type: 'task', title, points: index + 1 });
  }
}
const section = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const keysIn = (page: Page, name: string) =>
  section(page, name)
    .locator('[data-card]')
    .evaluateAll((all) => all.map((row) => (row as HTMLElement).dataset.card));
const row = (page: Page, key: string) => page.locator(`[data-card="${key}"]`);
const said = (page: Page) => page.locator('[data-board-status]');
const moved = (page: Page, key: string) =>
  page.waitForResponse((r) => r.url().endsWith(`/${key}/move`));

async function drag(page: Page, from: Locator, x: number, y: number) {
  const box = await restingBox(from);
  await page.mouse.move(box.x + 300, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 310, box.y + 30, { steps: 3 });
  await page.mouse.move(x, y, { steps: 10 });
}

test('a sprint is planned, started and completed', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'SPR', ['One', 'Two', 'Three']);
  await page.goto('/w/shebok/SPR/backlog');
  await expect(section(page, 'Backlog')).toContainText('3 issues');

  // Plan
  await page.getByRole('button', { name: 'Create sprint' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Name')).toHaveValue('Sprint 1');
  await dialog.getByLabel('Goal').fill('Refunds work');
  await dialog.getByRole('button', { name: 'Create sprint' }).click();
  await expect(section(page, 'Sprint 1')).toContainText('Not started, 0 issues');
  await expect(section(page, 'Sprint 1')).toContainText('Refunds work');
  await page.getByRole('button', { name: 'Create sprint' }).click();
  await expect(dialog.getByLabel('Name')).toHaveValue('Sprint 2');
  await dialog.getByLabel('Name').fill('sprint 1');
  await dialog.getByRole('button', { name: 'Create sprint' }).click();
  await expect(dialog.getByText('already has a sprint called sprint 1')).toBeVisible();
  await dialog.getByLabel('Name').fill('Sprint 2');
  await dialog.getByRole('button', { name: 'Create sprint' }).click();
  await expect(section(page, 'Sprint 2')).toBeVisible();
  await expect(dialog).toBeHidden();

  // By mouse, into an empty sprint, then above the issue that is there.
  let target = (await section(page, 'Sprint 1').boundingBox())!;
  await drag(page, row(page, 'SPR-1'), target.x + 300, target.y + target.height - 50);
  await expect(page.locator('[data-line]')).toHaveCount(1);
  let saved = moved(page, 'SPR-1');
  await page.mouse.up();
  expect((await saved).status()).toBe(200);
  await expect(section(page, 'Sprint 1')).toContainText('Not started, 1 issue');
  target = await restingBox(row(page, 'SPR-1'));
  saved = moved(page, 'SPR-2');
  await drag(page, row(page, 'SPR-2'), target.x + 300, target.y + 4);
  await page.mouse.up();
  expect((await saved).status()).toBe(200);
  await expect.poll(() => keysIn(page, 'Sprint 1')).toEqual(['SPR-2', 'SPR-1']);
  await page.reload();
  await expect(section(page, 'Sprint 1').locator('[data-card]')).toHaveCount(2);
  expect(await keysIn(page, 'Sprint 1')).toEqual(['SPR-2', 'SPR-1']);
  expect(await keysIn(page, 'Backlog')).toEqual(['SPR-3']);

  // Start
  await section(page, 'Sprint 1').getByRole('button', { name: 'Start sprint' }).click();
  await expect(dialog).toContainText('2 issues, 3 points');
  await dialog.getByLabel('End date').fill('');
  await dialog.getByRole('button', { name: 'Start sprint' }).click();
  await expect(dialog.getByText('Choose an end date')).toBeVisible();
  await dialog.getByLabel('End date').fill('2099-01-05');
  await dialog.getByRole('button', { name: 'Start sprint' }).click();
  await expect(page.getByText('Sprint 1 started', { exact: true })).toBeVisible();
  await section(page, 'Sprint 2').getByRole('button', { name: 'Start sprint' }).click();
  await dialog.getByRole('button', { name: 'Start sprint' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Sprint 1 is still active');
  await page.keyboard.press('Escape');

  // The board shows only the sprint. Finish one issue there.
  await page.getByRole('link', { name: 'Board', exact: true }).click();
  await expect(page.locator('[data-card]')).toHaveCount(2);
  await expect(page.getByText('0 of 3 points')).toBeVisible();
  await row(page, 'SPR-2').hover();
  await page.getByRole('button', { name: 'Actions for SPR-2' }).click();
  await page.getByRole('menuitem', { name: 'Change status' }).click();
  await page.getByRole('menuitemradio', { name: 'Done' }).click();
  await expect(page.getByText('2 of 3 points')).toBeVisible();

  // Complete
  await page.getByRole('button', { name: 'Complete sprint' }).click();
  await expect(dialog).toContainText(/Finished1 issue, 2 points/);
  await expect(dialog).toContainText(/Not finished1 issue, 1 point/);
  await expect(dialog.getByLabel('Move unfinished issues to')).toHaveText('Sprint 2');
  await dialog.getByRole('button', { name: 'Complete sprint' }).click();
  await expect(page.getByText('1 issue moved to Sprint 2.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Backlog', exact: true }).click();
  await expect(section(page, 'Sprint 1')).toHaveCount(0);
  await expect(section(page, 'Sprint 2').locator('[data-card]')).toHaveCount(1);
  expect(await keysIn(page, 'Sprint 2')).toEqual(['SPR-1']);
  await page.getByRole('link', { name: 'Activity', exact: true }).click();
  await expect(page.getByText('completed Sprint 1 and moved 1 issue to Sprint 2')).toBeVisible();
});

test('issues are ordered and moved between sprints by keyboard', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'SPK', ['One', 'Two', 'Three'], ['Sprint 1']);
  await page.goto('/w/shebok/SPK/backlog');
  const link = page.getByRole('link', { name: 'Two' });
  await link.focus();
  await page.keyboard.press('Space');
  await expect(said(page)).toContainText('Picked up SPK-2. Backlog, position 2 of 3.');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(said(page)).toHaveText('Sprint 1, position 1 of 1.');
  let saved = moved(page, 'SPK-2');
  await page.keyboard.press('Space');
  await expect(said(page)).toHaveText('Moved SPK-2 to Sprint 1, position 1 of 1.');
  expect((await saved).status()).toBe(200);
  await expect(link).toBeFocused();

  await page.getByRole('link', { name: 'Three' }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowUp');
  saved = moved(page, 'SPK-3');
  await page.keyboard.press('Space');
  expect((await saved).status()).toBe(200);
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Escape');
  await expect(said(page)).toHaveText('SPK-3 is back in Backlog, position 1 of 2.');
  await page.reload();
  await expect(page.locator('[data-card]')).toHaveCount(3);
  expect(await keysIn(page, 'Sprint 1')).toEqual(['SPK-2']);
  expect(await keysIn(page, 'Backlog')).toEqual(['SPK-3', 'SPK-1']);

  // From an issue's own screen, and from the menu.
  await link.press('Enter');
  const details = page.getByRole('complementary', { name: 'Details' });
  await details.getByRole('button', { name: 'Change sprint: Sprint 1' }).click();
  await page.getByRole('menuitemradio', { name: 'Backlog' }).click();
  await expect(details.getByRole('button', { name: 'Change sprint: Backlog' })).toBeVisible();
});

test('a new issue goes into the sprint it was started from', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'SPN', ['One'], ['Sprint 1']);
  await page.goto('/w/shebok/SPN/backlog');
  await page.getByRole('button', { name: 'Create issue in Sprint 1' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Sprint')).toHaveText('Sprint 1');
  await dialog.getByLabel('Title').fill('Planned');
  await dialog.getByRole('button', { name: 'Create issue' }).click();
  await expect(section(page, 'Sprint 1').getByRole('link', { name: 'Planned' })).toBeVisible();
});

test('a developer moves issues but can’t run sprints, and a viewer changes nothing', async ({
  page,
}) => {
  for (const name of ['tom', 'farah']) {
    await signIn(page, name);
    await page.goto('/w/shebok/MED/backlog');
    await expect(section(page, 'Sprint 7')).toBeVisible();
    for (const button of ['Create sprint', 'Start sprint', 'Complete sprint']) {
      await expect(page.getByRole('button', { name: button })).toHaveCount(0);
    }
    const create = page.getByRole('main').getByRole('button', { name: /^Create issue/ });
    await expect(create).toHaveCount(name === 'tom' ? 3 : 0);
    await page.context().clearCookies();
  }
});
