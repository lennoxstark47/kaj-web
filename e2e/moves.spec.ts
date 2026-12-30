import AxeBuilder from '@axe-core/playwright';
import { expect, linkEmailedTo, password, signIn, test } from './helpers';

test('an admin moves a project to another workspace, and later says who someone is', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(90_000);
  await signIn(page, 'priya');
  const projects = (await (await page.request.get('/api/v1/w/shebok/projects')).json()) as {
    key: string;
    name: string;
  }[];
  const { key, name } = projects.find((project) => project.key === 'PHR')!;
  await page.goto(`/w/shebok/${key}`);
  await page.getByRole('button', { name: 'Project actions' }).click();
  await page.getByRole('menuitem', { name: 'Export project' }).click();
  await page.screenshot({ path: info.outputPath('export-light.png') });
  const saving = page.waitForEvent('download');
  await page.getByRole('dialog').getByRole('button', { name: 'Export' }).click();
  const download = await saving;
  expect(download.suggestedFilename()).toMatch(/^kaj-phr-\d{4}-\d\d-\d\d\.zip$/);
  const file = info.outputPath('project.zip');
  await download.saveAs(file);
  await expect(page.getByText(`${name} exported`, { exact: true })).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await signIn(other, 'vale');
  await other.goto('/w/vale/projects');
  await other.getByRole('button', { name: 'Import project' }).click();
  const choose = other.getByLabel('Choose a project file');
  await expect(other.getByText('Drop the file here, or')).toBeVisible();
  await other.screenshot({ path: info.outputPath('choose-light.png') });
  await choose.setInputFiles({
    name: 'other.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('This is no project'),
  });
  await expect(other.getByRole('alert')).toContainText('The file is damaged');

  await choose.setInputFiles(file);
  await expect(other.getByRole('heading', { name: `${name} (PHR)` })).toBeVisible();
  const people = other.getByRole('table', { name: 'People in the file' });
  await expect(people).toContainText('Arif Hossain');
  for (const scheme of ['light', 'dark'] as const) {
    await other.emulateMedia({ colorScheme: scheme });
    const { violations } = await new AxeBuilder({ page: other }).analyze();
    expect(violations).toEqual([]);
    await other.screenshot({ path: info.outputPath(`import-${scheme}.png`), fullPage: true });
  }
  // Two people of the file can't be the same one here.
  await people.getByRole('combobox').nth(0).click();
  await other.getByRole('option', { name: 'Vale Admin' }).click();
  await people.getByRole('combobox').nth(1).click();
  await other.getByRole('option', { name: 'Vale Admin' }).click();
  await expect(other.getByRole('alert')).toContainText('can’t be the same person');
  for (const at of [0, 1]) {
    await people.getByRole('combobox').nth(at).click();
    await other.getByRole('option', { name: 'Not here yet', exact: true }).click();
  }
  await other.getByRole('button', { name: 'Import project' }).click();
  await expect(other.getByText('Project imported', { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(other).toHaveURL(/\/w\/vale\/PHR/);

  // Arif isn't here, so he is invited, joins, and gets what was his.
  await other.goto('/w/vale/settings/people');
  const waiting = other.getByRole('table', { name: 'Not here yet' });
  await other.getByRole('button', { name: 'Invite Arif Hossain' }).click();
  const email = await other.getByLabel('Email').inputValue();
  await other.getByRole('button', { name: 'Create invitation' }).click();
  await expect(other.getByLabel('Invitation link')).toBeVisible();
  await other.getByRole('button', { name: 'Done' }).click();
  const arif = await (await browser.newContext()).newPage();
  await arif.goto(await linkEmailedTo(email));
  await arif.getByLabel(/password/i).fill(password);
  await arif.getByRole('button', { name: /Join/ }).click();
  await expect(arif).toHaveURL(/\/w\/vale/);

  await other.reload();
  await expect(waiting).toContainText(`${email}, has joined`);
  await other.screenshot({ path: info.outputPath('people-dark.png'), fullPage: true });
  await other.emulateMedia({ colorScheme: 'light' });
  await other.screenshot({ path: info.outputPath('people-light.png'), fullPage: true });
  await other.getByRole('button', { name: 'Say who Arif Hossain is' }).click();
  const dialog = other.getByRole('dialog');
  // The same address was found by itself.
  await expect(dialog.getByRole('combobox')).toContainText('Arif Hossain');
  await other.screenshot({ path: info.outputPath('match-light.png') });
  await dialog.getByRole('button', { name: 'Move everything' }).click();
  await expect(other.getByText('Everything of theirs moved.', { exact: true })).toBeVisible();
  await expect(waiting.getByText(email)).toHaveCount(0);
  await arif.goto('/w/vale/PHR/board');
  await expect(arif.getByRole('heading', { name })).toBeVisible();
});

test('only an admin sees how to move a project', async ({ page }) => {
  await signIn(page, 'arif');
  await page.goto('/w/shebok/PHR');
  await page.getByRole('button', { name: 'Project actions' }).click();
  await expect(page.getByRole('menuitem', { name: 'Rename project' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Export project' })).toHaveCount(0);
  await page.goto('/w/shebok/projects');
  await expect(page.getByRole('button', { name: 'Create project' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Import project' })).toHaveCount(0);
  await page.goto('/w/shebok/projects/import');
  await expect(page.getByLabel('Choose a project file')).toHaveCount(0);
});
