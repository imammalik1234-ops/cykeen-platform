import { test, expect, type Page } from '@playwright/test';

test.setTimeout(90_000);

async function login(page: Page, email = 'admin@cykeen.example.test') {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('Isolated-browser-password-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
}

test('calendar schedules real tasks, preserves filters across views and works on mobile', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page);
  const setup = await page.evaluate(async () => {
    const auth = await (await fetch('/api/auth/me')).json();
    const workspaces = await (await fetch('/api/workspaces')).json();
    const workspace = workspaces.find((w: { slug: string }) => w.slug === 'cykeen-project-qa');
    const headers = {
      'Content-Type': 'application/json',
      'X-CSRF-Token': auth.csrf_token,
      'X-Workspace-ID': String(workspace.id),
    };
    const task = await (
      await fetch('/api/tasks', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: 'Calendar acceptance launch',
          description: 'Keep planning context',
          status: 'in_progress',
          priority: 'high',
          due_date: '2028-02-29',
        }),
      })
    ).json();
    const undated = await fetch('/api/tasks', {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Calendar acceptance idea', priority: 'high' }),
    });
    return { workspaceId: workspace.id, taskId: task.id, undatedStatus: undated.status };
  });
  expect(setup.undatedStatus).toBe(201);
  await page.getByRole('combobox', { name: 'Workspace' }).selectOption(String(setup.workspaceId));
  await page.goto(
    '/calendar?date=2028-02-29&project=workspace&priority=high&q=Calendar%20acceptance',
  );
  const launch = page.getByRole('button', { name: 'Open task: Calendar acceptance launch' });
  await expect(launch).toBeVisible();
  await expect(launch.locator('xpath=ancestor::section[@role="gridcell"]')).toHaveAttribute(
    'aria-label',
    'February 29, 2028',
  );
  await expect(page.getByRole('region', { name: 'Tasks without due dates' })).toContainText(
    'Calendar acceptance idea',
  );
  await launch.click();
  await page.getByRole('dialog').getByLabel('Due date').fill('2028-03-01');
  await page.getByRole('button', { name: 'Save task', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(launch.locator('xpath=ancestor::section[@role="gridcell"]')).toHaveAttribute(
    'aria-label',
    'March 1, 2028',
  );
  const saved = await page.evaluate(
    async ({ taskId, workspaceId }) =>
      (
        await fetch(`/api/tasks/${taskId}`, { headers: { 'X-Workspace-ID': String(workspaceId) } })
      ).json(),
    setup,
  );
  expect(saved).toMatchObject({
    title: 'Calendar acceptance launch',
    description: 'Keep planning context',
    status: 'in_progress',
    priority: 'high',
    due_date: '2028-03-01',
    project_id: null,
  });
  await page.locator('.view-tabs').getByRole('link', { name: 'Board' }).click();
  await expect(page.getByLabel('Filter priority')).toHaveValue('high');
  await expect(page.getByLabel('Filter project')).toHaveValue('workspace');
  await expect(
    page.getByRole('button').filter({
      has: page.getByRole('heading', { name: 'Calendar acceptance launch', exact: true }),
    }),
  ).toBeVisible();
  await page.locator('.view-tabs').getByRole('link', { name: 'List', exact: true }).click();
  await expect(launch).toBeVisible();
  await page.getByLabel('Due from').fill('2028-03-01');
  await page.getByLabel('Due to').fill('2028-03-01');
  await expect(
    page.getByRole('button', { name: 'Open task: Calendar acceptance idea' }),
  ).toHaveCount(0);
  await page.locator('.view-tabs').getByRole('link', { name: 'Calendar', exact: true }).click();
  await expect(launch).toBeVisible();
  await expect(page.getByRole('grid', { name: 'Monthly task calendar' })).toBeVisible();
  await expect(launch.locator('xpath=ancestor::section[@role="gridcell"]')).toHaveAttribute(
    'aria-label',
    'March 1, 2028',
  );
  await page.locator('h1').click();
  await page.screenshot({
    path: '../evidence/phase5a-calendar-desktop.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByRole('gridcell')).toHaveCount(7);
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(launch).toHaveCount(0);
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(launch).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(launch).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.locator('h1').click();
  await page.screenshot({
    path: '../evidence/phase5a-calendar-mobile.png',
    animations: 'disabled',
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByLabel('Go to date')).toHaveValue(new Date().toISOString().slice(0, 10));
  expect(errors).toEqual([]);
});

test('restricted calendar revokes stale access and archived project dates remain read only', async ({
  page,
  browser,
}) => {
  await login(page);
  const setup = await page.evaluate(async () => {
    const auth = await (await fetch('/api/auth/me')).json();
    const workspace = (await (await fetch('/api/workspaces')).json()).find(
      (w: { slug: string }) => w.slug === 'cykeen-project-qa',
    );
    const headers = {
      'Content-Type': 'application/json',
      'X-CSRF-Token': auth.csrf_token,
      'X-Workspace-ID': String(workspace.id),
    };
    const member = (await (await fetch('/api/team', { headers })).json()).find(
      (u: { email: string }) => u.email === 'member@cykeen.example.test',
    );
    const project = await (
      await fetch('/api/projects', {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'Calendar restricted delivery', access_mode: 'restricted' }),
      })
    ).json();
    const membership = await fetch(`/api/projects/${project.id}/members`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ user_id: member.id }),
    });
    const task = await fetch('/api/tasks', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: 'Calendar protected task',
        project_id: project.id,
        due_date: '2028-02-29',
      }),
    });
    return {
      workspaceId: workspace.id,
      projectId: project.id,
      memberId: member.id,
      headers,
      statuses: [membership.status, task.status],
    };
  });
  expect(setup.statuses).toEqual([201, 201]);
  await page.getByRole('combobox', { name: 'Workspace' }).selectOption(String(setup.workspaceId));
  await page.goto(`/projects/${setup.projectId}?tab=tasks&view=calendar&date=2028-02-29`);
  await expect(
    page.getByRole('button', { name: 'Open task: Calendar protected task' }),
  ).toBeVisible();
  const archive = await page.evaluate(
    async (s) =>
      (
        await fetch(`/api/projects/${s.projectId}/archive`, {
          method: 'POST',
          headers: s.headers,
          body: '{}',
        })
      ).status,
    setup,
  );
  expect(archive).toBe(200);
  await page.reload();
  await page.getByRole('button', { name: 'Open task: Calendar protected task' }).click();
  await expect(page.getByRole('dialog').getByLabel('Due date')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save task', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByRole('button', { name: 'New task', exact: true })).toHaveCount(0);
  const context = await browser.newContext();
  try {
    const member = await context.newPage();
    await login(member, 'member@cykeen.example.test');
    await member
      .getByRole('combobox', { name: 'Workspace' })
      .selectOption(String(setup.workspaceId));
    await member.goto('/calendar?date=2028-02-29&q=Calendar%20protected');
    await expect(
      member.getByRole('button', { name: 'Open task: Calendar protected task' }),
    ).toBeVisible();
    const revoke = await page.evaluate(
      async (s) =>
        (
          await fetch(`/api/projects/${s.projectId}/members/${s.memberId}`, {
            method: 'DELETE',
            headers: s.headers,
          })
        ).status,
      setup,
    );
    // Membership changes remain available for archived projects.
    expect(revoke).toBe(204);
    await expect(
      member.getByRole('button', { name: 'Open task: Calendar protected task' }),
    ).toHaveCount(0, { timeout: 40_000 });
    await expect(member.getByRole('combobox', { name: 'Workspace' })).toHaveValue(
      String(setup.workspaceId),
    );
  } finally {
    await context.close();
  }
});
