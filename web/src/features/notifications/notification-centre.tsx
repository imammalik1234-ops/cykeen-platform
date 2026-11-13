import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Popover } from 'radix-ui';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, ExternalLink, X } from 'lucide-react';
import { api, type Notification } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui/feedback';

function useUnreadCount() {
  const { workspace } = useWorkspace();
  return useQuery({
    queryKey: workspaceQueryKey(workspace, 'notifications', 'count'),
    queryFn: ({ signal }) => api.notificationCount(signal),
    enabled: !!workspace,
    refetchInterval: 30_000,
    retry: false,
  });
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const count = useUnreadCount();
  const unread = count.isError ? 0 : count.data?.count || 0;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="notification-bell"
          aria-label={`Notifications, ${unread} unread`}
        >
          <Bell />
          {unread > 0 && (
            <span className="notification-count" aria-hidden="true">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="notification-popover"
          sideOffset={12}
          align="end"
          aria-label="Recent notifications"
        >
          <header>
            <h2>Notifications</h2>
            <Popover.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close notifications">
                <X />
              </Button>
            </Popover.Close>
          </header>
          {count.isError && <ErrorState error={count.error} retry={() => void count.refetch()} />}
          <NotificationFeed compact close={() => setOpen(false)} />
          <Link
            className="notification-centre-link"
            to="/notifications"
            onClick={() => setOpen(false)}
          >
            Open notification centre <ExternalLink size={14} />
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function NotificationFeed({
  unread = false,
  compact = false,
  close,
}: {
  unread?: boolean;
  compact?: boolean;
  close?: () => void;
}) {
  const { workspace } = useWorkspace();
  const client = useQueryClient();
  const navigate = useNavigate();
  const count = useUnreadCount();
  const limit = compact ? 5 : 25;
  const list = useInfiniteQuery({
    queryKey: workspaceQueryKey(workspace, 'notifications', 'list', unread, limit),
    queryFn: ({ pageParam, signal }) =>
      api.notifications({ unread, limit, before: pageParam }, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.length === limit ? last[last.length - 1].id : undefined),
    enabled: !!workspace,
    refetchInterval: 30_000,
    retry: false,
  });
  const refresh = () =>
    client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'notifications') });
  const mark = useMutation({
    mutationFn: (id: number) => api.readNotification(id),
    onSuccess: refresh,
    onError: refresh,
  });
  const all = useMutation({
    mutationFn: () => api.readAllNotifications(),
    onSuccess: refresh,
    onError: refresh,
  });
  const open = useMutation({
    mutationFn: async (notice: Notification) => {
      // Reauthorize on activation, including when a preview was loaded before revocation.
      let destination: string;
      if (notice.task_id) {
        const task = await api.task(notice.task_id);
        if (notice.comment_id) await api.comment(task.id, notice.comment_id);
        const params = new URLSearchParams({ task: String(task.id) });
        if (notice.comment_id) params.set('comment', String(notice.comment_id));
        if (task.project_id) {
          params.set('tab', 'tasks');
          destination = `/projects/${task.project_id}?${params}`;
        } else destination = `/tasks?${params}`;
      } else if (notice.project_id) {
        await api.project(notice.project_id);
        destination = `/projects/${notice.project_id}`;
      } else throw new Error('This resource is no longer available.');
      await api.readNotification(notice.id);
      return destination;
    },
    onSuccess: async (destination) => {
      await refresh();
      close?.();
      navigate(destination);
    },
    onError: refresh,
  });
  const busy = mark.isPending || all.isPending || open.isPending;
  const error = mark.error || all.error || open.error;
  // Never retain previews after a failed authorization/refetch response.
  return (
    <div className={`notification-feed ${compact ? 'is-compact' : ''}`}>
      <div className="notification-actions">
        <span>{workspace?.name} · Current workspace</span>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy || count.isError || !count.data?.count}
          onClick={() => all.mutate()}
        >
          <CheckCheck /> Mark all as read
        </Button>
      </div>
      {error && <ErrorState error={error} />}
      {list.isError ? (
        <ErrorState error={list.error} retry={() => void list.refetch()} />
      ) : list.isPending || !list.isFetchedAfterMount ? (
        <PageSkeleton />
      ) : !list.data.pages.flat().length ? (
        <EmptyState title={unread ? 'All caught up.' : 'A quiet moment.'}>
          {unread
            ? 'No unread notifications in this workspace.'
            : 'Assignments, conversations and project updates will appear here.'}
        </EmptyState>
      ) : (
        <>
          <ol className="notification-list">
            {list.data.pages.flat().map((notice) => (
              <li key={notice.id} className={notice.read_at ? 'is-read' : 'is-unread'}>
                <span
                  className="notification-unread-dot"
                  aria-label={notice.read_at ? 'Read' : 'Unread'}
                />
                <div>
                  <button
                    className="notification-title"
                    disabled={busy}
                    onClick={() => open.mutate(notice)}
                  >
                    {notice.content}
                  </button>
                  <small>
                    {notice.actor_email || 'CYKEEN'} ·{' '}
                    <time dateTime={notice.created_at}>
                      {new Date(notice.created_at).toLocaleString()}
                    </time>
                  </small>
                </div>
                {!notice.read_at && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    aria-label={`Mark as read: ${notice.content}`}
                    onClick={() => mark.mutate(notice.id)}
                  >
                    Mark read
                  </Button>
                )}
              </li>
            ))}
          </ol>
          {!compact && list.hasNextPage && (
            <Button
              variant="outline"
              disabled={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              Load older notifications
            </Button>
          )}
        </>
      )}
    </div>
  );
}

export function NotificationCentre() {
  const [unread, setUnread] = useState(false);
  const count = useUnreadCount();
  return (
    <div className="notifications-page page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">STAY IN THE CONVERSATION</p>
          <h1>
            Notifications<span>.</span>
          </h1>
          <p>Assignments, mentions and project updates for your current workspace.</p>
        </div>
      </div>
      <section className="work-surface">
        <div className="notification-filters" aria-label="Notification filters">
          <Button
            variant={unread ? 'ghost' : 'default'}
            aria-pressed={!unread}
            onClick={() => setUnread(false)}
          >
            All
          </Button>
          <Button
            variant={unread ? 'default' : 'ghost'}
            aria-pressed={unread}
            onClick={() => setUnread(true)}
          >
            Unread{count.data && !count.isError ? ` (${count.data.count})` : ''}
          </Button>
        </div>
        {count.isError && <ErrorState error={count.error} retry={() => void count.refetch()} />}
        <NotificationFeed unread={unread} />
      </section>
    </div>
  );
}
