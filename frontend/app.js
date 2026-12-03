// Todo frontend — talks to the FastAPI backend, which stores todos in Redis.
// No dependencies, no build step.

const API = '/api/todos';
const THEME_KEY = 'rahaat.theme';
const FILTER_KEY = 'rahaat.filter';
const MAX_TITLE = 500;

const state = {
  todos: [],
  filter: 'all',
  query: '',
  loading: true,
  pending: new Set(),
};

const el = {
  form: document.getElementById('composer'),
  input: document.getElementById('new-title'),
  search: document.getElementById('search'),
  list: document.getElementById('list'),
  board: document.querySelector('.board'),
  skeleton: document.getElementById('skeleton'),
  empty: document.getElementById('empty'),
  emptyTitle: document.querySelector('.empty__title'),
  emptyHint: document.querySelector('.empty__hint'),
  count: document.getElementById('count'),
  clear: document.getElementById('clear-completed'),
  toasts: document.getElementById('toasts'),
  template: document.getElementById('todo-template'),
  progress: document.querySelector('.progress'),
  progressValue: document.querySelector('.progress__value'),
  progressLabel: document.getElementById('progress-label'),
  themeToggle: document.getElementById('theme-toggle'),
  healthDot: document.querySelector('.dot'),
  filters: [...document.querySelectorAll('[data-filter]')],
  counts: {
    all: document.querySelector('[data-count="all"]'),
    active: document.querySelector('[data-count="active"]'),
    done: document.querySelector('[data-count="done"]'),
  },
};

// ---- helpers ---------------------------------------------------------------

const isTemp = (id) => typeof id !== 'number';

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function formatRelative(iso) {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';

  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 45) return 'just now';
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.round(seconds / 86400)}d ago`;

  return new Date(then).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// ---- toasts ----------------------------------------------------------------

function toast(message, { tone = 'info', actionLabel, onAction, timeout = 4000 } = {}) {
  const node = document.createElement('div');
  node.className = `toast toast--${tone}`;

  const text = document.createElement('span');
  text.className = 'toast__message';
  text.textContent = message;
  node.append(text);

  let timer;

  const dismiss = () => {
    clearTimeout(timer);
    node.classList.add('is-leaving');
    node.addEventListener('animationend', () => node.remove(), { once: true });
    setTimeout(() => node.remove(), 400);
  };

  if (actionLabel && onAction) {
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'toast__action';
    action.textContent = actionLabel;
    action.addEventListener('click', () => {
      dismiss();
      onAction();
    });
    node.append(action);
  }

  el.toasts.append(node);
  timer = setTimeout(dismiss, timeout);
  return dismiss;
}

// ---- networking ------------------------------------------------------------

async function request(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
  } catch {
    throw new Error('backend unreachable');
  }

  if (!response.ok) {
    let detail = `request failed (${response.status})`;
    try {
      const body = await response.json();
      if (typeof body.detail === 'string') detail = body.detail;
      else if (Array.isArray(body.detail)) detail = body.detail[0]?.msg ?? detail;
    } catch {
      /* no JSON body */
    }
    throw new Error(detail);
  }

  return response.status === 204 ? null : response.json();
}

async function checkHealth() {
  try {
    await request('/api/health');
    el.healthDot?.classList.remove('is-down');
    el.healthDot?.setAttribute('title', 'API and Redis healthy');
  } catch {
    el.healthDot?.classList.add('is-down');
    el.healthDot?.setAttribute('title', 'API or Redis unreachable');
  }
}

// ---- data operations -------------------------------------------------------

async function load() {
  try {
    state.todos = await request(API);
  } catch (error) {
    toast(`Could not load todos — ${error.message}`, { tone: 'error', timeout: 6000 });
    state.todos = [];
  } finally {
    state.loading = false;
    render();
  }
  checkHealth();
}

async function addTodo(title) {
  const temp = {
    id: `temp-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    title,
    done: false,
    created_at: new Date().toISOString(),
  };

  state.todos.push(temp);
  state.pending.add(temp.id);
  render();

  try {
    const saved = await request(API, { method: 'POST', body: JSON.stringify({ title }) });
    const index = state.todos.findIndex((todo) => todo.id === temp.id);
    if (index !== -1) state.todos[index] = saved;
  } catch (error) {
    state.todos = state.todos.filter((todo) => todo.id !== temp.id);
    toast(`Could not add “${title}” — ${error.message}`, { tone: 'error' });
  } finally {
    state.pending.delete(temp.id);
    render();
  }
}

async function patchTodo(id, changes) {
  if (isTemp(id)) return;

  const index = state.todos.findIndex((todo) => todo.id === id);
  if (index === -1) return;

  const before = { ...state.todos[index] };
  state.todos[index] = { ...before, ...changes };
  state.pending.add(id);
  render();

  try {
    const updated = await request(`${API}/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(changes),
    });
    const at = state.todos.findIndex((todo) => todo.id === id);
    if (at !== -1) state.todos[at] = updated;
  } catch (error) {
    const at = state.todos.findIndex((todo) => todo.id === id);
    if (at !== -1) state.todos[at] = before;
    toast(`Could not save — ${error.message}`, { tone: 'error' });
  } finally {
    state.pending.delete(id);
    render();
  }
}

async function deleteTodo(id) {
  const todo = state.todos.find((item) => item.id === id);
  if (!todo || isTemp(id)) return;

  const node = el.list.querySelector(`[data-id="${CSS.escape(String(id))}"]`);
  node?.classList.add('is-leaving');

  await new Promise((resolve) => setTimeout(resolve, 170));

  state.todos = state.todos.filter((item) => item.id !== id);
  render();

  try {
    await request(`${API}/${id}`, { method: 'DELETE' });
    toast(`Deleted “${todo.title}”`, {
      actionLabel: 'Undo',
      timeout: 6000,
      onAction: () => restoreTodo(todo),
    });
  } catch (error) {
    state.todos.push(todo);
    render();
    toast(`Could not delete — ${error.message}`, { tone: 'error' });
  }
}

// The API has no "undelete", so undo re-creates the todo. It keeps the title
// and done state but gets a fresh id, which is why the toast says "restored".
async function restoreTodo(todo) {
  try {
    const created = await request(API, { method: 'POST', body: JSON.stringify({ title: todo.title }) });
    state.todos.push(created);
    render();
    if (todo.done) await patchTodo(created.id, { done: true });
    toast('Restored', { tone: 'success', timeout: 2000 });
  } catch (error) {
    toast(`Could not restore — ${error.message}`, { tone: 'error' });
  }
}

async function clearCompleted() {
  const done = state.todos.filter((todo) => todo.done);
  if (done.length === 0) return;

  try {
    const result = await request(`${API}/completed`, { method: 'DELETE' });
    state.todos = state.todos.filter((todo) => !todo.done);
    render();
    const deleted = result?.deleted ?? done.length;
    toast(`Cleared ${plural(deleted, 'completed item')}`, { tone: 'success', timeout: 3000 });
  } catch (error) {
    toast(`Could not clear — ${error.message}`, { tone: 'error' });
  }
}

// ---- rendering -------------------------------------------------------------

function matchesQuery(todo, query) {
  return !query || todo.title.toLowerCase().includes(query);
}

function matchesFilter(todo, filter) {
  if (filter === 'active') return !todo.done;
  if (filter === 'done') return todo.done;
  return true;
}

// The API returns oldest first; the list reads newest first.
function visibleTodos() {
  const query = state.query.trim().toLowerCase();
  return state.todos
    .filter((todo) => matchesFilter(todo, state.filter) && matchesQuery(todo, query))
    .slice()
    .reverse();
}

function renderCounts() {
  const query = state.query.trim().toLowerCase();
  const searched = state.todos.filter((todo) => matchesQuery(todo, query));
  const done = searched.filter((todo) => todo.done).length;

  el.counts.all.textContent = String(searched.length);
  el.counts.active.textContent = String(searched.length - done);
  el.counts.done.textContent = String(done);
}

function renderProgress() {
  const total = state.todos.length;
  const done = state.todos.filter((todo) => todo.done).length;
  const ratio = total === 0 ? 0 : done / total;
  const circumference = 2 * Math.PI * 19;

  el.progressValue.style.strokeDashoffset = String(circumference * (1 - ratio));
  el.progress.classList.toggle('is-complete', total > 0 && done === total);
  el.progressLabel.textContent = total === 0 ? '—' : `${Math.round(ratio * 100)}%`;
  el.progress.setAttribute('aria-label', `${done} of ${plural(total, 'item')} done`);
}

function renderEmpty(visible) {
  const hasSearch = state.query.trim().length > 0;
  el.empty.hidden = visible.length > 0;

  if (visible.length > 0) return;

  if (hasSearch) {
    el.emptyTitle.textContent = 'No matches';
    el.emptyHint.textContent = `Nothing matches “${state.query.trim()}”.`;
  } else if (state.filter === 'active') {
    el.emptyTitle.textContent = 'All clear';
    el.emptyHint.textContent = 'Every task is done. Enjoy it.';
  } else if (state.filter === 'done') {
    el.emptyTitle.textContent = 'Nothing done yet';
    el.emptyHint.textContent = 'Tick something off to see it here.';
  } else {
    el.emptyTitle.textContent = 'Nothing here';
    el.emptyHint.textContent = 'Add your first task above.';
  }
}

function startEdit(node, todo) {
  const title = node.querySelector('.item__title');
  if (title.isContentEditable) return;

  const original = todo.title;
  title.contentEditable = 'true';
  title.spellcheck = false;
  title.focus();

  const range = document.createRange();
  range.selectNodeContents(title);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);

  let settled = false;

  const finish = (commit) => {
    if (settled) return;
    settled = true;

    title.contentEditable = 'false';
    const next = title.textContent.trim().slice(0, MAX_TITLE);

    if (commit && next && next !== original) {
      title.textContent = next;
      patchTodo(todo.id, { title: next });
    } else {
      title.textContent = original;
      title.blur();
    }
  };

  title.addEventListener('blur', () => finish(true), { once: true });
  title.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      title.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      title.textContent = original;
      title.blur();
    }
  });
}

function buildItem(todo) {
  const node = el.template.content.firstElementChild.cloneNode(true);
  node.dataset.id = String(todo.id);
  node.classList.toggle('is-done', todo.done);
  node.classList.toggle('is-pending', state.pending.has(todo.id));

  const toggle = node.querySelector('.item__toggle');
  toggle.checked = todo.done;
  toggle.setAttribute('aria-label', `${todo.done ? 'Mark not done' : 'Mark done'}: ${todo.title}`);
  toggle.addEventListener('change', () => patchTodo(todo.id, { done: toggle.checked }));

  const title = node.querySelector('.item__title');
  title.textContent = todo.title;
  title.addEventListener('dblclick', () => startEdit(node, todo));
  title.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === 'F2') {
      event.preventDefault();
      startEdit(node, todo);
    }
  });

  const meta = node.querySelector('.item__meta');
  meta.textContent = todo.done ? 'done' : formatRelative(todo.created_at);

  node.querySelector('.item__edit').addEventListener('click', () => startEdit(node, todo));
  node.querySelector('.item__delete').addEventListener('click', () => deleteTodo(todo.id));

  return node;
}

function render() {
  const visible = visibleTodos();

  el.skeleton.hidden = !state.loading;
  el.board.setAttribute('aria-busy', String(state.loading));

  if (!state.loading) {
    const fragment = document.createDocumentFragment();
    for (const todo of visible) fragment.append(buildItem(todo));
    el.list.replaceChildren(fragment);
  }

  renderCounts();
  renderProgress();
  renderEmpty(visible);

  const remaining = state.todos.filter((todo) => !todo.done).length;
  el.count.textContent = `${plural(remaining, 'item')} left`;
  el.clear.disabled = remaining === state.todos.length;

  for (const button of el.filters) {
    const active = button.dataset.filter === state.filter;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
}

// ---- theme -----------------------------------------------------------------

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_KEY, theme);
  el.themeToggle.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
  applyTheme(saved ?? (prefersLight ? 'light' : 'dark'));
}

// ---- wiring ----------------------------------------------------------------

function setFilter(filter) {
  state.filter = filter;
  localStorage.setItem(FILTER_KEY, filter);
  render();
}

el.form.addEventListener('submit', (event) => {
  event.preventDefault();
  const title = el.input.value.trim();
  if (!title) return;
  el.input.value = '';
  addTodo(title);
});

let searchTimer;
el.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = el.search.value;
    render();
  }, 110);
});

el.search.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    el.search.value = '';
    state.query = '';
    render();
  }
});

el.clear.addEventListener('click', clearCompleted);

el.themeToggle.addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
});

for (const button of el.filters) {
  button.addEventListener('click', () => setFilter(button.dataset.filter));
}

const typing = (target) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

document.addEventListener('keydown', (event) => {
  const meta = event.metaKey || event.ctrlKey;

  if (meta && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    el.search.focus();
    el.search.select();
    return;
  }

  if (typing(event.target)) return;

  if (event.key === '/') {
    event.preventDefault();
    el.input.focus();
  } else if (event.key.toLowerCase() === 't' && !meta) {
    event.preventDefault();
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  }
});

// Keep two tabs in step.
window.addEventListener('storage', (event) => {
  if (event.key === 'rahaat.reload') load();
});

// ---- start -----------------------------------------------------------------

initTheme();
state.filter = localStorage.getItem(FILTER_KEY) ?? 'all';
render();
load();
