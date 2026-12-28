import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, signIn, test } from './helpers';

/*
 * A project from documents, on screens 50 and 51. In Shebok AI is off. Hill is a customer that only
 * these tests use, with AI on. The model is played by kaj-api/scripts/e2e-openrouter.ts.
 */
const headers = { 'x-kaj-request': '1' };
const documents = '../kaj-api/tests/fixtures/documents/clinic';

const accessible = async (page: Page) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
};
const text = (name: string, lines: string[]) => ({
  name,
  mimeType: 'text/markdown',
  buffer: Buffer.from(lines.join('\n')),
});
async function openDialog(page: Page, name: string, key: string) {
  await page.getByRole('main').getByRole('button', { name: 'Create project' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create project' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'From documents' }).click();
  await dialog.getByLabel('Key').fill(key);
  return {
    dialog,
    choose: (files: string[] | ReturnType<typeof text>[]) =>
      dialog.getByLabel('Choose documents').setInputFiles(files),
    chosen: dialog.getByRole('list', { name: 'Chosen documents' }),
    start: dialog.getByRole('button', { name: 'Read and draft' }),
  };
}

test('a list of tasks becomes a project without AI, from the keyboard', async ({ page }) => {
  await signIn(page, 'priya');
  await page.goto('/w/shebok/projects');
  const { dialog, choose, chosen, start } = await openDialog(page, 'Clinic tasks', 'CLT');
  await expect(start).toBeDisabled();
  await expect(dialog).toContainText('AI is off');
  await choose([
    text('Tasks.md', [
      '# Booking',
      '- Patients book a visit (5)',
      '- Patients cancel a visit (3)',
      '# Calendar',
      '- Doctors mark days off (8)',
      '- [x] Choose a name',
      '# Later',
      '- Pay online',
    ]),
    text('Photo.pdf', ['not a PDF']),
  ]);
  await expect(chosen).toContainText('1 page');
  await expect(chosen).toContainText('Photo.pdf isn’t a PDF, whatever its name says.');
  await accessible(page);
  await dialog.getByRole('button', { name: 'Remove Photo.pdf' }).press('Enter');
  await expect(chosen.getByRole('listitem')).toHaveCount(1);
  await expect(dialog.getByRole('button', { name: 'Choose files' })).toBeFocused();
  await dialog.getByLabel('First sprint starts').fill('2027-01-04');
  await dialog.getByLabel('Points in a sprint, at most').fill('10');
  await start.press('Enter');

  await expect(page.getByRole('heading', { level: 1, name: 'Clinic tasks' })).toBeVisible();
  const main = page.getByRole('main');
  await expect(main).toContainText('Drafted without AI from 1 document.');
  const heading = main.getByRole('heading', { level: 2 }).first();
  await expect(heading).toHaveText('3 issues in 2 epics and 2 sprints');
  await expect(page.getByRole('region', { name: 'Sprint 1' })).toContainText(/4 Jan.* to 17 Jan/);

  // Unticked, and left out but wanted after all.
  await page.getByRole('checkbox', { name: 'Patients cancel a visit' }).press('Space');
  await expect(heading).toHaveText('2 issues in 2 epics and 2 sprints');
  const add = page.getByRole('button', { name: /: Pay online$/ });
  await add.press('Enter');
  await expect(add).toHaveText('Added');
  await expect(add).toBeFocused();
  await expect(page.getByRole('region', { name: 'Backlog' })).toContainText('Pay online');
  // Its title opens the sentence it comes from.
  const title = page.getByRole('button', { name: 'Patients book a visit' });
  await title.press('Enter');
  await expect(title).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('list', { name: 'Where it comes from' }).first()).toContainText(
    'Tasks, Booking',
  );
  await accessible(page);

  // It waits in All projects, with what was chosen.
  await page.getByRole('link', { name: 'All projects' }).click();
  const drafts = page.getByRole('list', { name: 'Your drafts' });
  await expect(drafts).toContainText('Clinic tasks');
  await expect(drafts).toContainText('3 issues, kept until');
  await accessible(page);
  await drafts.getByRole('link', { name: 'Clinic tasks' }).press('Enter');
  await expect(heading).toHaveText('3 issues in 2 epics and 2 sprints');
  const cancel = page.getByRole('checkbox', { name: 'Patients cancel a visit' });
  await expect(cancel).not.toBeChecked();
  // Also from the server, with nothing kept in the page.
  await page.reload();
  await expect(cancel).not.toBeChecked();

  await main.getByRole('button', { name: 'Create project' }).press('Enter');
  await expect(page).toHaveURL('/w/shebok/CLT/backlog');
  await expect(page.getByRole('region', { name: 'Sprint 1' })).toContainText(
    'Patients book a visit',
  );
  await expect(page.getByRole('region', { name: 'Sprint 2' })).toContainText(
    'Doctors mark days off',
  );
  await expect(page.getByRole('region', { name: 'Backlog' })).toContainText('Pay online');
  await expect(main).not.toContainText('Patients cancel a visit');
});

test('nobody else sees a draft, and it can be discarded', async ({ page, browser }) => {
  await signIn(page, 'priya');
  await page.goto('/w/shebok/projects');
  const { choose, chosen, start } = await openDialog(page, 'Thrown away', 'THR');
  await choose([text('Tasks.md', ['# A', '- Add this', '- Add that', '- Remove those'])]);
  await expect(chosen).toContainText('1 page');
  await start.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Thrown away' })).toBeVisible();
  const address = page.url();

  const other = await browser.newContext();
  const theirs = await other.newPage();
  await signIn(theirs, 'arif');
  await theirs.goto(address);
  await expect(theirs.getByText('This draft isn’t here any more')).toBeVisible();
  await other.close();

  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(page).toHaveURL('/w/shebok/projects');
  await expect(page.getByText('Draft discarded', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Thrown away' })).toHaveCount(0);
});

test.describe('with AI', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ page }) => {
    await signIn(page, 'hill');
    const key = 'sk-or-v1-test-only-0123456789abcdef';
    const answer = await page.request.patch('/api/v1/w/hill/ai/settings', {
      headers,
      data: { enabled: true, key },
    });
    expect(answer.ok(), await answer.text()).toBe(true);
    await page.goto('/w/hill/projects');
  });

  test('three documents become a draft with questions', async ({ page }) => {
    const { dialog, choose, chosen, start } = await openDialog(page, 'Clinic booking', 'CLN');
    await choose(
      ['Clinic booking brief.pdf', 'Appointment rules.docx', 'Kickoff notes.md'].map(
        (name) => `${documents}/${name}`,
      ),
    );
    await expect(chosen).toContainText('14 pages');
    await expect(dialog).toContainText('Only the parts that describe work go to the AI');
    await start.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Clinic booking' })).toBeVisible();
    const main = page.getByRole('main');
    await expect(main).toContainText('Drafted by AI from 3 documents.');
    // Only what is inside scrolls, never the page itself, or there is an empty part below it.
    expect(await main.evaluate((one) => one.scrollHeight > one.clientHeight)).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
    ).toBeLessThanOrEqual(0);
    const others = page.getByRole('button', { name: /^\d+ other sentences, and where they are$/ });
    await others.press('Enter');
    await expect(page.getByRole('list', { name: 'Where they are' })).toContainText(
      /Clinic booking brief, Glossary, p\. \d+: \d+ sentences/,
    );
    await accessible(page);
    await others.press('Enter');

    const first = page.getByRole('region', { name: 'Sprint 1' });
    await expect(first.getByRole('listitem')).toHaveCount(5);
    await first.getByRole('button', { name: /^Show \d+ more/ }).press('Enter');
    await expect(first.getByRole('checkbox').nth(5)).toBeFocused();

    const question = page.getByRole('article', { name: 'How late can a patient cancel?' });
    await expect(question).toContainText('The documents say two things.');
    await question.getByRole('button', { name: 'Answer' }).press('Enter');
    const field = question.getByLabel('Your answer');
    await expect(field).toBeFocused();
    await field.fill('Two hours before.');
    await accessible(page);
    await question.getByRole('button', { name: 'Save answer' }).press('Enter');
    await expect(question).toContainText('Your answer: Two hours before.');
    await expect(question.getByRole('button', { name: 'Change' })).toBeFocused();
    // The issue made of the other sentence isn't created, unless the person ticks it again.
    const about = question.getByRole('group', { name: /^Issues about this/ });
    const [early, late] = [/online until/, /up to 24/].map((name) =>
      about.getByRole('checkbox', { name }),
    ) as [Locator, Locator];
    await expect(about.getByRole('checkbox')).toHaveCount(2);
    await expect(early).toBeChecked();
    await expect(late).not.toBeChecked();
    await expect(about).toContainText('Your answer says otherwise');
    await accessible(page);
    await question.getByRole('button', { name: 'Change' }).press('Enter');
    await field.fill('24 hours before.');
    await question.getByRole('button', { name: 'Save answer' }).press('Enter');
    await expect(early).not.toBeChecked();
    await expect(late).toBeChecked();

    const date = page.getByRole('article', { name: 'When must it be ready?' });
    await expect(page.getByRole('heading', { name: '1 question for you' })).toBeVisible();
    await date.getByRole('button', { name: 'Dismiss' }).press('Enter');
    await expect(date.getByRole('button', { name: 'Ask again' })).toBeFocused();
    await expect(page.getByRole('heading', { name: 'No open questions' })).toBeVisible();
    await page.getByRole('checkbox', { name: /^Work goes through In review/ }).uncheck();

    await main.getByRole('button', { name: 'Create project' }).click();
    await expect(page).toHaveURL('/w/hill/CLN/backlog');
    await page.goto('/w/hill/CLN/settings/workflow');
    await expect(page.getByRole('main')).toContainText('Restricted');
    const { issues } = (await (
      await page.request.get('/api/v1/w/hill/issues?project=CLN&q=cancel')
    ).json()) as { issues: { key: string }[] };
    await page.goto(`/w/hill/CLN/issues/${issues[0]!.key}`);
    await expect(page.getByRole('main')).toContainText('From the documents:');
  });

  test('the deadline and what comes later show beside the draft', async ({ page }) => {
    const { choose, chosen, start } = await openDialog(page, 'Bike hire', 'BIK');
    await choose([
      text('Hire.md', [
        '## Booking',
        'Customers must be able to book a bike online.',
        '## Not in the first version',
        '- Guided tours',
        '## How we work',
        'The site has to be live by 30 April 2099.',
      ]),
    ]);
    await expect(chosen).toContainText('1 page');
    await start.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Bike hire' })).toBeVisible();
    const beside = page.getByRole('complementary', { name: 'Before you create it' });
    await expect(beside).toContainText('To be ready by 30 Apr 2099');
    await expect(beside).toContainText('It becomes the goal of the last sprint');
    await expect(beside.getByRole('button', { name: 'Add it: Guided tours' })).toBeVisible();
    await expect(beside).not.toContainText('questions for you');
    await accessible(page);
    // All projects knows that it is ready, and counts what would be created now.
    const heading = page.getByRole('main').getByRole('heading', { level: 2 }).first();
    const drafts = page.getByRole('list', { name: 'Your drafts' });
    const visitList = async () => {
      const now = (await heading.textContent())!.match(/^\d+ issues?/)![0];
      await page.getByRole('link', { name: 'All projects' }).click();
      await expect(drafts.getByRole('listitem').filter({ hasText: 'BIK' })).toContainText(now);
      await drafts.getByRole('link', { name: 'Bike hire' }).click();
      return now;
    };
    const before = await visitList();
    await beside.getByRole('button', { name: 'Add it: Guided tours' }).click();
    expect(await visitList()).not.toBe(before);
    await page.getByRole('main').getByRole('button', { name: 'Create project' }).click();
    await expect(page).toHaveURL('/w/hill/BIK/backlog');
    await expect(page.getByRole('main')).toContainText('To be ready by 30 April 2099.');
  });

  test('when AI fails, the same files can be tried again', async ({ page }) => {
    const { choose, chosen, start } = await openDialog(page, 'Unlucky', 'UNL');
    await choose([
      text('Brief.md', ['## Booking', 'Nobody can draft this, but patients must book online.']),
    ]);
    await expect(chosen).toContainText('1 page');
    await start.click();
    await expect(page.getByText('Kaj couldn’t draft this project')).toBeVisible();
    await expect(page.getByRole('main')).toContainText('AI couldn’t do this.');
    await accessible(page);
    const before = page.url();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page).not.toHaveURL(before);
    await expect(page.getByText('Kaj couldn’t draft this project')).toBeVisible();
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(page).toHaveURL('/w/hill/projects');
  });

  test('a key that was taken meanwhile can be changed', async ({ page }) => {
    const { choose, chosen, start } = await openDialog(page, 'Late', 'LAT');
    await choose([text('Tasks.md', ['# A', '- Add this', '- Add that', '- Remove those'])]);
    await expect(chosen).toContainText('1 page');
    await start.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Late' })).toBeVisible();
    const taken = await page.request.post('/api/v1/w/hill/projects', {
      headers,
      data: { name: 'Quicker', key: 'LAT' },
    });
    expect(taken.ok()).toBe(true);
    await page.getByRole('main').getByRole('button', { name: 'Create project' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose another key' });
    await expect(dialog).toContainText('LAT was taken while Late was a draft.');
    await accessible(page);
    await dialog.getByLabel('Key').fill('lte');
    await dialog.getByRole('button', { name: 'Create project' }).click();
    await expect(page).toHaveURL('/w/hill/LTE/backlog');
  });
});
