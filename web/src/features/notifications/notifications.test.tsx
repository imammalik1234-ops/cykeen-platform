import type { ReactNode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, type Notification, type Task } from '@/lib/api/client';
import { WorkspaceContext } from '@/features/workspaces/workspace-context';
import { NotificationBell, NotificationCentre } from './notification-centre';
import { TaskDiscussion } from '@/features/tasks/task-discussion';

const stamp = '2026-11-14T12:00:00Z';
const fixture: Notification = {
  id: 7,
  recipient_id: 2,
  actor_id: 1,
  actor_email: 'owner@example.test',
  workspace_id: 1,
  project_id: null,
  task_id: 10,
  comment_id: null,
  kind: 'task_assigned',
  content: 'Task assigned to you: Launch',
  created_at: stamp,
  read_at: null,
};
const task: Task = {
  id: 10,
  title: 'Launch',
  description: '',
  owner_id: 1,
  assignee_id: 2,
  due_date: null,
  status: 'todo',
  priority: 'medium',
  category_id: null,
  project_id: null,
  ever_project_linked: false,
  created_at: stamp,
  updated_at: stamp,
  is_demo: false,
  is_overdue: false,
};
let rows: Notification[];
function Destination() {
  const location = useLocation();
  return (
    <p>
      Destination: {location.pathname}
      {location.search}
    </p>
  );
}
function mount(children: ReactNode = <NotificationCentre />, path = '/', workspaceId = 1) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const workspace = {
    id: workspaceId,
    slug: 'qa',
    name: 'QA workspace',
    role: 'member' as const,
    is_owner: false,
  };
  render(
    <QueryClientProvider client={client}>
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
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/" element={children} />
            <Route path="/tasks" element={<Destination />} />
            <Route path="/projects/:projectId" element={<Destination />} />
          </Routes>
        </MemoryRouter>
      </WorkspaceContext>
    </QueryClientProvider>,
  );
  return client;
}
beforeEach(() => {
  rows = [{ ...fixture }, { ...fixture, id: 6, content: 'Earlier update', read_at: stamp }];
  vi.spyOn(api, 'notifications').mockImplementation(async (options) =>
    rows
      .filter(
        (n) => (!options?.unread || !n.read_at) && (!options?.before || n.id < options.before),
      )
      .slice(0, options?.limit || 25),
  );
  vi.spyOn(api, 'notificationCount').mockImplementation(async () => ({
    count: rows.filter((n) => !n.read_at).length,
  }));
  vi.spyOn(api, 'readNotification').mockImplementation(async (id) => {
    rows = rows.map((n) => (n.id === id ? { ...n, read_at: stamp } : n));
  });
  vi.spyOn(api, 'readAllNotifications').mockImplementation(async () => {
    const updated = rows.filter((n) => !n.read_at).length;
    rows = rows.map((n) => ({ ...n, read_at: stamp }));
    return { updated };
  });
  vi.spyOn(api, 'task').mockResolvedValue(task);
  vi.spyOn(api, 'comment').mockResolvedValue({
    id: 12,
    task_id: 10,
    author_id: 1,
    author_email: 'owner@example.test',
    body: 'A thought',
    created_at: stamp,
    mentions: [],
  });
  vi.spyOn(api, 'comments').mockResolvedValue([]);
  vi.spyOn(api, 'activity').mockResolvedValue([]);
  vi.spyOn(api, 'mentionCandidates').mockResolvedValue([
    { id: 2, email: 'member@example.test', role: 'user' },
    { id: 3, email: 'manager@example.test', role: 'user' },
  ]);
});

describe('notification centre', () => {
  it('shows a bell count, opens recent notifications and links to the full centre', async () => {
    mount(<NotificationBell />);
    const bell = await screen.findByRole('button', { name: 'Notifications, 1 unread' });
    await userEvent.click(bell);
    expect(await screen.findByRole('button', { name: fixture.content })).toBeVisible();
    expect(screen.getByRole('link', { name: /Open notification centre/ })).toHaveAttribute(
      'href',
      '/notifications',
    );
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
  it('renders read/unread states, filters unread and persists individual reads', async () => {
    mount();
    expect(
      (await screen.findByRole('button', { name: fixture.content })).closest('li'),
    ).toHaveClass('is-unread');
    expect(screen.getByRole('button', { name: 'Earlier update' }).closest('li')).toHaveClass(
      'is-read',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Unread (1)' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Earlier update' })).not.toBeInTheDocument(),
    );
    await userEvent.click(screen.getByRole('button', { name: `Mark as read: ${fixture.content}` }));
    expect(await screen.findByText('All caught up.')).toBeVisible();
    expect(api.readNotification).toHaveBeenCalledWith(7);
  });
  it('marks all accessible notifications read and refreshes the count', async () => {
    mount();
    await screen.findByRole('button', { name: fixture.content });
    await userEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Unread (0)' })).toBeVisible());
    expect(screen.getByRole('button', { name: fixture.content }).closest('li')).toHaveClass(
      'is-read',
    );
  });
  it('provides loading and empty states', async () => {
    let finish!: (value: Notification[]) => void;
    vi.mocked(api.notifications).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    mount();
    expect(screen.getByLabelText('Loading your work')).toBeVisible();
    finish([]);
    expect(await screen.findByText('A quiet moment.')).toBeVisible();
  });
  it('can mark older unread items when the loaded page is already read', async () => {
    rows = Array.from({ length: 26 }, (_, i) => ({
      ...fixture,
      id: 100 - i,
      content: `Update ${100 - i}`,
      read_at: i === 25 ? null : stamp,
    }));
    mount();
    await screen.findByRole('button', { name: 'Update 100' });
    await userEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
    await waitFor(() => expect(api.readAllNotifications).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Unread (0)' })).toBeVisible());
  });
  it('hides stale previews on refetch failure and offers retry', async () => {
    const client = mount();
    await screen.findByRole('button', { name: fixture.content });
    vi.mocked(api.notifications).mockRejectedValue(new ApiError(500, 'Cannot load notifications'));
    await client.invalidateQueries({ queryKey: ['tenant', 1, 'notifications', 'list'] });
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot load notifications');
    expect(screen.queryByRole('button', { name: fixture.content })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  });
  it('keeps unread styling when marking read fails', async () => {
    vi.mocked(api.readNotification).mockRejectedValue(new ApiError(500, 'Read failed'));
    mount();
    await userEvent.click(
      await screen.findByRole('button', { name: `Mark as read: ${fixture.content}` }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Read failed');
    expect(screen.getByRole('button', { name: fixture.content }).closest('li')).toHaveClass(
      'is-unread',
    );
  });
  it('reauthorizes and links to a specific task comment before navigation', async () => {
    rows = [{ ...fixture, comment_id: 12, kind: 'task_mentioned' }];
    vi.mocked(api.task).mockResolvedValue({ ...task, project_id: 3, ever_project_linked: true });
    mount();
    await userEvent.click(await screen.findByRole('button', { name: fixture.content }));
    expect(
      await screen.findByText('Destination: /projects/3?task=10&comment=12&tab=tasks'),
    ).toBeVisible();
    expect(api.comment).toHaveBeenCalledWith(10, 12);
    expect(api.readNotification).toHaveBeenCalledWith(7);
  });
  it('handles revoked access without following stale links', async () => {
    vi.mocked(api.task).mockRejectedValue(new ApiError(404, 'Task not found'));
    mount();
    await userEvent.click(await screen.findByRole('button', { name: fixture.content }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Task not found');
    expect(api.readNotification).not.toHaveBeenCalled();
    expect(screen.queryByText(/Destination:/)).not.toBeInTheDocument();
  });
  it('loads older pages using a cursor without duplicating current items', async () => {
    rows = Array.from({ length: 26 }, (_, i) => ({
      ...fixture,
      id: 100 - i,
      content: `Update ${100 - i}`,
    }));
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Load older notifications' }));
    expect(await screen.findByRole('button', { name: 'Update 75' })).toBeVisible();
    expect(api.notifications).toHaveBeenCalledWith(
      expect.objectContaining({ before: 76 }),
      expect.any(AbortSignal),
    );
  });
});

describe('validated comment mentions', () => {
  it('suggests eligible members, selects by keyboard, persists references and highlights returned mentions', async () => {
    vi.spyOn(api, 'addComment').mockImplementation(async (id, body, ids) => {
      const comment = {
        id: 12,
        task_id: id,
        author_id: 1,
        author_email: 'author@example.test',
        body,
        created_at: stamp,
        mentions: ids?.map((user_id) => ({ user_id, email: 'member@example.test' })) || [],
      };
      vi.mocked(api.comments).mockResolvedValue([comment]);
      return comment;
    });
    mount(<TaskDiscussion id={10} />);
    await userEvent.type(screen.getByLabelText('Add a comment'), 'Hello @');
    expect(await screen.findByRole('option', { name: 'member@example.test' })).toBeVisible();
    await userEvent.keyboard('{ArrowDown}{ArrowUp}{Enter}');
    expect(screen.getByRole('list', { name: 'Selected mentions' })).toHaveTextContent(
      '@member@example.test',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Post comment' }));
    expect(api.addComment).toHaveBeenCalledWith(10, 'Hello @member@example.test', [2]);
    expect(await screen.findByText('@member@example.test', { selector: 'mark' })).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Selected mentions' })).not.toBeInTheDocument();
  });
  it('selects with a mouse and removes mention references and text together', async () => {
    mount(<TaskDiscussion id={10} />);
    await userEvent.type(screen.getByLabelText('Add a comment'), '@');
    await userEvent.click(await screen.findByRole('option', { name: 'manager@example.test' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove mention manager@example.test' }),
    );
    expect(screen.getByLabelText('Add a comment')).toHaveValue(' ');
    expect(screen.queryByRole('list', { name: 'Selected mentions' })).not.toBeInTheDocument();
  });
  it('removes only complete mention tokens and preserves longer addresses', async () => {
    mount(<TaskDiscussion id={10} />);
    await userEvent.type(screen.getByLabelText('Add a comment'), '@');
    await userEvent.click(await screen.findByRole('option', { name: 'member@example.test' }));
    await userEvent.type(screen.getByLabelText('Add a comment'), '@member@example.test.extra');
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove mention member@example.test' }),
    );
    expect(screen.getByLabelText('Add a comment')).toHaveValue(' @member@example.test.extra');
  });
  it('preserves the caret when typing continues before the next animation frame', async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      frames.push(callback),
    );
    mount(<TaskDiscussion id={10} />);
    const input = screen.getByLabelText('Add a comment');
    await userEvent.type(input, '@');
    await userEvent.click(await screen.findByRole('option', { name: 'member@example.test' }));
    await userEvent.type(input, 'ab');
    frames.splice(0).forEach((callback) => callback(0));
    await userEvent.keyboard('cd');
    expect(input).toHaveValue('@member@example.test abcd');
  });
  it('drops selected references when editing a token into a different address', async () => {
    mount(<TaskDiscussion id={10} />);
    const input = screen.getByLabelText('Add a comment');
    await userEvent.type(input, '@');
    await userEvent.click(await screen.findByRole('option', { name: 'member@example.test' }));
    await userEvent.keyboard('{Backspace}.extra');
    expect(input).toHaveValue('@member@example.test.extra');
    expect(screen.queryByRole('list', { name: 'Selected mentions' })).not.toBeInTheDocument();
  });
  it('uses task-scoped suggestions, dismisses by Escape and handles failures', async () => {
    mount(<TaskDiscussion id={10} />);
    await userEvent.type(screen.getByLabelText('Add a comment'), '@member');
    await screen.findByRole('option', { name: 'member@example.test' });
    expect(api.mentionCandidates).toHaveBeenLastCalledWith(
      10,
      'member',
      0,
      expect.any(AbortSignal),
    );
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    vi.mocked(api.mentionCandidates).mockRejectedValue(new ApiError(403, 'Task access denied'));
    await userEvent.type(screen.getByLabelText('Add a comment'), ' @missing');
    expect(await screen.findByRole('alert')).toHaveTextContent('Task access denied');
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });
  it('preserves a failed comment and displays backend mention validation', async () => {
    vi.spyOn(api, 'addComment').mockRejectedValue(
      new ApiError(400, 'Mentioned users must currently have access to this task'),
    );
    mount(<TaskDiscussion id={10} />);
    await userEvent.type(screen.getByLabelText('Add a comment'), '@');
    await userEvent.click(await screen.findByRole('option', { name: 'member@example.test' }));
    await userEvent.click(screen.getByRole('button', { name: 'Post comment' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Mentioned users must currently have access',
    );
    expect(screen.getByLabelText('Add a comment')).toHaveValue('@member@example.test ');
  });
  it('keeps archived discussion readable without mention controls', async () => {
    mount(<TaskDiscussion id={10} readOnly />);
    await screen.findByText('Good work starts with a conversation. Leave the first comment.');
    expect(screen.queryByLabelText('Add a comment')).not.toBeInTheDocument();
    expect(api.mentionCandidates).not.toHaveBeenCalled();
  });
  it('resolves a referenced comment outside the latest page', async () => {
    mount(<TaskDiscussion id={10} />, '/?comment=12');
    expect(await screen.findByText('A thought')).toBeVisible();
    expect(screen.getByText('A thought').closest('li')).toHaveClass('comment-highlight');
    expect(api.comment).toHaveBeenCalledWith(10, 12, expect.any(AbortSignal));
  });
  it('opens and highlights a referenced activity outside the latest history page', async () => {
    vi.spyOn(api, 'activityRecord').mockResolvedValue({
      id: 99,
      actor_email: 'owner@example.test',
      kind: 'created',
      detail: 'Referenced creation evidence',
      created_at: stamp,
    });
    mount(<TaskDiscussion id={10} />, '/?discussion=activity&activity=99');
    const record = await screen.findByText('Referenced creation evidence');
    expect(record.closest('li')).toHaveClass('comment-highlight');
    expect(screen.getByRole('tab', { name: 'Activity' })).toHaveAttribute('aria-selected', 'true');
    expect(api.activityRecord).toHaveBeenCalledWith(10, 99, expect.any(AbortSignal));
  });
});
