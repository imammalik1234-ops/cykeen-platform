import { describe, it, expect, vi } from 'vitest';
import { createApi, ApiError } from './client';

describe('cookie API contract', () => {
  it('uses generated project operations with workspace and CSRF headers', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ id: 10 }));
    const client = createApi(fetcher);
    client.setWorkspace(42);
    client.setCsrf('project-csrf');
    await client.createProject({
      name: 'Delivery',
      description: 'Context',
      access_mode: 'restricted',
    });
    await client.moveTask(7, null);
    await client.changeProjectRole(10, 3, 'manager');
    expect(fetcher.mock.calls[0][0]).toBe('/api/projects');
    expect(fetcher.mock.calls[1]).toEqual([
      '/api/tasks/7/project',
      expect.objectContaining({
        method: 'PATCH',
        body: '{"project_id":null}',
        headers: expect.objectContaining({
          'X-Workspace-ID': '42',
          'X-CSRF-Token': 'project-csrf',
        }),
      }),
    ]);
    expect(fetcher.mock.calls[2]).toEqual([
      '/api/projects/10/members/3',
      expect.objectContaining({ method: 'PATCH', body: '{"role":"manager"}' }),
    ]);
  });
  it('rejects a late tenant response after switching workspace', async () => {
    let finish!: (response: Response) => void;
    const client = createApi(
      vi.fn<typeof fetch>().mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        }),
      ),
    );
    client.setWorkspace(1);
    const response = client.projects();
    client.setWorkspace(2);
    finish(Response.json([{ id: 10 }]));
    await expect(response).rejects.toMatchObject({ status: 409 });
  });
  it('encodes task filters without treating SQL and URL punctuation as syntax', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json([]));
    const client = createApi(fetcher);
    client.setWorkspace(42);
    await client.tasks({
      q: 'scope & 100%',
      assignee_id: 'unassigned',
      overdue: true,
      due_from: '2028-02-28',
      due_to: '2028-02-29',
      workspace_only: true,
    });
    const url = String(fetcher.mock.calls[0][0]);
    const query = new URLSearchParams(url.split('?')[1]);
    expect(query.get('q')).toBe('scope & 100%');
    expect(query.get('assignee_id')).toBe('unassigned');
    expect(query.get('due_from')).toBe('2028-02-28');
    expect(query.get('due_to')).toBe('2028-02-29');
    expect(query.get('workspace_only')).toBe('true');
    expect(fetcher.mock.calls[0][1]?.headers).not.toHaveProperty('X-CSRF-Token');
    expect(fetcher.mock.calls[0][1]?.headers).toHaveProperty('X-Workspace-ID', '42');
  });
  it('discovers workspaces without a tenant header and requires context for tenant requests', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json([]));
    const client = createApi(fetcher);
    await client.workspaces();
    expect(fetcher.mock.calls[0][1]?.headers).not.toHaveProperty('X-Workspace-ID');
    await expect(client.categories()).rejects.toMatchObject({ status: 409 });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it('sends CSRF for task mutations and accepts 204 deletion', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const client = createApi(fetcher);
    client.setWorkspace(42);
    client.setCsrf('task-csrf');
    await client.deleteTask(7);
    expect(fetcher).toHaveBeenCalledWith(
      '/api/tasks/7',
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({ 'X-CSRF-Token': 'task-csrf' }),
      }),
    );
  });
  it('sends cookie credentials and preserves password whitespace', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        user: { id: 1, email: 'person@example.test', role: 'user' },
        csrf_token: 'test-csrf',
      }),
    );
    const client = createApi(fetcher);
    await client.login({ email: 'person@example.test', password: '  exact password  ' });
    expect(fetcher).toHaveBeenCalledWith(
      '/api/auth/login',
      expect.objectContaining({
        credentials: 'same-origin',
        body: JSON.stringify({ email: 'person@example.test', password: '  exact password  ' }),
      }),
    );
  });
  it('sends the restored CSRF token on logout and handles 204', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const client = createApi(fetcher);
    client.setCsrf('session-csrf');
    await expect(client.logout()).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({
        method: 'POST',
        headers: { Accept: 'application/json', 'X-CSRF-Token': 'session-csrf' },
      }),
    );
  });
  it('rejects a mutation without CSRF locally', async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(createApi(fetcher).logout()).rejects.toMatchObject({ status: 403 });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('handles structured validation errors', async () => {
    const client = createApi(
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          Response.json({ detail: [{ msg: 'Enter a valid email' }] }, { status: 422 }),
        ),
    );
    await expect(client.login({ email: 'bad', password: 'password-long' })).rejects.toThrow(
      'Enter a valid email',
    );
  });
  it('handles network errors', async () => {
    await expect(
      createApi(vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'))).restore(),
    ).rejects.toMatchObject({ status: 0, message: expect.stringContaining('Cannot reach') });
  });
  it('handles non-JSON failures without exposing HTML', async () => {
    await expect(
      createApi(
        vi
          .fn<typeof fetch>()
          .mockResolvedValue(new Response('<html>gateway</html>', { status: 502 })),
      ).restore(),
    ).rejects.toThrow('Request failed (502)');
  });
  it('rejects malformed successful responses', async () => {
    await expect(
      createApi(vi.fn<typeof fetch>().mockResolvedValue(new Response('broken'))).restore(),
    ).rejects.toBeInstanceOf(ApiError);
  });
  it('propagates cancellation', async () => {
    const abort = new DOMException('Cancelled', 'AbortError');
    await expect(createApi(vi.fn<typeof fetch>().mockRejectedValue(abort)).restore()).rejects.toBe(
      abort,
    );
  });
  it('announces expired authenticated sessions, but not failed logins', async () => {
    const listener = vi.fn();
    window.addEventListener('cykeen:session-expired', listener);
    const client = createApi(
      vi
        .fn<typeof fetch>()
        .mockImplementation(async () =>
          Response.json({ detail: 'Invalid session' }, { status: 401 }),
        ),
    );
    client.setCsrf('old-csrf');
    await expect(
      client.login({ email: 'person@example.test', password: 'long-password' }),
    ).rejects.toThrow();
    expect(listener).not.toHaveBeenCalled();
    await expect(client.logout()).rejects.toThrow();
    expect(listener).toHaveBeenCalledOnce();
    window.removeEventListener('cykeen:session-expired', listener);
  });
  it('checks workspace access after a tenant 404 without treating discovery as tenant scoped', async () => {
    const listener = vi.fn();
    window.addEventListener('cykeen:workspace-access-check', listener);
    const client = createApi(
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json({ detail: 'Task not found' }, { status: 404 })),
    );
    client.setWorkspace(42);
    await expect(client.task(99)).rejects.toMatchObject({ status: 404 });
    expect(listener).toHaveBeenCalledOnce();
    expect((listener.mock.calls[0][0] as CustomEvent).detail).toEqual({ workspaceId: 42 });
    await expect(client.workspaces()).rejects.toMatchObject({ status: 404 });
    expect(listener).toHaveBeenCalledOnce();
    window.removeEventListener('cykeen:workspace-access-check', listener);
  });
});
