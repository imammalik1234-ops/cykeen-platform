import { useState, type FormEvent } from 'react';
import type { Project, ProjectCreate, ProjectSettings } from '@/lib/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function ProjectForm({
  project,
  submit,
  onCancel,
}: {
  project?: Project;
  submit: (body: ProjectCreate & ProjectSettings) => Promise<void>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(project?.name || '');
  const [description, setDescription] = useState(project?.description || '');
  const [visibility, setVisibility] = useState<Project['access_mode']>('workspace');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault();
    const normalized = name.replace(/\s+/g, ' ').trim();
    if (!normalized || normalized.length > 120 || description.length > 4000) {
      setError(
        'Enter a project name (1–120 characters) and description of up to 4,000 characters.',
      );
      return;
    }
    setPending(true);
    setError('');
    try {
      await submit({ name: normalized, description, access_mode: visibility });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save project.');
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="task-form" onSubmit={save}>
      <fieldset disabled={pending}>
        <div className="field">
          <label htmlFor="project-name">Project name</label>
          <Input
            id="project-name"
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="project-description">Description</label>
          <textarea
            id="project-description"
            rows={4}
            maxLength={4000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <p className="field-hint">{description.length}/4000 characters</p>
        </div>
        {!project && (
          <div className="field">
            <label htmlFor="project-visibility">Visibility</label>
            <select
              id="project-visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as Project['access_mode'])}
            >
              <option value="workspace">Workspace — all workspace members</option>
              <option value="restricted">
                Restricted — project members and workspace administrators
              </option>
            </select>
          </div>
        )}
      </fieldset>
      {error && (
        <p className="feedback feedback-danger" role="alert">
          {error}
        </p>
      )}
      <div className="editor-actions">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        )}
        <Button disabled={pending} type="submit">
          {pending ? 'Saving…' : project ? 'Save project' : 'Create project'}
        </Button>
      </div>
    </form>
  );
}
