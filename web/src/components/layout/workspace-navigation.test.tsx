import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { api, type Project, type Workspace } from '@/lib/api/client';
import { AuthContext } from '@/features/auth/auth-context';
import { WorkspaceProvider } from '@/features/workspaces/workspace-provider';
import { WorkspaceSettingsPage } from '@/features/workspaces/workspace-settings-page';
import { AppShell } from './app-shell';

const alpha: Workspace = {
  id: 10,
  name: 'Alpha studio',
  slug: 'alpha',
  role: 'member',
  is_owner: false,
};
const beta: Workspace = {
  id: 20,
  name: 'Beta studio',
  slug: 'beta',
  role: 'admin',
  is_owner: true,
};
let spaces: Workspace[];

function mount(path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(
    [
      {
        element: <AppShell />,
        children: [
          { path: '/settings/workspace', element: <WorkspaceSettingsPage /> },
          { path: '*', element: <p>Workspace content</p> },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={client}>
      <AuthContext
        value={{
          session: {
            user: { id: 77, email: 'member@example.test', role: 'admin' },
            csrf_token: 'synthetic',
          },
          expired: false,
          login: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <WorkspaceProvider>
          <RouterProvider router={router} />
        </WorkspaceProvider>
      </AuthContext>
    </QueryClientProvider>,
  );
  return { client, router };
}

beforeEach(() => {
  localStorage.clear();
  spaces = [alpha, beta];
  vi.spyOn(api, 'workspaces').mockImplementation(async () => [...spaces]);
  vi.spyOn(api, 'notificationCount').mockResolvedValue({ count: 0 });
  vi.spyOn(api, 'members').mockResolvedValue([
    {
      user_id: 77,
      email: 'member@example.test',
      role: 'member',
      is_owner: false,
      joined_at: '2026-12-15T00:00:00Z',
    },
  ]);
  vi.spyOn(api, 'invitations').mockResolvedValue([]);
});

it('reuses workspace creation with failure recovery and selects the successful new workspace', async () => {
  const create = vi
    .spyOn(api, 'createWorkspace')
    .mockRejectedValueOnce(new Error('Try again'))
    .mockImplementationOnce(async () => {
      spaces.push({ ...beta, id: 30, name: 'Delivery studio', slug: 'delivery' });
      return spaces[2];
    });
  mount();
  await screen.findByRole('option', { name: alpha.name });
  await userEvent.click(screen.getByRole('button', { name: 'Workspace actions' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Create workspace' }));
  const dialog = screen.getByRole('dialog', { name: 'Create workspace' });
  await userEvent.type(within(dialog).getByLabelText('Workspace name'), 'Delivery studio');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Create workspace' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Try again');
  expect(within(dialog).getByLabelText('Workspace name')).toHaveValue('Delivery studio');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Create workspace' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(create).toHaveBeenNthCalledWith(2, 'Delivery studio');
  expect(screen.getByRole('combobox', { name: 'Workspace' })).toHaveValue('30');
  expect(localStorage.getItem('cykeen:workspace:77')).toBe('30');
});

it('discovers invitations and member settings while retaining administrative policy restrictions', async () => {
  mount();
  await screen.findByRole('option', { name: alpha.name });
  await userEvent.click(screen.getByRole('button', { name: 'Workspace actions' }));
  expect(screen.getByRole('menuitem', { name: 'Accept an invitation' })).toHaveAttribute(
    'href',
    '/invitations/accept',
  );
  expect(screen.queryByRole('menuitem', { name: 'Manage workspace' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('menuitem', { name: 'Membership & settings' }));
  expect(await screen.findByRole('button', { name: 'Leave workspace' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Create invitation' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Save workspace details' })).not.toBeInTheDocument();
  expect(api.invitations).not.toHaveBeenCalled();
});

it('drops project breadcrumbs and old tenant caches when switching from a nested project', async () => {
  vi.spyOn(api, 'project').mockResolvedValue({
    id: 5,
    workspace_id: 10,
    name: 'Private Alpha delivery',
    status: 'active',
    effective_role: 'member',
  } as Project);
  const { client, router } = mount('/projects/5?tab=settings');
  await screen.findByText('Private Alpha delivery');
  expect(screen.getByRole('navigation', { name: 'Current location' })).toHaveTextContent(
    'Overview',
  );
  client.setQueryData(['tenant', 10, 'task', 999], { title: 'Private cache' });
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Workspace' }), '20');
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects'));
  expect(screen.queryByText('Private Alpha delivery')).not.toBeInTheDocument();
  expect(client.getQueryData(['tenant', 10, 'task', 999])).toBeUndefined();
  expect(client.getQueryData(['tenant', 10, 'project', 5])).toBeUndefined();
  expect(localStorage.getItem('cykeen:workspace:77')).toBe('20');
  await userEvent.click(screen.getByRole('button', { name: 'Workspace actions' }));
  expect(screen.getByRole('menuitem', { name: 'Manage workspace' })).toBeInTheDocument();
});
