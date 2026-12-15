import { Link, NavLink } from 'react-router-dom';
import { Dialog } from 'radix-ui';
import { X } from 'lucide-react';
import { IconButton } from '@/components/ui/button';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { initials } from '@/features/tasks/task-meta';
import { Brand } from './brand';
import { navigationGroups, settingsLink } from './navigation';

export function SidebarContent({ close }: { close?: () => void }) {
  const { workspace } = useWorkspace();
  const SettingsIcon = settingsLink.icon;
  return (
    <>
      <div className="sidebar-brand">
        <Link to="/" aria-label="CYKEEN home" onClick={close}>
          <Brand light />
        </Link>
        {close && (
          <Dialog.Close asChild>
            <IconButton variant="ghost" aria-label="Close navigation">
              <X />
            </IconButton>
          </Dialog.Close>
        )}
      </div>
      <div className="space-identity">
        <span className="space-monogram" aria-hidden="true">
          {initials(workspace?.name || 'W')}
        </span>
        <div>
          <strong title={workspace?.name}>{workspace?.name}</strong>
          <small>
            {workspace?.is_owner
              ? 'Workspace owner'
              : workspace?.role === 'admin'
                ? 'Workspace admin'
                : 'Workspace member'}
          </small>
        </div>
      </div>
      <nav className="sidebar-navigation" aria-label="Main navigation">
        {navigationGroups.map((group) => (
          <div className="sidebar-group" key={group.label}>
            <p className="nav-group">{group.label}</p>
            {group.links.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={close}
                className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        ))}
        <div className="sidebar-settings">
          <NavLink
            to={settingsLink.to}
            onClick={close}
            className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
          >
            <SettingsIcon size={18} aria-hidden="true" />
            <span>{settingsLink.label}</span>
          </NavLink>
        </div>
      </nav>
      <div className="sidebar-signature">
        <span aria-hidden="true" /> A shared space to move work forward.
      </div>
    </>
  );
}
