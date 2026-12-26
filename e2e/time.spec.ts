import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, signIn, test } from './helpers';

const headers = { 'x-kaj-request': '1' };
type Person = { id: string; name: string };

/** Each test uses its own project, because they run at the same time. */
async function newProject(page: Page, key: string, settings: object = {}) {
  const send = async (method: 'post' | 'patch' | 'put', path: string, data: object) => {
    const response = await page.request[method](`/api/v1/w/shebok${path}`, { headers, data });
    expect(response.ok(), await response.text()).toBe(true);
  };
  const people = (await (await page.request.get('/api/v1/w/shebok/members')).json()) as Person[];
  const idOf = (name: string) => people.find((person) => person.name.startsWith(name))!.id;
  await send('post', '/projects', { name: `Time ${key}`, key });
  if (Object.keys(settings).length > 0) await send('patch', `/projects/${key}`, settings);
  await send('put', `/projects/${key}/members/${idOf('Nadia')}`, { role: 'manager' });
  for (const name of ['Arif', 'Tom']) {
    await send('put', `/projects/${key}/members/${idOf(name)}`, { role: 'developer' });
  }
  await send('put', `/projects/${key}/members/${idOf('Farah')}`, { role: 'viewer' });
  await send('post', '/issues', {
    project: key,
    type: 'task',
    title: 'Refund the difference',
    estimateMinutes: 240,
  });
}
const as = async (page: Page, name: string) => {
  const other = await (await page.context().browser()!.newContext()).newPage();
  await signIn(other, name);
  return other;
};
const accessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
};
/** A day of last week, as the server writes it. 0 is Monday. */
const lastWeek = (index: number) => {
  const now = new Date();
  const day = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - ((now.getDay() + 6) % 7) - 7 + index,
  );
  const two = (n: number) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
};
const sheet = (page: Page) => page.getByRole('table', { name: 'Timesheet' });

test('time is logged, corrected and removed, and stays private', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'TLA');
  const arif = await as(page, 'arif');
  await arif.goto('/w/shebok/TLA/time');
  await expect(sheet(arif)).toContainText('You haven’t logged time this week.');
  await expect(arif.getByText('Only you, your project managers')).toBeVisible();
  // Approval is off, so nothing here asks for it.
  await expect(arif.getByRole('button', { name: 'Submit week' })).toHaveCount(0);

  await arif.getByRole('button', { name: 'Log time' }).click();
  const dialog = arif.getByRole('dialog', { name: 'Log time' });
  await dialog.getByRole('button', { name: 'Log time' }).click();
  await expect(dialog.getByText('Choose an issue', { exact: true }).last()).toBeVisible();
  await dialog.getByRole('button', { name: 'Issue' }).click();
  await arif.getByRole('searchbox', { name: 'Find an issue' }).fill('refund');
  await arif.getByRole('option', { name: /TLA-1/ }).click();
  await dialog.getByLabel('Time spent').fill('2');
  await dialog.getByRole('button', { name: 'Log time' }).click();
  await expect(dialog.getByText('Add h or m, such as 2h or 2m')).toBeVisible();
  await dialog.getByLabel('Time spent').fill('1h 30m');
  await expect(dialog.getByText('1.5 h logged after this entry')).toBeVisible();
  await expect(dialog.getByText('4 h estimated')).toBeVisible();
  await dialog.getByLabel(/^What did you do/).fill('Wrote the rule');
  await dialog.getByRole('button', { name: 'Log time' }).click();
  await expect(dialog).toBeHidden();
  await expect(sheet(arif).getByRole('row', { name: /TLA-1/ })).toContainText('1.5 h');

  // Correct it
  await arif.getByRole('button', { name: 'Edit time: Wrote the rule' }).click();
  const edit = arif.getByRole('dialog', { name: 'Edit time' });
  await expect(edit.getByLabel('Time spent')).toHaveValue('1h 30m');
  await edit.getByLabel('Time spent').fill('5h');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet(arif).getByRole('row', { name: /TLA-1/ })).toContainText('5 h');

  // On the issue: whoever can log time sees the total, and only some see whose it is.
  await arif.goto('/w/shebok/TLA/issues/TLA-1');
  const panel = (who: Page) => who.getByRole('region', { name: 'Time', exact: true });
  await expect(panel(arif)).toContainText('5 h logged');
  await expect(panel(arif)).toContainText('1 h over 4 h estimated');
  await expect(panel(arif)).toContainText('Arif Hossain');
  const tom = await as(page, 'tom');
  await tom.goto('/w/shebok/TLA/issues/TLA-1');
  await expect(panel(tom)).toContainText('Who logged it is private.');
  await expect(tom.getByRole('main')).not.toContainText('Arif');
  await tom.goto('/w/shebok/TLA/time');
  await expect(sheet(tom)).toContainText('You haven’t logged time this week.');
  await expect(tom.getByRole('main')).not.toContainText('Arif');
  const farah = await as(page, 'farah');
  await farah.goto('/w/shebok/TLA/issues/TLA-1');
  await expect(farah.getByRole('heading', { name: 'Refund the difference' })).toBeVisible();
  await expect(panel(farah)).toHaveCount(0);
  await expect(farah.getByRole('main')).not.toContainText('5 h');
  await farah.goto('/w/shebok/TLA/time');
  await expect(
    farah.getByRole('heading', { name: 'You need the developer role to open Time' }),
  ).toBeVisible();

  // A manager sees everyone, and takes the entry away. It stays in history.
  const nadia = await as(page, 'nadia');
  await nadia.goto('/w/shebok/TLA/time');
  await sheet(nadia).getByRole('button', { name: 'Arif Hossain' }).click();
  await expect(sheet(nadia).getByRole('row', { name: /TLA-1/ })).toContainText('5 h');
  const file = nadia.waitForEvent('download');
  await nadia.getByRole('link', { name: 'Export CSV' }).click();
  expect((await file).suggestedFilename()).toMatch(/\.csv$/);
  await nadia.getByRole('button', { name: 'Edit time: Wrote the rule' }).click();
  await expect(nadia.getByText('This is Arif Hossain’s time.')).toBeVisible();
  await nadia.getByRole('button', { name: 'Remove' }).click();
  await expect(sheet(nadia).getByRole('row', { name: /Arif/ })).not.toContainText('5 h');
  await arif.goto('/w/shebok/TLA/issues/TLA-1');
  await expect(arif.getByText('Nadia Rahman removed time')).toBeVisible();
});

test('a change to the time settings is announced to everyone in the project', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'TSE');
  const arif = await as(page, 'arif');
  await arif.goto('/w/shebok/TSE/settings/time');
  await expect(
    arif.getByRole('heading', { name: 'You need the project manager role to open Settings' }),
  ).toBeVisible();

  const nadia = await as(page, 'nadia');
  await nadia.goto('/w/shebok/TSE/settings/members');
  await nadia
    .getByRole('navigation', { name: 'Settings' })
    .getByRole('link', { name: 'Time' })
    .click();
  await expect(nadia.getByRole('radio', { name: 'Only the person who logged it' })).toBeChecked();
  await nadia.getByRole('radio', { name: 'Everyone who can log time' }).check();
  await nadia.getByRole('switch', { name: 'Approve timesheets each week' }).click();
  await nadia.getByRole('button', { name: 'Save changes' }).click();
  await expect(nadia.getByText('Time settings saved', { exact: true })).toBeVisible();

  await arif.goto('/w/shebok/TSE/board');
  const notice = arif.getByRole('region', { name: 'Time settings changed' });
  await expect(notice).toContainText('Nadia Rahman changed the time settings');
  await expect(notice).toContainText('Everyone who can log time in this project can see');
  await expect(notice).toContainText('Timesheets are now approved each week');
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
  await arif.reload();
  await expect(arif.getByRole('link', { name: 'Time', exact: true })).toBeVisible();
  await expect(notice).toHaveCount(0);
  // The person who made the change isn't told about it.
  await expect(nadia.getByRole('region', { name: 'Time settings changed' })).toHaveCount(0);
});

test('a week is submitted, returned, corrected, approved and reopened', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'TWK', { timesheetApproval: true });
  const week = lastWeek(0);
  const arif = await as(page, 'arif');
  for (const [index, note] of [
    [0, 'First day'],
    [1, 'Second day'],
  ] as const) {
    const data = { minutes: 360, workedOn: lastWeek(index), note };
    const logged = await arif.request.post('/api/v1/w/shebok/issues/TWK-1/time', { headers, data });
    expect(logged.status()).toBe(201);
  }
  const main = arif.getByRole('main');
  await arif.goto(`/w/shebok/TWK/time?week=${week}`);
  await arif.getByRole('button', { name: 'Submit week' }).click();
  await expect(main).toContainText('Waiting for Nadia Rahman or Priya Sen to approve');
  // Locked from here on.
  await expect(arif.getByRole('button', { name: 'Log time' })).toHaveCount(0);
  await expect(arif.getByRole('button', { name: /^Edit time/ })).toHaveCount(0);
  await arif.getByRole('button', { name: 'Withdraw' }).click();
  await expect(arif.getByRole('button', { name: 'Log time' })).toBeVisible();
  await arif.getByRole('button', { name: 'Submit week' }).click();
  await expect(main).toContainText('Submitted');

  // Returned, with a reason
  const nadia = await as(page, 'nadia');
  await nadia.goto('/w/shebok/TWK/time/approvals');
  await expect(nadia.getByRole('link', { name: /^Approvals 1/ })).toBeVisible();
  await expect(nadia.getByRole('status').filter({ hasText: '1 waiting for you' })).toBeVisible();
  await nadia.getByRole('button', { name: "Return Arif Hossain's week" }).click();
  const dialog = nadia.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Return week' }).click();
  await expect(dialog.getByText('Say what needs to change')).toBeVisible();
  await dialog.getByLabel('Reason').fill('Was the second day on another issue?');
  await dialog.getByRole('button', { name: 'Return week' }).click();
  await expect(dialog).toBeHidden();
  const row = sheet(nadia).getByRole('row', { name: /Arif/ });
  await expect(row).toContainText('Returned');
  await expect(row).toContainText('Waiting for Arif to correct it');
  await sheet(nadia).getByRole('button', { name: 'Arif Hossain' }).click();
  await expect(sheet(nadia)).toContainText('Your reasonWas the second day on another issue?');
  await accessible(nadia);

  // Seen from this week, corrected and submitted again
  await arif.goto('/w/shebok/TWK/time');
  await expect(main).toContainText('Nadia Rahman: “Was the second day on another issue?”');
  await arif.getByRole('button', { name: 'Open week' }).click();
  await expect(arif.getByRole('button', { name: 'Submit again' })).toBeVisible();
  await accessible(arif);
  await arif.getByRole('button', { name: 'Edit time: Second day' }).click();
  await arif.getByRole('dialog').getByLabel('Time spent').fill('5h');
  await arif.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet(arif).getByRole('row', { name: /TWK-1/ })).toContainText('11 h');
  await arif.getByRole('button', { name: 'Submit again' }).click();
  await expect(main).toContainText('Waiting for Nadia Rahman or Priya Sen to approve');

  // Approved
  await nadia.reload();
  await nadia.getByRole('button', { name: "Approve Arif Hossain's week" }).click();
  await expect(row).toContainText('Approved');
  await expect(nadia.getByRole('main')).toContainText('None waiting for you');
  await arif.reload();
  await expect(main).toContainText(/By Nadia Rahman on .+ ask a project manager to reopen/);
  await expect(arif.getByRole('button', { name: /Submit|Log time/ })).toHaveCount(0);
  await accessible(arif);

  // Reopened, with a reason
  await nadia.getByRole('button', { name: "Reopen Arif Hossain's week" }).click();
  await dialog.getByLabel('Reason').fill('A day is missing');
  await dialog.getByRole('button', { name: 'Reopen week' }).click();
  await expect(row).toContainText('Reopened');
  await arif.reload();
  await expect(main).toContainText('Nadia Rahman: “A day is missing”');
  await expect(arif.getByRole('button', { name: 'Submit again' })).toBeVisible();

  await nadia.goto('/w/shebok/TWK/activity');
  await expect(nadia.getByRole('main')).toContainText('returned Arif Hossain’s week');
  await nadia.getByRole('combobox', { name: /change/i }).click();
  await nadia.getByRole('option', { name: 'Time', exact: true }).click();
  await expect(nadia.getByRole('main')).toContainText('corrected time on TWK-1');
  await expect(nadia.getByRole('main')).not.toContainText('created TWK-1');

  // Nobody approves their own week, and the page says who can.
  await nadia.goto(`/w/shebok/TWK/time?week=${week}`);
  await nadia.getByRole('button', { name: 'Submit week' }).click();
  // Saved. Leaving the page before that would cancel it.
  await expect(nadia.getByRole('button', { name: 'Withdraw' })).toBeVisible();
  await nadia.getByRole('link', { name: /^Approvals/ }).click();
  await nadia.goto(`/w/shebok/TWK/time/approvals?week=${week}`);
  await expect(sheet(nadia).getByRole('row', { name: /Nadia/ })).toContainText(
    'Priya Sen can approve yours',
  );
  await expect(nadia.getByRole('button', { name: "Approve Nadia Rahman's week" })).toHaveCount(0);
  await arif.goto('/w/shebok/TWK/time/approvals');
  await expect(
    arif.getByRole('heading', { name: 'You need the project manager role to open Approvals' }),
  ).toBeVisible();
});

test('shared time shows from the day it was shared', async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'TSH');
  const today = new Date().toLocaleDateString('en-CA');
  const log = async (who: Page, minutes: number, note: string) => {
    const data = { minutes, workedOn: today, note };
    const logged = await who.request.post('/api/v1/w/shebok/issues/TSH-1/time', { headers, data });
    expect(logged.status()).toBe(201);
  };
  const tom = await as(page, 'tom');
  await log(tom, 180, 'Before sharing');
  const shared = await page.request.patch('/api/v1/w/shebok/projects/TSH', {
    headers,
    data: { timeShared: true },
  });
  expect(shared.status()).toBe(200);
  await log(tom, 60, 'After sharing');

  const arif = await as(page, 'arif');
  await arif.goto('/w/shebok/TSH/time');
  const main = arif.getByRole('main');
  await expect(main).toContainText('can see time logged since');
  await expect(sheet(arif).getByRole('row').nth(1)).toContainText('Arif Hossain (you)');
  await expect(sheet(arif).getByRole('row', { name: /Tom/ })).toContainText('1 h');
  await expect(main).toContainText('After sharing');
  await expect(main).not.toContainText('Before sharing');
  await expect(arif.getByRole('link', { name: 'Export CSV' })).toHaveCount(0);
  await expect(arif.getByRole('link', { name: 'Approvals' })).toHaveCount(0);
  await accessible(arif);
  await arif.getByRole('combobox', { name: 'Group by' }).click();
  await arif.getByRole('option', { name: 'By issue' }).click();
  await expect(sheet(arif).getByRole('row', { name: /TSH-1/ })).toContainText('1 h');
});

test('reports answer for the project manager, by mouse, keyboard and as tables', async ({
  page,
}) => {
  await signIn(page, 'nadia');
  await page.goto('/w/shebok/MED/reports');
  const main = page.getByRole('main');
  const card = (name: string) => main.getByRole('region', { name, exact: true });
  const chart = card('Points left');
  await expect(chart).toContainText(/\d+ points left/);

  // Tab reaches a chart once, and the arrow keys go through it.
  await chart.getByRole('button', { name: 'Show Points left as a table' }).focus();
  await page.keyboard.press('Tab');
  await expect(chart.locator(':focus')).toHaveAttribute('aria-label', /by the plan \d+ points/);
  const first = await chart.locator(':focus').getAttribute('aria-label');
  await page.keyboard.press('ArrowLeft');
  expect(await chart.locator(':focus').getAttribute('aria-label')).not.toBe(first);
  await expect(chart.locator('[data-tip]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chart.locator('[data-tip]')).toHaveCount(0);

  for (const name of [
    'Points left',
    'Issues by status',
    'Time by issue',
    'Points finished per sprint',
  ]) {
    await card(name)
      .getByRole('button', { name: `Show ${name} as a table` })
      .click();
    await expect(card(name).getByRole('table', { name })).toBeVisible();
    await card(name)
      .getByRole('button', { name: `Show ${name} as a chart` })
      .click();
  }
  await expect(card('Points finished per sprint')).toContainText('Average 22.5');

  // One person's work. The whole sprint's pace says that it is about the whole sprint.
  await page.getByRole('combobox', { name: 'Person' }).click();
  await page.getByRole('option', { name: 'Tom Becker' }).click();
  await expect(page).toHaveURL(/person=/);
  await expect(main).toContainText('Whole sprint:');
  const file = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export CSV' }).click();
  expect((await file).suggestedFilename()).toMatch(/\.csv$/);

  const tom = await as(page, 'tom');
  // Tom manages this one, which has no sprint yet.
  await tom.goto('/w/shebok/RID/reports');
  await expect(tom.getByRole('main')).toContainText('Start a sprint to see points left.');
  await expect(tom.getByRole('main')).toContainText('Complete a sprint to see points finished.');
  await tom.goto('/w/shebok/MED/board');
  await expect(tom.getByRole('link', { name: 'Time', exact: true })).toBeVisible();
  await expect(tom.getByRole('link', { name: 'Reports' })).toHaveCount(0);
  await tom.goto('/w/shebok/MED/reports');
  await expect(
    tom.getByRole('heading', { name: 'You need the project manager role to open Reports' }),
  ).toBeVisible();
});
