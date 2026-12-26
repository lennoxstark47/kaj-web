import type { Page } from '@playwright/test';
import { expect, restingBox, signIn, test } from './helpers';

/** Each test uses its own project, because they run at the same time. */
async function newProject(page: Page, key: string, titles: string[] = []) {
  const headers = { 'x-kaj-request': '1' };
  const post = async (path: string, data: object) => {
    const response = await page.request.post(`/api/v1/w/shebok${path}`, { headers, data });
    expect(response.status(), await response.text()).toBe(201);
    return (await response.json()) as { key: string };
  };
  await post('/projects', { name: `Workflow ${key}`, key });
  for (const title of titles) await post('/issues', { project: key, type: 'task', title });
}

const settingsAt = (key: string) => `/w/shebok/${key}/settings/workflow`;
const moves = (page: Page) => page.getByRole('table', { name: 'Moves' }).locator('tbody tr');

test('a project manager turns the workflow on, starting from a straight line', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'WFA');
  await page.goto(settingsAt('WFA'));

  await expect(page.getByRole('radio', { name: 'Open' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('table', { name: 'Moves' })).toBeHidden();

  // Choosing Restricted fills in a straight line through the statuses.
  await page.getByRole('radio', { name: 'Restricted' }).click();
  await expect(moves(page)).toHaveCount(3);
  await expect(moves(page).first()).toContainText('To do');
  await expect(moves(page).first()).toContainText('In progress');
  // Nothing leads back to the first status, which the screen says before saving.
  await expect(page.getByText('Nothing leads to To do.')).toBeVisible();

  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/workflow') && r.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Restricted' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(moves(page)).toHaveCount(3);
});

test('a move is added, changed and removed, with the keyboard', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'WFB');
  await page.goto(settingsAt('WFB'));
  await page.getByRole('radio', { name: 'Restricted' }).click();
  const dialog = page.getByRole('dialog');

  // Add a move from any status to Done, for project managers only.
  await page.getByRole('button', { name: 'Add move' }).press('Enter');
  await expect(dialog).toBeVisible();
  await page.getByRole('combobox', { name: 'To' }).press('Enter');
  await page.getByRole('option', { name: 'Done' }).press('Enter');
  await page.getByRole('combobox', { name: 'Who' }).press('Enter');
  await page.getByRole('option', { name: 'Project managers only' }).press('Enter');
  await page.getByRole('checkbox', { name: 'Points' }).check();
  await dialog.getByRole('button', { name: 'Add move' }).press('Enter');
  await expect(dialog).toBeHidden();

  const added = moves(page).filter({ hasText: 'Any status' });
  await expect(added).toContainText('Project managers');
  await expect(added).toContainText('Points');

  // The same move again is refused while the dialog is open.
  await page.getByRole('button', { name: 'Add move' }).press('Enter');
  await page.getByRole('combobox', { name: 'To' }).press('Enter');
  await page.getByRole('option', { name: 'Done' }).press('Enter');
  await expect(dialog.getByText('That move is already in the list.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Add move' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).press('Enter');
  await expect(dialog).toBeHidden();

  // Change it, then remove it.
  await page.getByRole('button', { name: 'Actions for Any status to Done' }).press('Enter');
  await page.getByRole('menuitem', { name: 'Change move' }).press('Enter');
  await expect(dialog).toBeVisible();
  await page.getByRole('checkbox', { name: 'Every subtask must be finished' }).check();
  await dialog.getByRole('button', { name: 'Save move' }).press('Enter');
  await expect(dialog).toBeHidden();
  await expect(moves(page).filter({ hasText: 'Any status' })).toContainText('All finished');

  const before = await moves(page).count();
  await page.getByRole('button', { name: 'Actions for Any status to Done' }).press('Enter');
  await page.getByRole('menuitem', { name: 'Remove move' }).press('Enter');
  await expect(moves(page)).toHaveCount(before - 1);
});

test('a second tab is refused when the first has already saved', async ({ page, context }) => {
  await signIn(page, 'priya');
  await newProject(page, 'WFC');
  await page.goto(settingsAt('WFC'));
  const second = await context.newPage();
  await second.goto(settingsAt('WFC'));

  for (const tab of [page, second]) {
    await expect(tab.getByRole('radio', { name: 'Open' })).toHaveAttribute('aria-checked', 'true');
  }
  await page.getByRole('radio', { name: 'Restricted' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();

  await second.getByRole('radio', { name: 'Restricted' }).click();
  await second.getByRole('button', { name: 'Save changes' }).click();
  await expect(
    second.getByText('Someone else changed this workflow while you were working.'),
  ).toBeVisible();
  await second.close();
});

test('a developer in the project is told they need the manager role', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'WFD');
  const members = await page.request.get('/api/v1/w/shebok/members');
  const people = (await members.json()) as { id: string; name: string }[];
  const arif = people.find((person) => person.name.startsWith('Arif'))!;
  const added = await page.request.put(`/api/v1/w/shebok/projects/WFD/members/${arif.id}`, {
    headers: { 'x-kaj-request': '1' },
    data: { role: 'developer' },
  });
  expect(added.status(), await added.text()).toBe(200);

  await signIn(page, 'arif');
  await page.goto(settingsAt('WFD'));
  await expect(page.getByRole('table', { name: 'Moves' })).toBeHidden();
  await expect(page.getByText('You need the project manager role to open Settings')).toBeVisible();
});

/** Turns the workflow on through the API, so a board test starts where it means to. */
async function restrict(page: Page, key: string, moves: (ids: Record<string, string>) => object[]) {
  const headers = { 'x-kaj-request': '1' };
  const read = await page.request.get(`/api/v1/w/shebok/projects/${key}/workflow`);
  const body = (await read.json()) as {
    settingsVersion: number;
    statuses: { id: string; name: string }[];
  };
  const ids = Object.fromEntries(body.statuses.map((status) => [status.name, status.id]));
  const saved = await page.request.put(`/api/v1/w/shebok/projects/${key}/workflow`, {
    headers,
    data: { settingsVersion: body.settingsVersion, workflow: 'restricted', moves: moves(ids) },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  return ids;
}

const column = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const cards = (page: Page, name: string) => column(page, name).locator('[data-card]');
const said = (page: Page) => page.locator('[data-board-status]');
/** The message on screen, not the one only a screen reader hears. */
const toastWith = (page: Page, text: string) =>
  page.locator('[role="status"]:not([data-board-status])').filter({ hasText: text });

test('a card moves where the workflow allows, and is refused where it does not', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'WFE', ['Alpha', 'Beta']);
  await restrict(page, 'WFE', (ids) => [
    { fromStatusId: ids['To do'], toStatusId: ids['In progress'] },
    { fromStatusId: ids['In progress'], toStatusId: ids['In review'] },
  ]);
  await page.goto('/w/shebok/WFE/board');
  await expect(cards(page, 'To do')).toHaveCount(2);

  // Picked up, the columns it can't reach are dimmed.
  const alpha = page.getByRole('link', { name: 'Alpha' });
  await alpha.focus();
  await page.keyboard.press('Space');
  await expect(column(page, 'In review')).toHaveCSS('opacity', '0.4');
  await expect(column(page, 'Done')).toHaveCSS('opacity', '0.4');
  await expect(column(page, 'In progress')).toHaveCSS('opacity', '1');

  // An allowed move, by keyboard.
  await page.keyboard.press('ArrowRight');
  const moved = page.waitForResponse((r) => r.url().endsWith('/WFE-1/move'));
  await page.keyboard.press('Space');
  expect((await moved).status()).toBe(200);
  await expect(cards(page, 'In progress')).toHaveCount(1);

  // A refused move, by keyboard: two columns along, where nothing leads.
  const beta = page.getByRole('link', { name: 'Beta' });
  await beta.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  const refused = page.waitForResponse((r) => r.url().endsWith('/WFE-2/move'));
  await page.keyboard.press('Space');
  expect((await refused).status()).toBe(409);
  const toast = toastWith(page, "WFE-2 didn't move");
  await expect(toast).toBeVisible();
  await expect(toast).toContainText(
    "WFE-2 can't go from To do to In review. From To do it can go to: In progress.",
  );
  await expect(said(page)).toContainText("WFE-2 didn't move");
  await expect(cards(page, 'To do')).toHaveCount(1);
  await page.reload();
  await expect(cards(page, 'To do')).toHaveCount(1);
});

test('a card dragged by mouse into a column the workflow refuses slides back', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'WFF', ['Alpha']);
  await restrict(page, 'WFF', (ids) => [
    { fromStatusId: ids['To do'], toStatusId: ids['In progress'] },
  ]);
  await page.goto('/w/shebok/WFF/board');

  const card = page.locator('[data-card="WFF-1"]');
  const from = await restingBox(card);
  const target = (await column(page, 'Done').boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + 14);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + 24, { steps: 3 });
  await expect(column(page, 'Done')).toHaveCSS('opacity', '0.4');
  await page.mouse.move(target.x + target.width / 2, target.y + 120, { steps: 10 });
  const refused = page.waitForResponse((r) => r.url().endsWith('/WFF-1/move'));
  await page.mouse.up();
  expect((await refused).status()).toBe(409);
  await expect(toastWith(page, "WFF-1 didn't move")).toBeVisible();
  await expect(cards(page, 'To do')).toHaveCount(1);
  await expect(cards(page, 'Done')).toHaveCount(0);
});

test('a move that needs a field says so, and works once it is filled in', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'WFG', ['Alpha']);
  await restrict(page, 'WFG', (ids) => [
    { fromStatusId: ids['To do'], toStatusId: ids['In progress'], requiredFields: ['points'] },
  ]);

  // On the issue, the status menu disables what can't be chosen and says why.
  await page.goto('/w/shebok/WFG/issues/WFG-1');
  await page.getByRole('button', { name: 'Status: To do' }).click();
  const choice = page.getByRole('menuitemradio', { name: 'In progress' });
  await expect(choice).toBeDisabled();
  await expect(page.getByText('Needs its points')).toBeVisible();
  await expect(page.getByRole('menuitemradio', { name: 'Done' })).toBeDisabled();
  await expect(page.getByText('Not in the workflow').first()).toBeVisible();
  await page.keyboard.press('Escape');

  // The board refuses it too, with the whole sentence.
  await page.goto('/w/shebok/WFG/board');
  await page.getByRole('link', { name: 'Alpha' }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  const refused = page.waitForResponse((r) => r.url().endsWith('/WFG-1/move'));
  await page.keyboard.press('Space');
  expect((await refused).status()).toBe(409);
  await expect(toastWith(page, 'Before WFG-1 can go to In progress')).toBeVisible();

  // Set the points, and the same move is allowed.
  await page.goto('/w/shebok/WFG/issues/WFG-1');
  const details = page.getByRole('complementary', { name: 'Details' });
  await details.getByRole('button', { name: /Change points/ }).click();
  await details.getByLabel('Points', { exact: true }).fill('3');
  await page.keyboard.press('Enter');
  await expect(details).toContainText('3');
  await page.reload();
  await page.getByRole('button', { name: 'Status: To do' }).click();
  await page.getByRole('menuitemradio', { name: 'In progress' }).click();
  await expect(page.getByRole('button', { name: 'Status: In progress' })).toBeVisible();
});
