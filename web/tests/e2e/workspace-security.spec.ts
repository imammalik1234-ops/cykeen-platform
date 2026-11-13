import { test, expect, type Page } from '@playwright/test';

const password = 'Isolated-browser-password-123';
test.setTimeout(90_000);

async function registerAndLogin(page: Page, email: string) {
  await page.goto('/register');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByRole('link', { name: /Continue to sign in/ }).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Create your workspace' })).toBeVisible();
}

async function apiCall<T>(
  page: Page,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  workspaceId?: number,
  body?: unknown,
): Promise<{ status: number; data: T }> {
  return page.evaluate(
    async ({ method, path, workspaceId, body }) => {
      const session = await fetch('/api/auth/me').then((response) => response.json());
      const response = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers: {
          'X-CSRF-Token': session.csrf_token,
          ...(workspaceId ? { 'X-Workspace-ID': String(workspaceId) } : {}),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return {
        status: response.status,
        data: response.status === 204 ? null : await response.json(),
      };
    },
    { method, path, workspaceId, body },
  ) as Promise<{ status: number; data: T }>;
}

test('two workspaces isolate records, settings state and revoked member recovery', async ({
  page,
  browser,
}) => {
  const unique = Date.now();
  const ownerEmail = `scope-owner-${unique}@example.test`;
  const memberEmail = `scope-member-${unique}@example.test`;
  await registerAndLogin(page, ownerEmail);
  const owner = await apiCall<{ user: { id: number } }>(page, 'GET', '/api/auth/me');
  const ownerId = owner.data.user.id;
  const first = await apiCall<{ id: number }>(page, 'POST', '/api/workspaces', undefined, {
    name: 'Scope Alpha',
  });
  const second = await apiCall<{ id: number }>(page, 'POST', '/api/workspaces', undefined, {
    name: 'Scope Beta',
  });
  expect(first.status).toBe(201);
  expect(second.status).toBe(201);
  const alpha = first.data.id;
  const beta = second.data.id;
  expect(
    (await apiCall(page, 'POST', '/api/categories', alpha, { name: 'Alpha category' })).status,
  ).toBe(201);
  expect(
    (await apiCall(page, 'POST', '/api/categories', beta, { name: 'Beta category' })).status,
  ).toBe(201);
  const alphaTask = await apiCall<{ id: number }>(page, 'POST', '/api/tasks', alpha, {
    title: 'Alpha-only task',
  });
  const betaTask = await apiCall<{ id: number }>(page, 'POST', '/api/tasks', beta, {
    title: 'Beta-only task',
  });
  expect(alphaTask.status).toBe(201);
  expect(betaTask.status).toBe(201);
  expect((await apiCall(page, 'GET', `/api/tasks/${alphaTask.data.id}`, beta)).status).toBe(404);
  expect((await apiCall(page, 'GET', `/api/tasks/${betaTask.data.id}`, alpha)).status).toBe(404);
  const alphaCategories = await apiCall<Array<{ name: string }>>(
    page,
    'GET',
    '/api/categories',
    alpha,
  );
  const betaCategories = await apiCall<Array<{ name: string }>>(
    page,
    'GET',
    '/api/categories',
    beta,
  );
  expect(alphaCategories.data.map((item) => item.name)).toEqual(['Alpha category']);
  expect(betaCategories.data.map((item) => item.name)).toEqual(['Beta category']);

  const inviteeContext = await browser.newContext({ baseURL: 'http://127.0.0.1:5174' });
  try {
    const invitee = await inviteeContext.newPage();
    await registerAndLogin(invitee, memberEmail);
    const memberId = (await apiCall<{ user: { id: number } }>(invitee, 'GET', '/api/auth/me')).data
      .user.id;
    const invite = await apiCall<{ invitation_token: string }>(
      page,
      'POST',
      `/api/workspaces/${alpha}/invitations`,
      undefined,
      { email: memberEmail },
    );
    expect(invite.status).toBe(201);
    expect(
      (
        await apiCall(invitee, 'POST', '/api/invitations/accept', undefined, {
          token: invite.data.invitation_token,
        })
      ).status,
    ).toBe(200);
    expect((await apiCall(invitee, 'GET', '/api/tasks', beta)).status).toBe(404);
    expect((await apiCall(invitee, 'GET', `/api/workspaces/${beta}/members`)).status).toBe(404);
    const memberTask = await apiCall<{ id: number }>(invitee, 'POST', '/api/tasks', alpha, {
      title: 'Member handoff task',
    });
    expect(memberTask.status).toBe(201);
    expect(
      (
        await apiCall(invitee, 'POST', `/api/tasks/${memberTask.data.id}/comments`, alpha, {
          body: 'Preserved browser history',
        })
      ).status,
    ).toBe(201);
    await invitee.reload();
    await expect(invitee.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
    await invitee.getByRole('link', { name: 'My tasks', exact: true }).click();
    await expect(invitee.getByText('Member handoff task')).toBeVisible();

    await page.reload();
    await page.getByRole('combobox', { name: 'Workspace' }).selectOption(String(alpha));
    await page.getByRole('link', { name: 'My tasks', exact: true }).click();
    await expect(page.getByText('Alpha-only task')).toBeVisible();
    await expect(page.getByText('Beta-only task')).toHaveCount(0);
    await page.getByRole('combobox', { name: 'Workspace' }).selectOption(String(beta));
    await expect(page.getByText('Beta-only task')).toBeVisible();
    await expect(page.getByText('Alpha-only task')).toHaveCount(0);

    await page.getByRole('combobox', { name: 'Workspace' }).selectOption(String(alpha));
    await page.goto('/settings/workspace');
    await expect(page.locator('li strong').filter({ hasText: memberEmail })).toBeVisible();
    await page.getByLabel('Name', { exact: true }).fill('Unsaved Alpha');
    await page.getByLabel('Invitee email').fill(`unused-${unique}@example.test`);
    await page.getByRole('button', { name: 'Create invitation' }).click();
    await expect(page.getByLabel('Copy this link now; the token is shown only once.')).toHaveValue(
      /#token=/,
    );
    await page.getByRole('combobox', { name: 'Workspace' }).selectOption(String(beta));
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Scope Beta');
    await expect(page.getByLabel('Copy this link now; the token is shown only once.')).toHaveCount(
      0,
    );
    await expect(page.locator('li strong').filter({ hasText: memberEmail })).toHaveCount(0);
    await page.getByRole('combobox', { name: 'Workspace' }).selectOption(String(alpha));
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Scope Alpha');
    await expect(page.getByLabel('Copy this link now; the token is shown only once.')).toHaveCount(
      0,
    );

    const removal = await apiCall(
      page,
      'DELETE',
      `/api/workspaces/${alpha}/members/${memberId}`,
      undefined,
      {
        transfer_owned_tasks_to: ownerId,
      },
    );
    expect(removal.status).toBe(204);
    const handedOff = await apiCall<{ owner_id: number; assignee_id: number | null }>(
      page,
      'GET',
      `/api/tasks/${memberTask.data.id}`,
      alpha,
    );
    expect(handedOff.data.owner_id).toBe(ownerId);
    expect(handedOff.data.assignee_id).toBeNull();
    const comments = await apiCall<Array<{ body: string }>>(
      page,
      'GET',
      `/api/tasks/${memberTask.data.id}/comments`,
      alpha,
    );
    const activity = await apiCall<Array<{ kind: string }>>(
      page,
      'GET',
      `/api/tasks/${memberTask.data.id}/activity`,
      alpha,
    );
    expect(comments.data.some((item) => item.body === 'Preserved browser history')).toBe(true);
    expect(activity.data.some((item) => item.kind === 'created')).toBe(true);

    await invitee
      .getByRole('textbox', { name: 'Filter tasks by title or description' })
      .fill('handoff');
    await invitee.getByRole('button', { name: 'Apply search' }).click();
    await expect(invitee.getByRole('heading', { name: 'Create your workspace' })).toBeVisible();
    expect((await apiCall<Array<unknown>>(invitee, 'GET', '/api/workspaces')).data).toEqual([]);
  } finally {
    await inviteeContext.close();
  }
});

test('revoked and expired invitation links fail without retaining their tokens', async ({
  page,
  browser,
}) => {
  const unique = Date.now();
  await registerAndLogin(page, `invite-owner-${unique}@example.test`);
  const workspace = await apiCall<{ id: number }>(page, 'POST', '/api/workspaces', undefined, {
    name: 'Invitation policy',
  });
  expect(workspace.status).toBe(201);
  const workspaceId = workspace.data.id;

  for (const outcome of ['revoked', 'expired'] as const) {
    const email = `${outcome}-${unique}@example.test`;
    const created = await apiCall<{ id: number; invitation_token: string }>(
      page,
      'POST',
      `/api/workspaces/${workspaceId}/invitations`,
      undefined,
      { email },
    );
    expect(created.status).toBe(201);
    if (outcome === 'revoked') {
      expect(
        (
          await apiCall(
            page,
            'DELETE',
            `/api/workspaces/${workspaceId}/invitations/${created.data.id}`,
          )
        ).status,
      ).toBe(200);
    } else {
      const changed = await page.request.post(
        `http://127.0.0.1:18000/__e2e/expire-invitation/${created.data.id}`,
      );
      expect(changed.ok()).toBe(true);
      expect(await changed.json()).toEqual({ expired: true });
    }

    const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5174' });
    try {
      const invitee = await context.newPage();
      await registerAndLogin(invitee, email);
      const rawToken = created.data.invitation_token;
      await invitee.goto(`/invitations/accept#token=${encodeURIComponent(rawToken)}`);
      await expect(invitee.getByLabel('Invitation token')).toHaveValue(rawToken);
      await expect.poll(() => invitee.url()).not.toContain('token=');
      await invitee.getByRole('button', { name: 'Join workspace' }).click();
      await expect(invitee.getByRole('alert')).toContainText(
        outcome === 'revoked' ? 'no longer available' : 'expired',
      );
      await expect(invitee.getByLabel('Invitation token')).toHaveValue('');
      expect((await apiCall<Array<unknown>>(invitee, 'GET', '/api/workspaces')).data).toEqual([]);
    } finally {
      await context.close();
    }
  }
});
