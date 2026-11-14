import { useEffect, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { MentionComposer } from './mention-composer';
import { MessageSquare, MoveUpRight, Send } from 'lucide-react';
import { api, type PublicUser, type Comment, type Activity } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/feedback';

export function TaskDiscussion({ id, readOnly = false }: { id: number; readOnly?: boolean }) {
  const { workspace } = useWorkspace();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<'comments' | 'activity'>(
    params.get('discussion') === 'activity' ? 'activity' : 'comments',
  );
  const [body, setBody] = useState('');
  const [mentions, setMentions] = useState<PublicUser[]>([]);
  const commentId = Number(params.get('comment'));
  const activityId = Number(params.get('activity'));
  const referencedActivity = useQuery({
    queryKey: workspaceQueryKey(workspace, 'activity', id, 'reference', activityId),
    queryFn: ({ signal }) => api.activityRecord(id, activityId, signal),
    enabled: Number.isSafeInteger(activityId) && activityId > 0,
  });
  const referenced = useQuery({
    queryKey: workspaceQueryKey(workspace, 'comments', id, 'reference', commentId),
    queryFn: ({ signal }) => api.comment(id, commentId, signal),
    enabled: Number.isSafeInteger(commentId) && commentId > 0,
  });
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
    mutationFn: () =>
      mentions.length
        ? api.addComment(
            id,
            body.trim(),
            mentions.map((u) => u.id),
          )
        : api.addComment(id, body.trim()),
    onSuccess: async () => {
      setBody('');
      setMentions([]);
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
                      <CommentItem
                        comment={comment}
                        key={comment.id}
                        highlighted={comment.id === commentId}
                      />
                    ))}
                </ol>
              ) : (
                <p className="discussion-empty">
                  Good work starts with a conversation. Leave the first comment.
                </p>
              )}
            </>
          )}
          {referenced.isError && <ErrorState error={referenced.error} />}
          {referenced.data &&
            !referenced.isError &&
            !comments.data?.pages.flat().some((c) => c.id === commentId) && (
              <ol className="comment-list">
                <CommentItem comment={referenced.data} highlighted />
              </ol>
            )}
          {!readOnly && (
            <form onSubmit={submit} className="comment-form">
              <MentionComposer
                taskId={id}
                body={body}
                setBody={setBody}
                selected={mentions}
                setSelected={setMentions}
                disabled={post.isPending}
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
          ) : activity.data.pages.flat().length || referencedActivity.data ? (
            <>
              <ol className="activity-timeline">
                {[
                  ...activity.data.pages.flat(),
                  ...(referencedActivity.data &&
                  !activity.data.pages.flat().some((item) => item.id === activityId)
                    ? [referencedActivity.data]
                    : []),
                ].map((item) => (
                  <ActivityItem key={item.id} item={item} highlighted={item.id === activityId} />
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
          {referencedActivity.isError && <ErrorState error={referencedActivity.error} />}
          <p className="scope-note">
            Task history includes creation, assignment, and status changes. It is removed when the
            task is deleted.
          </p>
        </div>
      )}
    </section>
  );
}

function ActivityItem({ item, highlighted }: { item: Activity; highlighted: boolean }) {
  useEffect(() => {
    if (highlighted)
      document.getElementById(`activity-${item.id}`)?.scrollIntoView?.({ block: 'center' });
  }, [highlighted, item.id]);
  return (
    <li id={`activity-${item.id}`} className={highlighted ? 'comment-highlight' : ''}>
      <span className={`timeline-dot event-${item.kind}`} />
      <div>
        <p>{item.detail}</p>
        <small>
          {item.actor_email} · {new Date(item.created_at).toLocaleString()}
        </small>
      </div>
    </li>
  );
}

function CommentItem({
  comment,
  highlighted = false,
}: {
  comment: Comment;
  highlighted?: boolean;
}) {
  useEffect(() => {
    if (highlighted)
      document.getElementById(`comment-${comment.id}`)?.scrollIntoView?.({ block: 'center' });
  }, [highlighted, comment.id]);
  const labels = (comment.mentions || []).map((m) => `@${m.email}`);
  const pattern = labels.length
    ? new RegExp(
        `(${labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
        'g',
      )
    : null;
  return (
    <li id={`comment-${comment.id}`} className={highlighted ? 'comment-highlight' : ''}>
      <header>
        <strong>{comment.author_email}</strong>
        <time>{new Date(comment.created_at).toLocaleString()}</time>
      </header>
      <p>
        {pattern
          ? comment.body
              .split(pattern)
              .map((text, index) =>
                labels.includes(text) ? <mark key={index}>{text}</mark> : text,
              )
          : comment.body}
      </p>
    </li>
  );
}
