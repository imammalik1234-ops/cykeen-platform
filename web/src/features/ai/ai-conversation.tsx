import { useRef, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { Button } from '@/components/ui/button';
import { ErrorState, PageSkeleton } from '@/components/ui/feedback';
import { AIResult } from './ai-result';

export function AIConversationPanel({
  projectId,
  available,
}: {
  projectId?: number;
  available: boolean;
}) {
  const { workspace } = useWorkspace();
  const client = useQueryClient();
  const [selected, setSelected] = useState<number | null>(null);
  const [question, setQuestion] = useState('');
  const request = useRef<{ question: string; id: string; conversation: number } | null>(null);
  const key = workspaceQueryKey(workspace, 'ai', 'conversations', projectId);
  const conversations = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam, signal }) => api.aiConversations(projectId, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.length === 20 ? last.at(-1)?.id : undefined),
    enabled: !!workspace,
    refetchInterval: 30_000,
  });
  const messages = useQuery({
    queryKey: workspaceQueryKey(workspace, 'ai', 'messages', selected),
    queryFn: ({ signal }) => api.aiMessages(selected!, signal),
    enabled: !!selected,
    staleTime: 0,
    refetchInterval: 30_000,
  });
  const create = useMutation({
    mutationFn: () => api.createAIConversation(projectId),
    onSuccess: async (row) => {
      setSelected(row.id);
      await client.invalidateQueries({ queryKey: key });
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteAIConversation(id),
    onSuccess: async (_, id) => {
      if (selected === id) setSelected(null);
      client.removeQueries({ queryKey: workspaceQueryKey(workspace, 'ai', 'messages', id) });
      await client.invalidateQueries({ queryKey: key });
    },
  });
  const send = useMutation({
    mutationFn: () => {
      const text = question.trim();
      if (!selected) throw new Error('Start or select a conversation.');
      if (request.current?.question !== text || request.current.conversation !== selected)
        request.current = { question: text, id: crypto.randomUUID(), conversation: selected };
      return api.sendAIMessage(selected, text, request.current.id);
    },
    onSuccess: async () => {
      setQuestion('');
      request.current = null;
      await Promise.all([
        client.invalidateQueries({
          queryKey: workspaceQueryKey(workspace, 'ai', 'messages', selected),
        }),
        client.invalidateQueries({ queryKey: key }),
      ]);
    },
    onError: () =>
      client.invalidateQueries({
        queryKey: workspaceQueryKey(workspace, 'ai', 'messages', selected),
      }),
    onSettled: () =>
      client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'ai', 'usage') }),
  });
  const busy = send.isPending || remove.isPending || create.isPending;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (question.trim()) send.mutate();
  }
  return (
    <section className="ai-conversation">
      <div className="ai-heading">
        <h2>Your conversations</h2>
        <Button disabled={!available || busy} onClick={() => create.mutate()}>
          New conversation
        </Button>
      </div>
      <p className="ai-note">
        Only you can view this history. Source access is checked again for every turn. A
        conversation can contain up to 50 turns.
      </p>
      {(create.error || remove.error) && <ErrorState error={(create.error || remove.error)!} />}
      {conversations.isError ? (
        <ErrorState error={conversations.error} retry={() => void conversations.refetch()} />
      ) : conversations.isPending ? (
        <PageSkeleton />
      ) : (
        <>
          {!conversations.data.pages.flat().length && (
            <p>No conversations yet. Start one to explore your authorised work.</p>
          )}
          <ul className="ai-conversation-list">
            {conversations.data.pages.flat().map((row) => (
              <li key={row.id}>
                <Button
                  variant={selected === row.id ? 'default' : 'outline'}
                  disabled={busy}
                  onClick={() => {
                    setSelected(row.id);
                    send.reset();
                    setQuestion('');
                  }}
                >
                  Conversation #{row.id} · {row.revision} turns
                </Button>
                <Button
                  variant="ghost"
                  disabled={busy}
                  aria-label={`Delete conversation ${row.id}`}
                  onClick={() => {
                    if (window.confirm('Delete this conversation and all its messages?'))
                      remove.mutate(row.id);
                  }}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
          {conversations.hasNextPage && (
            <Button
              variant="outline"
              disabled={conversations.isFetchingNextPage}
              onClick={() => void conversations.fetchNextPage()}
            >
              Older conversations
            </Button>
          )}
        </>
      )}
      {selected && (
        <div className="ai-chat" aria-label="Conversation messages">
          {messages.isError ? (
            <ErrorState error={messages.error} retry={() => void messages.refetch()} />
          ) : messages.isPending || !messages.isFetchedAfterMount ? (
            <PageSkeleton />
          ) : (
            <>
              {messages.data.length === 0 && (
                <p>
                  Ask about outstanding work, overdue tasks, recent activity or next priorities.
                </p>
              )}
              <ol className="ai-turns">
                {messages.data.map((turn) => (
                  <li key={turn.id}>
                    <h3 className="ai-question">You: {turn.question}</h3>
                    <AIResult result={turn.result} />
                  </li>
                ))}
              </ol>
            </>
          )}
          {send.isError && <ErrorState error={send.error} />}
          {send.isPending && (
            <p role="status">Reading authorised project information and preparing an answer…</p>
          )}
          <form onSubmit={submit} className="ai-form">
            <label htmlFor="ai-question">Ask CYKEEN AI</label>
            <textarea
              id="ai-question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={2000}
              rows={3}
              required
              disabled={!available || busy || messages.isError}
              placeholder="Which tasks need attention this week?"
            />
            <Button
              type="submit"
              disabled={
                !available ||
                busy ||
                messages.isError ||
                !question.trim() ||
                (messages.data?.length || 0) >= 50
              }
            >
              Send question
            </Button>
          </form>
        </div>
      )}
    </section>
  );
}
