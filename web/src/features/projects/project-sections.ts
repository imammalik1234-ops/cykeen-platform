import type { Project, Workspace } from '@/lib/api/client';
import { projectPermissions } from './queries';

export function projectSections(project: Project, workspace: Workspace | null) {
  return [
    { id: 'overview', label: 'Overview' },
    { id: 'tasks', label: 'Tasks' },
    { id: 'members', label: 'Members' },
    { id: 'activity', label: 'Activity' },
    { id: 'ai', label: 'Intelligence' },
    ...(projectPermissions(project, workspace).settings
      ? [{ id: 'settings', label: 'Settings' }]
      : []),
  ];
}
