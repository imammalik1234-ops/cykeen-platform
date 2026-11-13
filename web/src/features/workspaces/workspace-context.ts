import { createContext, useContext } from 'react';
import type { Workspace } from '@/lib/api/client';

export type WorkspaceState = {
  workspaces: Workspace[];
  workspace: Workspace | null;
  loading: boolean;
  error: Error | null;
  selectWorkspace: (id: number) => Promise<void>;
  refreshWorkspaces: () => Promise<Workspace[]>;
};

export const WorkspaceContext = createContext<WorkspaceState | null>(null);

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('useWorkspace requires WorkspaceProvider');
  return context;
}
