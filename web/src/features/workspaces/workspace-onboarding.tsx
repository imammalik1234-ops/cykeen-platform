import { useLayoutEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, LoaderCircle } from 'lucide-react';
import { api } from '@/lib/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useWorkspace } from './workspace-context';

export function WorkspaceOnboarding() {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const workspaces = useWorkspace();
  const navigate = useNavigate();
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const created = await api.createWorkspace(name);
      await workspaces.refreshWorkspaces();
      await workspaces.selectWorkspace(created.id);
      navigate('/');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Workspace could not be created.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 px-6 py-12">
      <div className="w-full max-w-lg rounded-2xl border bg-card p-7 shadow-sm sm:p-9">
        <span className="mb-4 inline-flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Building2 aria-hidden="true" />
        </span>
        <p className="eyebrow">YOUR SPACE TO BEGIN</p>
        <h1 className="mt-2 text-3xl font-semibold">Create your workspace</h1>
        <p className="mt-2 text-muted-foreground">
          Start a shared space for your priorities. You will be its owner and can invite your team.
        </p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div className="field">
            <label htmlFor="workspace-name">Workspace name</label>
            <Input
              id="workspace-name"
              required
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Product team"
            />
          </div>
          {error && (
            <p role="alert" className="feedback feedback-danger">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy || !name.trim()}>
            {busy ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}
            {busy ? 'Creating workspace…' : 'Create workspace'}
          </Button>
        </form>
        <div className="my-6 border-t" />
        <h2 className="font-semibold">Have an invitation?</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Open your invitation link or paste its token after you sign in.
        </p>
        <Button asChild variant="outline" className="mt-4">
          <Link to="/invitations/accept">Accept an invitation</Link>
        </Button>
      </div>
    </main>
  );
}

export function InvitationAcceptancePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const workspaces = useWorkspace();
  const [token, setToken] = useState(
    () => new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token') || '',
  );
  useLayoutEffect(() => {
    const fragment = new URLSearchParams(location.hash.replace(/^#/, ''));
    const received = fragment.get('token');
    if (!received) return;
    window.history.replaceState(window.history.state, '', location.pathname + location.search);
  }, [location.hash, location.pathname, location.search]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const accepted = await api.acceptInvitation(token.trim());
      setToken('');
      await workspaces.refreshWorkspaces();
      await workspaces.selectWorkspace(accepted.id);
      navigate('/');
    } catch (reason) {
      setToken('');
      setError(reason instanceof Error ? reason.message : 'Invitation could not be accepted.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="flex min-h-svh flex-col items-center justify-center px-6 py-12">
      <section className="w-full max-w-lg rounded-2xl border bg-card p-7 shadow-sm sm:p-9">
        <p className="eyebrow">YOU HAVE A PLACE HERE</p>
        <h1 className="mt-2 text-3xl font-semibold">Accept your invitation</h1>
        <p className="mt-2 text-muted-foreground">
          Sign in with the email address the invitation was issued to. If prompted, paste the
          invitation token shared by your workspace admin.
        </p>
        <form className="mt-6 space-y-4" onSubmit={submit}>
          <div className="field">
            <label htmlFor="invitation-token">Invitation token</label>
            <Input
              id="invitation-token"
              required
              minLength={32}
              maxLength={128}
              value={token}
              onChange={(event) => setToken(event.target.value)}
              autoComplete="off"
            />
          </div>
          {error && (
            <p role="alert" className="feedback feedback-danger">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy || token.trim().length < 32}>
            {busy ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}
            {busy ? 'Accepting invitation…' : 'Join workspace'}
          </Button>
        </form>
      </section>
    </main>
  );
}
