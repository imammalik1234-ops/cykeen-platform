import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertDialog } from 'radix-ui';
import { Check, LoaderCircle, Trash2 } from 'lucide-react';
import {
  api,
  type Category,
  type PublicUser,
  type Project,
  type Task,
  type TaskInput,
} from '@/lib/api/client';
import { useAuth } from '@/features/auth/auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { priorities, statuses } from './task-meta';
import { TaskDiscussion } from './task-discussion';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { projectPermissions, useProject, useProjectMembers } from '@/features/projects/queries';
import { TaskProjectMove } from '@/features/projects/task-project-move';
import { ErrorState, PageSkeleton } from '@/components/ui/feedback';

type EditorProps = {
  task?: Task;
  project?: Project;
  categories: Category[];
  team: PublicUser[];
  onSaved: (message: string) => Promise<void>;
  onCancel: () => void;
};

export function TaskEditor(props: EditorProps) {
  const linked = useProject(props.project?.id || props.task?.project_id || 0);
  const project = linked.data || props.project;
  const members = useProjectMembers(project?.access_mode === 'restricted' ? project.id : 0);
  if (props.task?.project_id || props.project) {
    if (linked.isError)
      return <ErrorState error={linked.error} retry={() => void linked.refetch()} />;
    if (!project || (project.access_mode === 'restricted' && members.isPending))
      return <PageSkeleton />;
    if (project.access_mode === 'restricted' && members.isError)
      return <ErrorState error={members.error} retry={() => void members.refetch()} />;
  }
  const eligible =
    project?.access_mode === 'restricted'
      ? props.team.filter((u) => members.data?.some((m) => m.user_id === u.id))
      : props.team;
  return <TaskEditorForm {...props} project={project} team={eligible} />;
}

const schema = z.object({
  title: z.string().trim().min(1, 'Give this task a title.').max(200),
  description: z.string().trim().max(4000),
  status: z.enum(['todo', 'in_progress', 'review', 'done']),
  priority: z.enum(['low', 'medium', 'high', 'critical']),
  category_id: z.string(),
  assignee_id: z.string(),
  due_date: z
    .string()
    .refine(
      (value) =>
        !value ||
        (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
          !Number.isNaN(Date.parse(value)) &&
          new Date(value).toISOString().slice(0, 10) === value),
      'Choose a valid date.',
    ),
});
type Values = z.infer<typeof schema>;

function TaskEditorForm({ task, project, categories, team, onSaved, onCancel }: EditorProps) {
  const { session } = useAuth();
  const { workspace } = useWorkspace();
  const isAdmin = !!workspace && (workspace.is_owner || workspace.role === 'admin');
  const permissions = project ? projectPermissions(project, workspace) : null;
  const readOnly = permissions?.active === false;
  const canAssign = !readOnly && (permissions ? permissions.manage : isAdmin);
  const canManage =
    !readOnly && (!task || isAdmin || permissions?.manage || session?.user.id === task.owner_id);
  const canMove = !readOnly && (permissions ? permissions.manage : canManage);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: task?.title || '',
      description: task?.description || '',
      status: task?.status || 'todo',
      priority: task?.priority || 'medium',
      due_date: task?.due_date || '',
      category_id: task?.category_id ? String(task.category_id) : '',
      assignee_id: task?.assignee_id ? String(task.assignee_id) : '',
    },
  });
  const save = handleSubmit(async (values) => {
    const body: TaskInput = {
      title: values.title,
      description: values.description,
      status: values.status,
      priority: values.priority,
      category_id: Number(values.category_id) || null,
      due_date: values.due_date || null,
      ...(canAssign ? { assignee_id: Number(values.assignee_id) || null } : {}),
      ...(!task && project ? { project_id: project.id } : {}),
    };
    try {
      if (task) await api.updateTask(task.id, body);
      else await api.createTask(body);
      await onSaved(
        task ? 'Task updated. A little clearer.' : 'Task created. Your next move is ready.',
      );
    } catch (error) {
      setError('root', {
        message: error instanceof Error ? error.message : 'Could not save the task.',
      });
    }
  });
  async function remove() {
    if (!task) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api.deleteTask(task.id);
      await onSaved('Task deleted. Space for what’s next.');
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete task.');
      setDeleting(false);
    }
  }
  return (
    <>
      <form onSubmit={save} className="task-form">
        <fieldset disabled={!canManage || isSubmitting || deleting}>
          <div className="field">
            <label htmlFor="task-title">Task title</label>
            <Input
              id="task-title"
              placeholder="What will you move forward?"
              maxLength={200}
              aria-invalid={!!errors.title}
              aria-describedby={errors.title ? 'title-error' : undefined}
              {...register('title')}
            />
            {errors.title && (
              <p id="title-error" role="alert" className="field-error">
                {errors.title.message}
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="task-description">
              Description <span>optional</span>
            </label>
            <textarea
              id="task-description"
              rows={3}
              maxLength={4000}
              placeholder="A little context goes a long way."
              {...register('description')}
            />
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="task-status">Status</label>
              <select id="task-status" {...register('status')}>
                {statuses.map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="task-priority">Priority</label>
              <select id="task-priority" {...register('priority')}>
                {priorities.map((priority) => (
                  <option key={priority.value} value={priority.value}>
                    {priority.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="task-date">
                Due date <span>UTC</span>
              </label>
              <Input
                id="task-date"
                type="date"
                min="0001-01-01"
                max="9999-12-31"
                {...register('due_date')}
              />
              {errors.due_date && (
                <p className="field-error" role="alert">
                  {errors.due_date.message}
                </p>
              )}
            </div>
            <div className="field">
              <label htmlFor="task-category">Category</label>
              <select id="task-category" {...register('category_id')}>
                <option value="">Uncategorized</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </div>
            {canAssign && (
              <div className="field form-span">
                <label htmlFor="task-assignee">Assign to</label>
                <select id="task-assignee" {...register('assignee_id')}>
                  <option value="">Unassigned</option>
                  {team.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.email}
                    </option>
                  ))}
                </select>
                <p className="field-hint">
                  {project
                    ? 'Eligible project participants only. Assignment does not change task ownership.'
                    : 'Assignment requires workspace administration.'}
                </p>
              </div>
            )}
          </div>
        </fieldset>
        {errors.root && (
          <p className="feedback feedback-danger" role="alert">
            {errors.root.message}
          </p>
        )}
        {canManage ? (
          <div className="editor-actions">
            <div>
              {task && !task.ever_project_linked && !task.project_id && (
                <AlertDialog.Root>
                  <AlertDialog.Trigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      className="delete-button"
                      size="icon"
                      aria-label="Delete task"
                    >
                      <Trash2 />
                    </Button>
                  </AlertDialog.Trigger>
                  <AlertDialog.Portal>
                    <AlertDialog.Overlay className="modal-overlay confirm-overlay" />
                    <AlertDialog.Content className="confirm-content">
                      <span className="confirm-icon">
                        <Trash2 size={24} />
                      </span>
                      <AlertDialog.Title>Make space for something new?</AlertDialog.Title>
                      <AlertDialog.Description>
                        Delete “{task.title}”? Its comments and activity history will also be
                        removed. This cannot be undone.
                      </AlertDialog.Description>
                      {deleteError && (
                        <p role="alert" className="field-error">
                          {deleteError}
                        </p>
                      )}
                      <div className="confirm-actions">
                        <AlertDialog.Cancel asChild>
                          <Button type="button" variant="outline" disabled={deleting}>
                            Keep task
                          </Button>
                        </AlertDialog.Cancel>
                        <Button
                          type="button"
                          className="bg-destructive hover:bg-destructive/90"
                          disabled={deleting}
                          onClick={() => void remove()}
                        >
                          {deleting ? 'Deleting…' : 'Delete permanently'}
                        </Button>
                      </div>
                    </AlertDialog.Content>
                  </AlertDialog.Portal>
                </AlertDialog.Root>
              )}
            </div>
            <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || deleting}>
              {isSubmitting ? <LoaderCircle className="animate-spin" /> : <Check />}
              {isSubmitting ? 'Saving…' : 'Save task'}
            </Button>
          </div>
        ) : (
          <p className="assignment-note">
            {readOnly
              ? 'Archived project. Ordinary task work is read-only.'
              : 'You can update status from the task view and join the conversation below. Task details require ownership or management authority.'}
          </p>
        )}
      </form>
      {task?.ever_project_linked && (
        <p className="assignment-note">
          This task is permanently retained because it has been linked to a project.
        </p>
      )}
      {task && canMove && (
        <TaskProjectMove
          task={task}
          disabled={isSubmitting || deleting}
          onMoved={() => onSaved('Task association changed. History preserved.')}
        />
      )}
      {task && <TaskDiscussion id={task.id} readOnly={readOnly} />}
    </>
  );
}
