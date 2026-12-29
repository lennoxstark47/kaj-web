import AxeBuilder from '@axe-core/playwright';
import { expect, signIn, test } from './helpers';

/* "Catch me up" without AI. With it, it is in ai.spec.ts. */

const headers = { 'x-kaj-request': '1' };
const base = '/api/v1/w/shebok';

test('says what an issue waits for, with sources, from the keyboard', async ({ page }) => {
  await signIn(page, 'priya');
  const send = async (path: string, data: object) => {
    const answer = await page.request.post(`${base}${path}`, { headers, data });
    expect(answer.ok(), await answer.text()).toBe(true);
    return (await answer.json()) as { key: string };
  };
  const { key } = await send('/issues', { project: 'MED', type: 'story', title: 'Catch up here' });
  await send('/issues', { project: 'MED', type: 'subtask', parent: key, title: 'A small step' });
  await send(`/issues/${key}/comments`, { body: 'Which pharmacy goes first?' });
  for (let n = 1; n <= 55; n += 1) {
    await send(`/issues/${key}/comments`, { body: `Note ${n}` });
  }

  await page.goto(`/w/shebok/MED/issues/${key}`);
  const open = page.getByRole('button', { name: 'Catch me up' });
  const panel = page.getByRole('region', { name: 'Where this stands' });
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  await open.press('Enter');
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toContainText('Without AI');
  await expect(panel).toContainText('An answer to “Which pharmacy goes first?”');
  await expect(panel).toContainText('1 of 1 subtask to be finished.');
  await expect(panel).toContainText('Someone to take it.');
  await expect(panel.getByText('Changes', { exact: true })).toBeVisible();
  await expect(panel).toContainText('created this issue');
  await expect(panel).not.toContainText('Decided');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
  }

  // The question is older than what the page shows at first, so it is read first.
  const question = page.locator('li', { hasText: 'Which pharmacy goes first?' }).last();
  await panel.getByRole('button', { name: /^Priya Sen’s comment/ }).press('Enter');
  await expect(question).toBeFocused();
  await expect(page.getByRole('button', { name: 'Comments', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await panel.getByRole('link', { name: /A small step/ }).press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'A small step' })).toBeVisible();
  await expect(panel).toHaveCount(0);
});
