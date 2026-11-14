import { test, expect } from '@playwright/test';

test('AI drafts need human approval, metrics use created tasks and private history persists', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/login');
  await page.getByLabel('Email address').fill('admin@cykeen.example.test');
  await page.getByLabel('Password', { exact: true }).fill('Isolated-browser-password-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
  const setup = await page.evaluate(async () => {
    const me = await (await fetch('/api/auth/me')).json();
    const workspaces = await (await fetch('/api/workspaces')).json();
    const workspace = workspaces.find((row: { slug: string }) => row.slug === 'cykeen-project-qa');
    const response = await fetch('/api/projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': me.csrf_token,
        'X-Workspace-ID': String(workspace.id),
      },
      body: JSON.stringify({
        name: 'AI acceptance project',
        description: 'Deliver a reviewed project plan',
        access_mode: 'restricted',
      }),
    });
    if (!response.ok) throw new Error(`Project fixture failed: ${response.status}`);
    const project = await response.json();
    return { projectId: project.id, workspaceId: workspace.id };
  });
  await page.getByRole('combobox', { name: 'Workspace' }).selectOption(String(setup.workspaceId));
  await page.goto(`/projects/${setup.projectId}?tab=ai`);
  await expect(page.getByRole('heading', { name: 'Project intelligence' })).toBeVisible();
  await expect(page.getByRole('note')).toContainText('external AI provider');
  await expect(page.getByRole('note')).toContainText('zero retention is not guaranteed');
  await page.getByRole('button', { name: 'planning', exact: true }).click();
  await page.getByLabel('Project objectives').fill('Plan a small, reviewable delivery');
  await page.getByRole('button', { name: 'Generate draft plan' }).click();
  await expect(
    page.getByRole('heading', { name: 'Draft proposal — review before creating tasks' }),
  ).toBeVisible();
  const taskCount = await page.evaluate(async ({ projectId, workspaceId }) => {
    const response = await fetch(`/api/tasks?project_id=${projectId}`, {
      headers: { 'X-Workspace-ID': String(workspaceId) },
    });
    return (await response.json()).length;
  }, setup);
  expect(taskCount).toBe(0);
  await page
    .getByLabel('Task title', { exact: true })
    .first()
    .fill('Human-approved delivery review');
  await page.getByLabel('Create task 2', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Approve selected tasks' }).click();
  await expect(page.getByRole('heading', { name: 'Approved tasks created' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open task #/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'intelligence', exact: true }).click();
  await page.getByRole('button', { name: 'Generate progress summary' }).click();
  await expect(page.getByRole('heading', { name: 'Measured facts' })).toBeVisible();
  await expect(
    page
      .locator('.ai-metrics > div')
      .filter({ has: page.locator('dt', { hasText: /^Total$/ }) })
      .locator('dd'),
  ).toHaveText('1');
  await expect(page.getByRole('heading', { name: 'AI interpretation' })).toBeVisible();
  await page.getByText('Your AI usage and limits').click();
  await expect(
    page.getByText(/Last 30 days in this workspace: 2 requests; 2 succeeded/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'conversation', exact: true }).click();
  await page.getByRole('button', { name: 'New conversation' }).click();
  await page.getByLabel('Ask CYKEEN AI').fill('What work remains in this project?');
  await page.getByRole('button', { name: 'Send question' }).click();
  await expect(
    page.getByRole('heading', { name: 'You: What work remains in this project?' }),
  ).toBeVisible();
  await expect(
    page.getByText(/Last 30 days in this workspace: 3 requests; 3 succeeded/),
  ).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'conversation', exact: true }).click();
  await page.getByRole('button', { name: /Conversation #/ }).click();
  await expect(
    page.getByRole('heading', { name: 'You: What work remains in this project?' }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: '../evidence/phase7-ai-mobile.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: /Delete conversation/ }).click();
  await expect(page.getByText(/No conversations yet/)).toBeVisible();
});
