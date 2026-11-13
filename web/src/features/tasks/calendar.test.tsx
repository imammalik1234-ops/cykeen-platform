import { act, render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Tooltip } from 'radix-ui';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, type Task, type Project } from '@/lib/api/client';
import { AuthContext } from '@/features/auth/auth-context';
import { WorkspaceContext } from '@/features/workspaces/workspace-context';
import {
  calendarDays,
  parseDay,
  shiftDay,
  shiftPeriod,
  taskTiming,
  utcToday,
} from './calendar-dates';
import { readTaskFilters, taskViewUrl } from './task-filters';
import { loadCalendarTasks } from './calendar-query';
import { CalendarPage, BoardPage, TasksPage } from './tasks-page';

const stamp = '2026-11-14T12:00:00Z';
const baseTask: Task = {
  id: 1,
  title: 'Plan launch',
  description: 'Preserve context',
  owner_id: 2,
  assignee_id: 2,
  project_id: null,
  ever_project_linked: false,
  status: 'in_progress',
  priority: 'high',
  category_id: 3,
  due_date: '2026-11-16',
  created_at: stamp,
  updated_at: stamp,
  is_demo: false,
  is_overdue: false,
};
const project: Project = {
  id: 10,
  workspace_id: 1,
  name: 'Delivery',
  description: '',
  status: 'active',
  access_mode: 'workspace',
  owner_user_id: 2,
  created_by_id: 2,
  effective_role: 'owner',
  is_explicit_member: true,
  archived_at: null,
  created_at: stamp,
  updated_at: stamp,
};
let rows: Task[];
function mount(path = '/calendar?date=2026-11-16', scoped?: Project, userId = 2) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const workspace = { id: 1, slug: 'qa', name: 'QA', role: 'member' as const, is_owner: false };
  render(
    <QueryClientProvider client={client}>
      <Tooltip.Provider>
        <AuthContext
          value={{
            session: {
              user: { id: userId, email: 'planner@example.test', role: 'user' },
              csrf_token: 'test',
            },
            login: vi.fn(),
            logout: vi.fn(),
            expired: false,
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
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                <Route path="/calendar" element={<CalendarPage />} />
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/board" element={<BoardPage />} />
                <Route path="/projects/10" element={<TasksPage project={scoped || project} />} />
              </Routes>
            </MemoryRouter>
          </WorkspaceContext>
        </AuthContext>
      </Tooltip.Provider>
    </QueryClientProvider>,
  );
  return client;
}
beforeEach(() => {
  rows = [
    { ...baseTask },
    { ...baseTask, id: 2, title: 'Unscheduled idea', due_date: null },
    { ...baseTask, id: 3, title: 'Finished work', status: 'done', due_date: '2026-11-02' },
    { ...baseTask, id: 4, title: 'Overdue work', due_date: '2000-01-01' },
  ];
  vi.spyOn(api, 'tasks').mockImplementation(async (f) =>
    rows
      .filter(
        (t) =>
          (!f?.undated || !t.due_date) &&
          (!f?.due_from || (!!t.due_date && t.due_date >= f.due_from)) &&
          (!f?.due_to || (!!t.due_date && t.due_date <= f.due_to)) &&
          (!f?.workspace_only || !t.project_id) &&
          (!f?.project_id || t.project_id === f.project_id) &&
          (!f?.status || t.status === f.status),
      )
      .slice(f?.offset || 0, (f?.offset || 0) + (f?.limit || 100)),
  );
  vi.spyOn(api, 'task').mockImplementation(async (id) => ({ ...rows.find((t) => t.id === id)! }));
  vi.spyOn(api, 'categories').mockResolvedValue([{ id: 3, name: 'Planning' }]);
  vi.spyOn(api, 'team').mockResolvedValue([{ id: 2, email: 'planner@example.test', role: 'user' }]);
  vi.spyOn(api, 'projects').mockResolvedValue([project]);
  vi.spyOn(api, 'project').mockResolvedValue(project);
  vi.spyOn(api, 'projectMembers').mockResolvedValue([]);
  vi.spyOn(api, 'comments').mockResolvedValue([]);
  vi.spyOn(api, 'activity').mockResolvedValue([]);
});

describe('date-only planning', () => {
  it('validates leap days and bounded four-digit years without local timezone conversion', () => {
    expect(parseDay('2028-02-29')).not.toBeNull();
    for (const day of [
      '2027-02-29',
      '2026-13-01',
      '2026-04-31',
      '0000-01-01',
      '2026-1-01',
      '2026-01-01T00:00:00Z',
    ])
      expect(parseDay(day)).toBeNull();
    expect(parseDay('0001-01-01')?.getUTCFullYear()).toBe(1);
    expect(shiftDay('2026-03-08', 1)).toBe('2026-03-09');
    expect(shiftDay('2026-11-01', 1)).toBe('2026-11-02');
    expect(shiftDay('9999-12-31', 1)).toBeNull();
    expect(shiftDay('0001-01-01', -1)).toBeNull();
    expect(shiftPeriod('2028-01-31', 'month', 1)).toBe('2028-02-01');
  });
  it('builds Monday-first full month and year-crossing week periods', () => {
    expect(calendarDays('2026-11-16', 'month')).toHaveLength(42);
    expect(calendarDays('2026-11-16', 'month')[0]).toBe('2026-10-26');
    expect(calendarDays('2027-01-01', 'week')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    expect(taskTiming('done', '2000-01-01', '2026-11-14')).toBe('completed');
    expect(taskTiming('todo', '2000-01-01', '2026-11-14')).toBe('overdue');
    expect(taskTiming('todo', '2026-11-15', '2026-11-14')).toBe('upcoming');
  });
  it('shares and validates filters and retains project context across view links', () => {
    const params = new URLSearchParams(
      'q=launch&status=todo&priority=high&assignee=2&project=workspace&from=2028-02-28&to=2028-02-29&page=3&task=2',
    );
    expect(readTaskFilters(params).filters).toMatchObject({
      workspace_only: true,
      q: 'launch',
      status: 'todo',
      priority: 'high',
      assignee_id: '2',
      due_from: '2028-02-28',
      due_to: '2028-02-29',
    });
    const link = taskViewUrl('calendar', params, '/projects/10');
    expect(link).toContain('tab=tasks');
    expect(link).toContain('view=calendar');
    expect(link).not.toContain('page=');
    expect(link).not.toContain('task=');
    expect(
      readTaskFilters(new URLSearchParams('from=2028-03-01&to=2028-02-29')).error,
    ).toBeTruthy();
  });
  it('loads tasks beyond the first page and rejects repeated pages or cancellation', async () => {
    rows = Array.from({ length: 205 }, (_, i) => ({ ...baseTask, id: i + 1 }));
    expect(await loadCalendarTasks({})).toHaveLength(205);
    expect(api.tasks).toHaveBeenCalledWith(expect.objectContaining({ offset: 200 }), undefined);
    vi.mocked(api.tasks).mockResolvedValue(rows.slice(0, 100));
    await expect(loadCalendarTasks({})).rejects.toThrow('Refresh the calendar');
    const controller = new AbortController();
    controller.abort();
    await expect(loadCalendarTasks({}, controller.signal)).rejects.toThrow();
  });
});

describe('integrated calendar', () => {
  it('refreshes cached task details before editing and preserves an unsaved date during background refresh', async () => {
    const client = mount();
    await screen.findByRole('button', { name: 'Open task: Plan launch' });
    client.setQueryData(['tenant', 1, 'task', 1], { ...baseTask, description: 'Old context' });
    await userEvent.click(screen.getByRole('button', { name: 'Open task: Plan launch' }));
    expect(await screen.findByLabelText(/Description/)).toHaveValue('Preserve context');
    await userEvent.clear(screen.getByLabelText(/Due date/));
    await userEvent.type(screen.getByLabelText(/Due date/), '2026-11-21');
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['tenant', 1, 'task', 1] });
    });
    expect(screen.getByLabelText(/Due date/)).toHaveValue('2026-11-21');
  });
  it('places tasks by date, separates undated tasks and marks completed work', async () => {
    mount();
    const task = await screen.findByRole('button', { name: 'Open task: Plan launch' });
    expect(task.closest('[role="gridcell"]')).toHaveAttribute('aria-label', 'November 16, 2026');
    expect(
      within(screen.getByRole('region', { name: 'Tasks without due dates' })).getByRole('button', {
        name: 'Open task: Unscheduled idea',
      }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Open task: Finished work' }).closest('li'),
    ).toHaveClass('calendar-completed');
    expect(screen.getAllByRole('gridcell')).toHaveLength(42);
  });
  it('navigates month, week, Today, and keyboard days', async () => {
    mount();
    await screen.findByRole('button', { name: 'Open task: Plan launch' });
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByRole('heading', { name: 'December 2026' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    await userEvent.click(screen.getByRole('button', { name: 'Week' }));
    expect(screen.getAllByRole('gridcell')).toHaveLength(7);
    await userEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getByRole('button', { name: 'Monday, November 2, 2026' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    const day = screen.getByRole('button', { name: 'Monday, October 26, 2026' });
    day.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Tuesday, October 27, 2026' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(screen.getByLabelText('Go to date')).toHaveValue(utcToday());
  });
  it('marks overdue tasks and keeps shared filters when switching views', async () => {
    mount('/calendar?date=2000-01-01&project=workspace&priority=high');
    expect(
      (await screen.findByRole('button', { name: 'Open task: Overdue work' })).closest('li'),
    ).toHaveClass('calendar-overdue');
    await userEvent.click(screen.getByRole('link', { name: 'Board' }));
    expect(screen.getByLabelText('Filter priority')).toHaveValue('high');
    expect(screen.getByLabelText('Filter project')).toHaveValue('workspace');
    await userEvent.click(screen.getByRole('link', { name: 'List' }));
    expect(await screen.findByRole('button', { name: 'Open task: Plan launch' })).toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'Calendar' }));
    expect(await screen.findByRole('button', { name: 'Open task: Overdue work' })).toBeVisible();
  });
  it('persists scheduling through the editor while preserving all metadata and refreshing views', async () => {
    const update = vi.spyOn(api, 'updateTask').mockImplementation(async (id, body) => {
      rows = rows.map((t) => (t.id === id ? { ...t, ...body } : t));
      return rows.find((t) => t.id === id)!;
    });
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Open task: Plan launch' }));
    await screen.findByLabelText(/Due date/);
    await userEvent.clear(screen.getByLabelText(/Due date/));
    await userEvent.type(screen.getByLabelText(/Due date/), '2026-11-20');
    await userEvent.click(screen.getByRole('button', { name: 'Save task' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(update).toHaveBeenCalledWith(1, {
      title: baseTask.title,
      description: baseTask.description,
      status: 'in_progress',
      priority: 'high',
      category_id: 3,
      due_date: '2026-11-20',
    });
    expect(rows[0].assignee_id).toBe(2);
    expect(
      (await screen.findByRole('button', { name: 'Open task: Plan launch' })).closest(
        '[role="gridcell"]',
      ),
    ).toHaveAttribute('aria-label', 'November 20, 2026');
    await userEvent.click(screen.getByRole('link', { name: 'List' }));
    expect(await screen.findByText('Nov 20')).toBeVisible();
  });
  it('leaves dates unchanged when persistence fails and shows the server error', async () => {
    vi.spyOn(api, 'updateTask').mockRejectedValue(new ApiError(409, 'Project is archived'));
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Open task: Plan launch' }));
    await screen.findByLabelText(/Due date/);
    await userEvent.clear(screen.getByLabelText(/Due date/));
    await userEvent.type(screen.getByLabelText(/Due date/), '2026-11-20');
    await userEvent.click(screen.getByRole('button', { name: 'Save task' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Project is archived');
    expect(
      document.querySelector('[data-task-id="1"]')?.closest('[role="gridcell"]'),
    ).toHaveAttribute('aria-label', 'November 16, 2026');
    expect(rows[0].due_date).toBe('2026-11-16');
  });
  it('preselects a calendar day for new tasks and protects non-owner and archived edits', async () => {
    mount('/calendar?date=2026-11-16', undefined, 3);
    await userEvent.click(await screen.findByRole('button', { name: 'Open task: Plan launch' }));
    expect(await screen.findByLabelText(/Due date/)).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save task' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    await userEvent.click(screen.getByRole('button', { name: 'New task on 2026-11-19' }));
    expect(await screen.findByLabelText(/Due date/)).toHaveValue('2026-11-19');
  });
  it('keeps project scope across all three views and renders archived projects read only', async () => {
    const archived: Project = { ...project, status: 'archived', archived_at: stamp };
    vi.mocked(api.project).mockResolvedValue(archived);
    rows = [{ ...baseTask, project_id: 10, ever_project_linked: true }];
    mount('/projects/10?tab=tasks&view=calendar&date=2026-11-16', archived);
    await screen.findByRole('button', { name: 'Open task: Plan launch' });
    expect(screen.queryByRole('button', { name: /^New task/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Board' })).toHaveAttribute(
      'href',
      expect.stringContaining('/projects/10?'),
    );
    expect(api.tasks).toHaveBeenCalledWith(
      expect.objectContaining({ project_id: 10, due_from: '2026-10-26' }),
      expect.any(AbortSignal),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Open task: Plan launch' }));
    expect(await screen.findByLabelText(/Due date/)).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Delete task/ })).not.toBeInTheDocument();
  });
  it('hides stale calendar rows after a failed refetch', async () => {
    const client = mount();
    await screen.findByRole('button', { name: 'Open task: Plan launch' });
    vi.mocked(api.tasks).mockRejectedValue(new ApiError(500, 'Calendar unavailable'));
    await client.invalidateQueries({ queryKey: ['tenant', 1, 'tasks'] });
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Open task: Plan launch' }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent('Calendar unavailable');
  });
  it('validates reversed date ranges before fetching tasks', async () => {
    mount('/calendar?from=2026-11-20&to=2026-11-01');
    expect(await screen.findByRole('alert')).toHaveTextContent('start must be on or before');
    expect(api.tasks).not.toHaveBeenCalled();
  });
});
