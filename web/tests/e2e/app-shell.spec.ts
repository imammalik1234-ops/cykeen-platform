import { test, expect, type Page } from '@playwright/test';

async function signIn(page: Page, email = 'shell-desktop@cykeen.example.test') {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email);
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
  const contrast = await page.evaluate(() => {
    const luminance = (color: string) => {
      const channels = color
        .match(/\d+/g)!
        .slice(0, 3)
        .map((value) => {
          const normalized = Number(value) / 255;
          return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
        });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    };
    return [
      ['Inactive navigation', '.app-sidebar a[href="/tasks"]', '.app-sidebar'],
      [
        'Selected navigation',
        '.app-sidebar .sidebar-link.active',
        '.app-sidebar .sidebar-link.active',
      ],
      ['Workspace selector', '.workspace-select-label select', '.workspace-select-label select'],
    ].map(([name, foreground, background]) => {
      const target = document.querySelector(foreground)!;
      const text = getComputedStyle(target).color;
      const surface = getComputedStyle(document.querySelector(background)!).backgroundColor;
      const values = [luminance(text), luminance(surface)].sort((a, b) => b - a);
      return { name, text, surface, ratio: (values[0] + 0.05) / (values[1] + 0.05) };
    });
  });
  for (const pair of contrast) expect(pair.ratio, pair.name).toBeGreaterThanOrEqual(4.5);
  const settings = nav.getByRole('link', { name: 'Workspace settings' });
  await settings.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(settings).toBeFocused();
  const focus = await settings.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      visible: element.matches(':focus-visible'),
      width: style.outlineWidth,
      offset: style.outlineOffset,
      color: style.outlineColor,
      style: style.outlineStyle,
    };
  });
  expect(focus).toEqual({
    visible: true,
    width: '3px',
    offset: '3px',
    color: 'rgb(255, 255, 255)',
    style: 'solid',
  });
  await info.attach('shell-contrast-and-focus', {
    body: JSON.stringify({ contrast, focus }, null, 2),
    contentType: 'application/json',
  });
  await page.locator('#main-content').focus();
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
  await signIn(page, 'shell-workspace@cykeen.example.test');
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
  await page.setViewportSize({ width: 375, height: 844 });
  await projectNav.getByRole('link', { name: 'Settings', exact: true }).focus();
  await expect.poll(() => projectNav.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('project-mobile-375.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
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

async function navigateShell(page: Page, label: string) {
  const drawerTrigger = page.getByRole('button', { name: 'Open navigation' });
  if (await drawerTrigger.isVisible()) {
    await drawerTrigger.click();
    await page
      .getByRole('dialog', { name: 'Navigation', exact: true })
      .getByRole('link', { name: label, exact: true })
      .click();
    await expect(page.getByRole('dialog', { name: 'Navigation', exact: true })).toHaveCount(0);
  } else {
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: label, exact: true })
      .click();
  }
  await expect(page.getByRole('navigation', { name: 'Current location' })).toHaveText(label);
  await expect(page.locator('#main-content h1').first()).toBeVisible();
}

for (const width of [320, 375, 768, 1024, 1440]) {
  test(`application shell reflows at ${width}px across existing destinations`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, `shell-${width}@cykeen.example.test`);
    await expect(page.getByRole('button', { name: 'Open navigation' })).toBeVisible({
      visible: width < 1024,
    });
    for (const label of [
      'Overview',
      'Tasks',
      'Calendar',
      'Intelligence',
      'Projects',
      'Workspace settings',
    ]) {
      await navigateShell(page, label);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${label} at ${width}px`,
      ).toBe(true);
      if (label === 'Overview' || (width <= 375 && ['Tasks', 'Intelligence'].includes(label))) {
        await page.screenshot({
          path: info.outputPath(`${label.toLowerCase()}-${width}.png`),
          fullPage: true,
          animations: 'disabled',
        });
      }
    }
    for (const control of await page
      .locator('.app-header button:visible, .app-header select:visible')
      .all()) {
      const bounds = await control.boundingBox();
      expect(bounds!.width).toBeGreaterThanOrEqual(44);
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
    }
    expect(errors).toEqual([]);
  });
}

test('member drawer traps focus, blocks the background, dismisses reliably and respects reduced motion', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page, 'shell-member@cykeen.example.test');
  await page.getByRole('button', { name: 'Workspace actions' }).click();
  await expect(page.getByRole('menuitem', { name: 'Manage workspace' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Membership & settings' }).click();
  await expect(page.getByRole('button', { name: 'Leave workspace', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create invitation', exact: true })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Save workspace details', exact: true }),
  ).toHaveCount(0);
  const trigger = page.getByRole('button', { name: 'Open navigation' });
  await page.getByRole('button', { name: 'Workspace actions' }).click();
  await page.getByRole('menuitem', { name: 'Create workspace' }).click();
  await expect(page.getByRole('dialog', { name: 'Create workspace' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Workspace actions' })).toBeFocused();
  await trigger.focus();
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog', { name: 'Navigation', exact: true });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('link', { name: 'Workspace settings' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  for (const key of ['Shift+Tab', ...Array<string>(12).fill('Tab')]) {
    await page.keyboard.press(key);
    expect(await drawer.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  expect(
    await page
      .locator('.app-root')
      .evaluate((element) => !!element.closest('[aria-hidden="true"]')),
  ).toBe(true);
  expect(
    await page.evaluate(() =>
      document.elementFromPoint(innerWidth - 8, 300)?.classList.contains('mobile-overlay'),
    ),
  ).toBe(true);
  await page.locator('.account-trigger').evaluate((element: HTMLButtonElement) => element.focus());
  expect(await drawer.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  expect(await drawer.evaluate((element) => getComputedStyle(element).animationName)).toBe('none');
  expect(
    await drawer
      .getByRole('link', { name: 'Tasks', exact: true })
      .evaluate((element) => getComputedStyle(element).transitionDuration),
  ).toBe('0s');
  await page.screenshot({ path: info.outputPath('mobile-navigation-open.png') });
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await drawer.getByRole('button', { name: 'Close navigation' }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.locator('.mobile-overlay').click({ position: { x: 367, y: 300 } });
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await navigateShell(page, 'Intelligence');
  await expect(page).toHaveTitle(/^Intelligence · CYKEEN Demo Workspace · CYKEEN$/);
  await page.screenshot({ path: info.outputPath('mobile-navigation-closed.png'), fullPage: true });
  await trigger.click();
  await page.goBack();
  await expect(drawer).toHaveCount(0);
  await page.goForward();
  await expect(drawer).toHaveCount(0);
  await trigger.click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(drawer).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Workspace navigation' })).toBeVisible();
  await expect(page.locator('#main-content')).toBeFocused();
  expect(
    await page.locator('body').evaluate((element) => getComputedStyle(element).pointerEvents),
  ).not.toBe('none');
});
