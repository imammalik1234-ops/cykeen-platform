import { test, expect } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });

// Each viewport owns its account/workspace and real API budget. All data is synthetic.
for (const width of [375, 768, 1440]) {
  test(`application design review at ${width}px`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 1000 });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const capture = async (name: string) => {
      await expect(page.locator('h1').first()).toBeVisible();
      await expect(page.locator('.skeleton')).toHaveCount(0);
      await page.screenshot({
        path: info.outputPath(`${name}-${width}.png`),
        fullPage: true,
        animations: 'disabled',
      });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name,
      ).toBe(true);
    };
    await page.goto('/login');
    await capture('login');
    await page.goto('/register');
    await capture('register');
    const email = `design-${width}@cykeen.example.test`;
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('Isolated-browser-password-123');
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Account created');
    await page.goto('/login');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('Isolated-browser-password-123');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Create your workspace' })).toBeVisible();
    await capture('onboarding');
    await page.getByLabel('Workspace name').fill('Northstar Studio');
    await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
    await expect(page.locator('.dashboard')).toBeVisible();
    await capture('overview-empty');
    const projectId = await page.evaluate(async () => {
      const auth = await (await fetch('/api/auth/me')).json();
      const [workspace] = await (await fetch('/api/workspaces')).json();
      const headers = {
        'Content-Type': 'application/json',
        'X-CSRF-Token': auth.csrf_token,
        'X-Workspace-ID': String(workspace.id),
      };
      const projectResponse = await fetch('/api/projects', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: 'Website launch',
          description: 'Prepare the next release with a clear review and delivery plan.',
          access_mode: 'workspace',
        }),
      });
      if (projectResponse.status !== 201) throw new Error('Synthetic project setup failed');
      const project = await projectResponse.json();
      for (const [index, status] of ['todo', 'in_progress', 'review', 'done'].entries()) {
        const response = await fetch('/api/tasks', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            title: [
              'Review launch checklist',
              'Prepare release notes',
              'Approve homepage content',
              'Confirm delivery plan',
            ][index],
            description: 'Synthetic design review task.',
            status,
            priority: index === 0 ? 'critical' : 'medium',
            due_date: `2028-02-${21 + index}`,
            project_id: project.id,
          }),
        });
        if (response.status !== 201) throw new Error('Synthetic task setup failed');
      }
      return project.id as number;
    });
    for (const [name, route] of [
      ['overview', '/'],
      ['tasks', '/tasks'],
      ['board', '/board'],
      ['calendar', '/calendar?date=2028-02-22'],
      ['inbox', '/notifications'],
      ['intelligence', '/ai'],
      ['projects', '/projects'],
      ...['overview', 'tasks', 'members', 'activity', 'ai', 'settings'].map((tab) => [
        `project-${tab}`,
        `/projects/${projectId}?tab=${tab}`,
      ]),
      ['workspace-settings', '/settings/workspace'],
      ['invitation', '/invitations/accept'],
      ['not-found', '/missing-design-review'],
    ]) {
      await page.goto(route);
      await capture(name);
    }
    expect(errors).toEqual([]);
  });
}
