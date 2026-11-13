import { useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, MoveUpRight, Send } from 'lucide-react';
import { api } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/feedback';

export function TaskDiscussion({ id, readOnly = false }: { id: number; readOnly?: boolean }) {
  const { workspace } = useWorkspace();
  const [tab, setTab] = useState<'comments' | 'activity'>('comments');
  const [body, setBody] = useState('');
  const client = useQueryClient();
  const comments = useInfiniteQuery({
    queryKey: workspaceQueryKey(workspace, 'comments', id),
    queryFn: ({ pageParam, signal }) => api.comments(id, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === 100 ? pages.length * 100 : undefined),
  });
  const activity = useInfiniteQuery({
    queryKey: workspaceQueryKey(workspace, 'activity', id, 'pages'),
    queryFn: ({ pageParam, signal }) => api.activity(id, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === 100 ? pages.length * 100 : undefined),
  });
  const post = useMutation({
    mutationFn: () => api.addComment(id, body.trim()),
    onSuccess: async () => {
      setBody('');
      await client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'comments', id) });
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (body.trim()) post.mutate();
  }
  return (
    <section className="discussion">
      <div className="discussion-tabs" role="tablist" aria-label="Task conversation">
        <button
          id="comments-tab"
          role="tab"
          aria-selected={tab === 'comments'}
          aria-controls="comments-panel"
          onClick={() => setTab('comments')}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') {
              setTab('activity');
              document.getElementById('activity-tab')?.focus();
            }
          }}
          tabIndex={tab === 'comments' ? 0 : -1}
        >
          <MessageSquare size={16} /> Comments
        </button>
        <button
          id="activity-tab"
          role="tab"
          aria-selected={tab === 'activity'}
          aria-controls="activity-panel"
          onClick={() => setTab('activity')}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') {
              setTab('comments');
              document.getElementById('comments-tab')?.focus();
            }
          }}
          tabIndex={tab === 'activity' ? 0 : -1}
        >
          <MoveUpRight size={16} /> Activity
        </button>
      </div>
      {tab === 'comments' ? (
        <div id="comments-panel" role="tabpanel" aria-labelledby="comments-tab">
          {comments.isPending ? (
            <p role="status" className="discussion-loading">
              Loading comments…
            </p>
          ) : comments.isError ? (
            <ErrorState error={comments.error} retry={() => void comments.refetch()} />
          ) : (
            <>
              {comments.hasNextPage && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={comments.isFetchingNextPage}
                  onClick={() => void comments.fetchNextPage()}
                >
                  Load older comments
                </Button>
              )}
              {comments.data.pages.flat().length ? (
                <ol className="comment-list">
                  {comments.data.pages
                    .slice()
                    .reverse()
                    .flat()
                    .map((comment) => (
                      <li key={comment.id}>
                        <header>
                          <strong>{comment.author_email}</strong>
                          <time>{new Date(comment.created_at).toLocaleString()}</time>
                        </header>
                        <p>{comment.body}</p>
                      </li>
                    ))}
                </ol>
              ) : (
                <p className="discussion-empty">
                  Good work starts with a conversation. Leave the first comment.
                </p>
              )}
            </>
          )}
          {!readOnly && (
            <form onSubmit={submit} className="comment-form">
              <label htmlFor="comment">Add a comment</label>
              <textarea
                id="comment"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="Add a thought, a question, a little clarity…"
                required
              />
              <div>
                <span>Plain text · {body.length}/2000</span>
                <Button type="submit" disabled={post.isPending || !body.trim()} size="sm">
                  <Send />
                  {post.isPending ? 'Posting…' : 'Post comment'}
                </Button>
              </div>
              {post.isError && (
                <p role="alert" className="field-error">
                  {post.error.message}
                </p>
              )}
            </form>
          )}
        </div>
      ) : (
        <div id="activity-panel" role="tabpanel" aria-labelledby="activity-tab">
          {activity.isPending ? (
            <p role="status" className="discussion-loading">
              Loading activity…
            </p>
          ) : activity.isError ? (
            <ErrorState error={activity.error} retry={() => void activity.refetch()} />
          ) : activity.data.pages.flat().length ? (
            <>
              <ol className="activity-timeline">
                {activity.data.pages.flat().map((item) => (
                  <li key={item.id}>
                    <span className={`timeline-dot event-${item.kind}`} />
                    <div>
                      <p>{item.detail}</p>
                      <small>
                        {item.actor_email} · {new Date(item.created_at).toLocaleString()}
                      </small>
                    </div>
                  </li>
                ))}
              </ol>
              {activity.hasNextPage && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={activity.isFetchingNextPage}
                  onClick={() => void activity.fetchNextPage()}
                >
                  Load older activity
                </Button>
              )}
            </>
          ) : (
            <EmptyState title="A fresh start.">
              Creation, assignment, and status changes are recorded here.
            </EmptyState>
          )}
          <p className="scope-note">
            Task history includes creation, assignment, and status changes. It is removed when the
            task is deleted.
          </p>
        </div>
      )}
    </section>
  );
}
