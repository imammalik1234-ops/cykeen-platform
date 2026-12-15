import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api/client';
import { AuthContext } from '@/features/auth/auth-context';
import { WorkspaceContext } from '@/features/workspaces/workspace-context';
import { AppShell } from './app-shell';

const workspace = {
  id: 1,
  name: 'Product studio',
  slug: 'studio',
  role: 'member' as const,
  is_owner: false,
};

function mount(path: string) {
  const router = createMemoryRouter(
    [{ element: <AppShell />, children: [{ path: '*', element: <h1>Page content</h1> }] }],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AuthContext
        value={{
          session: {
            user: { id: 1, email: 'member@example.test', role: 'admin' },
            csrf_token: 'synthetic',
          },
          expired: false,
          login: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <WorkspaceContext
          value={{
            workspace,
            workspaces: [workspace],
            loading: false,
            error: null,
            selectWorkspace: vi.fn(),
            refreshWorkspaces: vi.fn(),
          }}
        >
          <RouterProvider router={router} />
        </WorkspaceContext>
      </AuthContext>
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  vi.spyOn(api, 'notificationCount').mockResolvedValue({ count: 0 });
  vi.spyOn(api, 'project').mockRejectedValue(new Error('Unavailable synthetic project'));
});

describe('application navigation', () => {
  it.each([
    ['/ai', 'Intelligence'],
    ['/settings/workspace', 'Workspace settings'],
    ['/notifications', 'Inbox'],
  ])('names direct route %s accurately', (path, label) => {
    mount(path);
    expect(screen.getByRole('navigation', { name: 'Current location' })).toHaveTextContent(label);
    expect(
      within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('link', {
        name: label,
      }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('keeps nested projects active through browser history and uses honest task labels', async () => {
    const router = mount('/projects/17?tab=activity');
    const nav = within(screen.getByRole('navigation', { name: 'Main navigation' }));
    expect(nav.getByRole('link', { name: 'Projects' })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(nav.getByRole('link', { name: 'Tasks' }));
    expect(screen.getByRole('navigation', { name: 'Current location' })).toHaveTextContent('Tasks');
    expect(
      nav.queryByRole('link', { name: /My work|My tasks|Team|Reports/ }),
    ).not.toBeInTheDocument();
    await act(() => router.navigate(-1));
    expect(nav.getByRole('link', { name: 'Projects' })).toHaveAttribute('aria-current', 'page');
    expect(router.state.location.search).toBe('?tab=activity');
  });

  it('exposes existing member self-service settings without platform-role authority claims or legacy links', async () => {
    mount('/');
    expect(screen.getByRole('link', { name: 'Workspace settings' })).toBeInTheDocument();
    expect(screen.getByText('Workspace member')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.queryByText(/Administrator|Open legacy client/)).not.toBeInTheDocument();
  });

  it('closes navigation on external route changes and does not reopen it when returning through history', async () => {
    const router = mount('/ai');
    await userEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    expect(screen.getByRole('dialog', { name: 'Navigation' })).toBeInTheDocument();
    await act(() => router.navigate('/tasks'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await act(() => router.navigate(-1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Current location' })).toHaveTextContent(
      'Intelligence',
    );
  });
});
