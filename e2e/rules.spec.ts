import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, github, newWorkflowProject as newProject, signIn, test } from './helpers';

const headers = { 'x-kaj-request': '1' };
const base = '/api/v1/w/shebok';
/** The worker looks for jobs every 2 seconds, and Kaj asks its server again every 10. */
const soon = { timeout: 20_000 };

const send = async <T>(
  page: Page,
  method: 'post' | 'put' | 'patch',
  path: string,
  data: object,
) => {
  const response = await page.request[method](base + path, { headers, data });
  expect(response.ok(), await response.text()).toBe(true);
  return (response.status() === 204 ? null : await response.json()) as T;
};
const read = async <T>(page: Page, path: string) =>
  (await (await page.request.get(base + path)).json()) as T;
const statusesOf = async (page: Page, key: string) => {
  const { choices } = await read<{ choices: { statuses: { id: string; name: string }[] } }>(
    page,
    `/projects/${key}/rules`,
  );
  return Object.fromEntries(choices.statuses.map(({ id, name }) => [name, id]));
};
const rows = (page: Page) => page.getByRole('table', { name: 'Rules' }).locator('tbody tr');
const log = (page: Page) => page.getByRole('table', { name: 'What it did' }).locator('tbody tr');
const accessible = async (page: Page, where: string, not: string[] = []) => {
  const { violations } = await new AxeBuilder({ page }).disableRules(not).analyze();
  expect(
    violations.map((v) => `${v.id} ${v.nodes[0]?.html}`),
    where,
  ).toEqual([]);
};

test('a project manager makes, changes, orders and removes rules with the keyboard', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'RLA');
  await page.goto('/w/shebok/RLA/settings');
  await page.getByRole('link', { name: 'Rules', exact: true }).press('Enter');

  // Nothing yet, so the ready-made ones are there at once.
  await page
    .getByRole('button', { name: 'Set up Subtasks finished means In review' })
    .press('Enter');
  await expect(page.getByLabel('Name')).toHaveValue('Subtasks finished means In review');
  await expect(page.getByRole('combobox', { name: 'What starts it' })).toHaveText(
    'All subtasks finished',
  );
  await page.getByRole('button', { name: 'Turn on rule' }).press('Enter');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText(
    'When all subtasks are finished, move the issue to In review',
  );
  await expect(
    page.getByRole('switch', { name: 'Subtasks finished means In review' }),
  ).toBeChecked();

  // One from nothing.
  await page.getByRole('button', { name: 'New rule' }).press('Enter');
  await page.getByRole('button', { name: 'Turn on rule' }).press('Enter');
  await expect(page.getByText('Enter a name')).toBeVisible();
  await expect(page.getByText('Choose a value for every action, or remove it')).toBeVisible();
  await page.getByLabel('Name').fill('Bugs are high');
  await page.getByRole('button', { name: 'Add condition' }).press('Enter');
  const what = page.getByRole('combobox', { name: 'Condition 1: what' });
  await expect(what).toBeFocused();
  await page.getByRole('combobox', { name: 'Condition 1: value' }).press('Enter');
  await page.getByRole('option', { name: 'Bug' }).press('Enter');
  await page.getByRole('combobox', { name: 'Action 1: what' }).press('Enter');
  await page.getByRole('option', { name: 'Set priority' }).press('Enter');
  await page.getByRole('combobox', { name: 'Action 1: value' }).press('Enter');
  await page.getByRole('option', { name: 'High' }).press('Enter');
  // Added and taken out again. The focus stays near.
  await page.getByRole('button', { name: 'Add action' }).press('Enter');
  await page.getByRole('button', { name: 'Remove action 2' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Add action' })).toBeFocused();
  await page.getByRole('button', { name: 'Save, turned off' }).press('Enter');
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).last()).toContainText(
    'When an issue is created, if it is a bug, set its priority to High',
  );
  const bugs = page.getByRole('switch', { name: 'Bugs are high' });
  await expect(bugs).not.toBeChecked();
  await bugs.press('Space');
  await expect(bugs).toBeChecked();
  await expect(page.getByText('2 of 20 rules on.')).toBeVisible();

  // It works.
  await send(page, 'post', '/issues', { project: 'RLA', type: 'bug', title: 'It crashes' });
  await expect(rows(page).last()).toContainText('Done', soon);
  await page.getByRole('link', { name: 'Bugs are high' }).press('Enter');
  await expect(log(page)).toContainText('Issue created');
  await expect(log(page)).toContainText('Set priority to High');
  await page.getByRole('link', { name: 'RLA-1' }).press('Enter');
  await expect(
    page.getByText('Rule “Bugs are high”, for Priya Sen, changed the priority'),
  ).toBeVisible();
  await page.goBack();

  // Change it, move it up, and remove it.
  await page.getByRole('button', { name: 'Edit' }).press('Enter');
  await page.getByLabel('Name').fill('Bugs come first');
  await page.getByRole('button', { name: 'Save changes' }).press('Enter');
  await expect(rows(page).last()).toContainText('Bugs come first');
  const menu = page.getByRole('button', { name: 'Actions for Bugs come first' });
  await menu.press('Enter');
  await page.getByRole('menuitem', { name: 'Move up' }).press('Enter');
  await expect(rows(page).first()).toContainText('Bugs come first');
  await menu.press('Enter');
  await page.getByRole('menuitem', { name: 'Remove rule' }).press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: 'Remove rule' }).press('Enter');
  await expect(rows(page)).toHaveCount(1);
});

test('merging a pull request moves its issue to Done, and history names the rule', async ({
  page,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'RLB', ['Ship it']);
  const { repositories } = await read<{ repositories: { id: string; name: string }[] }>(
    page,
    '/github',
  );
  const name = 'shebok-health/infrastructure';
  const id = repositories.find((one) => one.name === name)!.id;
  await send(page, 'put', '/projects/RLB/repositories', { repositories: [id] });
  await page.goto('/w/shebok/RLB/settings/rules');
  await expect(page.getByText('Needs GitHub')).toHaveCount(0);
  await page.getByRole('button', { name: 'Set up Merged means Done' }).click();
  await page.getByLabel('Branch it goes into').fill('main');
  await page.getByRole('button', { name: 'Turn on rule' }).click();
  await expect(rows(page)).toContainText('When every pull request is merged into main');

  const onGithub = async (pull: object) => {
    const answer = await page.request.post(`${github}/stand-in/pull`, {
      data: { repository: name, ...pull },
    });
    return Number(((await answer.json()) as { url: string }).url.split('/').at(-1));
  };
  const number = await onGithub({ title: 'RLB-1 Ship it' });
  await page.goto('/w/shebok/RLB/issues/RLB-1');
  await expect(page.getByText(`#${number}`).first()).toBeVisible(soon);
  await onGithub({ number, state: 'closed', merged: true });
  // By itself, without a reload.
  await expect(page.getByRole('button', { name: 'Status: Done' })).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByText('Rule “Merged means Done”, for Priya Sen, changed the status'),
  ).toBeVisible(soon);
  await page.goto('/w/shebok/RLB/activity');
  await page.getByRole('button', { name: 'Rules' }).click();
  await expect(
    page.getByText(/^Rule “Merged means Done”, for Priya Sen, moved RLB-1 to Done/),
  ).toBeVisible();
  await expect(page.getByText('Priya Sen created')).toHaveCount(0);
});

test('two rules that undo each other stop, and the log says why', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'RLC', ['Back and forth']);
  const ids = await statusesOf(page, 'RLC');
  for (const [name, from, to] of [
    ['Forth', 'In progress', 'To do'],
    ['Back', 'To do', 'In progress'],
  ] as const) {
    await send(page, 'post', '/projects/RLC/rules', {
      name,
      trigger: { kind: 'status', to: ids[from] },
      actions: [{ kind: 'status', statusId: ids[to] }],
      enabled: true,
    });
  }
  await send(page, 'patch', '/issues/RLC-1', { version: 1, statusId: ids['In progress'] });
  await page.goto('/w/shebok/RLC/settings/rules');
  await page.getByRole('link', { name: 'Forth' }).click();
  await expect(log(page)).toHaveCount(2, soon);
  await expect(log(page).first()).toContainText('Rule “Back”');
  await expect(log(page).first()).toContainText('Stopped');
  await expect(log(page).first()).toContainText(
    'It had already changed this issue in the same chain of rules',
  );
});

test('removing a status says which rules pause, and a paused rule says why', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'RLD');
  const ids = await statusesOf(page, 'RLD');
  await send(page, 'post', '/projects/RLD/rules', {
    name: 'Talk means review',
    trigger: { kind: 'comment' },
    actions: [{ kind: 'status', statusId: ids['In review'] }],
    enabled: true,
  });
  await page.goto('/w/shebok/RLD/settings/board');
  await page
    .getByRole('region', { name: 'In review', exact: true })
    .getByRole('button', { name: 'Actions for In review' })
    .last()
    .click();
  await page.getByRole('menuitem', { name: 'Remove status' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove In review?' });
  await expect(dialog).toContainText(
    'A rule uses In review, and pauses when you save: “Talk means review”.',
  );
  await dialog.getByRole('button', { name: 'Remove status' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Board saved', { exact: true })).toBeVisible();
  await page.goto('/w/shebok/RLD/settings/rules');
  await expect(rows(page)).toContainText('Paused because a status it uses was removed.');
  await expect(page.getByRole('switch')).not.toBeChecked();
  // Turning it on is refused until it names a status that is there.
  await page.getByRole('switch').click();
  await expect(page.getByText('Talk means review is still off')).toBeVisible();
  await expect(page.getByRole('switch')).not.toBeChecked();
});

test('a developer sees rules but can’t change them, and a viewer sees only that one did it', async ({
  page,
  browser,
}) => {
  await signIn(page, 'priya');
  await newProject(page, 'RLE', ['Shared']);
  const members = await read<{ id: string; name: string }[]>(page, '/members');
  for (const [name, role] of [
    ['Arif Hossain', 'developer'],
    ['Farah', 'viewer'],
  ] as const) {
    const { id } = members.find((member) => member.name.startsWith(name))!;
    await send(page, 'put', `/projects/RLE/members/${id}`, { role });
  }
  await send(page, 'post', '/projects/RLE/rules', {
    name: 'Points mean high',
    trigger: { kind: 'field', field: 'points' },
    actions: [{ kind: 'priority', priority: 'high' }],
    enabled: true,
  });
  await send(page, 'patch', '/issues/RLE-1', { version: 1, points: 3 });
  await page.goto('/w/shebok/RLE/issues/RLE-1');
  await expect(page.getByText(/^Rule “Points mean high”/)).toBeVisible(soon);

  const arif = await (await browser.newContext()).newPage();
  await signIn(arif, 'arif');
  await arif.goto('/w/shebok/RLE/issues/RLE-1');
  await arif.getByRole('link', { name: '“Points mean high”' }).click();
  await expect(log(arif)).toContainText('Set priority to High');
  await expect(arif.getByRole('switch')).toHaveCount(0);
  await expect(arif.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await arif.getByRole('main').getByRole('link', { name: 'Rules', exact: true }).click();
  await expect(rows(arif)).toContainText('On');
  await expect(arif.getByRole('button', { name: 'New rule' })).toHaveCount(0);
  await arif.goto('/w/shebok/RLE/settings/rules/new');
  await expect(arif.getByText('You need the project manager role to open this page')).toBeVisible();

  const farah = await (await browser.newContext()).newPage();
  await signIn(farah, 'farah');
  await farah.goto('/w/shebok/RLE/issues/RLE-1');
  await expect(farah.getByText('A rule, for Priya Sen, changed the priority')).toBeVisible();
  await expect(farah.getByText('Points mean high')).toHaveCount(0);
  await farah.goto('/w/shebok/RLE/settings/rules');
  await expect(farah.getByText('You need the developer role to open Rules')).toBeVisible();
});

for (const mode of ['light', 'dark'] as const) {
  test(`the rules screens have no accessibility problems in ${mode} mode`, async ({
    page,
  }, info) => {
    const key = mode === 'light' ? 'RLF' : 'RLG';
    await page.emulateMedia({ colorScheme: mode });
    await signIn(page, 'nadia');
    await newProject(page, key, ['Look at me']);
    const ids = await statusesOf(page, key);
    const check = async (name: string, not: string[] = []) => {
      await page.screenshot({ path: info.outputPath(`${name}-${mode}.png`), fullPage: true });
      await accessible(page, name, not);
    };
    await page.goto(`/w/shebok/${key}/settings/rules`);
    await expect(page.getByRole('region', { name: 'Ready-made rules' })).toBeVisible();
    await check('rules-none');
    await page.getByRole('button', { name: 'Set up Failed checks go back' }).click();
    await page.getByRole('button', { name: 'Add condition' }).click();
    await page.getByRole('button', { name: 'Turn on rule' }).click();
    await expect(page.getByText('Choose a value for every condition')).toBeVisible();
    await check('rule-form');
    for (const [name, action] of [
      ['Talk means done', { kind: 'status', statusId: ids.Done }],
      ['Talk goes in the sprint', { kind: 'sprint', to: 'active' }],
    ] as const) {
      await send(page, 'post', `/projects/${key}/rules`, {
        name,
        trigger: { kind: 'comment' },
        actions: [action],
        enabled: true,
      });
    }
    await send(page, 'post', `/issues/${key}-1/comments`, { body: 'Hello' });
    await page.goto(`/w/shebok/${key}/settings/rules`);
    await expect(rows(page).first()).toContainText('Done', soon);
    await expect(rows(page).last()).toContainText('Refused', soon);
    await check('rules');
    await page.getByRole('button', { name: 'Actions for Talk means done' }).click();
    await check('rule-menu', ['region']);
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Talk goes in the sprint' }).click();
    await expect(log(page)).toContainText('There is no active sprint');
    await check('rule-log');
    await page.goto(`/w/shebok/${key}/activity`);
    await expect(page.getByText(/^Rule “Talk means done”/)).toBeVisible();
    await check('rule-activity');
  });
}
