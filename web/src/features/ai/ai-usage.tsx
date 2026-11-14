import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { ErrorState } from '@/components/ui/feedback';

export function AIUsage() {
  const { workspace } = useWorkspace();
  const usage = useQuery({
    queryKey: workspaceQueryKey(workspace, 'ai', 'usage'),
    queryFn: ({ signal }) => api.aiUsage(signal),
    enabled: !!workspace,
    refetchInterval: 30_000,
  });
  return (
    <details className="ai-note">
      <summary>Your AI usage and limits</summary>
      {usage.isError ? (
        <ErrorState error={usage.error} retry={() => void usage.refetch()} />
      ) : usage.isPending ? (
        <p role="status">Loading usage…</p>
      ) : (
        <>
          <p>
            Last 30 days in this workspace: {usage.data.requests} requests; {usage.data.succeeded}{' '}
            succeeded, {usage.data.failed} failed, {usage.data.discarded} discarded after access or
            validation checks, {usage.data.in_progress} in progress.
          </p>
          <p>
            Reported tokens: {usage.data.known_input_tokens} input, {usage.data.known_output_tokens}{' '}
            output. Usage is unavailable for {usage.data.requests_with_unknown_usage} requests.
            These totals are not a bill.
          </p>
          <p>
            {usage.data.requests_remaining} of {usage.data.requests_per_minute} requests remain in
            the current minute across workspaces. {usage.data.active_requests} active; up to{' '}
            {usage.data.concurrent_limit} at once per user on this server process.
          </p>
          <p>
            Input limit: {usage.data.max_input_chars} characters and a conservative{' '}
            {usage.data.max_input_tokens} token budget including context and schema. Output limit:{' '}
            {usage.data.max_output_tokens} tokens per request. Limits refresh every 30 seconds.
          </p>
        </>
      )}
    </details>
  );
}
