import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type Project, type Workspace } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';

export function projectPermissions(project: Project, workspace: Workspace | null) {
  const admin = !!workspace && (workspace.is_owner || workspace.role === 'admin');
  const settings = admin || project.effective_role === 'owner';
  return {
    settings,
    manage: settings || project.effective_role === 'manager',
    active: project.status === 'active',
  };
}

export function useProject(id: number) {
  const { workspace } = useWorkspace();
  const client = useQueryClient();
  const key = workspaceQueryKey(workspace, 'project', id);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api.project(id, signal),
    enabled: Number.isSafeInteger(id) && id > 0,
    refetchInterval: 30_000,
  });
  useEffect(() => {
    if (!(query.error instanceof ApiError) || ![403, 404].includes(query.error.status)) return;
    // Retain the failed authorization query so stale data cannot remount children.
    // Drop project details and task/history caches, preserving workspace discovery.
    const predicate = (entry: { queryKey: readonly unknown[] }) => {
      const k = entry.queryKey;
      return (
        k[0] === 'tenant' &&
        k[1] === workspace?.id &&
        ((k[2] === 'project' && k[3] === id && k.length > 4) ||
          [
            'tasks',
            'task',
            'comments',
            'activity',
            'analytics',
            'notifications',
            'mention-candidates',
          ].includes(String(k[2])))
      );
    };
    void client.cancelQueries({ predicate }).then(async () => {
      client.removeQueries({
        predicate: (entry) => predicate(entry) && entry.queryKey[2] === 'project',
      });
      // Active observers must receive an empty/loading state, then a fresh
      // authorized response; removing their cache alone can leave stale rows.
      await client.resetQueries({
        predicate: (entry) => predicate(entry) && entry.queryKey[2] !== 'project',
      });
    });
    void client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'projects') });
  }, [query.error, client, id, workspace]);
  return query;
}

export function useRefreshProjects() {
  const { workspace } = useWorkspace();
  const client = useQueryClient();
  return () =>
    Promise.all(
      ['project', 'projects', 'tasks', 'task', 'analytics', 'activity', 'comments'].map((part) =>
        client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, part) }),
      ),
    );
}

export function useProjectMutation<T>(action: (input: T) => Promise<unknown>) {
  const refresh = useRefreshProjects();
  return useMutation({ mutationFn: action, onSuccess: refresh, onError: refresh });
}

export function useProjectMembers(id: number) {
  const { workspace } = useWorkspace();
  return useQuery({
    queryKey: workspaceQueryKey(workspace, 'project', id, 'members'),
    queryFn: ({ signal }) => api.projectMembers(id, signal),
    enabled: id > 0,
  });
}
