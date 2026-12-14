import { useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Dialog } from 'radix-ui';
import {
  ArrowUpRight,
  CircleCheck,
  CalendarDays,
  Bell,
  Columns3,
  FolderKanban,
  LayoutDashboard,
  ListTodo,
  Menu,
  MoveUpRight,
  Search,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import { NotificationBell } from '@/features/notifications/notification-centre';
import { Brand } from './brand';
import { AccountMenu } from './account-menu';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { config } from '@/lib/config';
import { initials } from '@/features/tasks/task-meta';
import { useWorkspace } from '@/features/workspaces/workspace-context';

const links = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/tasks', label: 'My tasks', icon: ListTodo },
  { to: '/board', label: 'Board', icon: Columns3 },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/ai', label: 'CYKEEN AI', icon: Sparkles },
];

function SidebarContent({ close }: { close?: () => void }) {
  const { session } = useAuth();
  const { workspace } = useWorkspace();
  return (
    <>
      <div className="sidebar-brand">
        <Link to="/" aria-label="CYKEEN home" onClick={close}>
          <Brand />
        </Link>
        {close && (
          <Dialog.Close asChild>
            <Button
              className="text-foreground hover:bg-muted"
              variant="ghost"
              size="icon"
              aria-label="Close navigation"
            >
              <X />
            </Button>
          </Dialog.Close>
        )}
      </div>
      <div className="space-identity">
        <span className="space-monogram">{initials(session?.user.email || 'C')}</span>
        <div>
          <strong>{workspace?.name}</strong>
          <small>
            {workspace?.is_owner
              ? 'Workspace owner'
              : workspace?.role === 'admin'
                ? 'Workspace admin'
                : 'Workspace member'}
          </small>
        </div>
      </div>
      <p className="nav-group">YOUR DAY, IN FOCUS</p>
      <nav aria-label="Main navigation">
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to !== '/projects'}
            onClick={close}
            className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
          >
            <Icon size={19} strokeWidth={1.7} />
            {label}
            <span className="nav-indicator" />
          </NavLink>
        ))}
        {(workspace?.is_owner || workspace?.role === 'admin') && (
          <NavLink
            to="/settings/workspace"
            onClick={close}
            className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
          >
            <Settings2 size={19} strokeWidth={1.7} />
            Workspace settings
            <span className="nav-indicator" />
          </NavLink>
        )}
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-note">
          <Sparkles className="note-star" size={28} aria-hidden="true" />
          <p>
            Good things
            <br />
            take <em>focus.</em>
          </p>
          <Link to="/tasks?new=1" onClick={close}>
            Make your next move <ArrowUpRight size={17} />
          </Link>
        </div>
        <a href={config.legacyUrl} className="legacy-link">
          Open legacy client <ArrowUpRight size={15} />
        </a>
        <div className="sidebar-profile">
          <span className="avatar">{initials(session?.user.email || 'C')}</span>
          <div>
            <strong title={session?.user.email}>{session?.user.email}</strong>
            <small>
              <CircleCheck size={11} /> Signed in securely
            </small>
          </div>
        </div>
      </div>
    </>
  );
}

export function AppShell() {
  const { workspace, workspaces, selectWorkspace } = useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const context = location.pathname.startsWith('/projects')
    ? 'Projects'
    : location.pathname === '/board'
      ? 'Board'
      : location.pathname === '/calendar'
        ? 'Calendar'
        : location.pathname === '/notifications'
          ? 'Notifications'
          : location.pathname === '/tasks'
            ? 'My tasks'
            : 'Overview';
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
      <aside className="app-sidebar">
        <SidebarContent />
      </aside>
      <div className="app-body">
        <header className="app-header">
          <div className="header-context">
            <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
              <Dialog.Trigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="mobile-menu"
                  aria-label="Open navigation"
                >
                  <Menu />
                </Button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="mobile-overlay" />
                <Dialog.Content id="app-navigation" className="mobile-sidebar">
                  <Dialog.Title className="sr-only">Navigation</Dialog.Title>
                  <Dialog.Description className="sr-only">
                    Navigate your CYKEEN account.
                  </Dialog.Description>
                  <SidebarContent close={() => setMobileOpen(false)} />
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
            {workspaces.length > 1 ? (
              <label className="header-space workspace-select-label flex items-center gap-2">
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
                <span>/</span>
              </label>
            ) : (
              <span className="header-space">
                {workspace?.name} <span>/</span>
              </span>
            )}
            <strong>{context}</strong>
          </div>
          <form className="header-search" role="search" onSubmit={search}>
            <Search size={16} />
            <input
              name="q"
              aria-label="Search tasks"
              placeholder="Find your next focus…"
              maxLength={200}
            />
            <kbd aria-hidden="true">↵</kbd>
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
            <NotificationBell />
            <AccountMenu />
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="app-main">
          <Outlet />
        </main>
        <footer className="app-footer">
          <span>A little clarity. A lot of possibility.</span>
          <span>
            CYKEEN <MoveUpRight size={13} />
          </span>
        </footer>
      </div>
    </div>
  );
}
