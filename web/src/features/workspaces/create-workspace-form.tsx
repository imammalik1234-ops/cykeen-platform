import { useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, LoaderCircle } from 'lucide-react';
import { api } from '@/lib/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useWorkspace } from './workspace-context';

/** Shared by first-workspace onboarding and the shell's additional-workspace dialog. */
export function CreateWorkspaceForm({ onCreated }: { onCreated?: () => void }) {
  const id = useId();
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
      onCreated?.();
      navigate('/');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Workspace could not be created.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      <div className="field">
        <label htmlFor={id}>Workspace name</label>
        <Input
          id={id}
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
  );
}
