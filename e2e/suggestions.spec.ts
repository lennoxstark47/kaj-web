import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, signIn, test } from './helpers';

/* Who could take an issue: beside a new one, on its page, and for a whole list. */

const headers = { 'x-kaj-request': '1' };
const base = '/api/v1/w/shebok';
type Made = { key: string; version: number };

async function send<T>(page: Page, method: 'post' | 'put' | 'patch', path: string, data: object) {
  const response = await page.request[method](`${base}${path}`, { headers, data });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

/**
 * A project of its own for each test, with work that Arif and Priya finished. One of Priya's went
 * wrong first. Nadia, who manages it, is signed in on the page.
 */
async function newHistory(page: Page, key: string, { few = false } = {}) {
  await signIn(page, 'nadia');
  const { statuses } = await send<{ statuses: { id: string; name: string }[] }>(
    page,
    'post',
    '/projects',
    { name: `Suggestions ${key}`, key },
  );
  const members = (await (await page.request.get(`${base}/members`)).json()) as {
    id: string;
    name: string;
  }[];
  const [arif, priya, farah] = ['Arif Hossain', 'Priya Sen', 'Farah Karim'].map(
    (name) => members.find((member) => member.name === name)!.id,
  );
  for (const [id, role] of [
    [arif, 'developer'],
    [priya, 'developer'],
    [farah, 'viewer'],
  ]) {
    await send(page, 'put', `/projects/${key}/members/${id}`, { role });
  }
  const status = (name: string) => statuses.find((one) => one.name === name)!.id;
  const create = (title: string, fields: object = {}) =>
    send<Made>(page, 'post', '/issues', { project: key, type: 'story', title, ...fields });
  const move = async (issue: Made, ...names: string[]) => {
    let { version } = issue;
    for (const name of names) {
      const body = { statusId: status(name), version };
      ({ version } = await send<Made>(page, 'patch', `/issues/${issue.key}`, body));
    }
    return { ...issue, version };
  };
  const finish = async (title: string, person: string | undefined, minutes: number) => {
    const issue = await create(title, {
      assigneeId: person,
      points: 3,
      statusId: status('Done'),
    });
    await send(page, 'post', `/issues/${issue.key}/time`, { minutes });
    return issue;
  };
  await finish('Send a reminder when a prescription is late', arif, 240);
  if (!few) {
    await finish('Send a reminder when an order is late', arif, 180);
    let wrong = await create('Send a reminder when a payment is late', {
      assigneeId: priya,
      points: 5,
    });
    wrong = await move(wrong, 'In progress', 'In review', 'In progress');
    await send(page, 'post', `/issues/${wrong.key}/comments`, {
      body: 'It was sent twice when the customer tapped again.',
    });
    await move(wrong, 'In review', 'Done');
    await create('Pay riders at the end of the week', { assigneeId: arif, points: 8 });
  }
  return { create, arif };
}

const accessible = async (page: Page) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
};
const panel = (page: Page) => page.getByRole('dialog').getByRole('region', { name: 'Suggestions' });

test('a new issue gets a suggestion after a pause, and nothing is filled in by itself', async ({
  page,
}) => {
  await newHistory(page, 'SGA');
  await page.goto('/w/shebok/SGA/board');
  await page.getByRole('banner').getByRole('button', { name: 'Create' }).click();
  const dialog = page.getByRole('dialog');
  await expect(panel(page)).toContainText('Write a title to see who could take it');
  let asked = 0;
  page.on('request', (request) => (asked += Number(request.url().endsWith('/suggestions'))));
  await dialog
    .getByLabel('Title')
    .pressSequentially('Send a reminder when a delivery is late', { delay: 20 });
  await expect(panel(page)).toContainText('Arif Hossain');
  expect(asked).toBeLessThan(4);
  await expect(panel(page)).toContainText('8 points open');
  await expect(panel(page)).toContainText(
    'Finished 2 issues like this one. Both were done on the first try, in about 3 h 30 min each.',
  );
  await expect(panel(page)).toContainText('First try · 4 h');
  await expect(panel(page)).toContainText('1 like it, fixed once. 0 points open');
  await expect(dialog.getByLabel('Assignee')).toHaveText('Unassigned');
  await expect(dialog.getByRole('combobox', { name: 'Story points' })).toHaveText('None');
  await accessible(page);

  await panel(page).getByRole('button', { name: 'Assign Arif Hossain' }).click();
  await expect(dialog.getByLabel('Assignee')).toHaveText(/Arif Hossain/);
  await expect(panel(page).getByRole('button', { name: 'Assigned Arif Hossain' })).toBeFocused();
  await panel(page).getByRole('button', { name: 'Use 3 points' }).click();
  const points = dialog.getByRole('combobox', { name: 'Story points' });
  await expect(points).toHaveText('3');
  await points.click();
  await page.getByRole('option', { name: '5' }).click();
  await expect(points).toHaveText('5');
  await dialog.getByRole('button', { name: 'Create issue' }).click();
  await page.getByRole('button', { name: 'View issue' }).click();
  await expect(page.getByRole('complementary', { name: 'Details' })).toContainText('Arif Hossain');
});

test('with little history it says so, and shows open issues that are much the same', async ({
  page,
}) => {
  const { create } = await newHistory(page, 'SGB', { few: true });
  const open = await create('Send a reminder when a prescription is ready');
  await page.goto('/w/shebok/SGB/board');
  await page.getByRole('banner').getByRole('button', { name: 'Create' }).click();
  const title = page.getByRole('dialog').getByLabel('Title');
  await title.fill('Send a reminder when a prescription is lost');
  await expect(panel(page)).toContainText('Little to go on');
  await expect(panel(page)).toContainText('Suggestions SGB has 1 finished issue.');
  await expect(panel(page)).toContainText('Already open, and much the same');
  await expect(panel(page)).toContainText(`${open.key} · To do · nobody has it`);
  await accessible(page);
  await title.fill('Something else entirely');
  await expect(panel(page)).toContainText('No finished issue is like this one.');
  // An epic is taken by nobody.
  await page.getByRole('dialog').getByLabel('Type').click();
  await page.getByRole('option', { name: 'Epic' }).click();
  await expect(panel(page)).toContainText("An epic isn't taken by one person.");
});

test('it works with the keyboard alone', async ({ page }) => {
  await newHistory(page, 'SGC');
  await page.goto('/w/shebok/SGC/board');
  await page.getByRole('banner').getByRole('button', { name: 'Create' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.type('Send a reminder when a delivery is late');
  const assign = panel(page).getByRole('button', { name: 'Assign Arif Hossain' });
  await expect(assign).toBeVisible();
  for (let i = 0; i < 30 && !(await assign.evaluate((el) => el === document.activeElement)); i += 1)
    await page.keyboard.press('Tab');
  await expect(assign).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByLabel('Assignee')).toHaveText(/Arif Hossain/);
});

test('an issue shows a suggestion, what went wrong before, and its branch name', async ({
  page,
  browser,
}) => {
  const { create } = await newHistory(page, 'SGD');
  const { key } = await create('Send a reminder when a delivery is late');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(`/w/shebok/SGD/issues/${key}`);
  const details = page.getByRole('complementary', { name: 'Details' });
  await expect(details).toContainText(
    'Suggested: 2 like it, both on the first try, 3 h 30 min each',
  );
  const before = page.getByRole('region', { name: 'Before you start' });
  await expect(before).toContainText('1 of 3 finished issues like this one had to be fixed.');
  await expect(before).toContainText('“It was sent twice when the customer tapped again.”');
  await expect(before).toContainText('from a comment');
  // The project has no GitHub, and still gets a name for the branch.
  const development = page.getByRole('region', { name: 'Development' });
  const name = `${key.toLowerCase()}-send-a-reminder-when-a-delivery-is-late`;
  await expect(development).toContainText(name);
  await development.getByRole('button', { name: 'Copy branch name' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(name);
  await accessible(page);

  // Someone who may not see others' hours gets the same without them.
  const arif = await (await browser.newContext()).newPage();
  await signIn(arif, 'arif');
  await arif.goto(`/w/shebok/SGD/issues/${key}`);
  const seen = arif.getByRole('complementary', { name: 'Details' });
  await expect(seen).toContainText('Suggested: 2 like it, both on the first try');
  await expect(seen).not.toContainText('3 h 30 min');
  // A viewer gets none of it.
  const farah = await (await browser.newContext()).newPage();
  await signIn(farah, 'farah');
  await farah.goto(`/w/shebok/SGD/issues/${key}`);
  await expect(farah.getByText('Reporter', { exact: true })).toBeVisible();
  await expect(farah.getByText(/Suggested|Before you start|sent twice/)).toHaveCount(0);
  await expect(farah.getByRole('region', { name: 'Development' })).toHaveCount(0);

  await details.getByRole('button', { name: 'Assign Arif Hossain' }).click();
  await expect(details.getByRole('button', { name: /Change assignee/ })).toContainText(
    'Arif Hossain',
  );
  await expect(details.getByText(/^Suggested/)).toHaveCount(0);
});

test('a whole backlog gets assignees at once, and only after Assign', async ({ page }) => {
  const { create } = await newHistory(page, 'SGE');
  const first = await create('Send a reminder when a delivery is late', { points: 5 });
  const alone = await create('Archive orders older than two years', { points: 2 });
  await page.goto('/w/shebok/SGE/backlog');
  await page.getByRole('button', { name: 'Suggest assignees' }).click();
  const dialog = page.getByRole('dialog', { name: 'Suggest assignees' });
  await expect(dialog).toContainText(
    '2 issues in Backlog have nobody. Nothing changes until you choose Assign.',
  );
  await expect(dialog.getByRole('checkbox', { name: `Assign ${first.key}` })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: `Assign ${alone.key}` })).toBeDisabled();
  await expect(dialog).toContainText('2 like it, both on the first try, 3 h 30 min each');
  await expect(dialog).toContainText('No finished issue is like this one');
  await expect(dialog.getByRole('region', { name: 'Open points' })).toContainText(
    'Arif Hossain8 to 13',
  );
  await accessible(page);

  await dialog.getByRole('combobox', { name: `Assignee for ${alone.key}` }).click();
  await page.getByRole('option', { name: 'Priya Sen' }).click();
  await expect(dialog.getByRole('checkbox', { name: `Assign ${alone.key}` })).toBeChecked();
  await expect(dialog).toContainText('Your choice');
  await dialog.getByRole('button', { name: 'Assign 2 issues' }).click();
  await expect(page.getByText('2 issues assigned', { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  const backlog = page.getByRole('region', { name: 'Backlog' });
  const row = (key: string) => backlog.getByRole('listitem').filter({ hasText: key });
  await expect(row(first.key)).toContainText('Arif Hossain');
  await expect(row(alone.key)).toContainText('Priya Sen');
  // Everyone has someone now, so there is nothing left to suggest.
  await expect(page.getByRole('button', { name: 'Suggest assignees' })).toHaveCount(0);
});

test('an issue that someone changed meanwhile is refused, and the others are assigned', async ({
  page,
}) => {
  const { create, arif } = await newHistory(page, 'SGF');
  const first = await create('Send a reminder when a delivery is late');
  const second = await create('Send a reminder when a rider is late');
  await page.goto('/w/shebok/SGF/backlog');
  await page.getByRole('button', { name: 'Suggest assignees' }).click();
  const dialog = page.getByRole('dialog', { name: 'Suggest assignees' });
  await expect(dialog.getByRole('button', { name: 'Assign 2 issues' })).toBeVisible();
  await send(page, 'patch', `/issues/${second.key}`, { assigneeId: arif, version: second.version });
  await dialog.getByRole('button', { name: 'Assign 2 issues' }).click();
  await expect(dialog.getByRole('alert')).toContainText(`${second.key} changed while`);
  await expect(dialog).not.toContainText(first.key);
  await expect(page.getByText('1 issue assigned', { exact: true })).toBeVisible();
});
