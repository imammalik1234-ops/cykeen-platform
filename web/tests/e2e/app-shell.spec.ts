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

test('workspace actions create another space and project context clears on switching', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  await page.getByRole('button', { name: 'Workspace actions' }).click();
  await expect(page.getByRole('menuitem', { name: 'Accept an invitation' })).toHaveAttribute(
    'href',
    '/invitations/accept',
  );
  await page.screenshot({ path: info.outputPath('workspace-switcher.png') });
  await page.getByRole('menuitem', { name: 'Create workspace' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create workspace' });
  await dialog.getByLabel('Workspace name').fill('Shell delivery studio');
  await dialog.getByRole('button', { name: 'Create workspace', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const selector = page.getByRole('combobox', { name: 'Workspace' });
  await expect(selector.locator('option:checked')).toHaveText('Shell delivery studio');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Projects', exact: true })
    .click();
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await page.getByLabel('Project name').fill('Release coordination');
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Release coordination', exact: true }),
  ).toBeVisible();
  const projectNav = page.getByRole('navigation', { name: 'Project sections' });
  await expect(projectNav.getByRole('link')).toHaveText([
    'Overview',
    'Tasks',
    'Members',
    'Activity',
    'Intelligence',
    'Settings',
  ]);
  await projectNav.getByRole('link', { name: 'Tasks', exact: true }).click();
  await expect(projectNav.getByRole('link', { name: 'Tasks', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('navigation', { name: 'Current location' })).toHaveText(
    'ProjectsRelease coordinationTasks',
  );
  await page.screenshot({ path: info.outputPath('project-navigation.png'), fullPage: true });
  await projectNav.getByRole('link', { name: 'Activity', exact: true }).click();
  await page.goBack();
  await expect(projectNav.getByRole('link', { name: 'Tasks', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await selector.selectOption({ label: 'CYKEEN Demo Workspace' });
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole('navigation', { name: 'Current location' })).toHaveText('Projects');
  await expect(page.getByText('Release coordination')).toHaveCount(0);
  await page.getByRole('button', { name: 'Workspace actions' }).click();
  await page.getByRole('menuitem', { name: 'Accept an invitation' }).click();
  await expect(page.getByRole('heading', { name: 'Accept your invitation' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Current location' })).toHaveText(
    'Accept invitation',
  );
});
