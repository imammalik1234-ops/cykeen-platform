/** Use textContent for untrusted data; never interpolate task content as markup. */
function renderTask(document, task, categories, onEdit, onDelete, options = {}) {
  const item = document.createElement('li');
  item.className = 'task-item';
  const icon = document.createElement('span');
  icon.className = 'task-icon';
  icon.textContent = task.status === 'done' ? '✓' : '·';
  icon.setAttribute('aria-hidden', 'true');
  const body = document.createElement('div');
  body.className = 'task-body';
  const title = document.createElement('h3');
  title.textContent = task.title;
  const description = document.createElement('p');
  description.textContent = task.description;
  const meta = document.createElement('div');
  meta.className = 'task-meta';
  const badge = document.createElement('span');
  badge.className = `badge ${task.status}`;
  badge.textContent = { todo: 'To Do', in_progress: 'In Progress', review: 'Review', done: 'Completed' }[task.status];
  const priority = document.createElement('span');
  priority.className = `priority ${task.priority || 'medium'}`;
  priority.textContent = task.priority || 'medium';
  const category = document.createElement('span');
  category.textContent = categories.find(c => c.id === task.category_id)?.name || 'Uncategorized';
  const date = document.createElement('span');
  date.textContent = `Created ${new Date(task.created_at).toLocaleDateString()}`;
  const assigned = document.createElement('span');
  assigned.textContent = options.team?.find(user => user.id === task.assignee_id)?.email || 'Unassigned';
  meta.append(badge, priority, category, assigned, date);
  if (task.due_date) {
    const due = document.createElement('span');
    due.className = task.is_overdue ? 'due overdue' : 'due';
    due.textContent = `${task.is_overdue ? 'Overdue · ' : 'Due '}${task.due_date}`;
    meta.append(due);
  }
  if (task.is_demo) {
    const demo = document.createElement('span');
    demo.className = 'demo-tag';
    demo.textContent = 'Demo';
    meta.append(demo);
  }
  body.append(title, description, meta);
  const actions = document.createElement('div');
  actions.className = 'task-actions';
  for (const [label, callback] of [['Edit', onEdit], ['Delete', onDelete]]) {
    if (options.canManage === false) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.className = label.toLowerCase();
    button.setAttribute('aria-label', `${label} task: ${task.title}`);
    button.addEventListener('click', () => callback(task, button));
    actions.append(button);
  }
  if (options.onStatus) {
    const status = document.createElement('select');
    status.className = 'quick-status';
    status.setAttribute('aria-label', `Status for ${task.title}`);
    for (const [value, label] of Object.entries({ todo: 'To Do', in_progress: 'In Progress', review: 'Review', done: 'Completed' })) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      status.append(option);
    }
    status.value = task.status;
    status.addEventListener('change', () => options.onStatus(task, status));
    actions.prepend(status);
  }
  if (options.onDetails) {
    const details = document.createElement('button');
    details.type = 'button';
    details.textContent = 'Discussion';
    details.setAttribute('aria-label', `View discussion for ${task.title}`);
    details.addEventListener('click', () => options.onDetails(task));
    actions.append(details);
  }
  item.append(icon, body, actions);
  return item;
}
if (typeof module !== 'undefined') module.exports = { renderTask };
