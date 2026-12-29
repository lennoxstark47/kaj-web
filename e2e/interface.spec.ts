import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, signIn, test } from './helpers';

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const white = 'rgb(255, 255, 255)';
const dark = 'rgb(22, 26, 38)';

test('the theme is saved with the person and never flashes the wrong mode', async ({
  page,
  browser,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await signIn(page, 'farah');
  expect(await background(page)).toBe(white);
  await page.getByRole('button', { name: /^Profile/ }).click();
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH');
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  expect((await saved).status()).toBe(200);
  expect(await background(page)).toBe(dark);

  // Hold the app's own script back: the page is already dark before any of it runs.
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => background(page)).toBe(dark);
  await page.unroute('**/assets/*.js');

  // Another computer, set to light. The saved choice wins as soon as they sign in.
  const other = await (await browser.newContext({ colorScheme: 'light' })).newPage();
  await signIn(other, 'farah');
  expect(await background(other)).toBe(dark);
});

test('System follows the computer', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/sign-in');
  expect(await background(page)).toBe(dark);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => background(page)).toBe(white);
});

test('everything works from the keyboard', async ({ page }) => {
  const press = (key: string) => page.keyboard.press(key);
  const tabTo = async (
    name: string | RegExp,
    role: 'button' | 'link' | 'combobox' = 'button',
    within = page.locator('body'),
  ) => {
    const target = within.getByRole(role, { name }).first();
    for (let i = 0; i < 40; i += 1) {
      if (await target.evaluate((el) => el === document.activeElement)) {
        // Focus must show: on the control, or on the row around it.
        const shows = await target.evaluate((el) => {
          const shadow = (e: Element | null) => (e ? getComputedStyle(e).boxShadow : 'none');
          return shadow(el) !== 'none' || shadow(el.closest('tr')) !== 'none';
        });
        expect(shows, `focus shows on ${String(name)}`).toBe(true);
        return;
      }
      await press('Tab');
    }
    throw new Error(`Tab never reached ${String(name)}`);
  };

  await page.goto('/sign-in');
  await page.keyboard.type('arif@example.com');
  await press('Tab');
  await page.keyboard.type('sample password');
  await press('Enter');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: /^Good .+, Arif$/ })).toBeVisible();
  await tabTo('All projects', 'link');
  await press('Enter');
  await expect(main.getByRole('button', { name: 'Create project' })).toBeVisible();

  // Create a project
  await tabTo('Create project', 'button', main);
  await press('Enter');
  await expect(page.getByRole('textbox', { name: 'Name' })).toBeFocused();
  await press('Escape');
  await expect(main.getByRole('button', { name: 'Create project' })).toBeFocused();
  await press('Enter');
  await page.keyboard.type('Keyboard project');
  await press('Tab');
  await expect(page.getByLabel('Key')).toHaveValue('KEY');
  await press('Enter');
  await expect(page.getByRole('heading', { name: 'Keyboard project', level: 1 })).toBeVisible();

  await expect(
    page.getByRole('heading', { name: 'Start the Keyboard project board' }),
  ).toBeVisible();

  // Rename it from the menu. Focus comes back to the menu's button.
  await tabTo('Project actions', 'button', main);
  await press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Rename project' })).toBeFocused();
  await press('Enter');
  await expect(page.getByRole('textbox', { name: 'Name' })).toBeFocused();
  await press('Escape');
  await expect(page.getByRole('button', { name: 'Project actions' })).toBeFocused();

  // Add a person and change their role
  await tabTo('Settings', 'link', main);
  await press('Enter');
  await expect(page.getByRole('table', { name: 'Members' })).toBeVisible();
  await tabTo('Add person', 'button', main);
  await press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByLabel('Person', { exact: true })).toBeFocused();
  await press('Enter');
  // The list moves its highlight just after each key, so wait for it as a person would.
  await expect(page.getByRole('option').first()).toBeFocused();
  await page.keyboard.type('Tom');
  await expect(page.getByRole('option', { name: 'Tom Becker' })).toBeFocused();
  await press('Enter');
  await expect(page.getByLabel('Person', { exact: true })).toHaveText('Tom Becker');
  await tabTo('Add person', 'button', page.getByRole('dialog'));
  await press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  const role = page.getByRole('combobox', { name: 'Role for Tom Becker' });
  await expect(role).toHaveText('Developer');
  await tabTo('Role for Tom Becker', 'combobox', main);
  await press('Enter');
  await expect(page.getByRole('option', { name: 'Developer' })).toBeFocused();
  await press('ArrowDown');
  await expect(page.getByRole('option', { name: 'Viewer' })).toBeFocused();
  await press('Enter');
  await expect(role).toHaveText('Viewer');

  // Archive from the menu
  await page.getByRole('button', { name: 'Project actions' }).focus();
  await press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Rename project' })).toBeFocused();
  await press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Archive project' })).toBeFocused();
  await press('Enter');
  await expect(page).toHaveURL('/w/shebok/projects');
  await expect(main.getByRole('link', { name: 'Keyboard project' })).toHaveCount(0);
});

test('the workspace menu switches workspace', async ({ page }) => {
  await signIn(page, 'priya');
  const main = page.getByRole('main');
  await page.goto('/w/shebok/projects');
  await expect(main.getByRole('link', { name: 'Rider app' })).toBeVisible();
  await page.getByRole('button', { name: 'Shebok Health' }).click();
  await page.getByRole('menuitem', { name: 'Karigor Studio' }).click();
  await expect(page).toHaveURL('/w/karigor/home');
  // A member of Karigor who is in none of its projects.
  await expect(main.getByRole('heading', { name: 'No projects yet' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Workspace settings' })).toHaveCount(0);
});

for (const mode of ['light', 'dark'] as const) {
  test(`screens in ${mode} mode have no accessibility problems`, async ({ page }, info) => {
    // About 40 screens in one test: 20 seconds on a fast computer, and longer on GitHub's.
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: mode });
    const check = async (name: string, skip: string[] = []) => {
      const { violations } = await new AxeBuilder({ page }).disableRules(skip).analyze();
      expect.soft(violations.map((v) => `${name}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${name}-${mode}.png`) });
    };
    await page.goto('/sign-in');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await check('sign-in');
    await signIn(page, 'priya');
    await page.goto('/w/shebok/home');
    await expect(page.getByRole('heading', { name: 'Assigned to me' })).toBeVisible();
    await expect(
      page
        .getByText('Updated 1 issue')
        .or(page.getByText(/created 2 issues/i))
        .first(),
    ).toBeVisible();
    await check('home');
    await page.getByRole('combobox', { name: /^Search issues/ }).fill('pr');
    await expect(page.getByRole('option', { name: /Priya Sen/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /MED-/ }).first()).toBeVisible();
    await check('search');
    await page.keyboard.press('Escape');
    await page.goto('/w/shebok/my-issues');
    await expect(page.getByRole('table', { name: 'Issues' })).toBeVisible();
    await check('my-issues');
    await page.goto('/w/shebok/projects');
    await expect(page.getByRole('table', { name: 'Projects' })).toBeVisible();
    await check('all-projects');
    await page.getByRole('button', { name: 'Shebok Health' }).click();
    await page.getByRole('menuitem', { name: 'Karigor Studio' }).hover();
    // An open menu sits outside the page's landmarks on purpose.
    await check('workspace-menu', ['region']);
    await page.keyboard.press('Escape');
    await page.getByRole('main').getByRole('button', { name: 'Create project' }).click();
    await page.getByRole('textbox', { name: 'Name' }).fill('Lab results');
    await check('create-project');
    await page.keyboard.press('Escape');
    await page.goto('/w/shebok/MED/board');
    const split = page.getByRole('link', { name: 'Split one order' });
    await expect(split).toBeVisible();
    await page.mouse.move(0, 0);
    await check('board');
    await page.getByRole('link', { name: 'Show delivery window' }).hover();
    await page.getByRole('button', { name: /^Actions for/ }).click();
    await page.getByRole('menuitem', { name: 'Copy link' }).hover();
    await check('card-menu', ['region']);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Assignee' }).click();
    await page.getByRole('menuitemcheckbox', { name: /Priya Sen/ }).click();
    await check('assignee-filter', ['region']);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    // Held over In review, then let go with Escape.
    const from = (await split.boundingBox())!;
    const to = (await page.getByRole('region', { name: 'In review' }).boundingBox())!;
    await page.mouse.move(from.x + 20, from.y + 10);
    await page.mouse.down();
    await page.mouse.move(to.x + 60, to.y + 230, { steps: 8 });
    await page.screenshot({ path: info.outputPath(`dragging-${mode}.png`) });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await page.goto('/w/shebok/MED/issues');
    await expect(page.getByRole('table', { name: 'Issues' })).toBeVisible();
    await page.mouse.move(0, 0);
    await check('issues');
    await page.setViewportSize({ width: 1440, height: 1240 });
    await page.goto('/w/shebok/MED/backlog');
    await expect(page.getByRole('region', { name: 'Sprint 7' })).toBeVisible();
    await page.mouse.move(0, 0);
    await check('backlog');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Create sprint' }).click();
    await expect(page.getByRole('dialog').getByLabel('Name')).toHaveValue('Sprint 8');
    await check('create-sprint');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Start sprint' }).click();
    await check('start-sprint');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Complete sprint' }).click();
    await expect(page.getByLabel('Move unfinished issues to')).toHaveText('Sprint 7');
    await check('complete-sprint');
    await page.keyboard.press('Escape');
    await page.goto('/w/shebok/RID/board');
    await expect(page.getByRole('heading', { name: 'Start the Rider app board' })).toBeVisible();
    await check('empty-board');
    await page.goto('/w/shebok/MED/board');
    await page.getByRole('banner').getByRole('button', { name: 'Create' }).click();
    await page.getByRole('dialog').getByLabel('Title').fill('Remind customers');
    await check('create-issue');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1440, height: 1300 });
    await split.click();
    await expect(page.getByText('1 of 3 done')).toBeVisible();
    await expect(page.getByText('Pharmacy matching is merged')).toBeVisible();
    await page.getByRole('button', { name: '3 commits' }).click();
    await page.mouse.move(0, 0);
    await check('issue');
    await page.getByRole('button', { name: /^Status/ }).click();
    await page.getByRole('menuitemradio', { name: 'In review' }).hover();
    await check('status-menu', ['region']);
    await page.keyboard.press('Escape');
    await page.goto('/w/shebok/MED/time');
    const timesheet = page.getByRole('table', { name: 'Timesheet' });
    await timesheet.getByRole('button', { name: 'Arif Hossain' }).click();
    await check('time');
    await page.getByRole('button', { name: 'Log time' }).click();
    await page.getByRole('dialog').getByLabel('Time spent').fill('1h 30m');
    await check('log-time');
    await page.keyboard.press('Escape');
    await page.goto('/w/shebok/MED/time/approvals');
    await page.getByRole('button', { name: /^Return Arif/ }).click();
    await check('return-week');
    await page.keyboard.press('Escape');
    await check('approvals');
    await page.setViewportSize({ width: 1440, height: 1570 });
    await page.goto('/w/shebok/MED/reports');
    await expect(page.getByText('Average 22.5')).toBeVisible();
    await check('reports');
    await page.getByRole('button', { name: 'Show Time by issue as a table' }).click();
    await page.getByRole('img', { name: /^To do/ }).hover();
    await check('reports-table');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/w/shebok/MED/settings/time');
    await expect(page.getByRole('switch')).toBeVisible();
    await check('time-settings');
    await page.goto('/w/shebok/MED/settings/members');
    await expect(page.getByRole('table', { name: 'Members' })).toBeVisible();
    await check('members');
    await page.goto('/w/shebok/MED/settings/board');
    await expect(page.getByRole('table', { name: 'Statuses' })).toBeVisible();
    await check('board-settings');
    await page
      .getByRole('region', { name: 'In review', exact: true })
      .getByRole('button', { name: 'Actions for In review' })
      .last()
      .click();
    await page.getByRole('menuitem', { name: 'Remove status' }).click();
    await expect(page.getByRole('dialog', { name: 'Remove In review?' })).toBeVisible();
    await check('remove-status');
    await page.keyboard.press('Escape');
    await page.goto('/w/shebok/MED/settings/workflow');
    await expect(page.getByRole('button', { name: /^Status To do, / })).toBeVisible();
    await check('workflow-open');
    await page.getByRole('radio', { name: 'Restricted' }).click();
    const move = page.getByRole('button', { name: 'To do to In progress' });
    await expect(move).toHaveCount(1);
    await check('workflow-canvas');
    await page.getByRole('button', { name: /^Status In progress, / }).click();
    await expect(page.getByRole('complementary', { name: 'Status' })).toBeVisible();
    await page.getByRole('checkbox', { name: 'Any status can move here' }).check();
    await check('workflow-status');
    await move.press('Enter');
    await expect(page.getByRole('complementary', { name: 'Move' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Name' }).fill('Start work');
    await check('workflow-move');
    await page.getByRole('radio', { name: 'List' }).click();
    await expect(page.getByRole('table', { name: 'Moves' })).toBeVisible();
    await check('workflow-list');
    await page.getByRole('button', { name: 'Add move' }).click();
    await expect(page.getByRole('dialog', { name: 'Add move' })).toBeVisible();
    await check('add-move');
    await page.keyboard.press('Escape');
    await page.goto('/w/shebok/settings/people');
    await expect(page.getByRole('table', { name: 'People' })).toBeVisible();
    await check('people');
    await page.goto('/w/shebok/settings/github');
    await expect(page.getByText('Paused on GitHub')).toBeVisible();
    await check('github');
    await page.getByRole('button', { name: 'Choose repositories for Medicine delivery' }).click();
    await expect(page.getByRole('dialog').getByRole('checkbox', { checked: true })).toHaveCount(2);
    await check('choose-repositories');
    await page.keyboard.press('Escape');
    // As it is before anyone connects.
    await page.route('**/api/v1/w/shebok/github', (route) =>
      route.fulfill({ json: { available: true, accounts: [], repositories: [] } }),
    );
    await page.goto('/w/shebok/settings/github');
    await expect(page.getByRole('list', { name: 'How to connect' })).toBeVisible();
    await check('github-before');
    await page.goto('/w/shebok/claude');
    await expect(page.getByRole('heading', { name: 'Your tokens' })).toBeVisible();
    await check('claude-connection');
    await page.getByRole('main').getByRole('button', { name: 'Create token' }).click();
    await page.getByRole('dialog').getByLabel('Name').fill(`Laptop ${mode}`);
    await check('create-token');
    await page.getByRole('dialog').getByRole('button', { name: 'Create token' }).click();
    await expect(page.getByRole('heading', { name: 'Token created' })).toBeVisible();
    await check('token-created');
    await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
    await page.goto('/w/shebok/MED/activity');
    await expect(page.getByRole('region', { name: 'Today' })).toBeVisible();
    await check('activity');
    await page.getByRole('button', { name: 'GitHub', exact: true }).click();
    await expect(page.getByText('GitHub, connected by Priya Sen').first()).toBeVisible();
    await check('activity-github');
  });
}
