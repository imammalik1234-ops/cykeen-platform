import {
  CalendarDays,
  Columns3,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  ListTodo,
  Settings2,
  Sparkles,
} from 'lucide-react';

export const navigationGroups = [
  {
    label: 'Workspace',
    links: [
      { to: '/', label: 'Overview', icon: LayoutDashboard },
      { to: '/tasks', label: 'Tasks', icon: ListTodo },
      { to: '/board', label: 'Board', icon: Columns3 },
      { to: '/calendar', label: 'Calendar', icon: CalendarDays },
      { to: '/notifications', label: 'Inbox', icon: Inbox },
    ],
  },
  {
    label: 'Plan & deliver',
    links: [
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      { to: '/ai', label: 'Intelligence', icon: Sparkles },
    ],
  },
];

export const settingsLink = {
  to: '/settings/workspace',
  label: 'Workspace settings',
  icon: Settings2,
};

export function pageContext(pathname: string) {
  if (/^\/projects\/[^/]+\/?$/.test(pathname)) return 'Project';
  if (pathname === '/invitations/accept') return 'Accept invitation';
  return (
    [...navigationGroups.flatMap((group) => group.links), settingsLink].find(
      ({ to }) => pathname === to || (to !== '/' && pathname.startsWith(`${to}/`)),
    )?.label || 'Workspace'
  );
}
