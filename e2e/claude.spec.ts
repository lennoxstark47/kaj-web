import type { Page } from '@playwright/test';
import { expect, signIn, test } from './helpers';

const headers = { 'x-kaj-request': '1' };
async function newProject(page: Page, key: string, titles: string[]) {
  const post = async (path: string, data: object) => {
    const response = await page.request.post(`/api/v1/w/shebok${path}`, { headers, data });
    expect(response.status(), await response.text()).toBe(201);
  };
  await post('/projects', { name: `Claude ${key}`, key });
  for (const title of titles) await post('/issues', { project: key, type: 'task', title });
}

/** What Claude Code would send, through the same address as the web app. */
async function useTool(page: Page, token: string, name: string, input: object) {
  const response = await page.request.post('/mcp', {
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'tools/call',
      'mcp-name': name,
    },
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name,
        arguments: input,
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' },
          'io.modelcontextprotocol/clientCapabilities': {},
        },
      },
    },
  });
  if (response.status() !== 200) return response.status();
  const { result } = (await response.json()) as { result: { isError?: boolean; content: unknown } };
  expect(result.isError ?? false, JSON.stringify(result.content)).toBe(false);
  return 200;
}

async function newToken(page: Page, name: string) {
  const response = await page.request.post('/api/v1/w/shebok/tokens', {
    headers,
    data: { name, canChange: true },
  });
  return ((await response.json()) as { token: string }).token;
}

test('a token is made, shown once, used and revoked', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signIn(page, 'tom');
  const status = page.getByRole('banner').getByRole('link', { name: 'Connect Claude' });
  await status.click();
  await expect(page.getByRole('heading', { name: 'Claude connection' })).toBeVisible();
  await expect(page.getByText('No tokens yet')).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Create token' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Create token' }).click();
  await expect(dialog.getByText('Enter a name')).toBeVisible();
  await dialog.getByLabel('Name').fill('Work laptop');
  await dialog.getByRole('button', { name: 'Create token' }).click();
  await expect(page.getByRole('heading', { name: 'Token created' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Copy token' }).click();
  const token = await page.evaluate(() => navigator.clipboard.readText());
  expect(token).toMatch(/^kaj_pat_/);
  await dialog.getByRole('button', { name: 'Copy command' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `claude mcp add --transport http kaj http://localhost:47174/mcp --header "Authorization: Bearer ${token}"`,
  );
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('link', { name: 'Claude connected' })).toBeVisible();
  await expect(page.getByText('Never used')).toBeVisible();
  expect(await page.content()).not.toContain(token);

  expect(await useTool(page, token, 'get_workspace', {})).toBe(200);
  await page.reload();
  await expect(page.getByText('Used just now')).toBeVisible();
  await page.getByRole('button', { name: 'Revoke Work laptop' }).click();
  await dialog.getByRole('button', { name: 'Revoke token' }).click();
  await expect(page.getByRole('link', { name: 'Connect Claude' })).toBeVisible();
  expect(await useTool(page, token, 'get_workspace', {})).toBe(401);
  // Only an admin can turn Claude off for everyone.
  await expect(page.getByRole('button', { name: 'Turn off for everyone' })).toHaveCount(0);
});

test('an admin turns Claude off for the workspace, and on again', async ({ page }) => {
  await signIn(page, 'north');
  await page.getByRole('link', { name: 'Claude connection' }).click();
  await page.getByRole('button', { name: 'Turn off for everyone' }).click();
  await expect(page.getByText('Claude is turned off in North')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create token' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Create token' })).toBeVisible();
});

test("Claude's changes appear on an open board and in Activity", async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CLA', ['First thing', 'Second thing']);
  const token = await newToken(page, 'Live');
  await page.goto('/w/shebok/CLA/board');
  const card = page.locator('[data-card="CLA-1"]');
  await expect(card).toBeVisible();
  await expect(page.getByText(/by Claude/)).toHaveCount(0);

  await useTool(page, token, 'update_issues', {
    keys: ['CLA-1'],
    changes: { status: 'In progress' },
  });
  await expect(page.getByText('Claude moved CLA-1 to In progress', { exact: true })).toBeVisible({
    timeout: 12_000,
  });
  await expect(page.getByText('Just now, for Priya Sen', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'In progress' }).locator('[data-card="CLA-1"]'),
  ).toContainText('Moved by Claude just now');

  // A person's change clears the marker. Claude's next changes make one message together.
  await page.request.patch('/api/v1/w/shebok/issues/CLA-1', {
    headers,
    data: { version: 2, priority: 'low' },
  });
  await useTool(page, token, 'create_issues', {
    project: 'CLA',
    issues: [{ title: 'From Claude' }, { title: 'Also from Claude' }],
  });
  await expect(page.getByText('Claude changed 2 issues', { exact: true })).toBeVisible({
    timeout: 12_000,
  });
  await expect(card).not.toContainText('Claude');
  await page.getByRole('button', { name: 'View activity' }).click();

  const today = page.getByRole('region', { name: 'Today' });
  const claude = today.getByRole('listitem').filter({ hasText: 'Claude for Priya Sen' });
  // The person's change came between Claude's, so these are two entries.
  await expect(claude).toHaveCount(2);
  await expect(claude.first()).toContainText('created 2 issues');
  await expect(claude.last()).toContainText('moved CLA-1 to In progress');
  await expect(claude.last().getByRole('link', { name: 'First thing' })).toBeVisible();
  await expect(today).toContainText('changed the priority of CLA-1');
  await page.getByRole('button', { name: 'People', exact: true }).click();
  await expect(today).not.toContainText('Claude for');
  await page.getByRole('button', { name: 'Claude', exact: true }).click();
  await expect(today).not.toContainText('changed the priority');
  await page.getByRole('combobox', { name: 'Kind of change' }).click();
  await page.getByRole('option', { name: 'Comments' }).click();
  await expect(page.getByText('No changes match these filters.')).toBeVisible();
});

test("Claude's comment appears on an open issue", async ({ page }) => {
  await signIn(page, 'priya');
  await newProject(page, 'CLB', ['Commented thing']);
  const token = await newToken(page, 'Comments');
  await page.goto('/w/shebok/CLB/issues/CLB-1');
  await expect(page.getByRole('heading', { name: 'Commented thing' })).toBeVisible();
  await expect(page.getByText('created this issue')).toBeVisible();
  await useTool(page, token, 'add_comment', { key: 'CLB-1', body: 'I am looking at this.' });
  await expect(page.getByText('Claude commented on CLB-1', { exact: true })).toBeVisible({
    timeout: 12_000,
  });
  await expect(page.getByRole('region', { name: 'Activity' })).toContainText(
    'Claude for Priya Sen',
  );
});
