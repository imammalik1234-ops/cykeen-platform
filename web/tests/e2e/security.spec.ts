import { test, expect } from '@playwright/test';

test('stored markup and template syntax remain inert across projects, comments and AI drafts', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const payload = '<img src=x onerror="window.phase8aExecuted=true">{{7*7}}';
  const email = `security-${Date.now()}@example.test`;
  await page.goto('/register');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('Isolated-browser-password-123');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Account created');
  await page.getByRole('link', { name: /Continue to sign in/ }).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('Isolated-browser-password-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Create your workspace' })).toBeVisible();
  await page.getByLabel('Workspace name').fill('Security assessment workspace');
  await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
  const setup = await page.evaluate(async (content) => {
    const me = await (await fetch('/api/auth/me')).json();
    const workspaces = await (await fetch('/api/workspaces')).json();
    const workspace = workspaces[0];
    async function post(path: string, body: object) {
      const response = await fetch(`/api/${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': me.csrf_token,
          'X-Workspace-ID': String(workspace.id),
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`Fixture failed: ${response.status}`);
      return response.json();
    }
    const project = await post('projects', {
      name: 'Security rendering fixture',
      description: content,
    });
    const task = await post('tasks', {
      title: content,
      description: content,
      project_id: project.id,
    });
    const comment = await post(`tasks/${task.id}/comments`, { body: content });
    return {
      workspaceId: workspace.id,
      projectId: project.id,
      taskId: task.id,
      commentId: comment.id,
    };
  }, payload);
  await page.goto(`/projects/${setup.projectId}`);
  await expect(page.getByText(payload, { exact: true })).toBeVisible();
  await page.goto(
    `/projects/${setup.projectId}?tab=tasks&task=${setup.taskId}&comment=${setup.commentId}`,
  );
  await expect(page.locator(`#comment-${setup.commentId}`)).toContainText(payload);
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await page.goto(`/projects/${setup.projectId}?tab=ai`);
  await page.getByRole('button', { name: 'planning', exact: true }).click();
  await page.getByLabel('Project objectives').fill(payload);
  await page.getByRole('button', { name: 'Generate draft plan' }).click();
  await expect(page.locator('.ai-plan-review > .ai-prose')).toContainText(payload);
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  expect(await page.evaluate(() => 'phase8aExecuted' in window)).toBe(false);
});
