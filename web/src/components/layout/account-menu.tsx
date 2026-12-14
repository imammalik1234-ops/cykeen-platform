import { useState } from 'react';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import { ArrowUpRight, ChevronDown, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/features/auth/auth-context';
import { config } from '@/lib/config';
import { initials } from '@/features/tasks/task-meta';
import { Button } from '@/components/ui/button';

export function AccountMenu() {
  const { session, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function signOut() {
    setBusy(true);
    setError('');
    try {
      await logout();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign out.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="account-trigger" aria-label="Account menu">
          <span className="avatar avatar-coral">{initials(session?.user.email || 'C')}</span>
          <span className="account-address">{session?.user.email}</span>
          <ChevronDown size={14} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={12}>
          <DropdownMenuLabel className="menu-identity">
            <span className="eyebrow">SIGNED IN AS</span>
            <strong>{session?.user.email}</strong>
            <small>
              <ShieldCheck size={13} />
              {session?.user.role === 'admin' ? 'Administrator' : 'Member'}
            </small>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <a href={config.legacyUrl}>
              <ArrowUpRight size={16} /> Open legacy client
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem disabled={busy} onSelect={() => void signOut()}>
            <LogOut size={16} />
            {busy ? 'Signing out…' : 'Sign out'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {error && (
        <div className="logout-error" role="alert">
          {error}
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void signOut()}>
            Retry sign out
          </Button>
        </div>
      )}
    </>
  );
}
