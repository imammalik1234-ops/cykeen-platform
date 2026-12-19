import { test, expect } from '@playwright/test';

const password = 'Isolated-browser-password-123';
test.setTimeout(90_000);

test('workspace onboarding, invitations, member roles, ownership transfer, and leave', async ({
  page,
  browser,
}) => {
  const email = `workspace-owner-${Date.now()}@example.test`;
  await page.goto('/register');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Account created');
  await page.getByRole('link', { name: /Continue to sign in/ }).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Create your workspace' })).toBeVisible();
  await page.getByLabel('Workspace name').fill('Browser Collaboration Space');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('heading', { name: /Workspace overview/ })).toBeVisible();
  await page.getByRole('link', { name: 'Workspace settings' }).click();
  await expect(page.getByRole('heading', { name: 'Workspace settings' })).toBeVisible();

  await page.getByLabel('Invitee email').fill('member@cykeen.example.test');
  await page.getByRole('button', { name: 'Create invitation' }).click();
  const link = await page
    .getByLabel('Copy this link now; the token is shown only once.')
    .inputValue();
  expect(link).toContain('/invitations/accept#token=');
  const rawToken = new URLSearchParams(new URL(link).hash.slice(1)).get('token');
  expect(rawToken).toBeTruthy();

  const inviteeContext = await browser.newContext({ baseURL: 'http://127.0.0.1:5174' });
  try {
    const invitee = await inviteeContext.newPage();
    const requestUrls: string[] = [];
    let submittedToken = '';
    invitee.on('request', (request) => {
      requestUrls.push(request.url());
      if (request.url().endsWith('/api/invitations/accept')) {
        submittedToken = JSON.parse(request.postData() || '{}').token;
      }
    });
    await invitee.goto(link);
    await invitee.getByLabel('Email address').fill('member@cykeen.example.test');
    await invitee.getByLabel('Password', { exact: true }).fill(password);
    await invitee.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(invitee.getByLabel('Invitation token')).toHaveValue(/.+/);
    await expect.poll(() => invitee.url()).not.toContain('token=');
    expect(requestUrls.every((url) => !url.includes(rawToken!))).toBe(true);
    await invitee.getByRole('button', { name: 'Join workspace' }).click();
    expect(submittedToken).toBe(rawToken);
    await expect(invitee.getByRole('heading', { name: /Workspace overview/ })).toBeVisible();
    expect(invitee.url()).not.toContain(rawToken!);
    await expect(invitee.getByRole('combobox', { name: 'Workspace' })).toHaveValue(/\d+/);

    await page.reload();
    await page.getByRole('link', { name: 'Workspace settings' }).click();
    const role = page.getByRole('combobox', { name: 'Role for member@cykeen.example.test' });
    await expect(role).toHaveValue('member');
    await role.selectOption('admin');
    await expect(role).toHaveValue('admin');
    await role.selectOption('member');
    await expect(role).toHaveValue('member');
    await page
      .getByLabel('Transfer ownership to')
      .selectOption({ label: 'member@cykeen.example.test' });
    await page.getByRole('button', { name: 'Transfer ownership', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toContainText(
      'You will remain a workspace member.',
    );
    const confirmation = page.getByRole('alertdialog');
    await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.screenshot({
      path: '../evidence/cykeen2-phase2-batch3/workspace-confirmation.png',
      fullPage: true,
    });
    await confirmation.getByRole('button', { name: 'Cancel' }).click();
    await expect(
      page.getByRole('button', { name: 'Transfer ownership', exact: true }),
    ).toBeFocused();
    await expect(role).toBeVisible();
    await page.route('**/api/workspaces/*/ownership-transfer', (route) =>
      route.fulfill({ status: 503, json: { detail: 'Synthetic transfer unavailable' } }),
    );
    await page.getByRole('button', { name: 'Transfer ownership', exact: true }).click();
    await confirmation.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(confirmation.getByRole('alert')).toContainText('Synthetic transfer unavailable');
    expect(
      await page.evaluate(async () => {
        const workspaces = await (await fetch('/api/workspaces')).json();
        return workspaces.find(
          (workspace: { name: string; is_owner: boolean }) =>
            workspace.name === 'Browser Collaboration Space',
        )?.is_owner;
      }),
    ).toBe(true);
    await page.unroute('**/api/workspaces/*/ownership-transfer');
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Confirm', exact: true })
      .click();
    await expect(page.locator('.space-identity small')).toContainText('Workspace member');

    await invitee.goto('/settings/workspace');
    await expect(invitee.getByRole('heading', { name: 'Leave this workspace' })).toBeVisible();
    await invitee.getByLabel('Transfer ownership to').selectOption({ label: email });
    await invitee.getByRole('button', { name: 'Transfer ownership', exact: true }).click();
    await invitee
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Confirm', exact: true })
      .click();
    await expect(invitee.getByRole('button', { name: 'Leave workspace' })).toBeVisible();
    await invitee.getByRole('button', { name: 'Leave workspace' }).click();
    await invitee
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Confirm', exact: true })
      .click();
    await expect(invitee.getByRole('heading', { name: /Workspace overview/ })).toBeVisible();
  } finally {
    await inviteeContext.close();
  }
});
