import type { ComponentProps, ReactNode } from 'react';
import { RefreshCw, Sprout } from 'lucide-react';
import { Button } from './button';
import { cn } from '@/lib/utils';

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-art" aria-hidden="true">
        <Sprout size={24} strokeWidth={1.5} />
      </div>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}

export function Feedback({
  tone = 'success',
  className,
  ...props
}: ComponentProps<'div'> & {
  tone?: 'success' | 'danger' | 'warning';
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('feedback', `feedback-${tone}`, className)}
      {...props}
    />
  );
}
export function ErrorState({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div className="error-state" role="alert">
      <div>
        <strong>We couldn’t load this.</strong>
        <p>{error.message}</p>
      </div>
      {retry && (
        <Button variant="outline" size="sm" onClick={retry}>
          <RefreshCw /> Try again
        </Button>
      )}
    </div>
  );
}
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden="true" />;
}
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading your work" className="page-enter space-y-6">
      <span className="sr-only">Loading your work…</span>
      <Skeleton className="h-12 w-2/3" />
      <Skeleton className="h-64 w-full" />
      <div className="grid grid-cols-2 gap-5">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}
