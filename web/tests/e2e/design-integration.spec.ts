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
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('.skeleton')).toHaveCount(0);
      await expect(page.getByText('Loading members…', { exact: true })).toHaveCount(0);
      await expect(page.locator('.calendar-loading')).toHaveCount(0);
      await expect(page.locator('.error-state')).toHaveCount(0);
      await page.screenshot({
        path: info.outputPath(`${name}-${width}.png`),
        fullPage: true,
        animations: 'disabled',
      });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name,
      ).toBe(true);
      const typography = await page
        .locator(
          '.scope-note, .field-hint, .calendar-card small, .ai-note, .auth-intro, .notification-actions > span',
        )
        .evaluateAll((elements) => {
          const rgb = (value: string) => value.match(/[\d.]+/g)!.map(Number);
          const luminance = (value: number[]) => {
            const channels = value.slice(0, 3).map((channel) => {
              const v = channel / 255;
              return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            });
            return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
          };
          return elements
            .filter((element) => element.getClientRects().length > 0)
            .map((element) => {
              const style = getComputedStyle(element);
              let ancestor: Element | null = element;
              let background = 'rgb(245, 247, 250)';
              while (ancestor) {
                const color = getComputedStyle(ancestor).backgroundColor;
                const channels = rgb(color);
                if (channels.length === 3 || channels[3] === 1) {
                  background = color;
                  break;
                }
                ancestor = ancestor.parentElement;
              }
              const values = [luminance(rgb(style.color)), luminance(rgb(background))].sort(
                (a, b) => b - a,
              );
              return {
                text: element.textContent?.slice(0, 70),
                fontSize: parseFloat(style.fontSize),
                foreground: style.color,
                background,
                ratio: (values[0] + 0.05) / (values[1] + 0.05),
              };
            });
        });
      for (const sample of typography) {
        expect(sample.fontSize, sample.text).toBeGreaterThanOrEqual(12);
        expect(sample.ratio, JSON.stringify(sample)).toBeGreaterThanOrEqual(4.5);
      }
      await info.attach(`${name}-typography`, {
        body: JSON.stringify(typography, null, 2),
        contentType: 'application/json',
      });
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
    // The bounded agenda retains all dates and keyboard access to tasks beyond its edges.
    await page.goto('/calendar?date=2028-02-22');
    const scheduled = page.getByRole('region', { name: 'Scheduled tasks', exact: true });
    await expect(page.getByRole('gridcell')).toHaveCount(42);
    const anchor = page.getByRole('button', { name: 'Tuesday, February 22, 2028', exact: true });
    await anchor.focus();
    await page.keyboard.press('ArrowDown');
    await expect(
      page.getByRole('button', { name: 'Tuesday, February 29, 2028', exact: true }),
    ).toBeFocused();
    if (width <= 1024) {
      const dimensions = await scheduled.evaluate((element) => ({
        height: element.clientHeight,
        content: element.scrollHeight,
      }));
      expect(dimensions.height).toBeLessThanOrEqual(576);
      expect(dimensions.content).toBeGreaterThan(dimensions.height);
      await scheduled.focus();
      const before = await scheduled.evaluate((element) => element.scrollTop);
      await page.keyboard.press('ArrowDown');
      await expect
        .poll(() => scheduled.evaluate((element) => element.scrollTop))
        .toBeGreaterThan(before);
    }
    const date = page.getByRole('button', { name: 'Tuesday, February 22, 2028', exact: true });
    await date.focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'New task on 2028-02-22' })).toBeFocused();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Due date')).toHaveValue('2028-02-22');
    await page.screenshot({ path: info.outputPath(`task-dialog-${width}.png`), fullPage: true });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'New task on 2028-02-22' })).toBeFocused();
    const motion = await page
      .locator('.page-enter')
      .first()
      .evaluate((element) => ({
        animation: getComputedStyle(element).animationName,
        transition: getComputedStyle(element).transitionDuration,
      }));
    expect(motion.animation).toBe('none');
    expect(motion.transition).toBe('0s');
    await info.attach('reduced-motion', {
      body: JSON.stringify(motion),
      contentType: 'application/json',
    });

    // Exercise the actual retry UI without touching production contracts or the backend.
    await page.route('**/api/tasks?*', (route) =>
      route.fulfill({ status: 503, json: { detail: 'Synthetic service unavailable' } }),
    );
    await page.goto('/tasks');
    await expect(
      page.getByRole('alert').filter({ hasText: 'Synthetic service unavailable' }),
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath(`tasks-error-${width}.png`), fullPage: true });
    await page.unroute('**/api/tasks?*');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(
      page.getByRole('button', { name: 'Open task: Review launch checklist' }),
    ).toBeVisible();
    let release!: () => void;
    const loading = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/tasks?*', async (route) => {
      await loading;
      await route.continue();
    });
    try {
      await page.reload();
      await expect(page.getByRole('status', { name: 'Loading your work' })).toBeVisible();
      await page.screenshot({
        path: info.outputPath(`tasks-loading-${width}.png`),
        fullPage: true,
      });
    } finally {
      release();
    }
    await expect(
      page.getByRole('button', { name: 'Open task: Review launch checklist' }),
    ).toBeVisible();
    await page.unroute('**/api/tasks?*');
    expect(errors).toEqual([]);
  });
}
