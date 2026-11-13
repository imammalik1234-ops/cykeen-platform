import type { Workspace } from '@/lib/api/client';

export function workspaceQueryKey(workspace: Workspace | null, ...key: unknown[]) {
  return ['tenant', workspace?.id ?? null, ...key] as const;
}
