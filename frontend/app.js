/* Accessible single-page interface; backend remains the authority for validation. */
const apiFactory = typeof module !== 'undefined' ? require('./api').createApi : createApi;
const taskRenderer = typeof module !== 'undefined' ? require('./render').renderTask : renderTask;
const eventLogger = typeof module !== 'undefined' ? require('./logger') : logger;

function createApp(document, api = apiFactory()) {
  const el = id => document.getElementById(id);
  const state = { mode: 'login', tasks: [], categories: [], team: [], analytics: null,
    page: 0, editing: null, user: null, view: 'list', loadVersion: 0 };
  const statuses = { todo: 'To Do', in_progress: 'In Progress', review: 'Review', done: 'Completed' };
  const notice = (message, error = false) => {
    el('notice').textContent = message;
    el('notice').classList.toggle('error', error);
    el('notice').hidden = !message;
    el('notice').setAttribute('role', error ? 'alert' : 'status');
  };
  function showAuth() {
    api.setCsrf('');
    state.user = null;
    state.loadVersion += 1;
    state.editing = null;
    state.tasks = [];
    state.analytics = null;
    state.team = [];
    el('task-list').replaceChildren();
    el('task-board').replaceChildren();
    el('team-list').replaceChildren();
    el('comment-list').replaceChildren();
    el('activity-list').replaceChildren();
    el('auth-view').hidden = false;
    el('workspace-view').hidden = true;
    el('logout').hidden = true;
    el('nav-team').hidden = true;
    el('identity').textContent = 'Your workspace';
    el('role-label').textContent = 'Sign in to get started';
    if (el('task-dialog').open) el('task-dialog').close();
  }
  function failure(error) {
    eventLogger.error('request_failed');
    if (error.status === 401) showAuth();
    notice(error.message, true);
  }
  function renderTasks() {
    const search = el('search').value.toLowerCase();
    const status = el('status-filter').value;
    const tasks = state.tasks.filter(task =>
      `${task.title} ${task.description}`.toLowerCase().includes(search)
      && (status === 'all' || task.status === status)
      && (el('priority-filter').value === 'all' || task.priority === el('priority-filter').value)
      && (el('category-filter').value === 'all' || (el('category-filter').value === 'uncategorized'
        ? !task.category_id : task.category_id === Number(el('category-filter').value)))
      && (el('assignee-filter').value === 'all' || (el('assignee-filter').value === 'unassigned'
        ? !task.assignee_id : task.assignee_id === Number(el('assignee-filter').value)))
      && (!el('overdue-filter').checked || task.is_overdue));
    const render = task => taskRenderer(document, task, state.categories, editTask, deleteTask, {
      team: state.team, onStatus: changeStatus, onDetails: editTask,
      canManage: state.user?.role === 'admin' || state.user?.id === task.owner_id,
    });
    el('task-list').replaceChildren(...(state.view === 'list' ? tasks.map(render) : []));
    el('task-board').replaceChildren();
    if (state.view === 'board') {
      for (const [status, label] of Object.entries(statuses)) {
        const column = document.createElement('section');
        column.className = `board-column ${status}`;
        column.setAttribute('aria-label', label);
        const heading = document.createElement('h3');
        const group = tasks.filter(task => task.status === status);
        heading.textContent = `${label} · ${group.length}`;
        const list = document.createElement('ul');
        list.append(...group.map(render));
        column.append(heading, list);
        el('task-board').append(column);
      }
    }
    el('task-list').hidden = state.view !== 'list';
    el('task-board').hidden = state.view !== 'board';
    for (const view of ['list', 'board']) {
      el(`view-${view}`).setAttribute('aria-pressed', String(state.view === view));
      el(`view-${view}`).classList.toggle('selected', state.view === view);
    }
    el('task-count').textContent = tasks.length;
    el('task-state').textContent = tasks.length ? '' : state.tasks.length
      ? 'No tasks match these filters.' : 'A clear space. Create your first task to get started.';
    el('task-state').hidden = tasks.length > 0;
    el('page-number').textContent = `Page ${state.page + 1}`;
    el('previous-page').disabled = state.page === 0;
    el('next-page').disabled = state.tasks.length < 100;
  }
  async function loadTasks(page = state.page) {
    const version = ++state.loadVersion;
    el('task-state').hidden = false;
    el('task-state').textContent = 'Loading your tasks…';
    document.querySelector('.task-panel').setAttribute('aria-busy', 'true');
    el('refresh').disabled = true;
    el('next-page').disabled = true;
    el('previous-page').disabled = true;
    try {
      const query = new URLSearchParams({ limit: '100', offset: String(page * 100) });
      if (el('search').value.trim()) query.set('q', el('search').value.trim());
      for (const [id, key] of [['status-filter', 'status'], ['priority-filter', 'priority'], ['category-filter', 'category_id'], ['assignee-filter', 'assignee_id']]) {
        const value = el(id).value;
        if (value !== 'all') {
          if (value === 'uncategorized') query.set('uncategorized', 'true');
          else query.set(key, value);
        }
      }
      if (el('overdue-filter').checked) query.set('overdue', 'true');
      const tasks = await api.request(`/api/tasks?${query}`);
      if (version !== state.loadVersion || !state.user) return;
      state.tasks = tasks;
      state.page = page;
      renderTasks();
      const analytics = await api.request('/api/analytics');
      if (version !== state.loadVersion || !state.user) return;
      state.analytics = analytics;
      renderAnalytics();
    } catch (error) {
      el('task-state').textContent = 'Tasks could not be loaded. Use Refresh to try again.';
      failure(error);
    } finally {
      el('refresh').disabled = false;
      el('previous-page').disabled = state.page === 0;
      el('next-page').disabled = state.tasks.length < 100;
      document.querySelector('.task-panel').setAttribute('aria-busy', 'false');
    }
  }
  function renderAnalytics() {
    const data = state.analytics;
    el('total-count').textContent = data.total;
    el('progress-count').textContent = data.by_status.in_progress;
    el('done-count').textContent = data.completed;
    el('overdue-count').textContent = data.overdue;
    el('completion-rate').textContent = `${data.completion_rate}%`;
    el('demo-banner').hidden = !data.demo_tasks;
    el('status-chart').replaceChildren();
    for (const [status, label] of Object.entries(statuses)) {
      const row = document.createElement('div');
      row.className = `chart-row ${status}`;
      const title = document.createElement('span');
      title.textContent = label;
      const meter = document.createElement('meter');
      meter.max = data.total || 1;
      meter.value = data.by_status[status];
      meter.setAttribute('aria-label', `${label}: ${data.by_status[status]} tasks`);
      const count = document.createElement('strong');
      count.textContent = data.by_status[status];
      row.append(title, meter, count);
      el('status-chart').append(row);
    }
  }
  async function enterWorkspace(session) {
    state.user = session.user;
    api.setCsrf(session.csrf_token);
    state.page = 0;
    el('identity').textContent = session.user.email;
    el('role-label').textContent = session.user.role === 'admin' ? 'Administrator · all tasks' : 'Personal workspace';
    el('scope-label').textContent = session.user.role === 'admin'
      ? 'Administrator view: manage and assign tasks across the team.'
      : 'Tasks you own or are assigned to. Only authorized work is shown.';
    el('auth-view').hidden = true;
    el('workspace-view').hidden = false;
    el('logout').hidden = false;
    el('nav-team').hidden = session.user.role !== 'admin';
    el('assignment-field').hidden = session.user.role !== 'admin';
    el('nav-dashboard').click();
    for (const id of ['search']) el(id).value = '';
    for (const id of ['status-filter', 'priority-filter', 'category-filter', 'assignee-filter']) el(id).value = 'all';
    el('overdue-filter').checked = false;
    try {
      state.categories = await api.request('/api/categories');
      const select = el('task-category');
      select.replaceChildren(new Option('Uncategorized', ''));
      for (const category of state.categories) select.add(new Option(category.name, category.id));
      const categoryFilter = el('category-filter');
      categoryFilter.replaceChildren(new Option('All categories', 'all'), new Option('Uncategorized', 'uncategorized'));
      for (const category of state.categories) categoryFilter.add(new Option(category.name, category.id));
      state.team = await api.request('/api/team');
      el('task-assignee').replaceChildren(new Option('Unassigned', ''));
      el('assignee-filter').replaceChildren(new Option('All assignees', 'all'), new Option('Unassigned', 'unassigned'));
      el('team-list').replaceChildren();
      for (const member of state.team) {
        el('task-assignee').add(new Option(member.email, member.id));
        el('assignee-filter').add(new Option(member.email, member.id));
        const item = document.createElement('li');
        const address = document.createElement('strong');
        address.textContent = member.email;
        const role = document.createElement('span');
        role.className = 'badge';
        role.textContent = member.role;
        item.append(address, role);
        el('team-list').append(item);
      }
      await loadTasks();
    } catch (error) { failure(error); }
  }
  function editTask(task = null) {
    state.editing = task?.id || null;
    el('editor-title').textContent = task ? 'Edit task' : 'New task';
    el('task-title').value = task?.title || '';
    el('task-description').value = task?.description || '';
    el('task-status').value = task?.status || 'todo';
    el('task-category').value = task?.category_id || '';
    el('task-priority').value = task?.priority || 'medium';
    el('task-due-date').value = task?.due_date || '';
    el('task-assignee').value = task?.assignee_id || '';
    const manageable = !task || state.user.role === 'admin' || state.user.id === task.owner_id;
    for (const id of ['task-title', 'task-description', 'task-status', 'task-category', 'task-priority', 'task-due-date', 'task-assignee']) el(id).disabled = !manageable;
    el('save-task').hidden = !manageable;
    el('editor-title').textContent = !manageable ? 'Task details' : task ? 'Edit task' : 'New task';
    el('task-discussion').hidden = !task;
    el('comment-body').value = '';
    el('comment-list').replaceChildren();
    el('activity-list').replaceChildren();
    el('editor-error').textContent = '';
    el('task-dialog').showModal();
    el('task-title').focus();
    if (task) loadDiscussion(task.id);
  }
  async function loadDiscussion(taskId) {
    el('discussion-state').textContent = 'Loading discussion…';
    try {
      const [comments, activity] = await Promise.all([
        api.request(`/api/tasks/${taskId}/comments?limit=100`),
        api.request(`/api/tasks/${taskId}/activity?limit=100`),
      ]);
      if (state.editing !== taskId) return;
      for (const [id, records] of [['comment-list', comments], ['activity-list', activity]]) {
        el(id).replaceChildren(...records.map(record => {
          const item = document.createElement('li');
          const author = document.createElement('strong');
          author.textContent = record.author_email || record.actor_email;
          const content = document.createElement('p');
          content.textContent = record.body || record.detail;
          const time = document.createElement('small');
          time.textContent = new Date(record.created_at).toLocaleString();
          item.append(author, content, time);
          return item;
        }));
      }
      el('discussion-state').textContent = comments.length ? 'Latest 100 comments and activity entries.' : 'Start the conversation. Latest 100 entries shown.';
    } catch (error) {
      if (error.status === 401) failure(error);
      else el('discussion-state').textContent = error.message;
    }
  }
  async function changeStatus(task, select) {
    select.disabled = true;
    try {
      await api.request(`/api/tasks/${task.id}/status`, { method: 'PATCH', body: { status: select.value } });
      notice('Status updated.');
      await loadTasks();
    } catch (error) { select.value = task.status; failure(error); }
    finally { select.disabled = false; }
  }
  async function deleteTask(task, button) {
    if (!document.defaultView.confirm(`Delete “${task.title}”? This cannot be undone.`)) return;
    button.disabled = true;
    try {
      await api.request(`/api/tasks/${task.id}`, { method: 'DELETE' });
      notice('Task deleted.');
      await loadTasks();
    } catch (error) { failure(error); }
    finally { button.disabled = false; }
  }
  function toggleAuth() {
    state.mode = state.mode === 'login' ? 'register' : 'login';
    const register = state.mode === 'register';
    el('auth-title').textContent = register ? 'Make space for progress.' : 'Welcome back.';
    el('auth-description').textContent = register ? 'Create your own private task workspace.' : 'Sign in to pick up where you left off.';
    el('auth-submit').textContent = register ? 'Create account →' : 'Sign in →';
    el('auth-prompt').textContent = register ? 'Already have an account?' : 'New to Task Studio?';
    el('auth-toggle').textContent = register ? 'Sign in' : 'Create an account';
    el('password').autocomplete = register ? 'new-password' : 'current-password';
    el('password').value = '';
    notice('');
    el('email').focus();
  }
  el('auth-toggle').addEventListener('click', toggleAuth);
  el('auth-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = el('auth-submit');
    button.disabled = true;
    el('auth-toggle').disabled = true;
    notice('Working…');
    try {
      const session = await api.request(`/api/auth/${state.mode}`, {
        method: 'POST', body: { email: el('email').value.trim(), password: el('password').value },
      });
      el('password').value = '';
      if (state.mode === 'register') {
        toggleAuth();
        notice('Account created. Sign in to start your workspace.');
      } else {
        notice('');
        await enterWorkspace(session);
        eventLogger.info('login_succeeded');
      }
    } catch (error) { failure(error); }
    finally { button.disabled = false; el('auth-toggle').disabled = false; }
  });
  el('task-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!el('task-title').value.trim()) {
      el('editor-error').textContent = 'Enter a task title.';
      return;
    }
    el('save-task').disabled = true;
    el('editor-error').textContent = 'Saving…';
    try {
      const editing = state.editing;
      await api.request(editing ? `/api/tasks/${editing}` : '/api/tasks', {
        method: editing ? 'PUT' : 'POST',
        body: { title: el('task-title').value.trim(), description: el('task-description').value,
          status: el('task-status').value, category_id: Number(el('task-category').value) || null,
          priority: el('task-priority').value, due_date: el('task-due-date').value || null,
          ...(state.user.role === 'admin' ? { assignee_id: Number(el('task-assignee').value) || null } : {}),
        },
      });
      el('task-dialog').close();
      notice(editing ? 'Task updated.' : 'Task created. One step forward.');
      await loadTasks();
    } catch (error) {
      if (error.status === 401) failure(error);
      else el('editor-error').textContent = error.message;
    } finally { el('save-task').disabled = false; }
  });
  el('comment-form').addEventListener('submit', async event => {
    event.preventDefault();
    const body = el('comment-body').value.trim();
    if (!body || !state.editing) return;
    el('post-comment').disabled = true;
    const taskId = state.editing;
    try {
      await api.request(`/api/tasks/${taskId}/comments`, { method: 'POST', body: { body } });
      el('comment-body').value = '';
      await loadDiscussion(taskId);
    } catch (error) {
      if (error.status === 401) failure(error);
      else el('discussion-state').textContent = error.message;
    } finally { el('post-comment').disabled = false; }
  });
  el('logout').addEventListener('click', async () => {
    el('logout').disabled = true;
    try {
      await api.request('/api/auth/logout', { method: 'POST' });
      showAuth();
      notice('You have signed out.');
    } catch (error) { failure(error); }
    finally { el('logout').disabled = false; }
  });
  el('new-task').addEventListener('click', () => editTask());
  for (const id of ['close-editor', 'cancel-editor']) el(id).addEventListener('click', () => el('task-dialog').close());
  el('search').addEventListener('input', renderTasks);
  for (const id of ['status-filter', 'priority-filter', 'category-filter', 'assignee-filter', 'overdue-filter']) {
    el(id).addEventListener('change', () => { renderTasks(); loadTasks(0); });
  }
  el('apply-filters').addEventListener('click', () => loadTasks(0));
  el('search').addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); loadTasks(0); }
  });
  el('refresh').addEventListener('click', () => { notice(''); loadTasks(); });
  el('previous-page').addEventListener('click', () => loadTasks(Math.max(0, state.page - 1)));
  el('next-page').addEventListener('click', () => loadTasks(state.page + 1));
  for (const view of ['list', 'board']) el(`view-${view}`).addEventListener('click', () => {
    state.view = view;
    renderTasks();
  });
  for (const id of ['nav-dashboard', 'nav-tasks', 'nav-board', 'nav-team']) el(id).addEventListener('click', () => {
    if (!state.user) return;
    if (id === 'nav-team' && state.user.role !== 'admin') return;
    el('summary').hidden = id !== 'nav-dashboard';
    el('analytics-panel').hidden = id !== 'nav-dashboard';
    el('tasks-panel').hidden = id === 'nav-team';
    el('team-panel').hidden = id !== 'nav-team';
    el('page-title').textContent = { 'nav-dashboard': 'Your work, in focus.', 'nav-tasks': 'A place for your priorities.', 'nav-board': 'Keep work moving.', 'nav-team': 'Better work, together.' }[id];
    state.view = id === 'nav-board' ? 'board' : 'list';
    renderTasks();
    for (const nav of ['nav-dashboard', 'nav-tasks', 'nav-board', 'nav-team']) el(nav).classList.toggle('active', nav === id);
    el('main').focus();
  });
  return {
    state, loadTasks, renderTasks, enterWorkspace,
    async start() {
      try { await enterWorkspace(await api.request('/api/auth/me')); }
      catch (error) { showAuth(); if (error.status !== 401) failure(error); }
    },
  };
}
if (typeof module !== 'undefined') module.exports = { createApp };
else createApp(document).start();
