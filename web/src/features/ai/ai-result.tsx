import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api, type AIIntelligence } from '@/lib/api/client';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/feedback';

export function AIResult({ result }: { result: AIIntelligence }) {
  const navigate = useNavigate();
  const open = useMutation({
    mutationFn: async (evidence: AIIntelligence['evidence'][number]) => {
      if (!evidence.href || !evidence.href.startsWith('/')) throw new Error('Source unavailable.');
      const url = new URL(evidence.href, window.location.origin);
      if (url.origin !== window.location.origin) throw new Error('Source unavailable.');
      const taskId = Number(url.searchParams.get('task'));
      if (taskId) {
        await api.task(taskId);
        const commentId = Number(url.searchParams.get('comment'));
        if (commentId) await api.comment(taskId, commentId);
        const activityId = Number(url.searchParams.get('activity'));
        if (activityId) await api.activityRecord(taskId, activityId);
      } else {
        const projectId = Number(url.pathname.match(/^\/projects\/(\d+)$/)?.[1]);
        if (!projectId) throw new Error('Source unavailable.');
        await api.project(projectId);
      }
      return evidence.href;
    },
    onSuccess: (href) => navigate(href),
  });
  const metrics = result.metrics;
  return (
    <article className="ai-result">
      <header>
        <h3>Measured facts</h3>
        <p>
          As of <time dateTime={result.as_of}>{new Date(result.as_of).toLocaleString()}</time>
        </p>
        <p>
          {metrics.coverage === 'entire_project'
            ? 'All tasks in this project'
            : 'Retrieved task sample in your workspace'}
        </p>
      </header>
      <dl className="ai-metrics">
        {Object.entries({
          Total: metrics.total,
          Completed: metrics.completed,
          'In progress': metrics.in_progress,
          Overdue: metrics.overdue,
          Unassigned: metrics.unassigned,
        }).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>Priority and outstanding workload</summary>
        <ul>
          {Object.entries(metrics.priority_distribution).map(([priority, count]) => (
            <li key={priority}>
              {priority}: {count}
            </li>
          ))}
        </ul>
        <ul>
          {metrics.workload.map((row) => (
            <li key={row.assignee_id ?? 'unassigned'}>
              {row.assignee_id ? `Member #${row.assignee_id}` : 'Unassigned'}: {row.count}{' '}
              outstanding
            </li>
          ))}
        </ul>
        {metrics.workload_truncated && <p>Top 20 workload groups shown.</p>}
        <h4>Upcoming deadlines</h4>
        <ul>
          {metrics.upcoming_deadlines.map((item) => (
            <li key={item.task_id}>
              {item.title}: {item.due_date}
            </li>
          ))}
        </ul>
        {!metrics.upcoming_deadlines.length && <p>No upcoming deadlines in this measured scope.</p>}
      </details>
      {result.context_limited && (
        <p className="ai-note">
          Task details and recent history are a bounded sample. Some information may be missing.
        </p>
      )}
      <h3>AI interpretation</h3>
      {result.interpretation.insufficient_information && (
        <p className="ai-note">There is not enough information for a complete answer.</p>
      )}
      <p className="ai-prose">{result.interpretation.answer}</p>
      <ul className="ai-observations">
        {result.interpretation.observations.map((item, i) => (
          <li key={i}>
            <strong>{item.kind.replace('_', ' ')}:</strong> {item.text}
            <small>Evidence: {item.evidence_ids.join(', ')}</small>
          </li>
        ))}
      </ul>
      <h4>Supporting evidence</h4>
      <ul className="ai-evidence">
        {result.evidence.map((item) => (
          <li key={item.id}>
            {item.href ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={open.isPending}
                onClick={() => open.mutate(item)}
              >
                {item.label}
              </Button>
            ) : (
              <span>{item.label} — shown above</span>
            )}
          </li>
        ))}
      </ul>
      {open.isError && <ErrorState error={open.error} />}
    </article>
  );
}
