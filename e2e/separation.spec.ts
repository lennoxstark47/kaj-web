import { expect, signIn, test } from './helpers';

test('two workspaces each create MED, and neither can reach the other', async ({ browser }) => {
  const open = async (workspace: 'north' | 'south') => {
    const page = await (await browser.newContext()).newPage();
    await signIn(page, workspace);
    await expect(page).toHaveURL(`/w/${workspace}/projects`);
    const name = `${workspace} medicine`;
    await page.getByRole('main').getByRole('button', { name: 'Create project' }).click();
    await page.getByLabel('Name').fill(name);
    await page.getByLabel('Key').fill('MED');
    await page.getByRole('dialog').getByRole('button', { name: 'Create project' }).click();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/w/${workspace}/MED/`));
    return page;
  };
  const [north, south] = await Promise.all([open('north'), open('south')]);

  for (const [page, own, other] of [
    [north, 'north', 'south'],
    [south, 'south', 'north'],
  ] as const) {
    // By address
    await page.goto(`/w/${other}/MED`);
    await expect(
      page.getByRole('heading', { name: "This workspace isn't available" }),
    ).toBeVisible();
    await expect(page.getByText(`${other} medicine`)).toHaveCount(0);

    // By API, with this person's own session
    for (const path of ['/', '/members', '/projects', '/projects/MED', '/projects/MED/members']) {
      const response = await page.request.get(`/api/v1/w/${other}${path}`);
      expect(response.status(), path).toBe(404);
      expect(await response.text()).not.toContain('medicine');
    }
    const change = await page.request.patch(`/api/v1/w/${other}/projects/MED`, {
      headers: { 'x-kaj-request': '1' },
      data: { name: 'Taken over' },
    });
    expect(change.status()).toBe(404);
    const mine = await page.request.get(`/api/v1/w/${own}/projects/MED`);
    expect(((await mine.json()) as { name: string }).name).toBe(`${own} medicine`);
  }
});
