import { useState } from 'react';
import { DropdownMenu } from 'radix-ui';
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
      <DropdownMenu.Root>
        <DropdownMenu.Trigger className="account-trigger" aria-label="Account menu">
          <span className="avatar avatar-coral">{initials(session?.user.email || 'C')}</span>
          <span className="account-address">{session?.user.email}</span>
          <ChevronDown size={14} />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="dropdown-content" align="end" sideOffset={12}>
            <DropdownMenu.Label className="menu-identity">
              <span className="eyebrow">SIGNED IN AS</span>
              <strong>{session?.user.email}</strong>
              <small>
                <ShieldCheck size={13} />
                {session?.user.role === 'admin' ? 'Administrator' : 'Member'}
              </small>
            </DropdownMenu.Label>
            <DropdownMenu.Separator />
            <DropdownMenu.Item asChild>
              <a href={config.legacyUrl}>
                <ArrowUpRight size={16} /> Open legacy client
              </a>
            </DropdownMenu.Item>
            <DropdownMenu.Item disabled={busy} onSelect={() => void signOut()}>
              <LogOut size={16} />
              {busy ? 'Signing out…' : 'Sign out'}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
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
