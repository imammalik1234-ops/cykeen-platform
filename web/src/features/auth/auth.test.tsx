import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { AppProviders } from '@/app/providers/app-providers';
import { routes } from '@/app/router/routes';

const session = {
  user: { id: 1, email: 'person@example.test', role: 'user' },
  csrf_token: 'fixture-csrf',
};
function mockApi(
  restored = false,
  workspaceList = [
    { id: 1, name: 'CYKEEN Workspace', slug: 'cykeen', role: 'admin', is_owner: true },
  ],
) {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const path = String(input);
    if (path === '/api/auth/me')
      return restored
        ? Response.json(session)
        : Response.json({ detail: 'Sign in required' }, { status: 401 });
    if (path === '/api/auth/logout') return new Response(null, { status: 204 });
    if (path === '/api/workspaces') return Response.json(workspaceList);
    if (path === '/api/auth/login' && init?.method === 'POST') return Response.json(session);
    if (path === '/api/analytics')
      return Response.json({
        total: 0,
        completed: 0,
        overdue: 0,
        completion_rate: 0,
        by_status: { todo: 0, in_progress: 0, review: 0, done: 0 },
        demo_tasks: 0,
      });
    if (path.startsWith('/api/tasks?')) return Response.json([]);
    if (path === '/api/auth/register') return Response.json(session.user, { status: 201 });
    throw new Error(`Unexpected path ${path}`);
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
function mount(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}
async function fillLogin(password = '  exact password  ') {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Email address'), 'PERSON@example.test');
  await user.type(screen.getByLabelText('Password', { exact: true }), password);
  await user.click(screen.getByRole('button', { name: /^Sign in/ }));
  return user;
}

describe('authentication experience', () => {
  it('renders a loading state while restoring the session', () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockReturnValue(new Promise(() => {})));
    mount();
    expect(screen.getByRole('status')).toHaveTextContent('Restoring your session');
  });
  it('protects the overview and shows the login screen to an anonymous user', async () => {
    mockApi();
    const router = mount();
    expect(await screen.findByRole('heading', { name: 'Welcome back.' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/login');
    expect(
      screen.queryByRole('heading', { name: /Your day, in full colour/ }),
    ).not.toBeInTheDocument();
  });
  it('validates email and password without sending login', async () => {
    const fetcher = mockApi();
    mount('/login');
    await userEvent.click(await screen.findByRole('button', { name: /^Sign in/ }));
    expect(await screen.findByText('Enter your email address.')).toBeVisible();
    expect(screen.getByText('Use at least 12 characters.')).toBeVisible();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('logs in with normalized email and exact password', async () => {
    const fetcher = mockApi();
    mount('/login');
    await fillLogin();
    expect(await screen.findByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
    expect(fetcher).toHaveBeenCalledWith(
      '/api/auth/login',
      expect.objectContaining({
        body: JSON.stringify({ email: 'person@example.test', password: '  exact password  ' }),
      }),
    );
  });
  it('shows rejected login without entering the shell', async () => {
    const fetcher = mockApi();
    fetcher.mockImplementation(async (input) =>
      Response.json(
        {
          detail: String(input).endsWith('/login')
            ? 'Invalid email or password'
            : 'Sign in required',
        },
        { status: 401 },
      ),
    );
    mount('/login');
    await fillLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.queryByRole('button', { name: 'Account menu' })).not.toBeInTheDocument();
  });
  it('restores a real session response and redirects away from login', async () => {
    mockApi(true);
    mount('/login');
    expect(await screen.findByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Account menu' })).toHaveTextContent(
      session.user.email,
    );
  });
  it('switches workspaces and scopes tenant API requests to the selected membership', async () => {
    const fetcher = mockApi(true, [
      { id: 1, name: 'CYKEEN Workspace', slug: 'cykeen', role: 'admin', is_owner: true },
      { id: 2, name: 'Design Workspace', slug: 'design', role: 'member', is_owner: false },
    ]);
    mount();
    const selector = await screen.findByRole('combobox', { name: 'Workspace' });
    await waitFor(() => expect(selector).toHaveValue('1'));
    await userEvent.selectOptions(selector, '2');
    await waitFor(() => expect(selector).toHaveValue('2'));
    await waitFor(() =>
      expect(
        fetcher.mock.calls.some(
          ([path, init]) =>
            String(path).startsWith('/api/tasks?') &&
            (init?.headers as Record<string, string>)['X-Workspace-ID'] === '2',
        ),
      ).toBe(true),
    );
  });
  it('logs out with CSRF and removes the protected shell', async () => {
    const fetcher = mockApi(true);
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Account menu' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Welcome back.' })).toBeVisible();
    expect(fetcher).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-CSRF-Token': session.csrf_token }),
      }),
    );
  });
  it('retains the shell when logout fails and offers retry', async () => {
    const fetcher = mockApi(true);
    const original = fetcher.getMockImplementation();
    fetcher.mockImplementation(async (input, init) =>
      String(input).endsWith('/logout')
        ? Response.json({ detail: 'Service unavailable' }, { status: 503 })
        : original!(input, init),
    );
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Account menu' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Service unavailable');
    expect(screen.getByRole('button', { name: 'Retry sign out' })).toBeVisible();
    expect(screen.getByRole('heading', { name: /Your day, in full colour/ })).toBeVisible();
  });
  it('expires the session and redirects to login', async () => {
    mockApi(true);
    mount();
    await screen.findByRole('button', { name: 'Account menu' });
    window.dispatchEvent(new Event('cykeen:session-expired'));
    expect(await screen.findByRole('heading', { name: 'Welcome back.' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('session has expired');
  });
  it('shows a retry screen when session restoration fails', async () => {
    const fetcher = mockApi();
    fetcher.mockRejectedValueOnce(new TypeError('offline'));
    mount();
    expect(await screen.findByRole('heading', { name: /couldn’t restore/ })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Welcome back.' })).toBeVisible();
  });
  it('registers without pretending registration creates a session', async () => {
    const fetcher = mockApi();
    mount('/register');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email address'), 'person@example.test');
    await user.type(screen.getByLabelText('Password', { exact: true }), 'long-password-123');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Account created');
    await user.click(screen.getByRole('link', { name: /Continue to sign in/ }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Welcome back.' })).toBeVisible(),
    );
    expect(fetcher.mock.calls.filter(([path]) => String(path).endsWith('/login'))).toHaveLength(0);
  });

  it.each([
    [409, 'Record conflicts with existing data'],
    [422, 'Invalid registration input'],
    [503, 'Database unavailable; check server configuration'],
    [0, 'Cannot reach CYKEEN'],
    [201, 'unreadable response'],
  ])('resets registration loading after response %s and allows retry', async (status, message) => {
    const fetcher = mockApi();
    const original = fetcher.getMockImplementation()!;
    let finish!: () => void;
    fetcher.mockImplementation((input, init) => {
      if (String(input) !== '/api/auth/register') return original(input, init);
      return new Promise<Response>((resolve, reject) => {
        finish = () => {
          if (status === 0) reject(new TypeError('offline'));
          else if (status === 201) resolve(new Response('invalid JSON', { status }));
          else resolve(Response.json({ detail: message }, { status }));
        };
      });
    });
    mount('/register');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email address'), 'person@example.test');
    await user.type(screen.getByLabelText('Password', { exact: true }), 'long-password-123');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByRole('button', { name: /Creating account/ })).toBeDisabled();
    finish();
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled();
    fetcher.mockImplementation(original);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Account created');
    expect(screen.queryByRole('button', { name: /Creating account/ })).not.toBeInTheDocument();
  });
});
