import type { components, paths } from '@/types/api.generated';

export type AuthSession = components['schemas']['AuthSession'];
export type Credentials = components['schemas']['Credentials'];
export type PublicUser = components['schemas']['PublicUser'];
export type Task = components['schemas']['PublicTask'];
export type TaskInput = components['schemas']['TaskInput'];
export type TaskStatus = Task['status'];
export type TaskPriority = Task['priority'];
export type Category = components['schemas']['PublicCategory'];
export type Workspace = components['schemas']['PublicWorkspace'];
export type WorkspaceMember = {
  user_id: number;
  email: string;
  role: 'admin' | 'member';
  is_owner: boolean;
  joined_at: string;
};
export type WorkspaceInvitation = {
  id: number;
  workspace_id: number;
  invitee_email: string;
  role: 'admin' | 'member';
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
};
export type CreatedWorkspaceInvitation = WorkspaceInvitation & { invitation_token: string };
export type Analytics = components['schemas']['Analytics'];
export type Notification = components['schemas']['PublicNotification'];
export type Mention = components['schemas']['PublicMention'];
export type Comment = components['schemas']['PublicComment'];
export type Activity = components['schemas']['PublicActivity'];
export type TaskFilters = NonNullable<paths['/api/tasks']['get']['parameters']['query']>;
export type Project = components['schemas']['PublicProject'];
export type ProjectMember = components['schemas']['PublicProjectMember'];
export type ProjectEvent = components['schemas']['PublicProjectEvent'];
export type ProjectCreate = components['schemas']['ProjectCreate'];
export type ProjectSettings = components['schemas']['ProjectSettingsInput'];
export type ProjectRole = components['schemas']['ProjectMemberRoleInput']['role'];
export type AIStatus = components['schemas']['AIStatus'];
export type AIUsage = components['schemas']['AIUsageSummary'];
export type AIProposal = components['schemas']['PublicProposal'];
export type ProposedTask = components['schemas']['ProposedTask'];
export type AIIntelligence = components['schemas']['Intelligence'];
export type AIConversation = components['schemas']['PublicConversation'];
export type AIMessage = components['schemas']['PublicMessage'];
export type AIPlanRequest = components['schemas']['PlanRequest'];

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function errorDetail(data: unknown): string | undefined {
  if (!data || typeof data !== 'object' || !('detail' in data)) return;
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) {
    return (
      data.detail
        .map((item: unknown) =>
          item && typeof item === 'object' && 'msg' in item && typeof item.msg === 'string'
            ? item.msg
            : '',
        )
        .filter(Boolean)
        .join('; ') || undefined
    );
  }
}

export function createApi(fetcher: typeof fetch = (...args) => fetch(...args)) {
  let csrfToken = '';
  let workspaceId: number | null = null;
  async function request<T>(
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    body?: unknown,
    signal?: AbortSignal,
    authenticated = false,
    tenantScoped = false,
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const requestWorkspaceId = workspaceId;
    if (tenantScoped) {
      if (workspaceId === null) throw new ApiError(409, 'Choose a workspace before continuing.');
      headers['X-Workspace-ID'] = String(workspaceId);
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (authenticated && method !== 'GET') {
      if (!csrfToken) throw new ApiError(403, 'Your session is not ready. Refresh and try again.');
      headers['X-CSRF-Token'] = csrfToken;
    }
    let response: Response;
    try {
      response = await fetcher(path, {
        method,
        headers,
        credentials: 'same-origin',
        signal,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (error) {
      if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError')
        throw error;
      throw new ApiError(0, 'Cannot reach CYKEEN. Check your connection and try again.');
    }
    const data: unknown =
      response.status === 204 ? undefined : await response.json().catch(() => undefined);
    if (!response.ok) {
      if (response.status === 401 && authenticated)
        window.dispatchEvent(new Event('cykeen:session-expired'));
      if (response.status === 404 && tenantScoped && requestWorkspaceId !== null)
        window.dispatchEvent(
          new CustomEvent('cykeen:workspace-access-check', {
            detail: { workspaceId: requestWorkspaceId },
          }),
        );
      throw new ApiError(
        response.status,
        errorDetail(data) || `Request failed (${response.status}). Please try again.`,
      );
    }
    if (response.status !== 204 && data === undefined)
      throw new ApiError(
        response.status,
        'The server returned an unreadable response. Please try again.',
      );
    if (tenantScoped && workspaceId !== requestWorkspaceId)
      throw new ApiError(409, 'Workspace changed. Please try again in the selected workspace.');
    // Response types come from FastAPI's generated OpenAPI contract.
    return data as T;
  }
  return {
    setCsrf(token: string) {
      csrfToken = token;
    },
    setWorkspace(id: number | null) {
      workspaceId = id;
    },
    aiStatus: (signal?: AbortSignal) =>
      request<AIStatus>('/api/ai/status', 'GET', undefined, signal, true, true),
    aiUsage: (signal?: AbortSignal) =>
      request<AIUsage>('/api/ai/usage', 'GET', undefined, signal, true, true),
    aiPlans: (projectId: number, before?: number, signal?: AbortSignal) =>
      request<AIProposal[]>(
        `/api/ai/projects/${projectId}/plans?limit=20${before ? `&before=${before}` : ''}`,
        'GET',
        undefined,
        signal,
        true,
        true,
      ),
    aiPlan: (id: number, signal?: AbortSignal) =>
      request<AIProposal>(`/api/ai/plans/${id}`, 'GET', undefined, signal, true, true),
    generateAIPlan: (projectId: number, body: AIPlanRequest) =>
      request<AIProposal>(
        `/api/ai/projects/${projectId}/plans`,
        'POST',
        body,
        undefined,
        true,
        true,
      ),
    approveAIPlan: (id: number, tasks: ProposedTask[]) =>
      request<AIProposal>(`/api/ai/plans/${id}/approve`, 'POST', { tasks }, undefined, true, true),
    aiIntelligence: (projectId: number) =>
      request<AIIntelligence>(
        `/api/ai/projects/${projectId}/intelligence`,
        'POST',
        {},
        undefined,
        true,
        true,
      ),
    aiConversations: (projectId?: number, before?: number, signal?: AbortSignal) => {
      const params = new URLSearchParams({ limit: '20' });
      if (projectId) params.set('project_id', String(projectId));
      if (before) params.set('before', String(before));
      return request<AIConversation[]>(
        `/api/ai/conversations?${params}`,
        'GET',
        undefined,
        signal,
        true,
        true,
      );
    },
    createAIConversation: (projectId?: number) =>
      request<AIConversation>(
        '/api/ai/conversations',
        'POST',
        { project_id: projectId || null },
        undefined,
        true,
        true,
      ),
    aiMessages: (id: number, signal?: AbortSignal) =>
      request<AIMessage[]>(
        `/api/ai/conversations/${id}/messages`,
        'GET',
        undefined,
        signal,
        true,
        true,
      ),
    sendAIMessage: (id: number, question: string, requestId: string) =>
      request<AIMessage>(
        `/api/ai/conversations/${id}/messages`,
        'POST',
        { question, request_id: requestId },
        undefined,
        true,
        true,
      ),
    deleteAIConversation: (id: number) =>
      request<void>(`/api/ai/conversations/${id}`, 'DELETE', undefined, undefined, true, true),
    restore: (signal?: AbortSignal) =>
      request<AuthSession>('/api/auth/me', 'GET', undefined, signal),
    login: (body: Credentials) => request<AuthSession>('/api/auth/login', 'POST', body),
    register: (body: Credentials) => request<PublicUser>('/api/auth/register', 'POST', body),
    logout: () => request<void>('/api/auth/logout', 'POST', undefined, undefined, true),
    workspaces: (signal?: AbortSignal) =>
      request<Workspace[]>('/api/workspaces', 'GET', undefined, signal, true),
    createWorkspace: (name: string) =>
      request<Workspace>('/api/workspaces', 'POST', { name }, undefined, true),
    updateWorkspace: (id: number, body: { name?: string; slug?: string }) =>
      request<Workspace>(`/api/workspaces/${id}`, 'PATCH', body, undefined, true),
    members: (id: number, signal?: AbortSignal) =>
      request<WorkspaceMember[]>(`/api/workspaces/${id}/members`, 'GET', undefined, signal, true),
    invitations: (id: number, signal?: AbortSignal) =>
      request<WorkspaceInvitation[]>(
        `/api/workspaces/${id}/invitations`,
        'GET',
        undefined,
        signal,
        true,
      ),
    createInvitation: (id: number, email: string, role: 'admin' | 'member') =>
      request<CreatedWorkspaceInvitation>(
        `/api/workspaces/${id}/invitations`,
        'POST',
        { email, role },
        undefined,
        true,
      ),
    revokeInvitation: (workspaceId: number, invitationId: number) =>
      request<WorkspaceInvitation>(
        `/api/workspaces/${workspaceId}/invitations/${invitationId}`,
        'DELETE',
        undefined,
        undefined,
        true,
      ),
    changeMemberRole: (workspaceId: number, userId: number, role: 'admin' | 'member') =>
      request<WorkspaceMember>(
        `/api/workspaces/${workspaceId}/members/${userId}`,
        'PATCH',
        { role },
        undefined,
        true,
      ),
    removeMember: (workspaceId: number, userId: number, transfer_owned_tasks_to?: number) =>
      request<void>(
        `/api/workspaces/${workspaceId}/members/${userId}`,
        'DELETE',
        { transfer_owned_tasks_to },
        undefined,
        true,
      ),
    transferOwnership: (workspaceId: number, new_owner_user_id: number) =>
      request<Workspace>(
        `/api/workspaces/${workspaceId}/ownership-transfer`,
        'POST',
        { new_owner_user_id },
        undefined,
        true,
      ),
    leaveWorkspace: (workspaceId: number, transfer_owned_tasks_to?: number) =>
      request<void>(
        `/api/workspaces/${workspaceId}/leave`,
        'POST',
        { transfer_owned_tasks_to },
        undefined,
        true,
      ),
    acceptInvitation: (token: string) =>
      request<Workspace>('/api/invitations/accept', 'POST', { token }, undefined, true),
    analytics: (signal?: AbortSignal) =>
      request<Analytics>('/api/analytics', 'GET', undefined, signal, true, true),
    projects: (offset = 0, signal?: AbortSignal) =>
      request<Project[]>(
        `/api/projects?limit=100&offset=${offset}`,
        'GET',
        undefined,
        signal,
        true,
        true,
      ),
    project: (id: number, signal?: AbortSignal) =>
      request<Project>(`/api/projects/${id}`, 'GET', undefined, signal, true, true),
    createProject: (body: ProjectCreate) =>
      request<Project>('/api/projects', 'POST', body, undefined, true, true),
    updateProject: (id: number, body: ProjectSettings) =>
      request<Project>(`/api/projects/${id}`, 'PATCH', body, undefined, true, true),
    projectVisibility: (id: number, access_mode: Project['access_mode']) =>
      request<Project>(
        `/api/projects/${id}/access-mode`,
        'PATCH',
        { access_mode },
        undefined,
        true,
        true,
      ),
    projectLifecycle: (id: number, action: 'archive' | 'restore') =>
      request<Project>(`/api/projects/${id}/${action}`, 'POST', {}, undefined, true, true),
    projectMembers: (id: number, signal?: AbortSignal) =>
      request<ProjectMember[]>(`/api/projects/${id}/members`, 'GET', undefined, signal, true, true),
    addProjectMember: (id: number, user_id: number, role: ProjectRole) =>
      request<ProjectMember>(
        `/api/projects/${id}/members`,
        'POST',
        { user_id, role },
        undefined,
        true,
        true,
      ),
    changeProjectRole: (id: number, userId: number, role: ProjectRole) =>
      request<ProjectMember>(
        `/api/projects/${id}/members/${userId}`,
        'PATCH',
        { role },
        undefined,
        true,
        true,
      ),
    removeProjectMember: (id: number, userId: number) =>
      request<void>(
        `/api/projects/${id}/members/${userId}`,
        'DELETE',
        undefined,
        undefined,
        true,
        true,
      ),
    projectActivity: (id: number, offset = 0, signal?: AbortSignal) =>
      request<ProjectEvent[]>(
        `/api/projects/${id}/activity?limit=100&offset=${offset}`,
        'GET',
        undefined,
        signal,
        true,
        true,
      ),
    moveTask: (id: number, project_id: number | null) =>
      request<Task>(`/api/tasks/${id}/project`, 'PATCH', { project_id }, undefined, true, true),
    categories: (signal?: AbortSignal) =>
      request<Category[]>('/api/categories', 'GET', undefined, signal, true, true),
    createCategory: (body: components['schemas']['CategoryInput']) =>
      request<Category>('/api/categories', 'POST', body, undefined, true, true),
    team: (signal?: AbortSignal) =>
      request<PublicUser[]>('/api/team', 'GET', undefined, signal, true, true),
    notifications: (
      options: { unread?: boolean; before?: number; limit?: number } = {},
      signal?: AbortSignal,
    ) => {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(options))
        if (value !== undefined) query.set(key, String(value));
      return request<Notification[]>(
        `/api/notifications?${query}`,
        'GET',
        undefined,
        signal,
        true,
        true,
      );
    },
    notificationCount: (signal?: AbortSignal) =>
      request<components['schemas']['NotificationCount']>(
        '/api/notifications/unread-count',
        'GET',
        undefined,
        signal,
        true,
        true,
      ),
    readNotification: (id: number) =>
      request<void>(`/api/notifications/${id}/read`, 'PATCH', {}, undefined, true, true),
    readAllNotifications: (throughId?: number) =>
      request<components['schemas']['NotificationReadResult']>(
        `/api/notifications/read-all${throughId ? `?through_id=${throughId}` : ''}`,
        'PATCH',
        {},
        undefined,
        true,
        true,
      ),
    mentionCandidates: (id: number, q = '', offset = 0, signal?: AbortSignal) =>
      request<PublicUser[]>(
        `/api/tasks/${id}/mention-candidates?${new URLSearchParams({ q, offset: String(offset), limit: '25' })}`,
        'GET',
        undefined,
        signal,
        true,
        true,
      ),
    tasks: (filters: TaskFilters = {}, signal?: AbortSignal) => {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(filters))
        if (value !== undefined && value !== null) query.set(key, String(value));
      return request<Task[]>(`/api/tasks?${query}`, 'GET', undefined, signal, true, true);
    },
    task: (id: number, signal?: AbortSignal) =>
      request<Task>(`/api/tasks/${id}`, 'GET', undefined, signal, true, true),
    createTask: (body: TaskInput) =>
      request<Task>('/api/tasks', 'POST', body, undefined, true, true),
    updateTask: (id: number, body: TaskInput) =>
      request<Task>(`/api/tasks/${id}`, 'PUT', body, undefined, true, true),
    deleteTask: (id: number) =>
      request<void>(`/api/tasks/${id}`, 'DELETE', undefined, undefined, true, true),
    changeStatus: (id: number, status: TaskStatus) =>
      request<Task>(`/api/tasks/${id}/status`, 'PATCH', { status }, undefined, true, true),
    comments: (id: number, offset = 0, signal?: AbortSignal) =>
      request<Comment[]>(
        `/api/tasks/${id}/comments?limit=100&offset=${offset}`,
        'GET',
        undefined,
        signal,
        true,
        true,
      ),
    activity: (id: number, offset = 0, signal?: AbortSignal) =>
      request<Activity[]>(
        `/api/tasks/${id}/activity?limit=100&offset=${offset}`,
        'GET',
        undefined,
        signal,
        true,
        true,
      ),
    activityRecord: (id: number, activityId: number, signal?: AbortSignal) =>
      request<Activity>(
        `/api/tasks/${id}/activity/${activityId}`,
        'GET',
        undefined,
        signal,
        true,
        true,
      ),
    comment: (id: number, commentId: number, signal?: AbortSignal) =>
      request<Comment>(
        `/api/tasks/${id}/comments/${commentId}`,
        'GET',
        undefined,
        signal,
        true,
        true,
      ),
    addComment: (id: number, body: string, mentionedUserIds: number[] = []) =>
      request<Comment>(
        `/api/tasks/${id}/comments`,
        'POST',
        { body, ...(mentionedUserIds.length ? { mentioned_user_ids: mentionedUserIds } : {}) },
        undefined,
        true,
        true,
      ),
  };
}

export const api = createApi();
