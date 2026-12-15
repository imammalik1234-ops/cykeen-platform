import { test, expect } from '@playwright/test';

test.setTimeout(90_000);

test('revoked restricted-project tasks leave an active workspace list without losing workspace access', async ({
  page,
  browser,
}) => {
  const password = 'Isolated-browser-password-123';
  await page.goto('/login');
  await page.getByLabel('Email address').fill('admin@cykeen.example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
  const setup = await page.evaluate(async () => {
    const auth = await (await fetch('/api/auth/me')).json();
    const workspaces = await (await fetch('/api/workspaces')).json();
    const workspace = workspaces.find((w: { slug: string }) => w.slug === 'cykeen-project-qa');
    const headers = {
      'Content-Type': 'application/json',
      'X-CSRF-Token': auth.csrf_token,
      'X-Workspace-ID': String(workspace.id),
    };
    const team = await (await fetch('/api/team', { headers })).json();
    const member = team.find((u: { email: string }) => u.email === 'member@cykeen.example.test');
    const project = await (
      await fetch('/api/projects', {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'Revocation browser project', access_mode: 'restricted' }),
      })
    ).json();
    const membership = await fetch(`/api/projects/${project.id}/members`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ user_id: member.id, role: 'member' }),
    });
    const task = await fetch('/api/tasks', {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Revoked browser task', project_id: project.id }),
    });
    return {
      workspaceId: workspace.id,
      memberId: member.id,
      projectId: project.id,
      status: [membership.status, task.status],
      csrf: auth.csrf_token,
    };
  });
  expect(setup.status).toEqual([201, 201]);
  const context = await browser.newContext();
  try {
    const member = await context.newPage();
    await member.goto('/login');
    await member.getByLabel('Email address').fill('member@cykeen.example.test');
    await member.getByLabel('Password', { exact: true }).fill(password);
    await member.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(member.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
    await member
      .getByRole('combobox', { name: 'Workspace' })
      .selectOption(String(setup.workspaceId));
    await member.goto('/tasks?q=Revoked%20browser%20task');
    await expect(
      member.getByRole('button', { name: 'Open task: Revoked browser task' }),
    ).toBeVisible();
    const status = await page.evaluate(
      async (setup) =>
        (
          await fetch(`/api/projects/${setup.projectId}/members/${setup.memberId}`, {
            method: 'DELETE',
            headers: { 'X-CSRF-Token': setup.csrf, 'X-Workspace-ID': String(setup.workspaceId) },
          })
        ).status,
      setup,
    );
    expect(status).toBe(204);
    // Mounted project authorization refreshes every 30s. It must reset/refetch
    // the active task observer rather than leave its old rows in the DOM.
    await expect(
      member.getByRole('button', { name: 'Open task: Revoked browser task' }),
    ).toHaveCount(0, { timeout: 40_000 });
    await expect(member.getByRole('combobox', { name: 'Workspace' })).toHaveValue(
      String(setup.workspaceId),
    );
    await member.goto(`/projects/${setup.projectId}`);
    await expect(member.getByRole('alert')).toContainText('Project not found');
    await expect(member.getByRole('combobox', { name: 'Workspace' })).toHaveValue(
      String(setup.workspaceId),
    );
  } finally {
    await context.close();
  }
});

test('project creation, scoped tasks, movement, members, history and archive on real API', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/login');
  await page.getByLabel('Email address').fill('admin@cykeen.example.test');
  await page.getByLabel('Password', { exact: true }).fill('Isolated-browser-password-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
  await page.getByLabel('Workspace', { exact: true }).selectOption({ label: 'CYKEEN Project QA' });
  await page.getByRole('link', { name: 'Projects', exact: true }).first().click();

  async function createProject(name: string) {
    await page.getByRole('button', { name: 'New project', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Project name').fill(name);
    await dialog.getByLabel('Description').fill('Browser-tested shared work.');
    await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    return page.url().match(/\/projects\/(\d+)/)![1];
  }
  const destination = await createProject('Browser destination');
  await page.getByRole('link', { name: 'All projects' }).click();
  const source = await createProject('Browser source');
  await page
    .getByRole('navigation', { name: 'Project sections' })
    .getByRole('link', { name: 'Members', exact: true })
    .click();
  await page
    .getByLabel('Workspace member', { exact: true })
    .selectOption({ label: 'member@cykeen.example.test' });
  await page.getByRole('button', { name: 'Add member', exact: true }).click();
  await expect(page.locator('.project-members')).toContainText('member@cykeen.example.test');

  await page
    .getByRole('navigation', { name: 'Project sections' })
    .getByRole('link', { name: 'Tasks', exact: true })
    .click();
  await page.getByRole('button', { name: 'New task', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Task title').fill('Browser project task');
  await dialog.getByLabel('Assign to').selectOption({ label: 'member@cykeen.example.test' });
  await dialog.getByRole('button', { name: 'Save task', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Open task: Browser project task' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Delete task', exact: true })).toHaveCount(0);
  await dialog.getByLabel('Add a comment').fill('History follows this task.');
  await dialog.getByRole('button', { name: 'Post comment', exact: true }).click();
  await expect(dialog.locator('.comment-list')).toContainText('History follows this task.');
  await dialog.getByLabel('Destination').selectOption(destination);
  await dialog.getByRole('button', { name: 'Move task', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Browser project task', { exact: true })).toHaveCount(0);

  await page.goto(`/projects/${destination}?tab=tasks`);
  await page.getByRole('button', { name: 'Open task: Browser project task' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.locator('.comment-list')).toContainText('History follows this task.');
  await dialog.getByLabel('Destination').selectOption('workspace');
  await dialog.getByRole('button', { name: 'Detach task', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.goto('/tasks?q=Browser%20project%20task');
  await page.getByRole('button', { name: 'Open task: Browser project task' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/permanently retained/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Delete task', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Close dialog', exact: true }).click();

  await page.goto(`/projects/${source}?tab=settings`);
  await page.getByLabel('Project name').fill('Browser source renamed');
  await page.getByRole('button', { name: 'Save project', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Browser source renamed' })).toBeVisible();
  await page.getByRole('button', { name: 'Change to restricted', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByText('Project visibility changed.')).toBeVisible();
  await page.getByRole('button', { name: 'Archive project', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Restore project', exact: true })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Project sections' })
    .getByRole('link', { name: 'Tasks', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'New task', exact: true })).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Project sections' })
    .getByRole('link', { name: 'Activity', exact: true })
    .click();
  await expect(page.locator('.activity-timeline')).toContainText('Browser source renamed');
  await page.screenshot({ path: '../evidence/phase4e-project-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({ path: '../evidence/phase4e-project-mobile.png', fullPage: true });
});
