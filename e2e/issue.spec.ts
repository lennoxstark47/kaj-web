import type { Page } from '@playwright/test';
import { expect, signIn, slowDown, test, write } from './helpers';

const headers = { 'x-kaj-request': '1' };
async function newIssue(page: Page, fields: object) {
  const response = await page.request.post('/api/v1/w/shebok/issues', {
    headers,
    data: { project: 'PHR', type: 'task', ...fields },
  });
  expect(response.status(), await response.text()).toBe(201);
  return ((await response.json()) as { key: string }).key;
}
const activity = (page: Page) => page.getByRole('region', { name: 'Activity' });

test('an issue is created, finished without a sprint, and its history shows every change', async ({
  page,
}) => {
  await signIn(page, 'arif');
  await page.goto('/w/shebok/PHR/board');
  await page.getByRole('banner').getByRole('button', { name: 'Create' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Title')).toBeFocused();
  await expect(dialog.getByLabel('Project')).toHaveText('Pharmacy portal (PHR)');
  await dialog.getByRole('button', { name: 'Create issue' }).click();
  await expect(dialog.getByText('Enter a title')).toBeVisible();
  await dialog.getByLabel('Title').fill('ঔষধের তালিকা দেখান');
  await write(dialog.getByRole('textbox', { name: 'Description' }), 'একটি **জরুরি** কাজ');
  const points = dialog.getByRole('combobox', { name: 'Story points' });
  const hint = '13 is too big for one issue. Break it down.';
  await points.click();
  await expect(page.getByRole('option')).toHaveText(['None', '1', '2', '3', '5', '8', '13']);
  await page.getByRole('option', { name: '13' }).click();
  await expect(points).toHaveAccessibleDescription(hint);
  await points.click();
  await page.getByRole('option', { name: '8' }).click();
  await expect(dialog.getByText(hint)).toHaveCount(0);
  await dialog.getByLabel('Labels').fill('তালিকা, search');
  await dialog.getByLabel('Due date').fill('2027-01-05');

  await dialog.getByRole('button', { name: 'Create issue' }).click();
  await expect(page.getByText('Issue created', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'View issue' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ঔষধের তালিকা দেখান');
  await expect(page.locator('strong', { hasText: 'জরুরি' })).toBeVisible();
  const details = page.getByRole('complementary', { name: 'Details' });
  await expect(details).toContainText('Tue 5 Jan 2027');
  await expect(details).toContainText('তালিকা');

  await details.getByRole('button', { name: /Change priority/ }).click();
  await page.getByRole('menuitemradio', { name: 'Urgent' }).click();
  await expect(details).toContainText('Urgent');
  await details.getByRole('button', { name: /Change assignee/ }).click();
  await page.getByRole('menuitemradio', { name: 'Priya Sen' }).click();
  const change = details.getByRole('button', { name: /Change story points/ });
  await expect(change).toContainText('8');
  await change.click();
  await page.getByRole('menuitemradio', { name: '13' }).click();
  await expect(details.getByText(hint)).toBeVisible();
  await details.getByRole('button', { name: /^Status/ }).click();
  await page.getByRole('menuitemradio', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'ঔষধের তালিকা দেখান' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('New title');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New title');

  const history = activity(page);
  await history.getByRole('button', { name: 'History' }).click();
  await expect(history.getByRole('listitem')).toHaveCount(6);
  for (const [what, from, to] of [
    ['title', 'ঔষধের তালিকা দেখান', 'New title'],
    ['status', 'To do', 'Done'],
    ['story points', '8', '13'],
    ['assignee', 'None', 'Priya Sen'],
    ['priority', 'Medium', 'Urgent'],
  ]) {
    const entry = history.getByRole('listitem').filter({ hasText: `changed the ${what}` });
    await expect(entry).toContainText('Arif Hossain');
    await expect(entry).toContainText(from!);
    await expect(entry).toContainText(to!);
  }
  await expect(history.getByRole('listitem').last()).toContainText('created this issue');

  await page.getByRole('button', { name: 'Add subtask' }).click();
  await dialog.getByLabel('Title').fill('A small part');
  await dialog.getByRole('button', { name: 'Add subtask' }).click();
  await expect(page.getByRole('region', { name: 'Subtasks' })).toContainText('A small part');
  await expect(page.getByText('0 of 1 done')).toBeVisible();
});

test('someone else’s new description is shown before it is replaced', async ({ page, browser }) => {
  await signIn(page, 'arif');
  const key = await newIssue(page, { title: 'Shared', description: 'Original' });
  await page.goto(`/w/shebok/PHR/issues/${key}`);
  await page.getByRole('button', { name: 'Edit description' }).click();
  await page.getByRole('textbox', { name: 'Description' }).fill('Mine');

  const nadia = await (await browser.newContext()).newPage();
  await signIn(nadia, 'nadia');
  await nadia.goto(`/w/shebok/PHR/issues/${key}`);
  await nadia.getByRole('button', { name: 'Edit description' }).click();
  await nadia.getByRole('textbox', { name: 'Description' }).fill('Theirs');
  await nadia.getByRole('button', { name: 'Save' }).click();
  await expect(nadia.getByText('Theirs')).toBeVisible();

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    `${key} changed while you were editing. Review the new version, then save again.`,
  );
  await expect(page.getByRole('region', { name: 'New version' })).toContainText('Theirs');
  await expect(page.getByRole('region', { name: 'New version' })).toContainText('Nadia Rahman');
  await expect(page.getByRole('textbox', { name: 'Description' })).toHaveText('Mine');
  await page.getByRole('button', { name: 'Save my version' }).click();
  await expect(page.getByRole('region', { name: 'Description' })).toContainText('Mine');
});

test('a script in a comment does nothing, and comments can be edited and deleted', async ({
  page,
}) => {
  await signIn(page, 'arif');
  const key = await newIssue(page, { title: 'Commented' });
  await page.goto(`/w/shebok/PHR/issues/${key}`);
  const attack =
    '<script>window.hacked=1</script><img src=x onerror="window.hacked=1">\n\n[x](javascript:window.hacked=1) ![p](https://evil.example/p.png)';
  await write(page.getByRole('textbox', { name: 'Add a comment' }), attack);
  await page.getByRole('button', { name: 'Add comment' }).click();
  await expect(activity(page).getByText('<script>window.hacked=1</script>')).toBeVisible();
  await activity(page).getByText('x', { exact: true }).click();
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
  await expect(activity(page).locator('script, img')).toHaveCount(0);

  await page.getByRole('button', { name: 'Comment actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit comment' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Comment' }).fill('Better now');
  await page.getByRole('button', { name: 'Save comment' }).click();
  await expect(activity(page)).toContainText('Better now');
  await expect(activity(page)).toContainText('edited');
  await page.getByRole('button', { name: 'Comment actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete comment' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete comment' }).click();
  await expect(activity(page)).not.toContainText('Better now');
  await expect(activity(page)).toContainText('deleted a comment');
});

test('a viewer reads plain text and can comment', async ({ page }) => {
  await signIn(page, 'farah');
  await page.goto('/w/shebok/MED/board');
  await page.getByRole('link', { name: 'Split one order' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Split one order/);
  const main = page.getByRole('main');
  await expect(main.getByRole('button', { name: /Change|Edit|Add subtask|^Status/ })).toHaveCount(
    0,
  );
  await expect(main.getByRole('button', { name: 'Issue actions' })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Details' })).toContainText('Priya Sen');
  await page.getByRole('textbox', { name: 'Add a comment' }).fill('Looks right to me');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(activity(page)).toContainText('Looks right to me');
});

test('what is typed while a comment is saved stays in the field', async ({ page }) => {
  await signIn(page, 'priya');
  const key = await newIssue(page, { title: 'Two quick comments' });
  await page.goto(`/w/shebok/PHR/issues/${key}`);
  await slowDown(page, `**/issues/${key}/comments`);
  const field = page.getByRole('textbox', { name: 'Add a comment' });
  await field.fill('The first one.');
  await page.getByRole('button', { name: 'Add comment' }).click();
  await field.pressSequentially(' And the second.');
  const comments = activity(page).getByRole('listitem');
  await expect(comments.filter({ hasText: 'The first one.' })).toHaveCount(1);
  await expect(field).toHaveText('And the second.');
  await page.getByRole('button', { name: 'Add comment' }).click();
  await expect(comments.filter({ hasText: 'And the second.' })).toHaveCount(1);
  await expect(field).toHaveText('');
});

test('an older value stays selected until replaced', async ({ page }) => {
  await signIn(page, 'arif');
  const key = await newIssue(page, { title: 'Earlier estimate' });
  let writes = 0;
  await page.route('**/api/v1/w/shebok/issues/' + key, async (route) => {
    if (route.request().method() !== 'GET') {
      writes++;
      return route.continue();
    }
    if (writes) return route.continue();
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...((await response.json()) as object), points: 4 } });
  });
  await page.goto('/w/shebok/PHR/issues/' + key);
  const change = page.getByRole('button', { name: /Change story points/ });
  await expect(change).toContainText('4');
  await change.click();
  const items = page.getByRole('menuitemradio');
  await expect(items).toHaveText(['None', '4', '1', '2', '3', '5', '8', '13']);
  const selected = page.getByRole('menuitemradio', { name: '4', checked: true });
  await selected.click();
  await expect(items).toHaveCount(0);
  expect(writes).toBe(0);
  await change.click();
  await page.getByRole('menuitemradio', { name: '13' }).click();
  await expect(change).toContainText('13');
  await change.click();
  await expect(page.getByRole('menuitemradio', { name: '4' })).toHaveCount(0);
  await page.getByRole('menuitemradio', { name: '8' }).click();
  await expect(change).toContainText('8');
  await expect(page.getByText('13 is too big for one issue. Break it down.')).toHaveCount(0);
});
