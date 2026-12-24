import { expect, signIn, test } from './helpers';

test('filters on Issues live in the address', async ({ page }) => {
  await signIn(page, 'nadia');
  await page.goto('/w/shebok/MED/issues');
  const table = page.getByRole('table', { name: 'Issues' });
  await expect(page.getByRole('button', { name: 'Status: Open' })).toBeVisible();
  await expect(table.getByRole('link', { name: 'Split one order' })).toBeVisible();
  await expect(table.getByRole('link', { name: 'Reconcile bKash' })).toHaveCount(0); // Done

  await page.getByRole('button', { name: 'Priority' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Urgent' }).click();
  await expect(table.getByRole('row')).toHaveCount(2);
  await page.getByRole('menuitemcheckbox', { name: 'Low' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Sprint', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Sprint 6' }).click();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\?priority=urgent&priority=low&sprint=Sprint\+6$/);
  await expect(table.getByRole('row')).toHaveCount(3);
  await page.reload();
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(page.getByText('2 issues', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL('/w/shebok/MED/issues');

  await page.getByRole('button', { name: 'Status: Open' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Open' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Done' }).click();
  await page.keyboard.press('Escape');
  await expect(table.getByRole('link', { name: 'Reconcile bKash' })).toBeVisible();
  await expect(table.getByRole('link', { name: 'Split one order' })).toHaveCount(0);

  // Part of a Bangla word.
  await page.goto('/w/shebok/MED/issues');
  await page.getByLabel('Search issues', { exact: true }).fill('কানা');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table.getByRole('link', { name: /প্যাকিং/ })).toBeVisible();
  await page.getByLabel('Search issues', { exact: true }).fill('nothing has this');
  await expect(page.getByText('No issues match these filters.')).toBeVisible();
});

test('Home and My issues show what is assigned to you, across projects', async ({ page }) => {
  await signIn(page, 'priya');
  await page.goto('/w/shebok/home');
  await expect(page.getByText(/Sprint \d in .+ ends in \d days?\./)).toBeVisible();
  const mine = page.getByRole('region', { name: 'Assigned to me' });
  await expect(mine).toContainText('PHR-5 in Pharmacy portal');
  const claude = page.getByRole('region', { name: 'Claude did this for you' });
  await expect(claude.getByRole('listitem').first()).toBeVisible();
  await mine.getByRole('link', { name: 'See all' }).click();
  await expect(page.getByRole('heading', { name: 'My issues' })).toBeVisible();
  const table = page.getByRole('table', { name: 'Issues' });
  await expect(table.getByRole('link', { name: 'Stock count goes' })).toBeVisible();
  await expect(table.getByRole('link', { name: 'Split one order' })).toBeVisible();
  await expect(table.getByRole('link', { name: 'Map pin lands' })).toHaveCount(0);
});

test('the search in the top bar finds issues, projects and people', async ({ page }) => {
  await signIn(page, 'nadia');
  const box = page.getByRole('combobox', { name: 'Search issues, projects or people' });
  await box.fill('split');
  await expect(page.getByRole('option', { name: /Split one order/ })).toBeVisible();
  await box.press('ArrowDown');
  await box.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Split one order/);
  await box.fill('rider');
  await page.getByRole('option', { name: 'Rider app' }).click();
  await expect(page).toHaveURL('/w/shebok/RID/board');
  await box.fill('arif');
  await page.getByRole('option', { name: 'Arif Hossain' }).click();
  await expect(page.getByRole('button', { name: 'Assignee: 1 chosen' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Prescription photo upload' })).toBeVisible();
  // Enter alone shows everything that matches, finished or not.
  await box.fill('unreadable');
  await box.press('Enter');
  await expect(page).toHaveURL('/w/shebok/issues?q=unreadable');
  await expect(page.getByRole('link', { name: 'Pharmacist can reject' })).toBeVisible();
});
