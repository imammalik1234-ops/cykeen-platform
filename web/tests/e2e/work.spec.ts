import { test, expect } from '@playwright/test';

const password = 'Isolated-browser-password-123';
test.describe.configure({ mode: 'serial' });
test.setTimeout(60_000);

test('real task CRUD, filters, comments, keyboard dialogs, and mobile board', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/login');
  await page.getByLabel('Email address').fill('admin@cykeen.example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
  const workspaceSelect = page.getByRole('combobox', { name: 'Workspace' });
  await expect(workspaceSelect).toHaveValue('1');
  const qaWorkspaceId = await workspaceSelect
    .locator('option', { hasText: 'QA Workspace' })
    .getAttribute('value');
  const tenantHeaders: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/') && request.url().includes('auth') === false) {
      const value = request.headers()['x-workspace-id'];
      if (value) tenantHeaders.push(value);
    }
  });
  await workspaceSelect.selectOption({ label: 'CYKEEN QA Workspace' });
  await expect(page.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
  await expect(workspaceSelect).toHaveValue(qaWorkspaceId!);
  await workspaceSelect.selectOption({ label: 'CYKEEN Demo Workspace' });
  await expect(workspaceSelect).toHaveValue('1');
  await expect.poll(() => tenantHeaders.length).toBeGreaterThan(0);
  expect(new Set(tenantHeaders)).toEqual(new Set(['1', qaWorkspaceId!]));
  await expect(page.getByRole('img', { name: /Task status:/ })).toBeVisible();
  await expect(page.getByText(/seeded demonstration tasks/)).toBeVisible();
  await expect(page.getByRole('img', { name: /Priority distribution/ })).toBeVisible();
  for (const counter of await page
    .locator('.kpi-strip strong > span, .ring-label strong > span')
    .all()) {
    await expect(counter).toHaveText((await counter.getAttribute('aria-label')) || '');
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: info.outputPath('dashboard-populated-desktop.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('link', { name: 'My tasks', exact: true }).click();
  await expect(page.getByRole('heading', { name: /A little focus/ })).toBeVisible();
  await page.getByRole('button', { name: 'New task', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Save task' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Give this task a title');
  await dialog.getByLabel('Task title').fill('A clearer onboarding experience');
  await dialog
    .getByLabel('Description', { exact: false })
    .fill('Review keyboard access and make the next step feel effortless.');
  await dialog.getByLabel('Priority', { exact: true }).selectOption('critical');
  await dialog.getByLabel('Due date', { exact: false }).fill('2026-01-01');
  await dialog
    .getByLabel('Assign to', { exact: true })
    .selectOption({ label: 'member@cykeen.example.test' });
  await dialog.getByRole('button', { name: 'Save task' }).click();
  await expect(dialog).toHaveCount(0);
  const row = page.locator('.work-row').filter({ hasText: 'A clearer onboarding experience' });
  await expect(row).toBeVisible();
  await expect(row).toContainText('Overdue');
  await row
    .getByRole('combobox', { name: 'Status for A clearer onboarding experience' })
    .selectOption('review');
  await expect(row.getByRole('combobox')).toHaveValue('review');
  await row.getByRole('button', { name: 'Open task: A clearer onboarding experience' }).click();
  await dialog
    .getByLabel('Add a comment')
    .fill('<img src=x onerror=alert(1)> A plain-text review.');
  await dialog.getByRole('button', { name: 'Post comment' }).click();
  await expect(dialog.locator('.comment-list')).toContainText('A plain-text review.');
  await expect(dialog.locator('.comment-list img')).toHaveCount(0);
  await dialog.getByRole('tab', { name: 'Activity' }).click();
  await expect(dialog.getByRole('tabpanel')).toContainText('Assigned to');
  await expect(dialog.getByRole('tabpanel')).toContainText('review');
  await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.screenshot({
    path: info.outputPath('task-detail-desktop.png'),
    fullPage: false,
    animations: 'disabled',
  });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(
    row.getByRole('button', { name: 'Open task: A clearer onboarding experience' }),
  ).toBeFocused();

  await page.getByRole('combobox', { name: 'Filter priority' }).selectOption('critical');
  await page
    .getByRole('textbox', { name: 'Filter tasks by title or description' })
    .fill('clearer onboarding');
  await page.getByRole('button', { name: 'Apply search' }).click();
  await expect(page.locator('.work-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.locator('.work-row')).toHaveCount(13);
  await page.screenshot({
    path: info.outputPath('tasks-desktop.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('link', { name: 'Board', exact: true }).first().click();
  await expect(page.locator('.board-column')).toHaveCount(4);
  await expect(page.locator('.column-review')).toContainText('A clearer onboarding experience');
  for (const width of [1440, 1024, 768, 375]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (width === 1440 || width === 375)
      await page.screenshot({
        path: info.outputPath(`board-${width}.png`),
        fullPage: true,
        animations: 'disabled',
      });
  }
  await page
    .getByRole('button', { name: 'Discussion for A clearer onboarding experience' })
    .click();
  await expect(dialog.getByLabel('Task title')).toHaveValue('A clearer onboarding experience');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    path: info.outputPath('task-detail-mobile.png'),
    fullPage: false,
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('dialog', { name: 'Navigation', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeFocused();
  await expect(page.getByRole('dialog', { name: 'Navigation', exact: true })).toHaveCount(0);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
  await expect
    .poll(() => page.locator('.dashboard').evaluate((el) => getComputedStyle(el).animationName))
    .toBe('none');
  await expect(page.getByRole('img', { name: /Priority distribution/ })).toBeVisible();
  await page.screenshot({
    path: info.outputPath('dashboard-populated-mobile.png'),
    fullPage: true,
    animations: 'disabled',
  });
  expect(errors).toEqual([]);
});

test('assignee permissions, real completion, and secure outsider denial', async ({
  page,
  browser,
}) => {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('member@cykeen.example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
  await page.goto('/tasks');
  await expect(page.getByRole('heading', { name: /A little focus/ })).toBeVisible();
  const row = page.locator('.work-row').filter({ hasText: 'A clearer onboarding experience' });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Open task: A clearer onboarding experience' }).click();
  const taskUrl = page.url();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Task title')).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Save task' })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Delete task', exact: true })).toHaveCount(0);
  await expect(dialog.locator('.comment-list')).toContainText('A plain-text review');
  await dialog.getByLabel('Add a comment').fill('Keyboard review complete. Ready to go.');
  await dialog.getByRole('button', { name: 'Post comment' }).click();
  await expect(dialog.locator('.comment-list')).toContainText('Keyboard review complete');
  await page.keyboard.press('Escape');
  await row.getByRole('combobox').selectOption('done');
  await expect(row.getByRole('combobox')).toHaveValue('done');
  await expect(row).not.toContainText('Overdue');
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:5174' });
  try {
    const outsider = await other.newPage();
    await outsider.goto('/login');
    await outsider.getByLabel('Email address').fill('outsider@cykeen.example.test');
    await outsider.getByLabel('Password', { exact: true }).fill(password);
    await outsider.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(outsider.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
    await outsider.goto(taskUrl);
    await expect(outsider.getByRole('dialog').getByRole('alert')).toContainText(
      'Task access denied',
    );
    await expect(outsider.getByRole('dialog').getByLabel('Task title')).toHaveCount(0);
  } finally {
    await other.close();
  }
});

test('owner edit and confirmed delete use the real API', async ({ page }) => {
  // Own this scenario's identity and quota instead of sharing the seeded admin.
  const email = `owner-crud-${Date.now()}@example.test`;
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
  await page.getByLabel('Workspace name').fill('Owner CRUD acceptance');
  await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
  await page.goto('/tasks?new=1');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Task title').fill('Temporary browser verification task');
  await dialog.getByRole('button', { name: 'Save task' }).click();
  await expect(dialog).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Open task: Temporary browser verification task' })
    .click();
  await dialog.getByLabel('Task title').fill('Edited browser verification task');
  await dialog.getByRole('button', { name: 'Save task' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Open task: Edited browser verification task' }).click();
  await dialog.getByRole('button', { name: 'Delete task', exact: true }).click();
  const confirmation = page.getByRole('alertdialog');
  await expect(confirmation).toContainText('cannot be undone');
  await confirmation.getByRole('button', { name: 'Keep task' }).click();
  await expect(dialog.getByLabel('Task title')).toHaveValue('Edited browser verification task');
  await dialog.getByRole('button', { name: 'Delete task', exact: true }).click();
  await confirmation.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.locator('.work-row').filter({ hasText: 'Edited browser verification task' }),
  ).toHaveCount(0);
});
