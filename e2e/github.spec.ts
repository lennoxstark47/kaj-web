import { randomBytes } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, github, signIn, slowDown, test } from './helpers';

const headers = { 'x-kaj-request': '1' };
const api = (page: Page, workspace: string) => ({
  read: async <T>(path: string) =>
    (await (await page.request.get(`/api/v1/w/${workspace}${path}`)).json()) as T,
  send: async (method: 'post' | 'put', path: string, data: object) => {
    const response = await page.request[method](`/api/v1/w/${workspace}${path}`, { headers, data });
    expect(response.ok(), await response.text()).toBe(true);
  },
});
const commit = (message: string) => ({
  sha: randomBytes(20).toString('hex'),
  message,
  login: 'arif-h',
  at: new Date().toISOString(),
});
/** Opens a pull request on the test server's GitHub, or changes one, and GitHub tells Kaj. */
async function onGithub(page: Page, repository: string, pull: object) {
  const answer = await page.request.post(`${github}/stand-in/pull`, {
    data: { repository, ...pull },
  });
  const { url } = (await answer.json()) as { url: string };
  return { url, number: Number(url.split('/').at(-1)) };
}
const accessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
};
/** Kaj asks its server again every 10 seconds. */
const soon = { timeout: 15_000 };

test('an admin connects GitHub, and pull requests follow what happens there', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, 'west');
  const { send } = api(page, 'west');
  await send('post', '/projects', { name: 'Lab results', key: 'LAB' });
  await send('post', '/issues', { project: 'LAB', type: 'story', title: 'Send results by text' });

  await page.getByRole('link', { name: 'Workspace settings' }).click();
  await page.getByRole('link', { name: 'GitHub', exact: true }).click();
  await expect(page.getByRole('list', { name: 'How to connect' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Workspace settings' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.getByRole('button', { name: 'Connect GitHub' }).click();
  await expect(page.getByRole('heading', { name: 'Install Kaj' })).toBeVisible();
  await page.getByLabel('Account').fill('west-clinic');
  await page.getByRole('button', { name: 'Install' }).click();
  await expect(page).toHaveURL('/w/west/settings/github');
  await expect(page.getByText('GitHub connected', { exact: true })).toBeVisible();
  const account = page.getByRole('region', { name: 'Accounts' }).getByRole('listitem');
  await expect(account).toContainText('west-clinic');
  await expect(account).toContainText('2 repositories · connected by West Admin');
  await expect(account).toContainText('Updated just now');

  // Choose repositories, from the keyboard. Enter in the search must not save.
  const choose = page.getByRole('button', { name: 'Choose repositories for Lab results' });
  await choose.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Repositories for Lab results' });
  const search = dialog.getByRole('searchbox', { name: 'Search repositories' });
  await expect(search).toBeFocused();
  await page.keyboard.type('WEB');
  await expect(dialog.getByRole('checkbox')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  const box = dialog.getByRole('checkbox', { name: /west-clinic\/web-shop/ });
  while (!(await box.evaluate((el) => el === document.activeElement))) {
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Space');
  await expect(box).toBeChecked();
  await dialog.getByRole('button', { name: 'Save changes' }).focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  const project = page.getByRole('region', { name: 'Projects' }).getByRole('listitem');
  await expect(project).toContainText('web-shop');
  await expect(project).not.toContainText('order-service');

  // A branch from the issue menu brings the pull request to the issue, without a reload.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/w/west/LAB/issues/LAB-1');
  const panel = page.getByRole('region', { name: 'Development' });
  await expect(panel).toContainText('No pull requests yet');
  await page.getByRole('button', { name: 'Issue actions' }).click();
  await page.getByRole('menuitem', { name: 'Copy branch name' }).click();
  await expect(page.getByText('Branch name copied', { exact: true })).toBeVisible();
  const branch = await page.evaluate(() => navigator.clipboard.readText());
  expect(branch).toBe('lab-1-send-results-by-text');
  const repository = 'west-clinic/web-shop';
  const { url, number } = await onGithub(page, repository, {
    branch,
    title: 'Ask for a phone number',
    commits: [commit('Add the field')],
    checks: 'running',
  });
  const pull = panel.getByRole('listitem').filter({ hasText: `web-shop #${number}` });
  await expect(pull).toContainText('Open', soon);
  await expect(pull).toContainText('Checks running');
  await expect(pull.getByRole('link', { name: /^Ask for a phone number/ })).toHaveAttribute(
    'href',
    url,
  );
  const last = commit('Check the number');
  await onGithub(page, repository, {
    number,
    commits: [commit('Add the field'), last],
    checks: 'passed',
    state: 'closed',
    merged: true,
  });
  await expect(pull).toContainText('Merged', soon);
  await expect(pull).toContainText('Checks passed');
  const commits = pull.getByRole('button', { name: '2 commits' });
  await expect(commits).toHaveAttribute('aria-expanded', 'false');
  await expect(pull.getByText('Check the number')).toBeHidden();
  await commits.focus();
  await page.keyboard.press('Enter');
  await expect(pull.getByRole('link', { name: /^Check the number/ })).toHaveAttribute(
    'href',
    `${url}/commits/${last.sha}`,
  );
  const history = page.getByRole('region', { name: 'Activity' });
  await expect(history).toContainText(
    'GitHub, connected by West Admin, merged a pull request',
    soon,
  );
  await page.goto('/w/west/LAB/board');
  await expect(page.getByRole('listitem').filter({ hasText: 'LAB-1' })).toContainText('Merged');

  // After a change on GitHub's own page, it sends the person back here.
  await page.goto('/w/west/settings/github');
  await page.getByRole('link', { name: 'Manage on GitHub: west-clinic' }).click();
  await page.getByRole('link', { name: 'Save' }).click();
  await expect(page).toHaveURL('/w/west/settings/github');

  // Disconnecting leaves what is there, and says that it is old.
  await page.getByRole('button', { name: 'Disconnect west-clinic' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByRole('button', { name: 'Connect GitHub' })).toBeVisible();
  await page.goto('/w/west/LAB/issues/LAB-1');
  await expect(pull).toContainText('No longer updated');
});

test('links by hand, and a viewer sees none of it', async ({ page, browser }) => {
  test.setTimeout(60_000);
  await signIn(page, 'priya');
  const { read, send } = api(page, 'shebok');
  const people = await read<{ id: string; name: string }[]>('/members');
  const idOf = (name: string) => people.find((person) => person.name.startsWith(name))!.id;
  await send('post', '/projects', { name: 'Linked by hand', key: 'GIT' });
  await send('put', `/projects/GIT/members/${idOf('Arif')}`, { role: 'developer' });
  await send('put', `/projects/GIT/members/${idOf('Farah')}`, { role: 'viewer' });
  await send('post', '/issues', { project: 'GIT', type: 'task', title: 'Print the label' });
  const { repositories } = await read<{ repositories: { id: string; name: string }[] }>('/github');
  const shop = repositories.find((one) => one.name === 'shebok-health/web-shop')!;

  const arif = await (await browser.newContext()).newPage();
  await signIn(arif, 'arif');
  await arif.goto('/w/shebok/GIT/issues/GIT-1');
  await expect(arif.getByText('Reporter', { exact: true })).toBeVisible();
  // The project uses no repository yet, so there is only a name for the branch.
  await expect(arif.getByRole('region', { name: 'Development' })).toContainText('git-1-');
  await expect(arif.getByRole('button', { name: 'Link pull request' })).toHaveCount(0);
  await send('put', '/projects/GIT/repositories', { repositories: [shop.id] });
  await arif.reload();
  const panel = arif.getByRole('region', { name: 'Development' });
  const secret = 'Draw the barcode';
  const { url, number } = await onGithub(page, shop.name, {
    title: secret,
    commits: Array.from({ length: 12 }, (_, i) => commit(`Step ${i + 1}`)),
    reviews: [{ login: 'nadia-r', state: 'CHANGES_REQUESTED' }],
  });

  await panel.getByRole('button', { name: 'Link pull request' }).click();
  const dialog = arif.getByRole('dialog', { name: 'Link pull request' });
  const address = dialog.getByLabel('Address on GitHub');
  await address.fill('https://example.com/pull/1');
  await arif.keyboard.press('Enter');
  await expect(address).toHaveAttribute('aria-invalid', 'true');
  await address.fill(url);
  await arif.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  const pull = panel.getByRole('listitem').filter({ hasText: `web-shop #${number}` });
  await expect(pull).toContainText('Changes requested');
  await pull.getByRole('button', { name: '12 commits' }).click();
  await expect(pull.getByRole('listitem')).toHaveCount(10);
  await pull.getByRole('button', { name: 'Show all 12' }).click();
  await expect(pull.getByRole('listitem')).toHaveCount(12);
  await accessible(arif);

  await pull.getByRole('button', { name: `Actions for web-shop #${number}` }).click();
  await slowDown(arif, '**/api/v1/w/shebok/projects/GIT');
  await arif.getByRole('menuitem', { name: 'Unlink from GIT-1' }).click();
  await expect(pull).toHaveCount(0);
  await arif.getByRole('button', { name: 'Undo' }).click();
  await expect(pull).toBeVisible();
  await arif.goto('/w/shebok/GIT/activity');
  await expect(arif.getByText(`linked web-shop #${number} to GIT-1`).first()).toBeVisible();
  await expect(arif.getByText(`unlinked web-shop #${number} from GIT-1`)).toBeVisible();
  await expect(arif.getByRole('button', { name: 'GitHub', exact: true })).toBeVisible();

  const farah = await (await browser.newContext()).newPage();
  await signIn(farah, 'farah');
  await farah.goto('/w/shebok/GIT/issues/GIT-1');
  await expect(farah.getByText('Reporter', { exact: true })).toBeVisible();
  await expect(farah.getByRole('region', { name: 'Development' })).toHaveCount(0);
  await expect(farah.getByRole('button', { name: 'Issue actions' })).toHaveCount(0);
  await farah.goto('/w/shebok/GIT/activity');
  await expect(farah.getByText('created GIT-1')).toBeVisible();
  await expect(farah.getByRole('button', { name: 'GitHub', exact: true })).toHaveCount(0);
  await expect(farah.getByText('web-shop')).toHaveCount(0);
  await farah.goto('/w/shebok/GIT/board');
  await expect(farah.getByText('Print the label')).toBeVisible();
  await expect(farah.getByText('Open', { exact: true })).toHaveCount(0);
  await farah.goto('/w/shebok/settings/github');
  await expect(
    farah.getByRole('heading', { name: 'You need to be a workspace admin to open this page' }),
  ).toBeVisible();
});

test('an owner approves, and the person who asked finishes', async ({ page }) => {
  test.setTimeout(60_000);
  await signIn(page, 'north');
  const heading = (name: string) => page.getByRole('heading', { name });
  const approve = (login: string) =>
    page.request.post(`${github}/stand-in/approve`, { data: { login } });
  const finish = page.getByRole('button', { name: 'Finish connecting' });

  await page.goto('/w/north/settings/github');
  await page.getByRole('button', { name: 'Connect GitHub' }).click();
  await page.getByLabel('Account').fill('north-hospital');
  await page.getByRole('button', { name: 'Request' }).click();
  await expect(heading('An owner has to approve this')).toBeVisible();
  await accessible(page);
  await page.getByRole('link', { name: 'Go to GitHub settings' }).click();

  // Too early.
  await finish.click();
  await expect(heading('GitHub isn’t connected')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Nothing is waiting for you on GitHub');
  await page.getByRole('link', { name: 'Go to GitHub settings' }).click();

  // Two companies approve. Only the chosen one comes to this workspace.
  await approve('north-hospital');
  await approve('other-company');
  await finish.click();
  await expect(heading('Which account?')).toBeVisible();
  await accessible(page);
  await page.getByRole('button', { name: 'north-hospital' }).click();
  await expect(page).toHaveURL('/w/north/settings/github');
  const account = page.getByRole('region', { name: 'Accounts' }).getByRole('listitem');
  await expect(account).toHaveCount(1);
  await expect(account).toContainText('north-hospital');
  await expect(account).toContainText('1 repository · connected by North Admin');
  await accessible(page);
});

test('says what to do when connecting stops halfway', async ({ page }) => {
  const heading = (name: string) => page.getByRole('heading', { name });
  await signIn(page, 'priya');
  // Installed from GitHub's own pages, or in another tab.
  await page.goto('/github/installed?installation_id=5&setup_action=install');
  await expect(heading('One more step in Kaj')).toBeVisible();
  await page.goto('/w/shebok/settings/github');
  await page.getByRole('button', { name: 'Connect another account' }).click();
  await expect(heading('Install Kaj')).toBeVisible();
  await page.goto('/github/callback?error=access_denied&state=abc');
  await expect(heading('GitHub isn’t connected')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Finish connecting');
  await page.goto('/github/callback?code=abc&state=not-from-kaj');
  await expect(heading('GitHub isn’t connected')).toBeVisible();
  await accessible(page);
  await page.getByRole('link', { name: 'Go to GitHub settings' }).click();
  await expect(heading('Accounts')).toBeVisible();
});

test('without GitHub settings on the server, it says so and offers nothing', async ({ page }) => {
  await page.route('**/api/v1/w/shebok/github', (route) =>
    route.fulfill({ json: { available: false, accounts: [], repositories: [] } }),
  );
  await signIn(page, 'priya');
  await page.goto('/w/shebok/settings/github');
  await expect(page.getByText('GitHub isn’t set up on this Kaj server')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect GitHub' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Finish connecting' })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'How to connect' })).toHaveCount(0);
  await accessible(page);
});
