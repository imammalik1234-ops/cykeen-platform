import { test, expect } from '@playwright/test';

test('real registration, login, workspace provisioning state, CSRF and logout', async ({
  page,
  request,
}, testInfo) => {
  const browserErrors: string[] = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  const email = `cykeen-${Date.now()}@example.test`;
  const password = 'Browser-test-password-123';
  await page.goto('/');
  await expect(page).toHaveTitle(/CYKEEN/);
  await expect(page.locator('.auth-header img')).toHaveAttribute('alt', 'CYKEEN');
  await expect(page).toHaveURL(/\/login$/);
  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 950 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: testInfo.outputPath(`login-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  }
  await page.getByRole('link', { name: 'Create an account' }).click();
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: testInfo.outputPath(`registration-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  }
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Account created');
  await page.getByRole('link', { name: /Continue to sign in/ }).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('wrong-password-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid email or password');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Create your workspace' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Create your workspace' })).toBeVisible();
  const cookies = await page.context().cookies();
  const sessionCookie = cookies.find((cookie) => cookie.name === 'apexium_session');
  expect(sessionCookie?.httpOnly).toBe(true);
  expect(sessionCookie?.sameSite).toBe('Strict');

  // Missing CSRF must fail even when the development Origin is valid.
  const noCsrf = await page.evaluate(
    async () => (await fetch('/api/auth/logout', { method: 'POST' })).status,
  );
  expect(noCsrf).toBe(403);
  const evil = await request.post('/api/auth/login', {
    headers: { Origin: 'https://untrusted.example' },
    data: { email, password },
  });
  expect(evil.status()).toBe(403);
  const missingOrigin = await request.post('/api/auth/login', { data: { email, password } });
  expect(missingOrigin.status()).toBe(403);

  for (const width of [1440, 768, 375]) {
    await page.setViewportSize({ width, height: 950 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  // A replay of the invalidated cookie must be rejected by the actual backend.
  const replay = await request.get('/api/auth/me', {
    headers: { Cookie: `apexium_session=${sessionCookie?.value}` },
  });
  expect(replay.status()).toBe(401);
  expect(browserErrors).toEqual([]);
});
