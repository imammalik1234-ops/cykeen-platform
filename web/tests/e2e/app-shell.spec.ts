import { test, expect, type Page } from '@playwright/test';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('admin@cykeen.example.test');
  await page.getByLabel('Password', { exact: true }).fill('Isolated-browser-password-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
}

test('desktop shell has honest destinations, accurate direct-route context and browser history', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  await expect(page.getByRole('img', { name: /Task status:/ })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(nav.getByRole('link', { name: 'Overview', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(nav.getByRole('link')).toHaveText([
    'Overview',
    'Tasks',
    'Board',
    'Calendar',
    'Inbox',
    'Projects',
    'Intelligence',
    'Workspace settings',
  ]);
  await expect(page.getByText('Open legacy client')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('overview-desktop.png'), fullPage: true });
  await page
    .getByRole('complementary', { name: 'Workspace navigation' })
    .screenshot({ path: info.outputPath('sidebar-expanded.png') });
  await nav.getByRole('link', { name: 'Intelligence' }).click();
  await expect(page.getByRole('navigation', { name: 'Current location' })).toHaveText(
    'Intelligence',
  );
  await expect(nav.getByRole('link', { name: 'Intelligence' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.screenshot({ path: info.outputPath('intelligence-desktop.png'), fullPage: true });
  await nav.getByRole('link', { name: 'Workspace settings' }).click();
  await expect(page.getByRole('navigation', { name: 'Current location' })).toHaveText(
    'Workspace settings',
  );
  await page.goBack();
  await expect(page.getByRole('navigation', { name: 'Current location' })).toHaveText(
    'Intelligence',
  );
  await page.goForward();
  await expect(
    page.getByRole('heading', { name: 'Workspace settings', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Current location' })).toHaveText(
    'Workspace settings',
  );
  await page.getByRole('button', { name: 'Account menu' }).click();
  await expect(page.getByRole('menuitem', { name: 'Sign out', exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('account-menu.png') });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Account menu' })).toBeFocused();
});
