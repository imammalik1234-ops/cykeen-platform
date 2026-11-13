import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  Columns3,
  List,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { Category, PublicUser, TaskFilters } from '@/lib/api/client';
import { priorities, statuses } from './task-meta';
import { taskViewUrl, type TaskView } from './task-filters';
import { ProjectFilter } from './project-filter';

export function TaskToolbar({
  view,
  params,
  filters,
  categories,
  team,
  active,
  update,
  clear,
  projectPath,
}: {
  view: TaskView;
  params: URLSearchParams;
  filters: TaskFilters;
  categories: Category[];
  team: PublicUser[];
  active: boolean;
  update: (name: string, value: string) => void;
  clear: () => void;
  projectPath?: string;
}) {
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    update('q', String(new FormData(event.currentTarget).get('q') || '').trim());
  }
  return (
    <>
      <div className="work-toolbar">
        <div className="view-tabs">
          {(
            [
              { value: 'list', label: 'List', icon: List },
              { value: 'board', label: 'Board', icon: Columns3 },
              { value: 'calendar', label: 'Calendar', icon: CalendarDays },
            ] as const
          ).map(({ value, label, icon: Icon }) => (
            <Link
              key={value}
              to={taskViewUrl(value, params, projectPath)}
              aria-current={view === value ? 'page' : undefined}
            >
              <Icon size={16} /> {label}
            </Link>
          ))}
        </div>
        <form role="search" onSubmit={search} className="task-search">
          <Search size={16} />
          <input
            key={params.get('q') || ''}
            name="q"
            aria-label="Filter tasks by title or description"
            placeholder="Find a task…"
            defaultValue={params.get('q') || ''}
            maxLength={200}
          />
          <button type="submit" aria-label="Apply search">
            <ArrowRight size={17} />
          </button>
        </form>
      </div>
      <div className="filter-row">
        <span className="filter-label">
          <SlidersHorizontal size={14} /> Filter by
        </span>
        <select
          aria-label="Filter status"
          value={filters.status || ''}
          onChange={(event) => update('status', event.target.value)}
        >
          <option value="">All statuses</option>
          {statuses.map((status) => (
            <option key={status.value} value={status.value}>
              {status.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter priority"
          value={filters.priority || ''}
          onChange={(event) => update('priority', event.target.value)}
        >
          <option value="">All priorities</option>
          {priorities.map((priority) => (
            <option key={priority.value} value={priority.value}>
              {priority.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter category"
          value={params.get('category') || ''}
          onChange={(event) => update('category', event.target.value)}
        >
          <option value="">All categories</option>
          <option value="uncategorized">Uncategorized</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter assignee"
          value={params.get('assignee') || ''}
          onChange={(event) => update('assignee', event.target.value)}
        >
          <option value="">All assignees</option>
          <option value="unassigned">Unassigned</option>
          {team.map((member) => (
            <option key={member.id} value={member.id}>
              {member.email}
            </option>
          ))}
        </select>
        {!projectPath && (
          <ProjectFilter
            value={params.get('project') || ''}
            update={(value) => update('project', value)}
          />
        )}
        <label className="due-filter">
          Due from
          <input
            aria-label="Due from"
            type="date"
            min="0001-01-01"
            max="9999-12-31"
            value={params.get('from') || ''}
            onChange={(event) => update('from', event.target.value)}
          />
        </label>
        <label className="due-filter">
          Due to
          <input
            aria-label="Due to"
            type="date"
            min="0001-01-01"
            max="9999-12-31"
            value={params.get('to') || ''}
            onChange={(event) => update('to', event.target.value)}
          />
        </label>
        <label className="overdue-toggle">
          <input
            type="checkbox"
            checked={!!filters.overdue}
            onChange={(event) => update('overdue', event.target.checked ? 'true' : '')}
          />{' '}
          Overdue
        </label>
        {active && (
          <button className="clear-filters" onClick={() => clear()}>
            Clear <X size={12} />
          </button>
        )}
      </div>
    </>
  );
}
