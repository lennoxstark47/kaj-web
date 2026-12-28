import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, signIn, test, write } from './helpers';

/*
 * AI: its settings on screen 45, and the buttons in a new issue. Lake is a customer that only these
 * tests use. They run one after another, because they turn AI on and off for all of it.
 */
test.describe.configure({ mode: 'serial' });

const key = 'sk-or-v1-test-only-0123456789abcdef';
const base = '/api/v1/w/lake';
const headers = { 'x-kaj-request': '1' };

const accessible = async (page: Page) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
};
async function openForm(page: Page, project: string) {
  const made = await page.request.post(`${base}/projects`, {
    headers,
    data: { name: `AI ${project}`, key: project },
  });
  expect(made.ok(), await made.text()).toBe(true);
  await page.goto(`/w/lake/${project}/board`);
  await page.getByRole('banner').getByRole('button', { name: 'Create' }).click();
  const dialog = page.getByRole('dialog');
  return {
    dialog,
    title: dialog.getByLabel('Title'),
    description: dialog.getByRole('textbox', { name: 'Description' }),
    panel: dialog.getByRole('region', { name: 'Suggestions' }),
    subtasks: dialog.getByRole('list', { name: 'Subtasks' }),
    button: (name: string) => dialog.getByRole('button', { name, exact: true }),
  };
}
const turn = async (page: Page, data: object) => {
  const answer = await page.request.patch(`${base}/ai/settings`, { headers, data });
  expect(answer.ok(), await answer.text()).toBe(true);
};

test('without AI, no button for it is shown', async ({ page }) => {
  await signIn(page, 'lake');
  const { title, description, panel, button } = await openForm(page, 'OFF');
  await title.fill('Refunds for cancelled orders');
  await write(description, 'Give the money back to people who cancelled an order in time.');
  await description.blur();
  await expect(panel).toContainText('How will you know it’s finished?');
  await expect(button('Write it for me')).toHaveCount(0);
  await title.fill('টাকা ফেরত');
  await write(description, 'টাকা ফেরত দিন।');
  await description.blur();
  await expect(panel).not.toContainText('Make it clearer');
  await expect(button('Check it with AI')).toHaveCount(0);
});

test('an admin turns it on with a key, and changes what it may cost', async ({ page }) => {
  await signIn(page, 'lake');
  await page.goto('/w/lake/settings/ai');
  const use = page.getByRole('switch', { name: 'Use AI' });
  await expect(use).not.toBeChecked();
  await expect(page.getByText('None yet')).toBeVisible();
  await accessible(page);

  await use.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Key')).toBeFocused();
  await dialog.getByLabel('Key').fill('sk-or-v1-something-that-is-wrong');
  await dialog.getByRole('button', { name: 'Save and turn on' }).click();
  await expect(dialog).toContainText('OpenRouter doesn’t know this key');
  await accessible(page);
  await dialog.getByLabel('Key').fill(key);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(use).toBeChecked();
  await expect(use).toBeFocused();
  await expect(page.getByText(/Saved by Lake Admin, .*It can’t be shown again/)).toBeVisible();
  expect(await page.content()).not.toContain(key);

  await page.getByRole('button', { name: 'Change model', exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Model' }).click();
  // The one that stands in can't be the first one too.
  await expect(page.getByRole('option', { name: 'Qwen4 35B' })).toHaveCount(0);
  await page.getByRole('option', { name: 'Gemma 4 26B' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('definition').filter({ hasText: 'Gemma 4 26B' })).toBeVisible();

  await page.getByRole('button', { name: 'Change limit' }).click();
  await dialog.getByLabel('Dollars a month').fill('lots');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toContainText('Enter an amount from 0 to 1,000');
  await dialog.getByLabel('Dollars a month').fill('2.50');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Stops at $2.50 a month')).toBeVisible();
  await accessible(page);
});

test('a draft is shown first, and goes into the form with a button', async ({ page }) => {
  await signIn(page, 'lake');
  const { title, description, panel, button } = await openForm(page, 'WRI');
  await title.fill('Refunds for cancelled orders');
  await write(description, 'Give the money back to people who cancelled an order in time.');
  await description.blur();
  // With nothing written there is one hint, and nothing to ask AI.
  const text = (await description.textContent())!;
  await write(description, '');
  await description.blur();
  await expect(panel).toContainText('Describe what should happen');
  await expect(panel).not.toContainText('How will you know it’s finished?');
  await expect(button('Write it for me')).toHaveCount(0);
  await write(description, text);
  await description.blur();
  await button('Write it for me').press('Enter');
  await expect(panel).toContainText('Done when: the customer sees the money in the order history');
  await expect(panel).toContainText('From AI');
  await expect(description).toHaveText(/in time\.$/);
  await accessible(page);
  await expect(button('Use it')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(description).toBeFocused();
  await expect(description.locator('p')).toHaveText([
    /in time\.$/,
    'Done when: the customer sees the money in the order history',
  ]);
  await description.blur();
  await expect(panel).toContainText('Clear enough to start');

  await write(description, 'It is needed soon, by the people who asked for it.');
  await description.blur();
  await button('Write it for me').click();
  await expect(panel).toContainText('AI asks: Who gets the refund?');
  await expect(panel).toContainText('Write the answer in the description, then try again.');
  await write(description, 'Nobody can do this by hand at the end of a week.');
  await description.blur();
  await expect(panel).not.toContainText('AI asks');
});

test('a paragraph is split, and what fails is said', async ({ page }) => {
  await signIn(page, 'lake');
  const { title, description, panel, subtasks, button } = await openForm(page, 'SPL');
  await title.fill('Refunds for cancelled orders');
  const long =
    'People who cancel an order wait a long time for their money because somebody has to do it by hand. The order history doesn’t mention it, so they call us. The pharmacy only hears about it at the end of the week, and by then the medicine has already been packed.';
  await write(description, `${long} Nobody can do this.`);
  await description.blur();
  await button('Split it for me').click();
  await expect(panel).toContainText('AI couldn’t do this. You can still write it yourself.');
  await write(description, long);
  await description.blur();
  await expect(panel).not.toContainText('AI couldn’t do this');
  await button('Split it for me').click();
  await button('Add 2 subtasks').click();
  await expect(subtasks.getByRole('listitem')).toHaveText([
    'Give the money back by itself',
    'Show refunds in the order history',
  ]);
  await expect(panel).not.toContainText('This is a long paragraph');
});

test('a ticket in Bangla is made clear with only what the check offers', async ({ page }) => {
  await signIn(page, 'lake');
  const { dialog, title, description, panel, subtasks, button } = await openForm(page, 'BAN');
  const rough = 'টাকা ফেরত দিন। অর্ডারের ইতিহাসে দেখান। ফার্মেসিকে জানান।';
  await title.fill('টাকা ফেরত');
  await write(description, rough);
  await description.blur();
  await expect(panel).toContainText('Kaj only reads English by itself');
  await accessible(page);
  await button('Check it with AI').click();
  await expect(panel).toContainText('How will you know it’s finished?');
  await expect(panel.getByRole('listitem').filter({ hasText: /^টাকা ফেরত দিন$/ })).toBeVisible();

  await button('Add line').click();
  await page.keyboard.type('গ্রাহক পুরো টাকা পেয়েছেন।');
  await expect(description.locator('> p').last()).toHaveText('Done when: গ্রাহক পুরো টাকা পেয়েছেন।');
  await button('Add 3 subtasks').click();
  await expect(subtasks.getByRole('listitem')).toHaveText([
    'টাকা ফেরত দিন',
    'অর্ডারের ইতিহাসে দেখান',
    'ফার্মেসিকে জানান',
  ]);
  // It changed since, so it isn't called clear before it is read again.
  await expect(panel).not.toContainText('Clear enough');
  await button('Check again with AI').click();
  await expect(panel).toContainText('Clear enough to start');
  await accessible(page);
  await button('Create issue').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('টাকা ফেরত, with 3 subtasks').first()).toBeVisible();
});

test('a long discussion is read once, and again only with a button', async ({ page }) => {
  await signIn(page, 'lake');
  const send = async (path: string, data: object) => {
    const answer = await page.request.post(`${base}${path}`, { headers, data });
    expect(answer.ok(), await answer.text()).toBe(true);
    return (await answer.json()) as { key: string };
  };
  const spent = async () => {
    const answer = await page.request.get(`${base}/ai/settings`);
    return ((await answer.json()) as { spentThisMonth: number }).spentThisMonth;
  };
  await send('/projects', { name: 'AI CAT', key: 'CAT' });
  const { key: issue } = await send('/issues', { project: 'CAT', type: 'task', title: 'Split it' });
  const say = (body: string) => send(`/issues/${issue}/comments`, { body });
  for (const text of [
    'Three pharmacies made the fee confusing.',
    'Agreed: Two pharmacies at most.',
    'The matching is merged.',
    'Open: Who pays the second delivery fee is not settled.',
    'I will look at the page tomorrow.',
  ]) {
    await say(text);
  }
  await page.goto(`/w/lake/CAT/issues/${issue}`);
  const open = page.getByRole('button', { name: 'Catch me up' });
  const panel = page.getByRole('region', { name: 'Where this stands' });
  await open.click();
  await expect(panel).toContainText('With only a few comments, nothing is sent to AI.');
  await expect(panel).toContainText('Without AI');
  await open.click();
  await expect(panel).toHaveCount(0);

  await say('The page is ready.');
  await open.press('Enter');
  await expect(panel).toContainText('From AI');
  await expect(panel).toContainText('Two pharmacies at most.');
  await expect(panel).toContainText('Who pays the second delivery fee is not settled.');
  await expect(panel).toContainText('Someone to take it. Nobody has it now.');
  await expect(panel).toContainText('Written just now. It isn’t written again until');
  await accessible(page);

  // From the keyboard to the comment that says so.
  const source = panel.getByRole('button', { name: /^Lake Admin’s comment, just now/ }).first();
  await source.press('Enter');
  const comment = page.getByRole('listitem').filter({ hasText: 'Agreed: Two pharmacies' });
  await expect(comment).toBeFocused();

  const before = await spent();
  await panel.getByRole('button', { name: 'Close' }).press('Enter');
  await expect(panel).toHaveCount(0);
  await expect(open).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(panel).toContainText('Two pharmacies at most.');
  expect(await spent()).toBe(before);

  await say('Agreed: The customer pays it.');
  await expect(panel).toContainText('The comments changed since.', { timeout: 15_000 });
  await expect(panel).not.toContainText('The customer pays it.');
  expect(await spent()).toBe(before);
  await panel.getByRole('button', { name: 'Read them again' }).click();
  await expect(panel).toContainText('The customer pays it.');
  await expect(panel).toContainText('Written just now');
  expect(await spent()).toBeGreaterThan(before);

  await say('Nobody can read this.');
  await page.reload();
  await open.click();
  await expect(panel).toContainText('AI couldn’t do this. The comments are still there to read.');
  // What code found is there all the same.
  await expect(panel).toContainText('Someone to take it.');
  await expect(panel.getByRole('button', { name: 'Try again' })).toBeVisible();
  await accessible(page);
});

test('at the limit the buttons say so, and the check goes on', async ({ page }) => {
  await signIn(page, 'lake');
  await turn(page, { monthlyLimitCents: 0 });
  await page.goto('/w/lake/settings/ai');
  await expect(page.getByText('The limit is reached')).toBeVisible();
  const { title, description, panel, button } = await openForm(page, 'LIM');
  await title.fill('Refunds for cancelled orders');
  await write(description, 'Give the money back to everyone who asks for it this week.');
  await description.blur();
  await button('Write it for me').click();
  await expect(panel).toContainText('AI has reached this month’s spending limit');
  await expect(button('Add line')).toBeVisible();

  await page.goto('/w/lake/settings/ai');
  await page.getByRole('button', { name: 'Replace key' }).click();
  await page.getByRole('button', { name: 'Remove key' }).click();
  await expect(page.getByRole('switch', { name: 'Use AI' })).not.toBeChecked();
  await expect(page.getByText('None yet')).toBeVisible();
});

test('is for admins only', async ({ page }) => {
  await signIn(page, 'nadia');
  await page.goto('/w/shebok/settings/ai');
  await expect(page.getByRole('switch', { name: 'Use AI' })).toHaveCount(0);
  await expect(page.getByRole('main')).toContainText(/admin/i);
});
