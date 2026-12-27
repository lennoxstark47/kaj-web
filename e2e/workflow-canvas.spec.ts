import type { Locator, Page } from '@playwright/test';
import {
  expect,
  newWorkflowProject as newProject,
  restrictWorkflow as restrict,
  signIn,
  test,
} from './helpers';

/* The drawing of the workflow. The table of the same moves is tested in workflow.spec.ts. */

type Point = { x: number; y: number };
type Ids = Record<string, string>;

const line = (ids: Ids) => [
  { fromStatusId: ids['To do'], toStatusId: ids['In progress'] },
  { fromStatusId: ids['In progress'], toStatusId: ids['In review'] },
  { fromStatusId: ids['In review'], toStatusId: ids['Done'] },
];

const status = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^Status ${name}, `) });
/** The arrow of a move. After its ends, its accessible name says what the move is called and asks. */
const arrow = (page: Page, ends: string) =>
  page.getByRole('button', { name: new RegExp(`^${ends}(?=$|[,.])`) });
const arrows = (page: Page) =>
  page
    .getByRole('application', { name: 'Workflow diagram' })
    .getByRole('button', { name: /^(?!Status ).+ to / });
const panel = (page: Page, about: 'Status' | 'Move') =>
  page.getByRole('complementary', { name: about, exact: true });
const save = (page: Page) => page.getByRole('button', { name: 'Save changes' });
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' });
const redo = (page: Page) => page.getByRole('button', { name: 'Redo' });
const discard = (page: Page) => page.getByRole('button', { name: 'Discard', exact: true });
const view = (page: Page, name: 'Diagram' | 'List') => page.getByRole('radio', { name });
/** The message on screen. A screen reader gets a copy of it elsewhere on the page. */
const message = (page: Page) => page.getByRole('region', { name: /^Notifications/ });

async function open(page: Page, key: string) {
  // The view then jumps to its new place, so nothing is aimed at while it slides.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/w/shebok/${key}/settings/workflow`);
  await expect(status(page, 'To do')).toBeVisible();
}

async function saveChanges(page: Page) {
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/workflow') && r.request().method() === 'PUT',
  );
  await save(page).click();
  const response = await saved;
  expect(response.status(), await response.text()).toBe(200);
  await expect(save(page)).toBeDisabled();
}

async function reopen(page: Page) {
  await page.reload();
  await expect(status(page, 'Done')).toBeVisible();
}

/** Where a status is in the drawing itself, however far the view is zoomed or moved. */
const placeOf = (node: Locator): Promise<Point> =>
  node.evaluate((element) => {
    const { e, f } = new DOMMatrix(getComputedStyle(element).transform);
    return { x: Math.round(e), y: Math.round(f) };
  });

/** Where something is on screen, once it no longer moves. */
async function boxOf(target: Locator) {
  let box: { x: number; y: number; width: number; height: number } | null = null;
  await expect(async () => {
    const was = JSON.stringify(box);
    box = await target.boundingBox();
    expect(box).not.toBeNull();
    expect(JSON.stringify(box)).toBe(was);
  }).toPass({ intervals: [50] });
  return box!;
}
const middleOf = async (target: Locator): Promise<Point> => {
  const { x, y, width, height } = await boxOf(target);
  return { x: x + width / 2, y: y + height / 2 };
};
/** The dots that an arrow is drawn from sit in the middle of each side. */
async function sideOf(target: Locator, side: 'right' | 'bottom'): Promise<Point> {
  const { x, y, width, height } = await boxOf(target);
  return side === 'right'
    ? { x: x + width, y: y + height / 2 }
    : { x: x + width / 2, y: y + height };
}

async function drag(page: Page, from: Point, to: Point) {
  await hold(page, from, to);
  await page.mouse.up();
}
const connect = async (page: Page, from: string, to: string) =>
  drag(page, await sideOf(status(page, from), 'bottom'), await middleOf(status(page, to)));

/** Presses on a place and brings the pointer to another, without letting go. */
async function hold(page: Page, from: Point, to: Point) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 6, from.y + 6, { steps: 2 });
  await page.mouse.move(to.x, to.y, { steps: 8 });
}

/** A straight arrow has no height, which Playwright takes for hidden, so the mouse does it. */
async function pickArrow(page: Page, ends: string) {
  const { x, y } = await middleOf(arrow(page, ends));
  await page.mouse.click(x, y);
  await expect(panel(page, 'Move').getByRole('heading', { name: ends, exact: true })).toBeVisible();
}

async function choose(page: Page, within: Locator, list: string, option: string | RegExp) {
  await within.getByRole('combobox', { name: list }).click();
  await page.getByRole('option', { name: option }).click();
}

test('a status is placed with the mouse and stays there, and only looking changes nothing', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNA');
  await restrict(page, 'CNA', line);
  await open(page, 'CNA');

  // Opening it, and opening a status, leaves nothing to save.
  await status(page, 'In review').click();
  await expect(panel(page, 'Status')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel(page, 'Status')).toHaveCount(0);
  await expect(save(page)).toBeDisabled();
  await expect(undo(page)).toBeDisabled();

  const review = status(page, 'In review');
  const others = ['To do', 'In progress', 'Done'];
  const before = await placeOf(review);
  const beside = await Promise.all(others.map((name) => placeOf(status(page, name))));
  const at = await middleOf(review);
  await drag(page, at, { x: at.x + 40, y: at.y + 160 });
  const placed = await placeOf(review);
  expect(placed.y).toBeGreaterThan(before.y + 100);
  expect(placed.x).toBeGreaterThan(before.x);
  await saveChanges(page);
  await reopen(page);
  expect(await placeOf(review)).toEqual(placed);
  // The others were never placed, and still didn't move.
  expect(await Promise.all(others.map((name) => placeOf(status(page, name))))).toEqual(beside);
  await expect(save(page)).toBeDisabled();

  // Arrange tidies it up again.
  await page.getByRole('button', { name: 'Arrange' }).click();
  await expect.poll(() => placeOf(review)).toEqual(before);
  await expect(save(page)).toBeEnabled();
});

test('dragging from one status to another makes a move, and a refused one says why', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNB');
  await restrict(page, 'CNB', line);
  await open(page, 'CNB');
  await expect(arrows(page)).toHaveCount(3);

  await connect(page, 'In review', 'In progress');
  await expect(arrow(page, 'In review to In progress')).toHaveAttribute('aria-pressed', 'true');
  const details = panel(page, 'Move');
  await expect(details.getByRole('heading', { name: 'In review to In progress' })).toBeVisible();
  await details.getByLabel('Name').fill('Send back');
  await saveChanges(page);
  await reopen(page);
  await expect(arrows(page)).toHaveCount(4);
  await expect(arrow(page, 'In review to In progress')).toHaveAccessibleName(/, Send back/);

  // There already is a move between these two.
  await connect(page, 'In progress', 'In review');
  await expect(message(page).getByText('The move wasn’t added')).toBeVisible();
  await expect(message(page).getByText('That move is already in the list.')).toBeVisible();
  await expect(arrows(page)).toHaveCount(4);
  await expect(save(page)).toBeDisabled();
});

test('dropping an arrow on empty canvas adds a status there and connects it', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNC');
  await restrict(page, 'CNC', line);
  await open(page, 'CNC');
  // Gives every status a place of its own. The next test is about statuses without one.
  await page.getByRole('button', { name: 'Arrange' }).click();
  await expect(undo(page)).toBeEnabled();

  const from = await sideOf(status(page, 'In progress'), 'bottom');
  await drag(page, from, { x: from.x, y: from.y + 160 });
  const dialog = page.getByRole('dialog', { name: 'Add status' });
  await dialog.getByLabel('Name').fill('Blocked');
  await dialog.getByRole('button', { name: 'Add status' }).click();
  await expect(dialog).toBeHidden();

  await expect(panel(page, 'Status').getByRole('heading', { name: 'Blocked' })).toBeVisible();
  await expect(arrow(page, 'In progress to Blocked')).toHaveCount(1);
  await expect(status(page, 'Blocked')).toBeFocused();
  const above = await placeOf(status(page, 'In progress'));
  const placed = await placeOf(status(page, 'Blocked'));
  expect(Math.abs(placed.x - above.x)).toBeLessThanOrEqual(8);
  expect(placed.y).toBeGreaterThan(above.y + 100);
  await saveChanges(page);
  await reopen(page);
  expect(await placeOf(status(page, 'Blocked'))).toEqual(placed);
  await expect(arrow(page, 'In progress to Blocked')).toHaveCount(1);

  // It has a column of its own on the board, after the others in progress.
  await page.goto('/w/shebok/CNC/settings/board');
  const columns = ['To do', 'In progress', 'In review', 'Blocked', 'Done'].map((name) =>
    page.getByRole('region', { name, exact: true }),
  );
  await expect(columns[3]!.getByText('Blocked').first()).toBeVisible();
  const lefts = await Promise.all(columns.map(async (column) => (await column.boundingBox())!.x));
  expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
});

test('the first status added by an arrow lands where it was dropped', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNN');
  await restrict(page, 'CNN', line);
  await open(page, 'CNN');
  const from = await sideOf(status(page, 'In progress'), 'bottom');
  await drag(page, from, { x: from.x, y: from.y + 160 });
  const dialog = page.getByRole('dialog', { name: 'Add status' });
  await dialog.getByLabel('Name').fill('Blocked');
  await dialog.getByRole('button', { name: 'Add status' }).click();
  await expect(arrow(page, 'In progress to Blocked')).toHaveCount(1);
  const above = await placeOf(status(page, 'In progress'));
  const placed = await placeOf(status(page, 'Blocked'));
  expect(Math.abs(placed.x - above.x)).toBeLessThanOrEqual(8);
});

test('dragging the end of an arrow points it at another status', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CND');
  await restrict(page, 'CND', line);
  await open(page, 'CND');

  await pickArrow(page, 'To do to In progress');
  // The panel takes room, so bring every status back into view.
  await page.getByRole('button', { name: 'Fit to screen' }).click();
  const end = page.locator('[data-end="to"]');

  // It can't lead back to where it starts.
  await drag(page, await middleOf(end), await middleOf(status(page, 'To do')));
  await expect(message(page).getByText('The move didn’t change')).toBeVisible();
  await expect(
    message(page).getByText('A move can’t lead to the status it starts from.'),
  ).toBeVisible();
  await expect(arrow(page, 'To do to In progress')).toHaveCount(1);
  await expect(save(page)).toBeDisabled();

  await drag(page, await middleOf(end), await middleOf(status(page, 'Done')));
  await expect(panel(page, 'Move').getByRole('heading', { name: 'To do to Done' })).toBeVisible();
  await expect(arrow(page, 'To do to In progress')).toHaveCount(0);

  // The other end too.
  await drag(
    page,
    await middleOf(page.locator('[data-end="from"]')),
    await middleOf(status(page, 'In progress')),
  );
  await expect(
    panel(page, 'Move').getByRole('heading', { name: 'In progress to Done' }),
  ).toBeVisible();
  await saveChanges(page);
  await reopen(page);
  await expect(arrows(page)).toHaveCount(3);
  await expect(arrow(page, 'In progress to Done')).toHaveCount(1);
  await expect(arrow(page, 'To do to In progress')).toHaveCount(0);
});

test('each change can be undone and done again, with the buttons and the keyboard', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNE');
  await restrict(page, 'CNE', line);
  await open(page, 'CNE');
  const review = status(page, 'In review');
  const back = arrow(page, 'In review to In progress');
  const before = await placeOf(review);

  const at = await middleOf(review);
  await drag(page, at, { x: at.x, y: at.y + 120 });
  const placed = await placeOf(review);
  expect(placed).not.toEqual(before);
  await connect(page, 'In review', 'In progress');
  await expect(back).toHaveCount(1);

  // One drag is one step, however many places it passed.
  await undo(page).click();
  await expect(back).toHaveCount(0);
  expect(await placeOf(review)).toEqual(placed);
  await undo(page).click();
  await expect.poll(() => placeOf(review)).toEqual(before);
  await expect(undo(page)).toBeDisabled();
  await expect(save(page)).toBeDisabled();
  await redo(page).click();
  await expect.poll(() => placeOf(review)).toEqual(placed);

  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(back).toHaveCount(1);
  await expect(redo(page)).toBeDisabled();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(back).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => placeOf(review)).toEqual(before);
  await page.keyboard.press('ControlOrMeta+y');
  await expect.poll(() => placeOf(review)).toEqual(placed);

  // Discard can't be undone, so it asks.
  await discard(page).click();
  const dialog = page.getByRole('dialog', { name: 'Discard your changes?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(await placeOf(review)).toEqual(placed);
  await discard(page).click();
  await dialog.getByRole('button', { name: 'Discard changes' }).click();
  await expect.poll(() => placeOf(review)).toEqual(before);
  await expect(discard(page)).toBeFocused();
  await expect(save(page)).toBeDisabled();
  await expect(undo(page)).toBeDisabled();
  await expect(redo(page)).toBeDisabled();
});

test('Diagram and List show the same unsaved changes', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNF');
  await restrict(page, 'CNF', line);
  await open(page, 'CNF');
  await connect(page, 'In review', 'In progress');
  await panel(page, 'Move').getByLabel('Name').fill('Send back');

  await view(page, 'List').click();
  await expect(page).toHaveURL(/\?view=list$/);
  const rows = page.getByRole('table', { name: 'Moves' }).locator('tbody tr');
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: 'Send back' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Actions for To do to In progress' }).click();
  await page.getByRole('menuitem', { name: 'Remove move' }).click();
  await expect(rows).toHaveCount(3);
  await expect(page.getByText('Nothing leads to In progress.')).toHaveCount(0);

  await view(page, 'Diagram').click();
  await expect(arrow(page, 'To do to In progress')).toHaveCount(0);
  await expect(arrow(page, 'In review to In progress')).toHaveAccessibleName(/, Send back/);
  // What was done in the list is undone here.
  await undo(page).click();
  await expect(arrow(page, 'To do to In progress')).toHaveCount(1);
  await redo(page).click();
  await expect(arrow(page, 'To do to In progress')).toHaveCount(0);

  // The warning about it is behind its number, and leads to the status.
  await page.getByRole('button', { name: '1 warning' }).click();
  await page.getByRole('menuitem', { name: 'Nothing leads out of To do.' }).click();
  await expect(panel(page, 'Status').getByRole('heading', { name: 'To do' })).toBeVisible();
  await expect(panel(page, 'Status').getByText('Nothing leads out of To do.')).toBeVisible();

  // It is a warning, not an error.
  await saveChanges(page);
  await reopen(page);
  await expect(arrows(page)).toHaveCount(3);
});

test('a status is renamed, recategorised and opened to any status beside the canvas', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNG');
  await restrict(page, 'CNG', line);
  await open(page, 'CNG');
  const details = panel(page, 'Status');

  await status(page, 'In progress').click();
  await details.getByLabel('Name').fill('Ready');
  await expect(status(page, 'Ready')).toBeVisible();
  await expect(arrow(page, 'To do to Ready')).toHaveCount(1);
  await choose(page, details, 'Category', 'To do');
  await details.getByRole('button', { name: 'Close' }).click();
  await expect(details).toHaveCount(0);

  await status(page, 'Done').click();
  // The only one of its category has to stay.
  await expect(details.getByRole('button', { name: 'Remove status' })).toBeDisabled();
  await expect(details.getByText('A project keeps at least one Done status.')).toBeVisible();
  await details.getByRole('checkbox', { name: 'Any status can move here' }).check();
  await expect(arrow(page, 'Any status to Done')).toHaveCount(1);
  await expect(page.getByTitle('Any status can move to Done')).toBeVisible();
  await saveChanges(page);
  await reopen(page);

  await expect(arrow(page, 'Any status to Done')).toHaveCount(1);
  await status(page, 'Ready').click();
  await expect(details.getByRole('combobox', { name: 'Category' })).toHaveText('To do');
  // A new issue may start in either now.
  await expect(page.getByRole('img', { name: /^New issues can start in / })).toHaveCount(2);

  // Two alike would leave Claude guessing, so that can't be saved.
  await details.getByLabel('Name').fill('done');
  await expect(details.getByText('Two statuses are called done.')).toBeVisible();
  await save(page).click();
  await expect(page.getByText('Rename one of them, then save again.')).toBeVisible();
});

test('removing a status with issues asks where they go, and they go there', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNH', ['Alpha', 'Beta', 'Gamma']);
  await restrict(page, 'CNH', line);
  // Two issues go to In progress, by the only move there is.
  for (const key of ['CNH-1', 'CNH-2']) {
    await page.goto(`/w/shebok/CNH/issues/${key}`);
    await page.getByRole('button', { name: 'Status: To do' }).click();
    await page.getByRole('menuitemradio', { name: 'In progress' }).click();
    await expect(page.getByRole('button', { name: 'Status: In progress' })).toBeVisible();
  }
  await open(page, 'CNH');

  await status(page, 'In progress').click();
  await expect(panel(page, 'Status').getByText('2 issues are in this status.')).toBeVisible();
  await panel(page, 'Status').getByRole('button', { name: 'Remove status' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove In progress?' });
  await expect(
    dialog.getByText('2 issues are in In progress. Choose where they go.'),
  ).toBeVisible();
  await choose(page, dialog, 'Move them to', /^In review/);
  await dialog.getByRole('button', { name: 'Remove status' }).click();
  await expect(status(page, 'In progress')).toHaveCount(0);
  // Its arrows go with it.
  await expect(arrows(page)).toHaveCount(1);
  await saveChanges(page);
  await expect(status(page, 'In review')).toHaveAccessibleName(/2 issues/);

  await page.goto('/w/shebok/CNH/board');
  await expect(page.getByRole('region', { name: 'In progress', exact: true })).toHaveCount(0);
  const review = page.getByRole('region', { name: 'In review', exact: true });
  await expect(review.getByRole('link', { name: 'Alpha' })).toBeVisible();
  await expect(review.getByRole('link', { name: 'Beta' })).toBeVisible();
  await expect(review.getByRole('link', { name: 'Gamma' })).toHaveCount(0);
});

test('a second tab is refused, and keeps what was drawn in it', async ({ page, context }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNI');
  await restrict(page, 'CNI', line);
  const second = await context.newPage();
  await open(page, 'CNI');
  await open(second, 'CNI');

  await connect(page, 'Done', 'In review');
  await connect(second, 'In review', 'In progress');
  await expect(arrow(second, 'In review to In progress')).toHaveCount(1);
  await saveChanges(page);

  const refused = second.waitForResponse(
    (r) => r.url().endsWith('/workflow') && r.request().method() === 'PUT',
  );
  await save(second).click();
  expect((await refused).status()).toBe(409);
  await expect(
    second.getByText('Someone else changed this workflow while you were working.'),
  ).toBeVisible();
  await expect(arrow(second, 'In review to In progress')).toHaveCount(1);
  await expect(arrow(second, 'Done to In review')).toHaveCount(0);
  await expect(save(second)).toBeEnabled();

  // The message says to open it again. Then they see what the first tab saved, and go on from there.
  await second.reload();
  await expect(arrow(second, 'Done to In review')).toHaveCount(1);
  await expect(arrow(second, 'In review to In progress')).toHaveCount(0);
  await connect(second, 'In review', 'In progress');
  await saveChanges(second);
  await second.close();
});

test('leaving with unsaved changes asks first', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNJ');
  await restrict(page, 'CNJ', line);
  await open(page, 'CNJ');
  await connect(page, 'In review', 'In progress');
  await expect(arrow(page, 'In review to In progress')).toHaveCount(1);

  // Closing or loading the page again: the browser asks, and Cancel keeps the changes.
  let asked = page.waitForEvent('dialog');
  const reload = () => page.evaluate(() => setTimeout(() => location.reload()));
  await reload();
  let question = await asked;
  expect(question.type()).toBe('beforeunload');
  await question.dismiss();
  await expect(arrow(page, 'In review to In progress')).toHaveCount(1);

  // Another page of the app: Kaj asks.
  const boardLink = page
    .getByRole('navigation', { name: 'Project' })
    .getByRole('link', { name: 'Board' });
  const dialog = page.getByRole('dialog', { name: 'Leave without saving?' });
  await boardLink.click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/settings\/workflow$/);
  await expect(arrow(page, 'In review to In progress')).toHaveCount(1);
  await boardLink.click();
  await dialog.getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page).toHaveURL('/w/shebok/CNJ/board');

  // Nothing was saved, and with nothing to lose nobody asks.
  await open(page, 'CNJ');
  await expect(arrows(page)).toHaveCount(3);
  await boardLink.click();
  await expect(page).toHaveURL('/w/shebok/CNJ/board');

  // Loading the page again and agreeing to it loses the changes.
  await open(page, 'CNJ');
  await connect(page, 'In review', 'In progress');
  await expect(arrow(page, 'In review to In progress')).toHaveCount(1);
  asked = page.waitForEvent('dialog');
  await reload();
  question = await asked;
  const loaded = page.waitForEvent('load');
  await question.accept();
  await loaded;
  await expect(arrows(page)).toHaveCount(3);
});

test('a whole workflow is built with the keyboard only', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNK');
  await open(page, 'CNK');
  const press = (key: string) => page.keyboard.press(key);
  /**
   * Nothing here is clicked or focused by the test: Tab has to get there. The sidebar has a stop for
   * every project that other tests made, so there can be many before it.
   */
  const tabTo = async (target: Locator) => {
    await expect(target).toHaveCount(1);
    for (let i = 0; i < 400; i += 1) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await press('Tab');
    }
    throw new Error(`Tab never reached ${String(target)}`);
  };
  const pick = async (within: Locator, list: string, option: string) => {
    const box = within.getByRole('combobox', { name: list });
    await tabTo(box);
    await press('Enter');
    const options = page.getByRole('option');
    // The list opens on what is chosen now. The highlight moves just after each key, so wait for it.
    await expect(page.getByRole('option', { selected: true })).toBeFocused();
    const at = (await options.allTextContents()).indexOf(option);
    await press('Home');
    await expect(options.first()).toBeFocused();
    for (let i = 1; i <= at; i += 1) {
      await press('ArrowDown');
      await expect(options.nth(i)).toBeFocused();
    }
    await press('Enter');
    await expect(box).toHaveText(option);
  };
  const dialog = page.getByRole('dialog');

  await tabTo(page.getByRole('radio', { name: 'Open' }));
  await press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Restricted' })).toBeFocused();
  await expect(arrows(page)).toHaveCount(3);

  // A status.
  await tabTo(page.getByRole('button', { name: 'Add status' }));
  await press('Enter');
  await expect(dialog.getByLabel('Name')).toBeFocused();
  await page.keyboard.type('Testing');
  await press('Enter');
  await expect(dialog).toBeHidden();
  await expect(panel(page, 'Status').getByRole('heading', { name: 'Testing' })).toBeVisible();

  // A move from it, then one to it.
  for (const [name, from, to] of [
    ['Approve', 'Testing', 'Done'],
    ['Test it', 'In review', 'Testing'],
  ] as const) {
    await tabTo(page.getByRole('button', { name: 'Add move', exact: true }));
    await press('Enter');
    await expect(dialog.getByLabel('Name')).toBeFocused();
    await page.keyboard.type(name);
    await pick(dialog, 'From', from);
    await pick(dialog, 'To', to);
    await tabTo(dialog.getByRole('button', { name: 'Add move' }));
    await press('Enter');
    await expect(dialog).toBeHidden();
    await expect(arrow(page, `${from} to ${to}`)).toHaveAttribute('aria-pressed', 'true');
  }

  // The straight line went past it. Select that move and delete it.
  const past = arrow(page, 'In review to Done');
  await tabTo(past);
  await press('Enter');
  await expect(past).toHaveAttribute('aria-pressed', 'true');
  await press('Delete');
  await expect(past).toHaveCount(0);
  await expect(arrows(page)).toHaveCount(4);

  // Place the status with the arrow keys.
  const testing = status(page, 'Testing');
  await tabTo(testing);
  await press('Enter');
  await expect(testing).toHaveAttribute('aria-pressed', 'true');
  const before = await placeOf(testing);
  for (let i = 0; i < 5; i += 1) await press('ArrowDown');
  await press('ArrowLeft');
  await expect
    .poll(async () => {
      const { x, y } = await placeOf(testing);
      return { x: x < before.x, y: y > before.y };
    })
    .toEqual({ x: true, y: true });
  const placed = await placeOf(testing);

  // Enter again goes on to its details, and Escape comes back.
  await press('Enter');
  const name = panel(page, 'Status').getByLabel('Name');
  await expect(name).toBeFocused();
  await press('ControlOrMeta+a');
  await page.keyboard.type('Checking');
  const checking = status(page, 'Checking');
  await expect(checking).toHaveCount(1);
  await press('Escape');
  await expect(panel(page, 'Status')).toHaveCount(0);
  await expect(checking).toBeFocused();

  // Full screen covers everything else, and Escape leaves it.
  await tabTo(page.getByRole('button', { name: 'Full screen', exact: true }));
  await press('Enter');
  const leave = page.getByRole('button', { name: 'Leave full screen' });
  await expect(leave).toBeFocused();
  const covered = page.getByRole('link', { name: 'My issues', includeHidden: true });
  await expect.poll(() => covered.evaluate((link) => link.closest('[inert]') !== null)).toBe(true);
  await press('Escape');
  await expect(leave).toHaveCount(0);
  await expect.poll(() => covered.evaluate((link) => link.closest('[inert]') !== null)).toBe(false);

  await tabTo(save(page));
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/workflow') && r.request().method() === 'PUT',
  );
  await press('Enter');
  expect((await saved).status()).toBe(200);
  await expect(save(page)).toBeDisabled();
  await reopen(page);
  await expect(arrows(page)).toHaveCount(4);
  await expect(arrow(page, 'In review to Checking')).toHaveAccessibleName(/, Test it/);
  await expect(arrow(page, 'Checking to Done')).toHaveAccessibleName(/, Approve/);
  expect(await placeOf(checking)).toEqual(placed);
});

test('a named move shows its name in the status menu, and Activity says who changed it', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNL', ['Alpha']);
  await restrict(page, 'CNL', (ids) => [
    ...line(ids),
    { fromStatusId: ids['To do'], toStatusId: ids['In review'] },
  ]);
  await open(page, 'CNL');
  await pickArrow(page, 'To do to In progress');
  await panel(page, 'Move').getByLabel('Name').fill('Start work');
  await saveChanges(page);

  await page.goto('/w/shebok/CNL/issues/CNL-1');
  await page.getByRole('button', { name: 'Status: To do' }).click();
  const choice = (name: string) => page.getByRole('menuitemradio', { name });
  await expect(choice('In progress')).toHaveText('In progressStart work');
  // A move without a name adds nothing, and neither does the status it is already in.
  await expect(choice('In review')).toHaveText('In review');
  await expect(choice('To do')).toHaveText('To do');
  await expect(choice('Done')).toHaveText('DoneNot in the workflow');

  await page.goto('/w/shebok/CNL/activity');
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Priya Sen changed the workflow' }).first(),
  ).toBeVisible();
});

test('an open workflow shows no arrows until its moves are restricted', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNM');
  await open(page, 'CNM');
  await expect(page.getByText('Every move is allowed.')).toBeVisible();
  await expect(arrows(page)).toHaveCount(0);
  await expect(page.getByRole('img', { name: /^New issues can start in / })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add move' })).toHaveCount(0);
  // Nothing to draw an arrow from.
  const knobs = page.getByTitle('Drag to another status to add a move');
  await expect(knobs).toHaveCount(0);

  await page.getByRole('button', { name: 'Restrict moves' }).press('Enter');
  await expect(page.getByRole('radio', { name: 'Restricted' })).toBeChecked();
  // The button is gone, and the canvas has the focus instead.
  await expect(page.locator('[data-canvas]')).toBeFocused();
  await expect(page.getByText('Every move is allowed.')).toHaveCount(0);
  await expect(arrows(page)).toHaveCount(3);
  await expect(knobs.first()).toBeAttached();
  await saveChanges(page);
  await reopen(page);
  await expect(arrows(page)).toHaveCount(3);
});

test('an arrow can’t end at Start or Any status, and Escape gives up what is in the air', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNO');
  await restrict(page, 'CNO', (ids) => [
    ...line(ids),
    { fromStatusId: null, toStatusId: ids['In review'] },
  ]);
  await open(page, 'CNO');
  const dialog = page.getByRole('dialog');
  const review = status(page, 'In review');
  const before = await placeOf(review);
  const from = await sideOf(status(page, 'In progress'), 'bottom');
  const empty = { x: from.x, y: from.y + 160 };

  for (const title of ['Any status can move to In review', 'New issues start in a To do status']) {
    await hold(page, from, await middleOf(page.getByTitle(title)));
    await expect(review).toBeVisible();
    await page.mouse.up();
    await expect(review).toBeVisible();
    await expect(dialog).toHaveCount(0);
  }

  await hold(page, from, empty);
  const sketch = page.locator('.react-flow__connection');
  await expect(sketch).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(sketch).toHaveCount(0);
  await page.mouse.move(empty.x + 20, empty.y);
  await expect(sketch).toHaveCount(0);
  await page.mouse.up();
  await expect(dialog).toHaveCount(0);

  const at = await middleOf(review);
  await hold(page, at, { x: at.x, y: at.y + 160 });
  await expect.poll(() => placeOf(review)).not.toEqual(before);
  await page.keyboard.press('Escape');
  await expect.poll(() => placeOf(review)).toEqual(before);
  await page.mouse.move(at.x + 40, at.y + 160);
  await page.mouse.up();
  expect(await placeOf(review)).toEqual(before);
  await expect(undo(page)).toBeDisabled();
  await expect(save(page)).toBeDisabled();
  await expect(arrows(page)).toHaveCount(4);

  // The next drag is an ordinary one.
  await drag(page, at, { x: at.x, y: at.y + 160 });
  await expect.poll(() => placeOf(review)).not.toEqual(before);
  await expect(undo(page)).toBeEnabled();
});

test('nothing changes while a save runs, and Discard after a refused one shows the newest', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNP');
  await restrict(page, 'CNP', line);
  await open(page, 'CNP');
  let letGo = () => {};
  const wait = new Promise<void>((done) => (letGo = done));
  await page.route('**/projects/CNP/workflow', async (route) => {
    if (route.request().method() === 'PUT') await wait;
    await route.continue();
  });

  await status(page, 'In progress').click();
  const name = panel(page, 'Status').getByLabel('Name', { exact: true });
  await name.fill('Doing');
  await save(page).click();
  await name.focus();
  await page.keyboard.type(' and more');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(name).toHaveValue('Doing');
  await expect(name).toBeFocused();
  await connect(page, 'Done', 'In review');
  await page.getByRole('button', { name: 'Add move', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(arrows(page)).toHaveCount(3);
  letGo();
  await expect(message(page).getByText('Workflow saved')).toBeVisible();
  await expect(status(page, 'Doing')).toBeVisible();
  await expect(undo(page)).toBeDisabled();

  // Someone else saves first.
  await restrict(page, 'CNP', (ids) => [
    { fromStatusId: ids['To do'], toStatusId: ids['Done'] },
    { fromStatusId: ids['Doing'], toStatusId: ids['Done'] },
  ]);
  await status(page, 'Doing').click();
  await name.fill('Working');
  const newest = page.waitForResponse(
    (r) => r.url().endsWith('/CNP/workflow') && r.request().method() === 'GET',
  );
  await save(page).click();
  await expect(
    page.getByText('Someone else changed this workflow while you were working.'),
  ).toBeVisible();
  await newest;
  await expect(status(page, 'Working')).toBeVisible();
  await expect(arrows(page)).toHaveCount(3);
  await discard(page).click();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect(arrows(page)).toHaveCount(2);
  await expect(arrow(page, 'To do to Done')).toHaveCount(1);
  await status(page, 'Doing').click();
  await name.fill('Working');
  await saveChanges(page);
  await expect(status(page, 'Working')).toBeVisible();
});

test('leaving while a save runs goes on by itself once it is saved', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNU');
  await restrict(page, 'CNU', line);
  await open(page, 'CNU');
  let letGo = () => {};
  const wait = new Promise<void>((done) => (letGo = done));
  await page.route('**/projects/CNU/workflow', async (route) => {
    if (route.request().method() === 'PUT') await wait;
    await route.continue();
  });
  await status(page, 'In progress').click();
  await panel(page, 'Status').getByLabel('Name', { exact: true }).fill('Doing');
  await save(page).click();
  await page.getByRole('link', { name: 'Members', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible();
  letGo();
  await expect(page).toHaveURL(/\/CNU\/settings\/members$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Escape leaves full screen without losing the focus', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNV');
  await restrict(page, 'CNV', line);
  await open(page, 'CNV');
  await page.getByRole('button', { name: 'Full screen' }).click();
  await save(page).focus();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: 'Members', exact: true })).toBeVisible();
  await expect(page.locator('[data-canvas]')).toBeFocused();
});

test('a dialog goes away when what it is about was removed by someone else', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNQ');
  const ids = await restrict(page, 'CNQ', line);
  const review = ids['In review'];
  type Answer = {
    settingsVersion: number;
    statuses: { id: string; issues: number }[];
    moves: { fromStatusId: string | null; toStatusId: string }[];
  };
  // What the server says, in turn: In review has an issue, then it is gone, then the moves are too.
  let turn = 0;
  await page.route('**/projects/CNQ/workflow', async (route) => {
    const answer = await route.fetch();
    const body = (await answer.json()) as Answer;
    body.settingsVersion += turn;
    body.statuses = body.statuses
      .map((item) => (item.id === review ? { ...item, issues: 1 } : item))
      .filter(({ id }) => turn === 0 || id !== review);
    body.moves = body.moves.filter(
      (move) => turn < 2 && (turn === 0 || ![move.fromStatusId, move.toStatusId].includes(review!)),
    );
    await route.fulfill({ response: answer, json: body });
  });
  /** An answer is asked for again when the page is looked at after ten seconds. */
  const lookAgain = async () => {
    turn += 1;
    await page.clock.fastForward(15_000);
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  };
  await page.clock.install();
  await open(page, 'CNQ');
  const dialog = page.getByRole('dialog');

  await status(page, 'In review').click();
  await panel(page, 'Status').getByRole('button', { name: 'Remove status' }).click();
  await expect(dialog).toBeVisible();
  await lookAgain();
  await expect(dialog).toHaveCount(0);
  await expect(status(page, 'In review')).toHaveCount(0);
  await expect(status(page, 'Done')).toBeVisible();

  await view(page, 'List').click();
  await page.getByRole('button', { name: 'Actions for To do to In progress' }).click();
  await page.getByRole('menuitem', { name: 'Change move' }).click();
  await expect(dialog).toBeVisible();
  await lookAgain();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('table', { name: 'Moves' }).locator('tbody tr')).toHaveCount(0);
});

test('the keyboard shows where it is, and is never left without a place', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNR');
  await restrict(page, 'CNR', (ids) => [
    ...line(ids),
    { fromStatusId: ids['In review'], toStatusId: ids['In progress'], name: 'Send back' },
    { fromStatusId: ids['Done'], toStatusId: ids['In review'], name: 'Open again' },
  ]);
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, 'CNR');
  const press = (key: string) => page.keyboard.press(key);

  // Delete is about what has the focus, not about something selected elsewhere.
  await status(page, 'In review').focus();
  await press('Enter');
  await press('Tab');
  await expect(status(page, 'Done')).toBeFocused();
  await press('Delete');
  await expect(status(page, 'In review')).toHaveAttribute('aria-pressed', 'true');
  await expect(status(page, 'Done')).toHaveCount(1);
  await expect(save(page)).toBeDisabled();
  await press('Escape');

  // An arrow that is out of sight comes into view with the focus, and its name has a ring.
  const chip = page.getByTitle('Open again');
  const frame = await boxOf(page.locator('[data-canvas]'));
  const isInside = async () => {
    const { x, width } = await boxOf(chip);
    return x > frame.x && x + width < frame.x + frame.width;
  };
  await page.mouse.move(frame.x + 300, frame.y + 60);
  await page.mouse.wheel(2000, 0);
  await expect.poll(isInside).toBe(false);
  await arrow(page, 'Done to In review').focus();
  await expect.poll(isInside).toBe(true);
  const ring = /0px 0px 0px 4px/;
  await expect(chip).toHaveCSS('box-shadow', ring);
  await press('Shift+Tab');
  await expect(chip).not.toHaveCSS('box-shadow', ring);

  // From one panel to the next, and back to the arrow.
  await status(page, 'In review').focus();
  await press('Enter');
  await panel(page, 'Status').getByRole('button', { name: 'Done Open again' }).focus();
  await press('Enter');
  await expect(
    panel(page, 'Move').getByRole('heading', { name: 'Done to In review' }),
  ).toBeFocused();
  await press('Escape');
  await expect(panel(page, 'Move')).toHaveCount(0);
  await expect(arrow(page, 'Done to In review')).toBeFocused();

  // A move added from the panel gets the focus, so Delete takes it away again.
  await status(page, 'To do').focus();
  await press('Enter');
  await panel(page, 'Status').getByRole('button', { name: 'Add move from here' }).press('Enter');
  const dialog = page.getByRole('dialog');
  await choose(page, dialog, 'To', 'Done');
  await dialog.getByRole('button', { name: 'Add move' }).press('Enter');
  const added = arrow(page, 'To do to Done');
  await expect(added).toBeFocused();
  await press('ControlOrMeta+z');
  await expect(added).toHaveCount(0);
  await expect(page.locator('[data-canvas]')).toBeFocused();
  await press('ControlOrMeta+Shift+z');
  await expect(added).toHaveAttribute('aria-pressed', 'true');
  await press('Delete');
  await expect(added).toHaveCount(0);
  await expect(page.locator('[data-canvas]')).toBeFocused();

  // Buttons that have nothing left to do keep the focus.
  // With a key at once: the canvas may still be about to take the focus, and only a key stops that.
  await undo(page).press('Enter');
  await press('Enter');
  await expect(undo(page)).toBeDisabled();
  await expect(undo(page)).toBeFocused();
  await redo(page).press('Enter');
  await save(page).press('Enter');
  await expect(message(page).getByText('Workflow saved')).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await expect(save(page)).toBeFocused();
});

test('List shows the statuses too, and leads to the one whose name is wrong', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNS');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/w/shebok/CNS/settings/workflow');
  // On a phone it opens first, also while every move is allowed.
  const statuses = page.getByRole('table', { name: 'Statuses' }).locator('tbody tr');
  await expect(statuses).toHaveCount(4);
  const actions = (name: string) =>
    page.getByRole('button', { name: `Actions for ${name}`, exact: true });
  const dialog = page.getByRole('dialog');

  await page.getByRole('button', { name: 'Add status' }).click();
  await dialog.getByLabel('Name').fill('done');
  await expect(dialog.getByText('There is already a status called Done.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Add status' })).toBeDisabled();
  await dialog.getByLabel('Name').fill('Zebra');
  await dialog.getByRole('button', { name: 'Add status' }).click();
  await expect(statuses.filter({ hasText: 'Zebra' })).toHaveCount(1);
  await expect(actions('Zebra')).toBeFocused();

  // A name that is wrong is shown where it can be changed.
  await actions('Zebra').click();
  await page.getByRole('menuitem', { name: 'Edit in diagram' }).click();
  const name = panel(page, 'Status').getByLabel('Name', { exact: true });
  await expect(name).toBeFocused();
  await name.fill('Done');
  await view(page, 'List').click();
  await save(page).click();
  await expect(page.getByText('Rename one of them, then save again.')).toBeVisible();
  await expect(view(page, 'Diagram')).toBeChecked();
  await expect(name).toBeFocused();
  await name.fill('Zebra');

  // After removing a row, the next one has the focus. After the last, the button to add one.
  await view(page, 'List').click();
  await actions('Zebra').press('Enter');
  await page.getByRole('menuitem', { name: 'Remove status' }).press('Enter');
  await expect(statuses).toHaveCount(4);
  await expect(actions('Done')).toBeFocused();
  await page.getByRole('radio', { name: 'Restricted' }).click();
  for (const [ends, next] of [
    ['To do to In progress', actions('In progress to In review')],
    ['In review to Done', actions('In progress to In review')],
    ['In progress to In review', page.getByRole('button', { name: 'Add move' })],
  ] as const) {
    await actions(ends).press('Enter');
    await page.getByRole('menuitem', { name: 'Remove move' }).press('Enter');
    await expect(next).toBeFocused();
  }
});

test('nothing moves when a change begins, and a long workflow opens large enough to read', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'CNT');
  const ids = await restrict(page, 'CNT', line);
  const address = '/api/v1/w/shebok/projects/CNT/workflow';
  const now = (await (await page.request.get(address)).json()) as {
    settingsVersion: number;
    statuses: { id: string; name: string; category: string; x: null; y: null }[];
  };
  const steps = Array.from({ length: 10 }, (_, i) => ({
    id: `00000000-0000-4000-8000-0000000000${10 + i}`,
    isNew: true,
    name: `Step ${i + 1}`,
    category: 'active',
    x: null,
    y: null,
  }));
  const chain = [ids['To do'], ...steps.map(({ id }) => id), ids['Done']];
  const written = await page.request.put(address, {
    headers: { 'x-kaj-request': '1' },
    data: {
      settingsVersion: now.settingsVersion,
      workflow: 'restricted',
      moves: chain.slice(1).map((to, i) => ({ fromStatusId: chain[i], toStatusId: to })),
      statuses: [
        ...now.statuses.map(({ id, name, category, x, y }) => ({
          id,
          isNew: false,
          name,
          category,
          x,
          y,
        })),
        ...steps,
      ],
      removed: [],
    },
  });
  expect(written.status(), await written.text()).toBe(200);

  for (const width of [1440, 1211, 1024, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/w/shebok/CNT/settings/workflow?view=diagram');
    const first = status(page, 'To do');
    await expect(first).toBeInViewport({ ratio: 0.99 });
    await expect(page.getByTitle('New issues start in a To do status')).toBeInViewport();
    await expect(page.getByTitle('Zoom to 100%')).toHaveText('60%');

    const fixed = [
      page.locator('[data-canvas]'),
      undo(page),
      discard(page),
      save(page),
      view(page, 'Diagram'),
      page.getByRole('button', { name: 'Add move', exact: true }),
    ];
    const places = () => Promise.all(fixed.map((item) => item.boundingBox()));
    const before = await places();
    const at = await middleOf(first);
    await hold(page, at, { x: at.x, y: at.y + 60 });
    expect(await places()).toEqual(before);
    await page.mouse.up();
    await expect(save(page)).toBeEnabled();
    expect(await places()).toEqual(before);
    await undo(page).click();
    await expect(save(page)).toBeDisabled();
    expect(await places()).toEqual(before);
  }
  // Fit to screen may go further out.
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.getByRole('button', { name: 'Fit to screen' }).click();
  await expect(status(page, 'Done')).toBeInViewport({ ratio: 0.99 });
  await page.getByRole('button', { name: 'Arrange' }).click();
  await expect(page.getByTitle('Zoom to 100%')).toHaveText('60%');
});
