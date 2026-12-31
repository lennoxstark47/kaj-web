import AxeBuilder from '@axe-core/playwright';
import { expect, linkEmailedTo, signIn, test } from './helpers';

test('an admin puts a mail service first, and sees which one sent an invitation', async ({
  page,
}, info) => {
  await signIn(page, 'north');
  await page.goto('/w/north/settings/people');
  await page.getByRole('link', { name: 'Email' }).click();
  await expect(page.getByRole('heading', { name: 'Email', level: 1 })).toBeVisible();
  const services = page.getByRole('definition');
  await expect(services.first()).toHaveText('Amazon SES');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath(`email-${colorScheme}.png`) });
  }

  const invite = async (email: string, by: string) => {
    await page.goto('/w/north/settings/people');
    await page.getByRole('button', { name: 'Invite person' }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Create invitation' }).click();
    await expect(page.getByText(`We’re emailing ${email}.`)).toBeVisible();
    const link = await page.getByLabel('Invitation link').inputValue();
    await page.getByRole('button', { name: 'Done' }).click();
    const row = page.getByRole('row').filter({ hasText: email });
    await expect(row).toContainText(`Email sent by ${by}`);
    expect(await linkEmailedTo(email)).toBe(link);
  };
  const at = Date.now();
  await invite(`lina-${at}@example.com`, 'Amazon SES');

  await page.goto('/w/north/settings/email');
  await page.getByRole('button', { name: 'Put Brevo first' }).click();
  await expect(page.getByText('Brevo goes first', { exact: true })).toBeVisible();
  await expect(services.first()).toHaveText('Brevo');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Put Amazon SES first' })).toBeVisible();
  await invite(`omar-${at}@example.com`, 'Brevo');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath(`people-${colorScheme}.png`) });
  }
});

test('an invitation that is waiting or could not be emailed says so', async ({ page }) => {
  await signIn(page, 'south');
  const row = (email: string, emailState: string | null) => ({
    id: crypto.randomUUID(),
    email,
    role: 'member',
    createdAt: new Date().toISOString(),
    expiresAt: '2099-01-06T12:00:00Z',
    expired: false,
    emailState,
    emailedBy: null,
  });
  await page.route('**/api/v1/w/south/invitations', (route) =>
    route.fulfill({
      json: [
        row('waiting@example.com', 'waiting'),
        row('failed@example.com', 'failed'),
        row('none@example.com', null),
      ],
    }),
  );
  await page.goto('/w/south/settings/people');
  const about = (email: string) => page.getByRole('row').filter({ hasText: email });
  await expect(about('waiting@')).toContainText('Email waiting to be sent');
  await expect(about('failed@')).toContainText('Email not sent.');
  await expect(about('none@')).not.toContainText('Email');
});

test('only an admin can open the mail settings', async ({ page }) => {
  await signIn(page, 'arif');
  await page.goto('/w/shebok/settings/email');
  await expect(page.getByRole('heading', { name: /admin/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /first/ })).toHaveCount(0);
});
