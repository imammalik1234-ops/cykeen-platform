import { useRef, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  api,
  type AIPlanRequest,
  type AIProposal,
  type Project,
  type ProposedTask,
} from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { useRefreshWork } from '@/features/tasks/queries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ErrorState, PageSkeleton } from '@/components/ui/feedback';
import { AIConversationPanel } from './ai-conversation';
import { AIResult } from './ai-result';
import { AIUsage } from './ai-usage';

export function AIAvailability({
  children,
}: {
  children: (available: boolean) => React.ReactNode;
}) {
  const { workspace } = useWorkspace();
  const status = useQuery({
    queryKey: workspaceQueryKey(workspace, 'ai', 'status'),
    queryFn: ({ signal }) => api.aiStatus(signal),
    enabled: !!workspace,
  });
  if (status.isPending) return <PageSkeleton />;
  if (status.isError)
    return <ErrorState error={status.error} retry={() => void status.refetch()} />;
  return (
    <>
      <div className="ai-disclosure">
        <p className="ai-note" role="note">
          Generating a plan, summary or answer sends your question and a selected snapshot of
          authorised CYKEEN projects, tasks, comments and activity to OpenAI. This external AI
          provider processes data under your organisation's provider terms; zero retention is not
          guaranteed. AI can make mistakes. Review drafts and supporting evidence before acting.
        </p>
        <p role="status" className="ai-note">
          {status.data.message}
        </p>
      </div>
      <AIUsage />
      {children(status.data.available)}
    </>
  );
}

function PlanReview({
  proposal,
  onApproved,
  disabled,
}: {
  proposal: AIProposal;
  onApproved: (row: AIProposal) => void;
  disabled: boolean;
}) {
  const [tasks, setTasks] = useState<ProposedTask[]>(proposal.plan.tasks);
  const [selected, setSelected] = useState<number[]>(proposal.plan.tasks.map((task) => task.key));
  const refresh = useRefreshWork();
  const approve = useMutation({
    mutationFn: () =>
      api.approveAIPlan(
        proposal.id,
        tasks.filter((task) => selected.includes(task.key)),
      ),
    onSuccess: async (row) => {
      onApproved(row);
      await refresh();
    },
  });
  function edit(key: number, fields: Partial<ProposedTask>) {
    setTasks(tasks.map((task) => (task.key === key ? { ...task, ...fields } : task)));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (selected.length) approve.mutate();
  }
  if (proposal.status === 'approved')
    return (
      <section className="ai-approved" role="status">
        <h3>Approved tasks created</h3>
        <p>
          This proposal has already been applied. Repeated approval cannot create another batch.
        </p>
        <ul>
          {proposal.task_ids.map((id) => (
            <li key={id}>
              <Link to={`/projects/${proposal.project_id}?tab=tasks&task=${id}`}>
                Open task #{id}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  return (
    <form className="ai-plan-review" onSubmit={submit}>
      <h3>Draft proposal — review before creating tasks</h3>
      <p className="ai-prose">{proposal.plan.summary}</p>
      <h4>Assumptions to check</h4>
      <ul>
        {proposal.plan.assumptions.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
      <p className="ai-note">
        Tasks remain unassigned. Workstreams, acceptance criteria and suggested sequencing are saved
        in descriptions. Dependencies are advisory.
      </p>
      {tasks.map((task) => (
        <fieldset className="ai-draft-task" key={task.key} disabled={disabled || approve.isPending}>
          <legend>
            Task {task.key} · {task.workstream}
          </legend>
          <label className="ai-selection">
            <input
              type="checkbox"
              checked={selected.includes(task.key)}
              onChange={(event) =>
                setSelected(
                  event.target.checked
                    ? [...selected, task.key]
                    : selected.filter((key) => key !== task.key),
                )
              }
            />
            Create task {task.key}
          </label>
          <label htmlFor={`ai-title-${task.key}`}>Task title</label>
          <Input
            id={`ai-title-${task.key}`}
            value={task.title}
            onChange={(event) => edit(task.key, { title: event.target.value })}
            maxLength={200}
            required
          />
          <label htmlFor={`ai-description-${task.key}`}>Description</label>
          <textarea
            id={`ai-description-${task.key}`}
            value={task.description}
            onChange={(event) => edit(task.key, { description: event.target.value })}
            maxLength={2000}
            rows={3}
          />
          <div className="ai-fields">
            <label>
              Priority
              <select
                aria-label={`Priority for task ${task.key}`}
                value={task.priority}
                onChange={(event) =>
                  edit(task.key, { priority: event.target.value as ProposedTask['priority'] })
                }
              >
                {['low', 'medium', 'high', 'critical'].map((priority) => (
                  <option key={priority}>{priority}</option>
                ))}
              </select>
            </label>
            <label>
              Suggested due date
              <Input
                aria-label={`Due date for task ${task.key}`}
                type="date"
                value={task.due_date || ''}
                onChange={(event) => edit(task.key, { due_date: event.target.value || null })}
              />
            </label>
          </div>
          <h4>Acceptance criteria</h4>
          <ul>
            {task.acceptance_criteria.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
          {task.depends_on.length > 0 && (
            <p>
              Suggested predecessors: {task.depends_on.join(', ')}{' '}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => edit(task.key, { depends_on: [] })}
              >
                Clear sequencing for task {task.key}
              </Button>
            </p>
          )}
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setTasks(tasks.filter((row) => row.key !== task.key));
              setSelected(selected.filter((key) => key !== task.key));
            }}
          >
            Remove task {task.key}
          </Button>
        </fieldset>
      ))}
      {approve.isError && <ErrorState error={approve.error} />}
      <p>
        Approval will create exactly {tasks.filter((task) => selected.includes(task.key)).length}{' '}
        selected tasks in this project.
      </p>
      <Button
        type="submit"
        disabled={disabled || approve.isPending || !selected.length || !tasks.length}
      >
        {approve.isPending ? 'Creating approved tasks…' : 'Approve selected tasks'}
      </Button>
    </form>
  );
}

function Planning({ project, available }: { project: Project; available: boolean }) {
  const { workspace } = useWorkspace();
  const client = useQueryClient();
  const [objectives, setObjectives] = useState('');
  const [instructions, setInstructions] = useState('');
  const [deadline, setDeadline] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const pending = useRef<{ input: string; id: string } | null>(null);
  const key = workspaceQueryKey(workspace, 'ai', 'plans', project.id);
  const plans = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam, signal }) => api.aiPlans(project.id, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.length === 20 ? last.at(-1)?.id : undefined),
    refetchInterval: 30_000,
  });
  const detailKey = workspaceQueryKey(workspace, 'ai', 'plan', selected);
  const detail = useQuery({
    queryKey: detailKey,
    queryFn: ({ signal }) => api.aiPlan(selected!, signal),
    enabled: !!selected,
    refetchInterval: 30_000,
  });
  const generate = useMutation({
    mutationFn: () => {
      const input = JSON.stringify({
        objectives: objectives.trim(),
        instructions: instructions.trim(),
        deadline: deadline || null,
      });
      if (pending.current?.input !== input) pending.current = { input, id: crypto.randomUUID() };
      const body: AIPlanRequest = { ...JSON.parse(input), request_id: pending.current.id };
      return api.generateAIPlan(project.id, body);
    },
    onSuccess: async (row) => {
      setSelected(row.id);
      pending.current = null;
      await client.invalidateQueries({ queryKey: key });
    },
    onSettled: () =>
      client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'ai', 'usage') }),
  });
  const disabled = !available || project.status !== 'active';
  function submit(event: FormEvent) {
    event.preventDefault();
    if (objectives.trim()) generate.mutate();
  }
  return (
    <section>
      <h2>Plan this project</h2>
      <p>
        Turn objectives into a draft grounded in the project description and existing work. Nothing
        is created until you approve.
      </p>
      <form onSubmit={submit} className="ai-form">
        <label htmlFor="ai-objectives">Project objectives</label>
        <textarea
          id="ai-objectives"
          value={objectives}
          onChange={(e) => setObjectives(e.target.value)}
          maxLength={2000}
          rows={3}
          disabled={disabled || generate.isPending}
          required
        />
        <label htmlFor="ai-instructions">Additional instructions</label>
        <textarea
          id="ai-instructions"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          maxLength={2000}
          rows={2}
          disabled={disabled || generate.isPending}
        />
        <label htmlFor="ai-deadline">Desired deadline (optional)</label>
        <Input
          id="ai-deadline"
          type="date"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
          disabled={disabled || generate.isPending}
        />
        <Button disabled={disabled || generate.isPending || !objectives.trim()}>
          {generate.isPending ? 'Drafting your plan…' : 'Generate draft plan'}
        </Button>
      </form>
      {generate.isPending && <p role="status">Preparing a draft. This may take a moment…</p>}
      {generate.isError && <ErrorState error={generate.error} />}
      <h3>Your saved proposals</h3>
      {plans.isError ? (
        <ErrorState error={plans.error} retry={() => void plans.refetch()} />
      ) : plans.isPending ? (
        <PageSkeleton />
      ) : (
        <>
          {!plans.data.pages.flat().length && <p>No saved proposals yet.</p>}
          <ul className="ai-proposals">
            {plans.data.pages.flat().map((row) => (
              <li key={row.id}>
                <Button
                  variant={selected === row.id ? 'default' : 'outline'}
                  onClick={() => setSelected(row.id)}
                >
                  Proposal #{row.id} · {row.status}
                </Button>
              </li>
            ))}
          </ul>
          {plans.hasNextPage && (
            <Button
              variant="outline"
              disabled={plans.isFetchingNextPage}
              onClick={() => void plans.fetchNextPage()}
            >
              Older proposals
            </Button>
          )}
        </>
      )}
      {selected &&
        (detail.isError ? (
          <ErrorState error={detail.error} retry={() => void detail.refetch()} />
        ) : detail.isPending || !detail.isFetchedAfterMount ? (
          <PageSkeleton />
        ) : (
          <PlanReview
            key={detail.data.id}
            proposal={detail.data}
            disabled={project.status !== 'active'}
            onApproved={(row) => {
              client.setQueryData(detailKey, row);
              void client.invalidateQueries({ queryKey: key });
            }}
          />
        ))}
    </section>
  );
}

export function ProjectAI({ project }: { project: Project }) {
  const { workspace } = useWorkspace();
  const client = useQueryClient();
  const [tab, setTab] = useState<'intelligence' | 'planning' | 'conversation'>('intelligence');
  const summary = useMutation({
    mutationFn: () => api.aiIntelligence(project.id),
    onSettled: () =>
      client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'ai', 'usage') }),
  });
  return (
    <section className="work-surface project-section ai-panel">
      <h2>CYKEEN Intelligence</h2>
      <p>Understand the work. Shape the next step.</p>
      <AIAvailability>
        {(available) => (
          <>
            <nav className="ai-tabs" aria-label="AI features">
              {(['intelligence', 'planning', 'conversation'] as const).map((item) => (
                <Button
                  key={item}
                  variant={tab === item ? 'default' : 'ghost'}
                  aria-pressed={tab === item}
                  onClick={() => setTab(item)}
                >
                  {item}
                </Button>
              ))}
            </nav>
            {tab === 'intelligence' && (
              <section>
                <h2>Project intelligence</h2>
                <p>
                  Exact project metrics with an AI interpretation of recent work and possible next
                  steps.
                </p>
                <Button disabled={!available || summary.isPending} onClick={() => summary.mutate()}>
                  {summary.isPending ? 'Preparing summary…' : 'Generate progress summary'}
                </Button>
                {summary.isPending && <PageSkeleton />}
                {summary.isError ? (
                  <ErrorState error={summary.error} />
                ) : (
                  summary.data && <AIResult result={summary.data} />
                )}
              </section>
            )}
            {tab === 'planning' && <Planning project={project} available={available} />}
            {tab === 'conversation' && (
              <AIConversationPanel projectId={project.id} available={available} />
            )}
          </>
        )}
      </AIAvailability>
    </section>
  );
}
