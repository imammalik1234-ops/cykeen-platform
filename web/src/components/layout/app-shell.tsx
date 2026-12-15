import { type FormEvent } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { NotificationBell } from '@/features/notifications/notification-centre';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { AccountMenu } from './account-menu';
import { SidebarContent } from './sidebar';
import { WorkspaceSwitcher } from './workspace-switcher';
import { LocationContext } from './location-context';
import { MobileNavigation } from './mobile-navigation';

export function AppShell() {
  const { workspace } = useWorkspace();
  const location = useLocation();
  const navigate = useNavigate();
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get('q') || '').trim();
    navigate(`/tasks${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  }
  return (
    <div className="app-root">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <aside className="app-sidebar" aria-label="Workspace navigation">
        <SidebarContent />
      </aside>
      <div className="app-body">
        <header className="app-header">
          <MobileNavigation key={location.key} />
          <div className="header-context">
            <WorkspaceSwitcher />
            <LocationContext />
          </div>
          <form className="header-search" role="search" onSubmit={search}>
            <Search size={16} aria-hidden="true" />
            <input name="q" aria-label="Search tasks" placeholder="Search tasks…" maxLength={200} />
          </form>
          <div className="header-actions">
            <NotificationBell key={workspace?.id} />
            <AccountMenu />
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="app-main" key={workspace?.id}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
