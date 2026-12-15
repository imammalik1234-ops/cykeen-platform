import { useState, type FormEvent } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Dialog } from 'radix-ui';
import { Menu, Search } from 'lucide-react';
import { NotificationBell } from '@/features/notifications/notification-centre';
import { Button, IconButton } from '@/components/ui/button';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { AccountMenu } from './account-menu';
import { SidebarContent } from './sidebar';
import { pageContext } from './navigation';

export function AppShell() {
  const { workspace, workspaces, selectWorkspace } = useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const context = pageContext(location.pathname);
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
          <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
            <Dialog.Trigger asChild>
              <IconButton variant="ghost" className="mobile-menu" aria-label="Open navigation">
                <Menu />
              </IconButton>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="mobile-overlay" />
              <Dialog.Content className="mobile-sidebar">
                <Dialog.Title className="sr-only">Navigation</Dialog.Title>
                <Dialog.Description className="sr-only">
                  Navigate your workspace. Escape closes navigation.
                </Dialog.Description>
                <SidebarContent close={() => setMobileOpen(false)} />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <div className="header-context">
            {workspaces.length > 1 ? (
              <label className="workspace-select-label">
                <span className="sr-only">Workspace</span>
                <select
                  aria-label="Workspace"
                  value={workspace?.id ?? ''}
                  onChange={(event) => void selectWorkspace(Number(event.target.value))}
                >
                  {workspaces.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span className="header-space" title={workspace?.name}>
                {workspace?.name}
              </span>
            )}
            <nav aria-label="Current location">
              <strong>{context}</strong>
            </nav>
          </div>
          <form className="header-search" role="search" onSubmit={search}>
            <Search size={16} aria-hidden="true" />
            <input name="q" aria-label="Search tasks" placeholder="Search tasks…" maxLength={200} />
          </form>
          <div className="header-actions">
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="mobile-search"
              aria-label="Search tasks"
            >
              <Link to="/tasks">
                <Search />
              </Link>
            </Button>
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
