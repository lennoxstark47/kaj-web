import { expect, linkEmailedTo, password, signIn, slowDown, test } from './helpers';

test('an invited person joins, is added to a project, and loses access when deactivated', async ({
  page,
  browser,
}) => {
  const email = `lina-${Date.now()}@example.com`;
  await signIn(page, 'priya');
  await page.goto('/w/shebok/settings/people');
  await page.getByRole('button', { name: 'Invite person' }).click();
  await page.getByLabel('Email').fill('not an address');
  await page.getByRole('button', { name: 'Create invitation' }).click();
  await expect(page.getByText('Enter an email address')).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Create invitation' }).click();
  const link = await page.getByLabel('Invitation link').inputValue();
  expect(await linkEmailedTo(email)).toBe(link);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('table', { name: 'Invitations' })).toContainText(email);

  const lina = await (await browser.newContext()).newPage();
  await lina.goto(link);
  await expect(lina.getByRole('heading', { name: 'Join Shebok Health' })).toBeVisible();
  await lina.getByLabel('Your name').fill('Lina Das');
  await lina.getByLabel('Choose a password').fill(password);
  await lina.getByRole('button', { name: 'Join workspace' }).click();
  await expect(lina.getByRole('heading', { name: 'No projects yet' })).toBeVisible();

  await page.goto('/w/shebok/PHR/settings/members');
  await page.getByRole('button', { name: 'Add person' }).click();
  await page.getByLabel('Person', { exact: true }).click();
  await page.getByRole('option', { name: 'Lina Das' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add person' }).click();
  await expect(page.getByRole('table', { name: 'Members' })).toContainText('Lina Das');

  await lina.reload();
  await expect(lina.getByRole('link', { name: 'Pharmacy portal' }).first()).toBeVisible();
  await lina.goto('/w/shebok/PHR');
  // A developer has no Settings tab, and the address explains who can help.
  await expect(lina.getByRole('link', { name: 'Board' })).toBeVisible();
  await expect(lina.getByRole('link', { name: 'Settings' })).toHaveCount(0);
  await lina.goto('/w/shebok/PHR/settings/members');
  await expect(
    lina.getByRole('heading', { name: 'You need the project manager role' }),
  ).toBeVisible();
  await expect(lina.getByText('Arif Hossain')).toBeVisible();

  await page.goto('/w/shebok/settings/people');
  await page.getByRole('button', { name: 'Actions for Lina Das' }).click();
  await page.getByRole('menuitem', { name: 'Deactivate' }).click();
  await expect(page.getByText('Lina Das deactivated', { exact: true })).toBeVisible();
  await lina.reload();
  await expect(lina.getByRole('heading', { name: "This workspace isn't available" })).toBeVisible();

  const again = await (await browser.newContext()).newPage();
  await again.goto(link);
  await expect(again.getByRole('heading', { name: "This invitation doesn't work" })).toBeVisible();
});

test('the last manager stays, with a reason', async ({ page }) => {
  await signIn(page, 'tom');
  await page.goto('/w/shebok/RID/settings/members');
  await page.getByRole('combobox', { name: 'Role for Tom Becker' }).click();
  await page.getByRole('option', { name: 'Viewer' }).click();
  await expect(page.getByText('needs at least one project manager').first()).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Role for Tom Becker' })).toHaveText(
    'Project manager',
  );
});

test('a forgotten password is reset by email', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await page.getByLabel('Email').fill('rafi@example.com');
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  const link = await linkEmailedTo('rafi@example.com');
  await page.goto(link);
  await page.getByLabel('New password').fill('short');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('Use at least 10 characters')).toBeVisible();
  await page.getByLabel('New password').fill('a brand new password');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('Your password has changed.')).toBeVisible();
  await page.getByLabel('Email').fill('rafi@example.com');
  await page.getByLabel('Password').fill('a brand new password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/w/karigor/home');
  await page.goto(link);
  await page.reload();
  await expect(page.getByRole('heading', { name: "This link doesn't work" })).toBeVisible();
});

test('signing in returns to the page that was asked for, and signing out ends the session', async ({
  page,
}) => {
  await page.goto('/w/shebok/MED/settings/members');
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await page.getByLabel('Email').fill('nadia@example.com');
  await page.getByLabel('Password').fill('wrong password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('The email or password is wrong. Try again.');
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/w/shebok/MED/settings/members');
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.goto('/w/shebok/projects');
  await expect(page).toHaveURL(/\/sign-in/);
});

test('removing someone from a project can be undone, also while the page still refreshes', async ({
  page,
}) => {
  await signIn(page, 'priya');
  const headers = { 'x-kaj-request': '1' };
  const base = '/api/v1/w/shebok';
  const project = { name: 'Taken back', key: 'UND' };
  await page.request.post(`${base}/projects`, { headers, data: project });
  const people = (await (await page.request.get(`${base}/members`)).json()) as {
    id: string;
    name: string;
  }[];
  const arif = people.find((person) => person.name === 'Arif Hossain')!;
  await page.request.put(`${base}/projects/UND/members/${arif.id}`, {
    headers,
    data: { role: 'developer' },
  });
  await page.goto('/w/shebok/UND/settings/members');
  const members = page.getByRole('table', { name: 'Members' });
  await expect(members).toContainText('Arif Hossain');
  await slowDown(page, `**${base}/projects`);
  await members.getByRole('button', { name: 'Actions for Arif Hossain' }).click();
  await page.getByRole('menuitem', { name: 'Remove from project' }).click();
  await expect(members).not.toContainText('Arif Hossain');
  await expect(page.getByText('Arif Hossain removed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(members).toContainText('Arif Hossain');
});
