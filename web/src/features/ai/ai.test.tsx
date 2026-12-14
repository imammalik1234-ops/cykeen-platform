import type { ReactNode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  api,
  ApiError,
  type AIIntelligence,
  type AIProposal,
  type Project,
  type AIConversation,
} from '@/lib/api/client';
import { WorkspaceContext } from '@/features/workspaces/workspace-context';
import { ProjectAI } from './project-ai';
import { AIPage } from './ai-page';
import { AIResult } from './ai-result';

const stamp = '2026-11-14T08:00:00Z';
const project: Project = {
  id: 3,
  workspace_id: 1,
  name: 'Launch',
  description: 'Actual product launch',
  status: 'active',
  access_mode: 'restricted',
  owner_user_id: 1,
  created_by_id: 1,
  archived_at: null,
  created_at: stamp,
  updated_at: stamp,
  effective_role: 'owner',
  is_explicit_member: true,
};
const result: AIIntelligence = {
  as_of: stamp,
  context_limited: false,
  metrics: {
    total: 12,
    completed: 4,
    in_progress: 3,
    overdue: 2,
    unassigned: 5,
    priority_distribution: { high: 6 },
    workload: [{ assignee_id: null, count: 5 }],
    workload_truncated: false,
    upcoming_deadlines: [],
    coverage: 'entire_project',
  },
  interpretation: {
    answer: 'Review outstanding delivery work.',
    evidence_ids: ['metrics'],
    observations: [
      { kind: 'next_step', text: 'Discuss unassigned work.', evidence_ids: ['metrics'] },
    ],
    insufficient_information: false,
  },
  evidence: [{ id: 'metrics', label: 'Measured task metrics', href: null }],
};
const proposal: AIProposal = {
  id: 7,
  project_id: 3,
  status: 'draft',
  created_at: stamp,
  updated_at: stamp,
  task_ids: [],
  plan: {
    summary: 'A relevant launch plan.',
    assumptions: ['Confirm scope with the team.'],
    tasks: [1, 2].map((key) => ({
      key,
      workstream: 'Delivery',
      title: `Suggested task ${key}`,
      description: 'Draft description',
      priority: 'high',
      due_date: null,
      acceptance_criteria: ['Review passes'],
      depends_on: [],
    })),
  },
};
let plans: AIProposal[];
let conversations: AIConversation[];
function Destination() {
  const location = useLocation();
  return (
    <p>
      Destination: {location.pathname}
      {location.search}
    </p>
  );
}
function mount(children: ReactNode = <ProjectAI project={project} />) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const workspace = {
    id: 1,
    name: 'QA workspace',
    slug: 'qa',
    role: 'member' as const,
    is_owner: false,
  };
  render(
    <QueryClientProvider client={client}>
      <WorkspaceContext
        value={{
          workspace,
          workspaces: [workspace],
          loading: false,
          error: null,
          selectWorkspace: vi.fn(),
          refreshWorkspaces: vi.fn(),
        }}
      >
        <MemoryRouter>
          <Routes>
            <Route path="/" element={children} />
            <Route path="/tasks" element={<Destination />} />
            <Route path="/projects/:id" element={<Destination />} />
          </Routes>
        </MemoryRouter>
      </WorkspaceContext>
    </QueryClientProvider>,
  );
  return client;
}
beforeEach(() => {
  plans = [];
  conversations = [];
  vi.spyOn(api, 'aiStatus').mockResolvedValue({ available: true, message: 'AI ready' });
  vi.spyOn(api, 'aiUsage').mockResolvedValue({
    since: stamp,
    requests: 3,
    succeeded: 2,
    failed: 1,
    discarded: 0,
    in_progress: 0,
    known_input_tokens: 101,
    known_output_tokens: 37,
    requests_with_unknown_usage: 1,
    requests_per_minute: 12,
    requests_remaining: 9,
    active_requests: 0,
    concurrent_limit: 1,
    max_input_chars: 60000,
    max_input_tokens: 24000,
    max_output_tokens: 6000,
  });
  vi.spyOn(api, 'aiIntelligence').mockResolvedValue(result);
  vi.spyOn(api, 'aiPlans').mockImplementation(async () => plans);
  vi.spyOn(api, 'aiPlan').mockImplementation(async () => plans.find((row) => row.id === 7)!);
  vi.spyOn(api, 'generateAIPlan').mockImplementation(async () => {
    plans = [structuredClone(proposal)];
    return plans[0];
  });
  vi.spyOn(api, 'approveAIPlan').mockImplementation(async (_, tasks) => {
    plans = [{ ...plans[0], status: 'approved', task_ids: tasks.map((_, i) => 100 + i) }];
    return plans[0];
  });
  vi.spyOn(api, 'aiConversations').mockImplementation(async () => conversations);
  vi.spyOn(api, 'createAIConversation').mockImplementation(async (projectId) => {
    const row = {
      id: 8,
      project_id: projectId || null,
      revision: 0,
      created_at: stamp,
      updated_at: stamp,
    };
    conversations = [row];
    return row;
  });
  vi.spyOn(api, 'aiMessages').mockResolvedValue([]);
  vi.spyOn(api, 'sendAIMessage').mockImplementation(async (_, question) => {
    const row = { id: 1, question, result, created_at: stamp };
    vi.mocked(api.aiMessages).mockResolvedValue([row]);
    return row;
  });
  vi.spyOn(api, 'deleteAIConversation').mockImplementation(async () => {
    conversations = [];
  });
});

describe('project intelligence and draft planning', () => {
  it('keeps planning pending and prevents duplicate generation while the provider is working', async () => {
    let finish!: (value: AIProposal) => void;
    vi.mocked(api.generateAIPlan).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = (row) => {
            plans = [row];
            resolve(row);
          };
        }),
    );
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'planning' }));
    await userEvent.type(screen.getByLabelText('Project objectives'), 'Launch');
    await userEvent.click(screen.getByRole('button', { name: 'Generate draft plan' }));
    expect(screen.getByRole('button', { name: /Drafting your plan/ })).toBeDisabled();
    expect(screen.getByLabelText('Project objectives')).toBeDisabled();
    expect(screen.getByText(/Preparing a draft/)).toBeVisible();
    expect(api.generateAIPlan).toHaveBeenCalledTimes(1);
    expect(api.approveAIPlan).not.toHaveBeenCalled();
    await act(async () => finish(structuredClone(proposal)));
    expect(await screen.findAllByLabelText('Task title')).toHaveLength(2);
    expect(api.generateAIPlan).toHaveBeenCalledTimes(1);
  });
  it('discloses provider processing before generation and reports private usage', async () => {
    mount();
    const button = await screen.findByRole('button', { name: 'Generate progress summary' });
    const notice = screen.getByRole('note');
    expect(notice).toHaveTextContent('external AI provider');
    expect(notice).toHaveTextContent('zero retention is not guaranteed');
    expect(notice.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(screen.getByText('Your AI usage and limits'));
    expect(await screen.findByText(/Last 30 days in this workspace: 3 requests/)).toBeVisible();
    expect(screen.getByText(/101 input, 37 output/)).toBeVisible();
    expect(api.aiIntelligence).not.toHaveBeenCalled();
    expect(api.generateAIPlan).not.toHaveBeenCalled();
    expect(api.sendAIMessage).not.toHaveBeenCalled();
  });
  it('shows a rate limit failure and refreshes usage without retrying generation', async () => {
    vi.mocked(api.aiIntelligence).mockRejectedValue(new ApiError(429, 'AI request limit reached.'));
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Generate progress summary' }));
    expect(await screen.findByText('AI request limit reached.')).toBeVisible();
    await waitFor(() => expect(api.aiUsage).toHaveBeenCalledTimes(2));
    expect(api.aiIntelligence).toHaveBeenCalledTimes(1);
  });
  it('shows a clear configuration message and keeps generation disabled', async () => {
    vi.mocked(api.aiStatus).mockResolvedValue({
      available: false,
      message: 'Configure backend AI settings.',
    });
    mount();
    expect(await screen.findByText('Configure backend AI settings.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Generate progress summary' })).toBeDisabled();
    expect(api.aiIntelligence).not.toHaveBeenCalled();
  });
  it('separates measured facts, AI interpretation, as-of time and evidence', async () => {
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Generate progress summary' }));
    expect(await screen.findByRole('heading', { name: 'Measured facts' })).toBeVisible();
    expect(screen.getByText('12')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'AI interpretation' })).toBeVisible();
    expect(screen.getByText('Review outstanding delivery work.')).toBeVisible();
    expect(screen.getByText(/As of/).querySelector('time')).toHaveAttribute('dateTime', stamp);
    expect(api.aiIntelligence).toHaveBeenCalledWith(3);
  });
  it('generates a persisted draft, edits and removes tasks, and only creates on approval', async () => {
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'planning' }));
    await userEvent.type(screen.getByLabelText('Project objectives'), 'Deliver the launch');
    await userEvent.click(screen.getByRole('button', { name: 'Generate draft plan' }));
    const titles = await screen.findAllByLabelText('Task title');
    expect(api.approveAIPlan).not.toHaveBeenCalled();
    await userEvent.clear(titles[0]);
    await userEvent.type(titles[0], 'Reviewed title');
    await userEvent.selectOptions(screen.getByLabelText('Priority for task 1'), 'critical');
    await userEvent.click(screen.getByRole('button', { name: 'Remove task 2' }));
    await userEvent.click(screen.getByRole('button', { name: 'Approve selected tasks' }));
    expect(await screen.findByRole('heading', { name: 'Approved tasks created' })).toBeVisible();
    expect(api.approveAIPlan).toHaveBeenCalledWith(7, [
      expect.objectContaining({ key: 1, title: 'Reviewed title', priority: 'critical' }),
    ]);
    expect(screen.getByRole('link', { name: 'Open task #100' })).toHaveAttribute(
      'href',
      '/projects/3?tab=tasks&task=100',
    );
    expect(
      screen.queryByRole('button', { name: 'Approve selected tasks' }),
    ).not.toBeInTheDocument();
  });
  it('supports selecting a subset without removing draft tasks', async () => {
    plans = [structuredClone(proposal)];
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'planning' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Proposal #7 · draft' }));
    await userEvent.click(await screen.findByLabelText('Create task 2'));
    await userEvent.click(screen.getByRole('button', { name: 'Approve selected tasks' }));
    await waitFor(() =>
      expect(api.approveAIPlan).toHaveBeenCalledWith(7, [expect.objectContaining({ key: 1 })]),
    );
  });
  it('preserves edits and displays permission/validation errors on failed approval', async () => {
    plans = [structuredClone(proposal)];
    vi.mocked(api.approveAIPlan).mockRejectedValue(new ApiError(409, 'Project is archived.'));
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'planning' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Proposal #7 · draft' }));
    const title = (await screen.findAllByLabelText('Task title'))[0];
    await userEvent.clear(title);
    await userEvent.type(title, 'Keep my edit');
    await userEvent.click(screen.getByRole('button', { name: 'Approve selected tasks' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Project is archived.');
    expect(title).toHaveValue('Keep my edit');
  });
  it('allows reading archived history while disabling planning', async () => {
    mount(<ProjectAI project={{ ...project, status: 'archived', archived_at: stamp }} />);
    await userEvent.click(await screen.findByRole('button', { name: 'planning' }));
    expect(screen.getByRole('button', { name: 'Generate draft plan' })).toBeDisabled();
  });
  it('shows loading and provider failure without retaining a prior interpretation', async () => {
    vi.mocked(api.aiIntelligence).mockRejectedValue(new ApiError(504, 'AI request timed out.'));
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Generate progress summary' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('AI request timed out.');
    expect(screen.queryByText('Review outstanding delivery work.')).not.toBeInTheDocument();
  });
});

describe('private AI conversations and evidence', () => {
  it('renders hostile AI content as text and rejects external evidence destinations', async () => {
    const hostile = '<img src=x onerror="window.phase8aExecuted=true">{{7*7}}';
    mount(
      <AIResult
        result={{
          ...result,
          interpretation: { ...result.interpretation, answer: hostile },
          evidence: [
            {
              id: 'task:1',
              label: 'Untrusted destination',
              href: 'https://untrusted.example.test/',
            },
          ],
        }}
      />,
    );
    expect(screen.getByText(hostile)).toBeVisible();
    expect(document.querySelector('img[src="x"]')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Untrusted destination' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Source unavailable.');
    expect(screen.queryByText(/Destination:/)).not.toBeInTheDocument();
  });
  it('starts, continues and deletes a private workspace conversation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    mount(<AIPage />);
    expect(await screen.findByText(/No conversations yet/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    const input = await screen.findByLabelText('Ask CYKEEN AI');
    await userEvent.type(input, 'Which tasks are overdue?');
    await userEvent.click(screen.getByRole('button', { name: 'Send question' }));
    expect(await screen.findByText('Review outstanding delivery work.')).toBeVisible();
    expect(api.sendAIMessage).toHaveBeenCalledWith(
      8,
      'Which tasks are overdue?',
      expect.any(String),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete conversation 8' }));
    await waitFor(() => expect(screen.queryByLabelText('Ask CYKEEN AI')).not.toBeInTheDocument());
  });
  it('continues prior project conversations in their project scope', async () => {
    conversations = [{ id: 8, project_id: 3, revision: 1, created_at: stamp, updated_at: stamp }];
    vi.mocked(api.aiMessages).mockResolvedValue([
      { id: 1, question: 'Prior question', result, created_at: stamp },
    ]);
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'conversation' }));
    await userEvent.click(await screen.findByRole('button', { name: /Conversation #8/ }));
    expect(await screen.findByRole('heading', { name: 'You: Prior question' })).toBeVisible();
    expect(api.aiConversations).toHaveBeenCalledWith(3, undefined, expect.any(AbortSignal));
  });
  it('clears stale history and prevents continuing after source access is revoked', async () => {
    conversations = [
      { id: 8, project_id: null, revision: 1, created_at: stamp, updated_at: stamp },
    ];
    vi.mocked(api.aiMessages).mockRejectedValue(new ApiError(409, 'Source access changed.'));
    mount(<AIPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Conversation #8/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Source access changed.');
    expect(screen.getByLabelText('Ask CYKEEN AI')).toBeDisabled();
  });
  it('checks source access before following evidence links', async () => {
    vi.spyOn(api, 'project').mockResolvedValue(project);
    mount(
      <AIResult
        result={{
          ...result,
          evidence: [{ id: 'project:3', label: 'Launch project source', href: '/projects/3' }],
        }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Launch project source' }));
    expect(await screen.findByText('Destination: /projects/3')).toBeVisible();
    expect(api.project).toHaveBeenCalledWith(3);
  });
  it('rejects stale evidence without navigation', async () => {
    vi.spyOn(api, 'project').mockRejectedValue(new ApiError(404, 'Project not found'));
    mount(
      <AIResult
        result={{
          ...result,
          evidence: [{ id: 'project:3', label: 'Revoked project', href: '/projects/3' }],
        }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Revoked project' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Project not found');
    expect(screen.queryByText(/Destination:/)).not.toBeInTheDocument();
  });
});
