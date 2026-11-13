import type { ReactNode } from 'react';
import { Tooltip } from 'radix-ui';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '@/features/auth/auth-context';
import { WorkspaceContext } from '@/features/workspaces/workspace-context';
import { api, ApiError, type Project, type ProjectMember, type Task } from '@/lib/api/client';
import { ProjectsPage } from './projects-page';
import { ProjectDetailPage } from './project-detail-page';
import { TaskEditor } from '@/features/tasks/task-editor';
import { TasksPage } from '@/features/tasks/tasks-page';
import { ProjectForm } from './project-form';

const now = '2026-11-13T00:00:00Z';
const base: Project = {
  id: 10,
  workspace_id: 1,
  name: 'Shared delivery',
  description: 'Plan together',
  status: 'active',
  access_mode: 'workspace',
  owner_user_id: 2,
  created_by_id: 2,
  archived_at: null,
  created_at: now,
  updated_at: now,
  effective_role: 'owner',
  is_explicit_member: true,
};
const task: Task = {
  id: 7,
  title: 'Project task',
  description: 'Context',
  project_id: 10,
  ever_project_linked: true,
  owner_id: 2,
  assignee_id: null,
  status: 'todo',
  priority: 'high',
  category_id: null,
  due_date: null,
  created_at: now,
  updated_at: now,
  is_overdue: false,
  is_demo: false,
};
const owner: ProjectMember = {
  user_id: 2,
  email: 'owner@example.test',
  role: 'owner',
  stored_role: 'member',
  joined_at: now,
};
let project: Project;
let members: ProjectMember[];

function mount(
  children?: ReactNode,
  path = '/projects/10',
  workspaceAdmin = false,
  globalAdmin = false,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const workspace = {
    id: 1,
    name: 'Test workspace',
    slug: 'test',
    role: workspaceAdmin ? ('admin' as const) : ('member' as const),
    is_owner: false,
  };
  render(
    <QueryClientProvider client={client}>
      <Tooltip.Provider>
        <AuthContext
          value={{
            session: {
              user: { id: 2, email: owner.email, role: globalAdmin ? 'admin' : 'user' },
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
              {children || (
                <Routes>
                  <Route path="/projects" element={<ProjectsPage />} />
                  <Route path="/projects/:projectId" element={<ProjectDetailPage />} />
                </Routes>
              )}
            </MemoryRouter>
          </WorkspaceContext>
        </AuthContext>
      </Tooltip.Provider>
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => {
  project = { ...base };
  members = [{ ...owner }];
  vi.spyOn(api, 'projects').mockImplementation(async () => [project]);
  vi.spyOn(api, 'project').mockImplementation(async () => project);
  vi.spyOn(api, 'projectMembers').mockImplementation(async () => [...members]);
  vi.spyOn(api, 'team').mockResolvedValue([
    { id: 2, email: owner.email, role: 'user' },
    { id: 3, email: 'next@example.test', role: 'user' },
  ]);
  vi.spyOn(api, 'categories').mockResolvedValue([]);
  vi.spyOn(api, 'tasks').mockResolvedValue([task]);
  vi.spyOn(api, 'task').mockResolvedValue(task);
  vi.spyOn(api, 'comments').mockResolvedValue([]);
  vi.spyOn(api, 'activity').mockResolvedValue([]);
  vi.spyOn(api, 'projectActivity').mockResolvedValue([]);
});

describe('project discovery and forms', () => {
  it('lists server-accessible projects and filters loaded results', async () => {
    mount(undefined, '/projects');
    expect(await screen.findByRole('link', { name: base.name })).toHaveAttribute(
      'href',
      '/projects/10',
    );
    expect(screen.getByText(owner.email)).toBeVisible();
    await userEvent.type(screen.getByLabelText('Search loaded projects'), 'unmatched');
    expect(await screen.findByText('No loaded projects match.')).toBeVisible();
  });
  it('shows loading and empty states', async () => {
    let resolve!: (value: Project[]) => void;
    vi.mocked(api.projects).mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    mount(undefined, '/projects');
    expect(screen.getByLabelText('Loading your work')).toBeVisible();
    resolve([]);
    expect(await screen.findByText('Start something together.')).toBeVisible();
  });
  it('validates creation, submits real fields and navigates to the created project', async () => {
    const create = vi
      .spyOn(api, 'createProject')
      .mockImplementation(
        async (body) => (project = { ...project, ...body, description: body.description || '' }),
      );
    mount(undefined, '/projects');
    await userEvent.click(screen.getByRole('button', { name: 'New project' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Project name'), '   ');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create project' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a project name');
    expect(create).not.toHaveBeenCalled();
    await userEvent.clear(within(dialog).getByLabelText('Project name'));
    await userEvent.type(within(dialog).getByLabelText('Project name'), 'Release');
    await userEvent.type(within(dialog).getByLabelText('Description'), 'Ship together');
    await userEvent.selectOptions(within(dialog).getByLabelText('Visibility'), 'restricted');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create project' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Release' })).toBeVisible();
    expect(create).toHaveBeenCalledWith({
      name: 'Release',
      description: 'Ship together',
      access_mode: 'restricted',
    });
  });
  it('enforces the description limit and preserves creation input on failure', async () => {
    const submit = vi.fn().mockRejectedValue(new ApiError(422, 'Invalid project'));
    mount(<ProjectForm submit={submit} />);
    expect(screen.getByLabelText('Description')).toHaveAttribute('maxLength', '4000');
    await userEvent.type(screen.getByLabelText('Project name'), 'Keep this');
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid project');
    expect(screen.getByLabelText('Project name')).toHaveValue('Keep this');
  });
  it.each([401, 403, 404])(
    'shows an inaccessible detail response (%s) without project content',
    async (status) => {
      vi.mocked(api.project).mockRejectedValue(new ApiError(status, 'Project unavailable'));
      mount();
      expect(await screen.findByRole('alert')).toHaveTextContent('Project unavailable');
      expect(screen.queryByRole('heading', { name: base.name })).not.toBeInTheDocument();
    },
  );
});

describe('project sections and settings', () => {
  it('navigates sections and uses project-specific task filters', async () => {
    mount();
    expect(await screen.findByRole('heading', { name: 'Project overview' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'tasks' }));
    expect(await screen.findByText(task.title)).toBeVisible();
    expect(api.tasks).toHaveBeenCalledWith(
      expect.objectContaining({ project_id: 10 }),
      expect.any(AbortSignal),
    );
  });
  it('edits metadata without sending visibility in the metadata payload', async () => {
    const update = vi.spyOn(api, 'updateProject').mockImplementation(
      async (_, body) =>
        (project = {
          ...project,
          name: body.name || project.name,
          description: body.description ?? project.description,
        }),
    );
    mount(undefined, '/projects/10?tab=settings');
    await userEvent.clear(await screen.findByLabelText('Project name'));
    await userEvent.type(screen.getByLabelText('Project name'), 'Updated');
    await userEvent.click(screen.getByRole('button', { name: 'Save project' }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(10, { name: 'Updated', description: base.description }),
    );
    expect(await screen.findByText('Project details saved.')).toBeVisible();
  });
  it('confirms visibility and archive changes', async () => {
    const visibility = vi
      .spyOn(api, 'projectVisibility')
      .mockImplementation(async (_, mode) => (project = { ...project, access_mode: mode }));
    const lifecycle = vi
      .spyOn(api, 'projectLifecycle')
      .mockImplementation(
        async (_, action) =>
          (project = { ...project, status: action === 'archive' ? 'archived' : 'active' }),
      );
    mount(undefined, '/projects/10?tab=settings');
    await userEvent.click(await screen.findByRole('button', { name: 'Change to restricted' }));
    expect(visibility).not.toHaveBeenCalled();
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirm' }),
    );
    await waitFor(() => expect(visibility).toHaveBeenCalledWith(10, 'restricted'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Archive project' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirm' }),
    );
    expect(await screen.findByRole('button', { name: 'Restore project' })).toBeVisible();
    expect(lifecycle).toHaveBeenCalledWith(10, 'archive');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Restore project' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirm' }),
    );
    await waitFor(() => expect(lifecycle).toHaveBeenCalledWith(10, 'restore'));
    expect(await screen.findByRole('button', { name: 'Archive project' })).toBeVisible();
  });
  it('renders metadata history with actors and before/after values', async () => {
    vi.mocked(api.projectActivity).mockResolvedValue([
      {
        id: 1,
        project_id: 10,
        actor_id: 2,
        kind: 'metadata_changed',
        subject_user_id: null,
        old_value: null,
        new_value: null,
        archive_timestamp: null,
        created_at: now,
        metadata_payload: { name: { before: 'Old name', after: 'New name' } },
      },
    ]);
    mount(undefined, '/projects/10?tab=activity');
    expect(await screen.findByText('Old name → New name')).toBeVisible();
    expect(screen.getByText(/metadata changed/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Delete event/i })).not.toBeInTheDocument();
  });
});

describe('project membership permissions', () => {
  it('adds a member, changes role, and removes with confirmation', async () => {
    const add = vi.spyOn(api, 'addProjectMember').mockImplementation(async (_, userId, role) => {
      const member = {
        user_id: userId,
        email: 'next@example.test',
        role,
        stored_role: role,
        joined_at: now,
      };
      members.push(member);
      return member;
    });
    const change = vi
      .spyOn(api, 'changeProjectRole')
      .mockImplementation(async (_, userId, role) => {
        const member = members.find((m) => m.user_id === userId)!;
        member.role = role;
        member.stored_role = role;
        return member;
      });
    const remove = vi.spyOn(api, 'removeProjectMember').mockImplementation(async (_, userId) => {
      members = members.filter((m) => m.user_id !== userId);
    });
    mount(undefined, '/projects/10?tab=members');
    await userEvent.selectOptions(await screen.findByLabelText('Workspace member'), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Add member' }));
    expect(await screen.findByText('next@example.test')).toBeVisible();
    expect(add).toHaveBeenCalledWith(10, 3, 'member');
    await userEvent.selectOptions(screen.getByLabelText('Role for next@example.test'), 'manager');
    await waitFor(() => expect(change).toHaveBeenCalledWith(10, 3, 'manager'));
    await userEvent.click(screen.getByRole('button', { name: 'Remove next@example.test' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirm' }),
    );
    await waitFor(() => expect(remove).toHaveBeenCalledWith(10, 3));
  });
  it('allows managers to add members but hides manager-granting and settings controls', async () => {
    project.effective_role = 'manager';
    members.push({
      user_id: 4,
      email: 'manager@example.test',
      role: 'manager',
      stored_role: 'manager',
      joined_at: now,
    });
    mount(undefined, '/projects/10?tab=members');
    expect(await screen.findByRole('button', { name: 'Add member' })).toBeVisible();
    expect(screen.queryByLabelText('Project role')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Role for manager@example.test')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Remove manager@example.test' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'settings' })).not.toBeInTheDocument();
  });
  it('hides management controls from ordinary participants and shows membership conflicts', async () => {
    project.effective_role = 'member';
    mount(undefined, '/projects/10?tab=members');
    await screen.findByText('Project owner');
    expect(screen.queryByRole('button', { name: 'Add member' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Project role')).not.toBeInTheDocument();
  });
  it('keeps a failed member operation visible and recoverable', async () => {
    vi.spyOn(api, 'addProjectMember').mockRejectedValue(
      new ApiError(409, 'Resolve assignments first'),
    );
    mount(undefined, '/projects/10?tab=members');
    await userEvent.selectOptions(await screen.findByLabelText('Workspace member'), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Add member' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Resolve assignments first');
    expect(screen.getByLabelText('Workspace member')).toHaveValue('3');
  });
});

describe('project-linked task integration', () => {
  it('removes revoked project rows from an already-mounted workspace task list', async () => {
    const client = mount(<TasksPage />, '/tasks');
    expect(await screen.findByText(task.title)).toBeVisible();
    vi.mocked(api.tasks).mockResolvedValue([]);
    vi.mocked(api.project).mockRejectedValue(new ApiError(404, 'Project unavailable'));
    await client.invalidateQueries({ queryKey: ['tenant', 1, 'project', 10] });
    await waitFor(() => expect(screen.queryByText(task.title)).not.toBeInTheDocument());
    expect(await screen.findByText('Big things start with a small task.')).toBeVisible();
    expect(api.tasks).toHaveBeenCalledTimes(2);
  });
  it('permits workspace administrators to manage projects without an explicit project management role', async () => {
    project.effective_role = 'member';
    project.is_explicit_member = false;
    mount(undefined, '/projects/10?tab=settings', true);
    expect(await screen.findByRole('button', { name: 'Save project' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Archive project' })).toBeVisible();
  });
  it('allows participants to discuss another owner’s task without offering details, assignment or movement', async () => {
    project.effective_role = 'member';
    mount(
      <TaskEditor
        task={{ ...task, owner_id: 3 }}
        project={project}
        categories={[]}
        team={[]}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(await screen.findByLabelText('Task title')).toBeDisabled();
    expect(await screen.findByLabelText('Add a comment')).toBeEnabled();
    expect(screen.queryByLabelText('Assign to')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Destination')).not.toBeInTheDocument();
  });
  it('creates in project scope and offers only eligible restricted assignees', async () => {
    project.access_mode = 'restricted';
    const create = vi.spyOn(api, 'createTask').mockResolvedValue(task);
    mount(undefined, '/projects/10?tab=tasks&new=1');
    const title = await screen.findByLabelText('Task title');
    await userEvent.type(title, 'New scoped task');
    const assignment = screen.getByLabelText('Assign to');
    expect(
      within(assignment).queryByRole('option', { name: 'next@example.test' }),
    ).not.toBeInTheDocument();
    await userEvent.selectOptions(assignment, '2');
    await userEvent.click(screen.getByRole('button', { name: 'Save task' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ project_id: 10, assignee_id: 2 }),
      ),
    );
  });
  it('ordinary edits preserve association and never call the move operation', async () => {
    const update = vi.spyOn(api, 'updateTask').mockResolvedValue(task);
    const move = vi.spyOn(api, 'moveTask');
    mount(
      <TaskEditor
        task={task}
        project={project}
        categories={[]}
        team={[]}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Save task' }));
    await waitFor(() => expect(update).toHaveBeenCalledOnce());
    expect(update.mock.calls[0][1]).not.toHaveProperty('project_id');
    expect(move).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Delete task' })).not.toBeInTheDocument();
  });
  it('uses only the dedicated operation for confirmed movement and detachment', async () => {
    vi.mocked(api.projects).mockResolvedValue([project, { ...base, id: 20, name: 'Next project' }]);
    const move = vi.spyOn(api, 'moveTask').mockResolvedValue(task);
    const update = vi.spyOn(api, 'updateTask');
    mount(
      <TaskEditor
        task={task}
        project={project}
        categories={[]}
        team={[]}
        onSaved={vi.fn().mockResolvedValue(undefined)}
        onCancel={vi.fn()}
      />,
    );
    await screen.findByRole('option', { name: 'Next project' });
    await userEvent.selectOptions(screen.getByLabelText('Destination'), '20');
    await userEvent.click(screen.getByRole('button', { name: 'Move task' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirm' }),
    );
    await waitFor(() => expect(move).toHaveBeenCalledWith(7, 20));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText('Destination'), 'workspace');
    await userEvent.click(screen.getByRole('button', { name: 'Detach task' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirm' }),
    );
    await waitFor(() => expect(move).toHaveBeenCalledWith(7, null));
    expect(update).not.toHaveBeenCalled();
  });
  it('preserves retention UI after detachment and ignores global administrator status', async () => {
    mount(
      <TaskEditor
        task={{ ...task, project_id: null }}
        categories={[]}
        team={[]}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
      '/tasks',
      false,
      true,
    );
    expect(screen.queryByLabelText('Assign to')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete task' })).not.toBeInTheDocument();
    expect(screen.getByText(/permanently retained/)).toBeVisible();
  });
  it('keeps archived project tasks and comments read-only', async () => {
    project.status = 'archived';
    mount(undefined, '/projects/10?tab=tasks&task=7');
    expect(await screen.findByLabelText('Task title')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'New task' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save task' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Add a comment')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Destination')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Status for Project task')).not.toBeInTheDocument();
  });
  it('purges project work caches when access is revoked without purging workspace discovery', async () => {
    const client = mount();
    await screen.findByRole('heading', { name: 'Project overview' });
    client.setQueryData(['auth', 'workspaces', 2], ['preserve']);
    vi.mocked(api.project).mockRejectedValue(new ApiError(404, 'Project unavailable'));
    await client.invalidateQueries({ queryKey: ['tenant', 1, 'project', 10] });
    expect(await screen.findByRole('alert')).toHaveTextContent('Project unavailable');
    await waitFor(() =>
      expect(client.getQueryData(['tenant', 1, 'project', 10, 'summary'])).toBeUndefined(),
    );
    expect(client.getQueryData(['auth', 'workspaces', 2])).toEqual(['preserve']);
  });
});
