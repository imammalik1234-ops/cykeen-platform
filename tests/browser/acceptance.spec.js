const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const { randomUUID, randomBytes } = require('node:crypto');

const email = prefix => `${prefix}-${randomUUID()}@example.test`;
const password = randomBytes(24).toString('base64url');

async function login(page, address) {
  await page.locator('#email').fill(address);
  await page.locator('#password').fill(password);
  await page.locator('#auth-submit').click();
  await expect(page.locator('#workspace-view')).toBeVisible();
  await expect(page.locator('#tasks-panel')).toHaveAttribute('aria-busy', 'false');
}

async function register(page, address) {
  await page.locator('#auth-toggle').click();
  await page.locator('#email').fill(address);
  await page.locator('#password').fill(password);
  await page.locator('#auth-submit').click();
  await expect(page.locator('#notice')).toContainText('Account created');
  await login(page, address);
}

async function browserRequest(page, path, method = 'GET', body, csrf = true) {
  return page.evaluate(async ({ path, method, body, csrf }) => {
    const session = await fetch('/api/auth/me').then(r => r.json());
    const headers = { 'Content-Type': 'application/json' };
    if (csrf) headers['X-CSRF-Token'] = session.csrf_token;
    const response = await fetch(path, {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  }, { path, method, body, csrf });
}

test('real browser account, task, category, responsive, offline, expiry and logout acceptance', async ({ page, context, playwright }) => {
  test.info().annotations.push({ type: 'browser-version', description: context.browser().version() });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#auth-view')).toBeVisible();
  // Keyboard access: skip link is the first focusable control.
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  for (const width of [375, 800, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  const address = email('journey');
  await register(page, address);
  await expect(page.locator('#task-state')).toContainText('Create your first task');
  await page.locator('#new-task').click();
  await expect(page.locator('#task-title')).toBeFocused();
  await page.locator('#task-title').fill('Browser acceptance task');
  await page.locator('#task-description').fill('Created in real Chrome using the PostgreSQL API.');
  await page.locator('#task-category').selectOption({ label: 'Work' });
  await page.locator('#save-task').click();
  const row = page.locator('.task-item').filter({ hasText: 'Browser acceptance task' });
  await expect(row).toContainText('Work');
  await expect(page.locator('#total-count')).toHaveText('1');
  await page.reload();
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: /Edit task:/ }).click();
  await page.locator('#task-title').fill('Updated browser task');
  await page.locator('#task-status').selectOption('done');
  await page.locator('#save-task').click();
  const updated = page.locator('.task-item').filter({ hasText: 'Updated browser task' });
  await expect(updated).toContainText('Completed');
  await expect(page.locator('#done-count')).toHaveText('1');
  await page.locator('#search').fill('does-not-match');
  await expect(page.locator('#task-state')).toContainText('No tasks match');
  await page.locator('#search').clear();
  await page.locator('#status-filter').selectOption('todo');
  await expect(page.locator('#task-list .task-item')).toHaveCount(0);
  await page.locator('#status-filter').selectOption('all');
  for (const width of [1280, 800, 375]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator('#new-task').scrollIntoViewIfNeeded();
    await expect(page.locator('#new-task')).toBeInViewport();
    await page.locator('#new-task').click();
    await expect(page.locator('#task-dialog')).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(page.locator('#task-dialog')).not.toBeVisible();
    await expect(page.locator('#new-task')).toBeFocused();
    if (width !== 800) await page.screenshot({ path: `evidence/${process.env.ACCEPTANCE_SCREENSHOT_PREFIX || 'acceptance'}-dashboard-${width}.png`, fullPage: true });
  }
  await context.setOffline(true);
  await page.locator('#refresh').click();
  await expect(page.locator('#notice')).toContainText('Cannot reach the server');
  await context.setOffline(false);
  await page.locator('#refresh').click();
  await expect(updated).toBeVisible();
  await expect(page.locator('#notice')).toBeHidden();
  page.once('dialog', dialog => dialog.accept());
  await updated.getByRole('button', { name: /Delete task:/ }).click();
  await expect(page.locator('#task-list .task-item')).toHaveCount(0);
  // Exercise expiry through the actual server by changing this test user's stored expiry.
  execFileSync(process.env.ACCEPTANCE_PYTHON, ['-m', 'scripts.expire_acceptance_sessions', address], { env: process.env });
  await page.locator('#refresh').click();
  await expect(page.locator('#auth-view')).toBeVisible();
  await expect(page.locator('#notice')).toContainText('Session expired');
  await login(page, address);
  const oldCookie = (await context.cookies()).find(cookie => cookie.name === 'apexium_session');
  expect(oldCookie.httpOnly).toBe(true);
  expect(oldCookie.sameSite).toBe('Strict');
  await page.locator('#logout').click();
  await expect(page.locator('#auth-view')).toBeVisible();
  const replay = await playwright.request.newContext({
    baseURL: process.env.ACCEPTANCE_BASE_URL,
    extraHTTPHeaders: { Cookie: `${oldCookie.name}=${oldCookie.value}` },
  });
  try { expect((await replay.get('/api/auth/me')).status()).toBe(401); }
  finally { await replay.dispose(); }
  expect(errors).toEqual([]);
});

test('real browser credential failures, CSRF, owner restrictions and administrator categories', async ({ page, playwright }) => {
  const owner = email('owner');
  const other = email('other');
  const api = await playwright.request.newContext({ baseURL: process.env.ACCEPTANCE_BASE_URL,
    extraHTTPHeaders: { Origin: process.env.ACCEPTANCE_BASE_URL } });
  try {
    expect((await api.post('/api/auth/register', { data: { email: owner, password } })).status()).toBe(201);
    const session = await api.post('/api/auth/login', { data: { email: owner, password } });
    expect(session.status()).toBe(200);
    const token = (await session.json()).csrf_token;
    const created = await api.post('/api/tasks', { headers: { 'X-CSRF-Token': token }, data: { title: 'Private owner task' } });
    expect(created.status()).toBe(201);
    const task = await created.json();
    await page.goto('/');
    await page.locator('#email').fill(owner);
    await page.locator('#password').fill('intentionally-wrong-password');
    await page.locator('#auth-submit').click();
    await expect(page.locator('#notice')).toContainText('Invalid email or password');
    await register(page, other);
    await expect(page.locator('#task-list .task-item')).toHaveCount(0);
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const response = await browserRequest(page, `/api/tasks/${task.id}`, method,
        method === 'PUT' ? { title: 'Unauthorized change' } : undefined);
      expect(response.status).toBe(403);
    }
    expect((await browserRequest(page, '/api/tasks', 'POST', { title: 'No CSRF' }, false)).status).toBe(403);
    expect((await browserRequest(page, '/api/admin/users')).status).toBe(403);
    expect((await browserRequest(page, '/api/categories', 'POST', { name: 'Forbidden' })).status).toBe(403);
    execFileSync(process.env.ACCEPTANCE_PYTHON, ['-m', 'backend.manage', 'promote-admin', '--email', other], { env: process.env });
    await page.reload();
    await expect(page.locator('#role-label')).toContainText('Administrator');
    await expect(page.locator('#task-list')).toContainText('Private owner task');
    expect((await browserRequest(page, '/api/admin/users')).status).toBe(200);
    expect((await browserRequest(page, '/api/categories', 'POST', { name: 'Acceptance category' })).status).toBe(201);
    expect((await browserRequest(page, '/api/categories', 'POST', { name: 'Acceptance category' })).status).toBe(409);
    await page.reload();
    await page.locator('#new-task').click();
    await expect(page.locator('#task-category option')).toContainText(process.env.ACCEPTANCE_DEMO_FILE
      ? ['Uncategorized', 'Acceptance category', 'Design', 'Engineering', 'Learning', 'Personal', 'Quality', 'Work']
      : ['Uncategorized', 'Acceptance category', 'Learning', 'Personal', 'Work']);
    await page.keyboard.press('Escape');
  } finally { await api.dispose(); }
});
