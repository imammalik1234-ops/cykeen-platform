import { test, expect } from '@playwright/test';

test('assignment, project membership, mentions and notification consumption use the real API', async ({
  page,
}) => {
  test.setTimeout(90_000);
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
    async function post(path: string, body: object, method = 'POST') {
      const response = await fetch(`/api/${path}`, {
        method,
        headers,
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`${path}: ${response.status}`);
      return response.json();
    }
    const project = await post('projects', {
      name: 'Notification acceptance project',
      access_mode: 'restricted',
    });
    await post(`projects/${project.id}/members`, { user_id: member.id, role: 'member' });
    await post(`projects/${project.id}/members/${member.id}`, { role: 'manager' }, 'PATCH');
    const task = await post('tasks', {
      title: 'Notification acceptance task',
      project_id: project.id,
      assignee_id: member.id,
    });
    const comment = await post(`tasks/${task.id}/comments`, {
      body: 'Please review @member@cykeen.example.test',
      mentioned_user_ids: [member.id],
    });
    await post(`tasks/${task.id}/comments`, { body: 'Another conversation update' });
    return {
      workspaceId: workspace.id,
      projectId: project.id,
      taskId: task.id,
      commentId: comment.id,
    };
  });

  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('menuitem', { name: /Sign out/ }).click();
  await page.getByLabel('Email address').fill('member@cykeen.example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
  await page.getByRole('combobox', { name: 'Workspace' }).selectOption(String(setup.workspaceId));
  await page.goto('/notifications');
  await expect(page.getByRole('button', { name: 'Unread (5)' })).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: 'Task assigned to you: Notification acceptance task',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: 'Added to project: Notification acceptance project',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: 'Your project role is now manager: Notification acceptance project',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'New comment: Notification acceptance task', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Mentioned you: Notification acceptance task', exact: true })
    .click();
  await expect(page).toHaveURL(
    new RegExp(
      `/projects/${setup.projectId}\\?task=${setup.taskId}&comment=${setup.commentId}&tab=tasks`,
    ),
  );
  await expect(page.locator(`#comment-${setup.commentId}`)).toContainText('Please review');
  await expect(page.locator(`#comment-${setup.commentId} mark`)).toHaveText(
    '@member@cykeen.example.test',
  );
  await page.getByLabel('Add a comment').fill('Reply @');
  await page
    .getByRole('listbox', { name: 'Eligible task participants' })
    .getByRole('option', { name: 'admin@cykeen.example.test', exact: true })
    .click();
  await page.getByRole('button', { name: 'Post comment', exact: true }).click();
  await expect(page.locator('.comment-list')).toContainText('Reply @admin@cykeen.example.test');
  await page.goto('/notifications');
  await page.getByRole('button', { name: 'Unread (4)' }).click();
  await expect(
    page.getByRole('button', { name: 'Mentioned you: Notification acceptance task', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Mark all as read', exact: true }).click();
  await expect(page.getByText('All caught up.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Notifications, 0 unread' })).toBeVisible();
});
