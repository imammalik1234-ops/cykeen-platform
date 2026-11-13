import type { Analytics, Task } from '@/lib/api/client';
import { priorities, statuses } from '@/features/tasks/task-meta';
import { AnimatedNumber } from '@/components/ui/animated-number';

export function StatusChart({ data }: { data: Analytics }) {
  const radius = 67;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="status-chart">
      <div className="ring-wrap">
        <svg
          viewBox="0 0 180 180"
          role="img"
          aria-label={`Task status: ${statuses.map((s) => `${s.label} ${data.by_status[s.value] || 0}`).join(', ')}`}
        >
          <circle cx="90" cy="90" r={radius} fill="none" stroke="var(--border)" strokeWidth="16" />
          {data.total > 0 &&
            statuses.map((status) => {
              const count = data.by_status[status.value] || 0;
              const length = (count / data.total) * circumference;
              const position = offset;
              offset += length;
              return (
                <circle
                  key={status.value}
                  className="ring-segment"
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke={status.color}
                  strokeWidth="16"
                  strokeDasharray={`${Math.max(0, length - (count ? 4 : 0))} ${circumference}`}
                  strokeDashoffset={-position}
                  transform="rotate(-90 90 90)"
                />
              );
            })}
        </svg>
        <div className="ring-label">
          <strong>
            <AnimatedNumber value={data.completion_rate} suffix="%" />
          </strong>
          <span>complete</span>
        </div>
      </div>
      <dl className="chart-legend">
        {statuses.map((status) => (
          <div key={status.value}>
            <dt>
              <span className={`legend-dot status-dot-${status.value}`} />
              {status.label}
            </dt>
            <dd>{data.by_status[status.value] || 0}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
export function PriorityChart({ tasks }: { tasks: Task[] }) {
  const counts = priorities.map((priority) => ({
    ...priority,
    count: tasks.filter((task) => task.priority === priority.value).length,
  }));
  const max = Math.max(1, ...counts.map((item) => item.count));
  return (
    <div
      className="priority-chart"
      role="img"
      aria-label={`Priority distribution in the latest ${tasks.length} tasks: ${counts.map((item) => `${item.label} ${item.count}`).join(', ')}`}
    >
      {counts.map((priority) => (
        <div className="priority-row" key={priority.value}>
          <span>{priority.label}</span>
          <div className="bar-track">
            <span
              style={{ width: `${(priority.count / max) * 100}%`, backgroundColor: priority.color }}
            />
          </div>
          <strong>{priority.count}</strong>
        </div>
      ))}
    </div>
  );
}
