import type { ReactNode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthContext } from '@/features/auth/auth-context';
import { WorkspaceContext } from '@/features/workspaces/workspace-context';
import { api, type Task } from '@/lib/api/client';
import { TaskEditor } from './task-editor';
import { DashboardPage } from '@/features/dashboard/dashboard-page';

const task: Task = {
  id: 7,
  ever_project_linked: false,
  title: 'A real API task',
  description: 'Context',
  owner_id: 1,
  assignee_id: 2,
  status: 'review',
  priority: 'high',
  category_id: null,
  due_date: '2026-01-01',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  is_overdue: true,
  is_demo: false,
};
function mount(children: ReactNode, id = 1, role = 'user') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <AuthContext
        value={{
          session: { user: { id, role, email: 'person@example.test' }, csrf_token: 'fixture-csrf' },
          login: vi.fn(),
          logout: vi.fn(),
          expired: false,
        }}
      >
        <WorkspaceContext
          value={{
            workspaces: [
              {
                id: 1,
                name: 'Test Workspace',
                slug: 'test-workspace',
                role: role === 'admin' ? 'admin' : 'member',
                is_owner: role === 'admin',
              },
            ],
            workspace: {
              id: 1,
              name: 'Test Workspace',
              slug: 'test-workspace',
              role: role === 'admin' ? 'admin' : 'member',
              is_owner: role === 'admin',
            },
            loading: false,
            error: null,
            selectWorkspace: vi.fn(),
            refreshWorkspaces: vi.fn(),
          }}
        >
          <MemoryRouter>{children}</MemoryRouter>
        </WorkspaceContext>
      </AuthContext>
    </QueryClientProvider>,
  );
  return client;
}
function discussion() {
  vi.spyOn(api, 'projects').mockResolvedValue([]);
  vi.spyOn(api, 'comments').mockResolvedValue([]);
  vi.spyOn(api, 'activity').mockResolvedValue([]);
}

describe('task permissions and form safety', () => {
  it('validates a blank title before calling the API', async () => {
    const create = vi.spyOn(api, 'createTask');
    mount(<TaskEditor categories={[]} team={[]} onSaved={vi.fn()} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save task' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Give this task a title');
    expect(create).not.toHaveBeenCalled();
  });
  it('preserves assignee ownership boundaries in the UI', async () => {
    discussion();
    mount(
      <TaskEditor task={task} categories={[]} team={[]} onSaved={vi.fn()} onCancel={vi.fn()} />,
      2,
    );
    expect(screen.getByLabelText('Task title')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save task' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete task' })).not.toBeInTheDocument();
    expect(await screen.findByLabelText('Add a comment')).toBeEnabled();
  });
  it('omits assignment from an ordinary owner update', async () => {
    discussion();
    const update = vi.spyOn(api, 'updateTask').mockResolvedValue(task);
    const saved = vi.fn().mockResolvedValue(undefined);
    mount(<TaskEditor task={task} categories={[]} team={[]} onSaved={saved} onCancel={vi.fn()} />);
    expect(screen.queryByLabelText('Assign to')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save task' }));
    await waitFor(() => expect(update).toHaveBeenCalledOnce());
    expect(update.mock.calls[0][1]).not.toHaveProperty('assignee_id');
    expect(saved).toHaveBeenCalled();
  });
  it('sends administrator assignment explicitly', async () => {
    const create = vi.spyOn(api, 'createTask').mockResolvedValue(task);
    mount(
      <TaskEditor
        categories={[]}
        team={[{ id: 2, email: 'member@example.test', role: 'user' }]}
        onSaved={vi.fn().mockResolvedValue(undefined)}
        onCancel={vi.fn()}
      />,
      1,
      'admin',
    );
    await userEvent.type(screen.getByLabelText('Task title'), 'Delegate this');
    await userEvent.selectOptions(screen.getByLabelText('Assign to'), '2');
    await userEvent.click(screen.getByRole('button', { name: 'Save task' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ assignee_id: 2, title: 'Delegate this' }),
      ),
    );
  });
  it('preserves form content and shows server errors on failure', async () => {
    vi.spyOn(api, 'createTask').mockRejectedValue(new Error('Unknown category'));
    mount(<TaskEditor categories={[]} team={[]} onSaved={vi.fn()} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText('Task title'), 'Keep this idea');
    await userEvent.click(screen.getByRole('button', { name: 'Save task' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unknown category');
    expect(screen.getByLabelText('Task title')).toHaveValue('Keep this idea');
    expect(screen.getByRole('button', { name: 'Save task' })).toBeEnabled();
  });
  it('renders comments as plain text', async () => {
    vi.spyOn(api, 'activity').mockResolvedValue([]);
    vi.spyOn(api, 'comments').mockResolvedValue([
      {
        id: 1,
        task_id: 7,
        author_id: 2,
        author_email: 'member@example.test',
        body: '<img src=x onerror=alert(1)>',
        created_at: task.created_at,
      },
    ]);
    mount(
      <TaskEditor task={task} categories={[]} team={[]} onSaved={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeVisible();
    expect(document.querySelector('.comment-list img')).toBeNull();
  });
});

describe('honest dashboard summaries', () => {
  it('uses all-task server aggregates while labelling page-limited charts', async () => {
    vi.spyOn(api, 'analytics').mockResolvedValue({
      total: 250,
      completed: 100,
      overdue: 3,
      completion_rate: 40,
      by_status: { todo: 100, in_progress: 40, review: 10, done: 100 },
      demo_tasks: 0,
    });
    vi.spyOn(api, 'tasks').mockResolvedValue([task]);
    vi.spyOn(api, 'activity').mockResolvedValue([]);
    mount(<DashboardPage />);
    expect(
      await screen.findByRole('img', {
        name: /Task status: To do 100, In progress 40, In review 10, Completed 100/,
      }),
    ).toBeVisible();
    expect(
      screen.getByRole('img', { name: /Priority distribution in the latest 1 tasks/ }),
    ).toBeVisible();
    expect(
      screen.getByText('Distribution across the latest 1 tasks, including completed work.'),
    ).toBeVisible();
  });
  it('shows failed analytics as an error instead of invented zeroes', async () => {
    vi.spyOn(api, 'analytics').mockRejectedValue(new Error('Database unavailable'));
    vi.spyOn(api, 'tasks').mockResolvedValue([]);
    mount(<DashboardPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Database unavailable');
    expect(screen.queryByLabelText('All authorized task statistics')).not.toBeInTheDocument();
  });
});
