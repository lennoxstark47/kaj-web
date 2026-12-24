import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test as base, expect, type Page } from '@playwright/test';

export { expect };
export const password = 'sample password';

/** Every test also checks that nothing is loaded from another server and nothing fails quietly. */
export const test = base.extend({
  page: async ({ page, baseURL }, run) => {
    const outside: string[] = [];
    const errors: string[] = [];
    page.on('request', (request) => {
      const address = request.url();
      if (/^https?:/.test(address) && !address.startsWith(baseURL!)) outside.push(address);
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await run(page);
    expect(outside, 'requests to other servers').toEqual([]);
    expect(errors, 'errors in the page').toEqual([]);
  },
});

export async function signIn(page: Page, name: string, secret = password) {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(`${name}@example.com`);
  await page.getByLabel('Password').fill(secret);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
}

export async function linkEmailedTo(address: string) {
  const dir = process.env.MAIL_OUTBOX_DIR!;
  let link = '';
  await expect(async () => {
    for (const file of (await readdir(dir)).sort()) {
      const mail = JSON.parse(await readFile(join(dir, file), 'utf8')) as {
        to: string;
        text: string;
      };
      if (mail.to === address) link = /https?:\S+/.exec(mail.text)![0];
    }
    expect(link).not.toBe('');
  }).toPass({ timeout: 5000 });
  return link;
}
