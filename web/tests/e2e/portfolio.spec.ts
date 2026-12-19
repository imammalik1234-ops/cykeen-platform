import { test, expect } from '@playwright/test';

test('portfolio walkthrough uses real workflows and disposable synthetic studio data', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const password = 'Isolated-browser-password-123';
  await page.goto('/register');
  await page.getByLabel('Email address').fill('jordan@northstar.example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Account created');
  await page.goto('/login');
  await page.getByLabel('Email address').fill('jordan@northstar.example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Workspace name').fill('Northstar Studio');
  await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Workspace overview' })).toBeVisible();

  for (const name of ['maya', 'alex', 'sam']) {
    const email = `${name}@northstar.example.test`;
    const token = await page.evaluate(async (email) => {
      const auth = await (await fetch('/api/auth/me')).json();
      const [workspace] = await (await fetch('/api/workspaces')).json();
      const response = await fetch(`/api/workspaces/${workspace.id}/invitations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrf_token },
        body: JSON.stringify({ email, role: 'member' }),
      });
      if (response.status !== 201) throw new Error('Studio invitation setup failed');
      return (await response.json()).invitation_token as string;
    }, email);
    const member = await browser.newContext({ baseURL: 'http://127.0.0.1:5174' });
    try {
      const headers = { Origin: 'http://127.0.0.1:5174' };
      const registration = await member.request.post('/api/auth/register', {
        headers,
        data: { email, password },
      });
      expect(registration.status()).toBe(201);
      const login = await member.request.post('/api/auth/login', {
        headers,
        data: { email, password },
      });
      expect(login.status()).toBe(200);
      const auth = await login.json();
      const accepted = await member.request.post('/api/invitations/accept', {
        headers: { ...headers, 'X-CSRF-Token': auth.csrf_token },
        data: { token },
      });
      expect(accepted.status()).toBe(200);
    } finally {
      await member.close();
    }
  }
  const projectId = await page.evaluate(async () => {
    const auth = await (await fetch('/api/auth/me')).json();
    const [workspace] = await (await fetch('/api/workspaces')).json();
    const headers = {
      'Content-Type': 'application/json',
      'X-CSRF-Token': auth.csrf_token,
      'X-Workspace-ID': String(workspace.id),
    };
    const post = async (path: string, body: unknown) => {
      const response = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body) });
      if (response.status !== 201) throw new Error(`Studio setup failed: ${path}`);
      return response.json();
    };
    const projects = [];
    for (const [name, description] of [
      ['Website launch', 'Deliver a clear, accessible website for the January launch.'],
      ['Customer onboarding', 'Make the first week simpler for new customers.'],
      ['Studio operations', 'Keep internal reviews and delivery standards current.'],
    ])
      projects.push(await post('/api/projects', { name, description, access_mode: 'workspace' }));
    const team = await (await fetch('/api/team', { headers })).json();
    const titles = [
      'Finalize navigation content',
      'Review launch checklist',
      'Test mobile signup flow',
      'Prepare release notes',
      'Approve homepage copy',
      'Review keyboard navigation',
      'Map customer welcome journey',
      'Draft onboarding checklist',
      'Review support handoff',
      'Update delivery playbook',
      'Confirm review schedule',
      'Publish team working agreement',
    ];
    for (const [index, title] of titles.entries()) {
      await post('/api/tasks', {
        title,
        description: [
          'Document decisions and confirm the next delivery step.',
          'Review with the team before the next release.',
        ][index % 2],
        project_id: projects[Math.floor(index / 4)].id,
        assignee_id: team[index % team.length].id,
        status: ['todo', 'in_progress', 'review', 'done'][index % 4],
        priority: ['high', 'critical', 'medium', 'low'][index % 4],
        due_date: index === 10 ? null : `2026-12-${17 + index}`,
      });
    }
    return projects[0].id as number;
  });

  // Record only the signed-in tour, excluding setup and invitation tokens.
  const tour = await browser.newContext({
    storageState: await page.context().storageState(),
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
    recordVideo: { dir: info.outputPath('tour'), size: { width: 1440, height: 1000 } },
  });
  const demo = await tour.newPage();
  try {
    for (const [name, route, ready] of [
      ['dashboard', '/', '.deadline-list'],
      ['projects', '/projects', '.project-card'],
      ['project-detail', `/projects/${projectId}`, '.project-stats'],
      ['task-board', '/board', '.board-card'],
      ['calendar', '/calendar?date=2026-12-21', '.calendar-card'],
      ['team-administration', '/settings/workspace', '.workspace-settings strong'],
      ['intelligence', '/ai', '.ai-heading'],
    ]) {
      await demo.goto(`http://127.0.0.1:5174${route}`);
      await expect(demo.locator(ready).first()).toBeVisible();
      await expect(demo.locator('.skeleton')).toHaveCount(0);
      await expect(demo.getByText('Loading members…', { exact: true })).toHaveCount(0);
      if (name === 'intelligence') {
        await demo.getByRole('button', { name: 'New conversation' }).click();
        await demo
          .getByLabel('Ask CYKEEN AI')
          .fill('What should we review before the website launch?');
        await demo.getByRole('button', { name: 'Send question' }).click();
        await expect(
          demo.getByText(
            'Review the measured outstanding work and confirm the next delivery priority.',
            { exact: true },
          ),
        ).toBeVisible();
      }
      await demo.screenshot({
        path: info.outputPath(`${name}.png`),
        fullPage: true,
        animations: 'disabled',
      });
      expect(await demo.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      // Intentional scene duration for the demonstration recording, not test recovery.
      await demo.waitForTimeout(2500);
    }
    await demo.setViewportSize({ width: 375, height: 844 });
    await demo.goto('http://127.0.0.1:5174/calendar?date=2026-12-21');
    await expect(demo.locator('.calendar-card').first()).toBeVisible();
    await demo.screenshot({
      path: info.outputPath('calendar-mobile.png'),
      fullPage: true,
      animations: 'disabled',
    });
  } finally {
    await tour.close();
  }
});
