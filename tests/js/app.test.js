const fs = require('fs');
const path = require('path');
const { createApp } = require('../../frontend/app');
const { renderTask } = require('../../frontend/render');
const html = fs.readFileSync(path.join(__dirname, '../../frontend/index.html'), 'utf8');
const task = { id: 1, owner_id: 1, priority: 'medium', title: 'Finish report', description: 'Explain implementation', status: 'todo',
  category_id: 1, created_at: '2026-11-02T00:00:00Z' };
const session = { user: { id: 1, email: 'intern@example.test', role: 'user' }, csrf_token: 'csrf' };
const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
let app, api;

beforeEach(() => {
  document.documentElement.innerHTML = html;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'info').mockImplementation(() => {});
  api = { setCsrf: jest.fn(), request: jest.fn(async url => {
    if (url === '/api/auth/me' || url === '/api/auth/login') return session;
    if (url === '/api/categories') return [{ id: 1, name: 'Work' }];
    if (url === '/api/team') return [session.user];
    if (url === '/api/analytics') return { total: 1, completed: 0, overdue: 0, completion_rate: 0,
      by_status: { todo: 1, in_progress: 0, review: 0, done: 0 }, demo_tasks: 0 };
    if (url.includes('/comments') || url.includes('/activity')) return [];
    if (url.startsWith('/api/tasks?')) return [task];
    return {};
  }) };
  app = createApp(document, api);
});
afterEach(() => jest.restoreAllMocks());

test('loads a signed-in dashboard from API', async () => {
  await app.start();
  expect(document.getElementById('workspace-view').hidden).toBe(false);
  expect(document.getElementById('total-count').textContent).toBe('1');
  expect(document.getElementById('task-list').textContent).toContain('Finish report');
  expect(api.setCsrf).toHaveBeenCalledWith('csrf');
});
test('401 shows login and clears private tasks', async () => {
  api.request.mockRejectedValue(Object.assign(new Error('Sign in required'), { status: 401 }));
  await app.start();
  expect(document.getElementById('auth-view').hidden).toBe(false);
  expect(document.getElementById('workspace-view').hidden).toBe(true);
  expect(document.getElementById('notice').hidden).toBe(true);
});
test('filters show an accessible empty state', async () => {
  await app.start();
  const search = document.getElementById('search');
  search.value = 'absent';
  search.dispatchEvent(new Event('input'));
  expect(document.getElementById('task-list').children).toHaveLength(0);
  expect(document.getElementById('task-state').textContent).toContain('No tasks match');
});
test('renders task text without executing HTML and exposes edit/delete buttons', () => {
  const edit = jest.fn(), remove = jest.fn();
  const item = renderTask(document, { ...task, title: '<img src=x onerror=alert(1)>' }, [], edit, remove);
  expect(item.querySelector('img')).toBeNull();
  expect(item.textContent).toContain('<img');
  item.querySelector('.edit').click();
  item.querySelector('.delete').click();
  expect(edit).toHaveBeenCalled();
  expect(remove).toHaveBeenCalled();
});
test('creates a task and refreshes', async () => {
  await app.start();
  document.getElementById('new-task').click();
  document.getElementById('task-title').value = 'New task';
  document.getElementById('task-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await flush();
  expect(api.request).toHaveBeenCalledWith('/api/tasks', expect.objectContaining({ method: 'POST',
    body: expect.objectContaining({ title: 'New task', category_id: null }) }));
  expect(document.getElementById('task-dialog').open).toBe(false);
});
test('edits an existing task with PUT', async () => {
  await app.start();
  document.querySelector('.edit').click();
  document.getElementById('task-title').value = 'Revised';
  document.getElementById('task-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await flush();
  expect(api.request).toHaveBeenCalledWith('/api/tasks/1', expect.objectContaining({ method: 'PUT' }));
});
test('deletes only after confirmation', async () => {
  await app.start();
  jest.spyOn(window, 'confirm').mockReturnValue(false);
  document.querySelector('.delete').click();
  await flush();
  expect(api.request).not.toHaveBeenCalledWith('/api/tasks/1', { method: 'DELETE' });
  window.confirm.mockReturnValue(true);
  document.querySelector('.delete').click();
  await flush();
  expect(api.request).toHaveBeenCalledWith('/api/tasks/1', { method: 'DELETE' });
});
test('server validation preserves editor contents', async () => {
  await app.start();
  document.getElementById('new-task').click();
  document.getElementById('task-title').value = 'Keep this';
  api.request.mockRejectedValue(new Error('Unknown category'));
  document.getElementById('task-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await flush();
  expect(document.getElementById('task-title').value).toBe('Keep this');
  expect(document.getElementById('editor-error').textContent).toBe('Unknown category');
  expect(document.getElementById('save-task').disabled).toBe(false);
});
test('logout hides workspace only after success', async () => {
  await app.start();
  document.getElementById('logout').click();
  await flush();
  expect(api.request).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' });
  expect(document.getElementById('workspace-view').hidden).toBe(true);
});
test('registers then prompts for login', async () => {
  document.getElementById('auth-toggle').click();
  document.getElementById('email').value = 'intern@example.test';
  document.getElementById('password').value = 'a-long-password';
  document.getElementById('auth-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await flush();
  expect(api.request).toHaveBeenCalledWith('/api/auth/register', expect.anything());
  expect(app.state.mode).toBe('login');
  expect(document.getElementById('notice').textContent).toContain('Account created');
});
test('network errors show a recoverable message', async () => {
  await app.start();
  api.request.mockRejectedValue(new Error('Connection lost'));
  await app.loadTasks();
  expect(document.getElementById('notice').textContent).toBe('Connection lost');
  expect(document.getElementById('refresh').disabled).toBe(false);
});

test('failed pagination preserves the current page and enables retry', async () => {
  await app.start();
  app.state.tasks = Array.from({ length: 100 }, (_, i) => ({ ...task, id: i + 1 }));
  app.renderTasks();
  api.request.mockRejectedValue(new Error('Connection lost'));
  document.getElementById('next-page').click();
  await flush();
  expect(app.state.page).toBe(0);
  expect(document.getElementById('next-page').disabled).toBe(false);
  expect(document.getElementById('page-number').textContent).toBe('Page 1');
});

test('switches between four-column board and list without duplicate task controls', async () => {
  await app.start();
  document.getElementById('view-board').click();
  expect(document.querySelectorAll('.board-column')).toHaveLength(4);
  expect(document.querySelectorAll('#task-list .task-item')).toHaveLength(0);
  expect(document.getElementById('task-board').textContent).toContain('Finish report');
  document.getElementById('view-list').click();
  expect(document.querySelectorAll('#task-list .task-item')).toHaveLength(1);
  expect(document.getElementById('task-board').hidden).toBe(true);
});

test('accessible status control sends a minimal PATCH', async () => {
  await app.start();
  const select = document.querySelector('.quick-status');
  select.value = 'review';
  select.dispatchEvent(new Event('change'));
  await flush();
  expect(api.request).toHaveBeenCalledWith('/api/tasks/1/status', { method: 'PATCH', body: { status: 'review' } });
});

test('server filters encode search text and selected priority and assignee', async () => {
  await app.start();
  document.getElementById('search').value = 'scope & review';
  document.getElementById('priority-filter').value = 'high';
  document.getElementById('assignee-filter').value = '1';
  document.getElementById('apply-filters').click();
  await flush();
  const urls = api.request.mock.calls.map(call => call[0]).filter(url => url.startsWith('/api/tasks?'));
  const query = new URLSearchParams(urls.at(-1).split('?')[1]);
  expect(query.get('q')).toBe('scope & review');
  expect(query.get('priority')).toBe('high');
  expect(query.get('assignee_id')).toBe('1');
});

test('dashboard analytics use the server total independently of one rendered page', async () => {
  await app.start();
  const implementation = api.request.getMockImplementation();
  api.request.mockImplementation(async url => url === '/api/analytics'
    ? { total: 200, completed: 90, overdue: 7, completion_rate: 45,
      by_status: { todo: 40, in_progress: 20, review: 50, done: 90 }, demo_tasks: 12 }
    : implementation(url));
  await app.loadTasks();
  expect(document.getElementById('total-count').textContent).toBe('200');
  expect(document.getElementById('completion-rate').textContent).toBe('45%');
  expect(document.getElementById('overdue-count').textContent).toBe('7');
  expect(document.getElementById('demo-banner').hidden).toBe(false);
  expect(document.querySelectorAll('#status-chart meter')).toHaveLength(4);
});

test('discussion renders untrusted comments as text and posts validated text', async () => {
  await app.start();
  const implementation = api.request.getMockImplementation();
  api.request.mockImplementation(async (url, options) => url.includes('/comments')
    ? [{ id: 1, author_email: 'author@example.test', body: '<img src=x onerror=alert(1)>', created_at: task.created_at }]
    : implementation(url, options));
  document.querySelector('.edit').click();
  await flush();
  expect(document.querySelector('#comment-list img')).toBeNull();
  expect(document.getElementById('comment-list').textContent).toContain('<img');
  document.getElementById('comment-body').value = '  Looks ready  ';
  document.getElementById('comment-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await flush();
  expect(api.request).toHaveBeenCalledWith('/api/tasks/1/comments', { method: 'POST', body: { body: 'Looks ready' } });
  expect(document.getElementById('comment-body').value).toBe('');
});

test('assignees get status and discussion controls without owner-only edit or delete', async () => {
  await app.start();
  app.state.tasks = [{ ...task, owner_id: 99, assignee_id: 1 }];
  app.renderTasks();
  expect(document.querySelector('.delete')).toBeNull();
  expect(document.querySelector('.edit')).toBeNull();
  expect(document.querySelector('.quick-status')).not.toBeNull();
  document.querySelector('[aria-label="View discussion for Finish report"]').click();
  expect(document.getElementById('save-task').hidden).toBe(true);
  expect(document.getElementById('task-title').disabled).toBe(true);
});

test('logout invalidates an in-flight task load before it can repopulate private rows', async () => {
  await app.start();
  let complete;
  const pending = new Promise(resolve => { complete = resolve; });
  const implementation = api.request.getMockImplementation();
  api.request.mockImplementation(url => url.startsWith('/api/tasks?') ? pending : implementation(url));
  const loading = app.loadTasks();
  document.getElementById('logout').click();
  await flush();
  complete([task]);
  await loading;
  expect(app.state.tasks).toEqual([]);
  expect(document.querySelectorAll('#task-list .task-item')).toHaveLength(0);
});
