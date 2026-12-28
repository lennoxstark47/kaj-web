import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test as base, expect, type Locator, type Page } from '@playwright/test';

export { expect };
export const password = 'sample password';
/** Played by the test server. */
export const github = process.env.GITHUB_URL!;

/** Every test also checks that nothing is loaded from another server and nothing fails quietly. */
export const test = base.extend({
  page: async ({ page, baseURL }, run) => {
    const outside: string[] = [];
    const errors: string[] = [];
    page.on('request', (request) => {
      const address = request.url();
      const isPage = request.isNavigationRequest() && address.startsWith(github);
      if (/^https?:/.test(address) && !address.startsWith(baseURL!) && !isPage) {
        outside.push(address);
      }
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await run(page);
    expect(outside, 'requests to other servers').toEqual([]);
    expect(errors, 'errors in the page').toEqual([]);
  },
});

type Cookies = Awaited<ReturnType<ReturnType<Page['context']>['cookies']>>;
const sessions = new Map<string, Cookies>();

/**
 * Through the form the first time, and then with the same session. Kaj allows 100 sign-ins from one
 * address in 15 minutes, and all tests together need more.
 */
export async function signIn(page: Page, name: string, secret = password) {
  const main = page.getByRole('navigation', { name: 'Main' });
  const known = secret === password ? sessions.get(name) : undefined;
  if (known) {
    await page.context().addCookies(known);
    // Another test may have ended it, by signing out or by a new password.
    if ((await page.request.get('/api/v1/me')).ok()) {
      await page.goto('/');
      await expect(main).toBeVisible();
      return;
    }
    await page.context().clearCookies();
  }
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(`${name}@example.com`);
  await page.getByLabel('Password').fill(secret);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(main).toBeVisible();
  if (secret === password) sessions.set(name, await page.context().cookies());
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

/**
 * Where a card or row is once it rests. When something changes above it, it slides to its new place
 * for a moment, and a mouse sent to where it was would miss it.
 */
export async function restingBox(card: Locator) {
  await card.evaluate((element) =>
    Promise.allSettled(element.getAnimations().map((animation) => animation.finished)),
  );
  return (await card.boundingBox())!;
}

/**
 * Holds back the answers to some requests for a moment. For a message that must appear although what
 * it is about has already left the page, because the rest is still being refreshed.
 */
export const slowDown = (page: Page, address: string) =>
  page.route(address, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });

/**
 * Chooses from a dropdown with Enter, and waits until the dropdown has the focus again. It takes that
 * back a moment after it closes. A test that is faster presses its next key on the dropdown, which
 * then opens and hides everything else, and "the dialog is hidden" would pass for the wrong reason.
 */
export async function chooseWithEnter(page: Page, dropdown: string, option: string) {
  const box = page.getByRole('combobox', { name: dropdown });
  await box.press('Enter');
  await page.getByRole('option', { name: option }).press('Enter');
  await expect(box).toBeFocused();
}

/** A project for one test of the workflow. Each uses its own, because they run at the same time. */
export async function newWorkflowProject(page: Page, key: string, titles: string[] = []) {
  const headers = { 'x-kaj-request': '1' };
  const post = async (path: string, data: object) => {
    const response = await page.request.post(`/api/v1/w/shebok${path}`, { headers, data });
    expect(response.status(), await response.text()).toBe(201);
    return (await response.json()) as { key: string };
  };
  await post('/projects', { name: `Workflow ${key}`, key });
  for (const title of titles) await post('/issues', { project: key, type: 'task', title });
}

/** Turns the workflow on through the API, so a test starts where it means to. */
export async function restrictWorkflow(
  page: Page,
  key: string,
  moves: (ids: Record<string, string>) => object[],
) {
  const headers = { 'x-kaj-request': '1' };
  const read = await page.request.get(`/api/v1/w/shebok/projects/${key}/workflow`);
  const body = (await read.json()) as {
    settingsVersion: number;
    statuses: { id: string; name: string }[];
  };
  const ids = Object.fromEntries(body.statuses.map((status) => [status.name, status.id]));
  const saved = await page.request.put(`/api/v1/w/shebok/projects/${key}/workflow`, {
    headers,
    data: { settingsVersion: body.settingsVersion, workflow: 'restricted', moves: moves(ids) },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  return ids;
}

type Clip = {
  html?: string;
  text?: string;
  files?: { name: string; type: string; data: Buffer }[];
};

/** What the browser does when something is pasted. The real clipboard is shared by all tests. */
export const paste = (field: Locator, { html = '', text = '', files = [] }: Clip) =>
  field.evaluate(
    (element, clip) => {
      const data = new DataTransfer();
      if (clip.html) data.setData('text/html', clip.html);
      if (clip.text) data.setData('text/plain', clip.text);
      for (const { name, type, data: bytes } of clip.files) {
        const file = Uint8Array.from(atob(bytes), (letter) => letter.charCodeAt(0));
        data.items.add(new File([file], name, { type }));
      }
      const event = { clipboardData: data, bubbles: true, cancelable: true };
      element.dispatchEvent(new ClipboardEvent('paste', event));
    },
    { html, text, files: files.map((file) => ({ ...file, data: file.data.toString('base64') })) },
  );

/** Puts Markdown in the editor in place of what was there. */
export async function write(field: Locator, text: string) {
  await field.focus();
  await field.press('ControlOrMeta+a');
  await field.press('Backspace');
  if (text) await paste(field, { text });
}
