import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';

export function useTaskDirectory() {
  const { workspace } = useWorkspace();
  const categories = useQuery({
    queryKey: workspaceQueryKey(workspace, 'categories'),
    queryFn: ({ signal }) => api.categories(signal),
    staleTime: 60_000,
  });
  const team = useQuery({
    queryKey: workspaceQueryKey(workspace, 'team'),
    queryFn: ({ signal }) => api.team(signal),
    staleTime: 30_000,
  });
  return { categories, team };
}
export function useRefreshWork() {
  const client = useQueryClient();
  const { workspace } = useWorkspace();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'tasks') }),
      client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'task') }),
      client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'analytics') }),
      client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'activity') }),
      client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'team') }),
      client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'project') }),
      client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'projects') }),
    ]);
}
