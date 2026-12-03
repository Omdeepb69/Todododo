/**
 * Simple todo app — no dependencies, persists to localStorage.
 */
const STORAGE_KEY = 'todo-app.items.v1';

let todos = [];
let filter = 'all';

const els = {
  composer: document.getElementById('composer'),
  input: document.getElementById('input'),
  list: document.getElementById('list'),
  empty: document.getElementById('empty'),
  count: document.getElementById('count'),
  clear: document.getElementById('clear'),
  filters: document.getElementById('filters'),
  today: document.getElementById('today'),
};

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    todos = Array.isArray(parsed) ? parsed.filter(isValidTodo) : [];
  } catch {
    todos = [];
  }
}

function isValidTodo(t) {
  return t && typeof t.id === 'string' && typeof t.text === 'string' && typeof t.done === 'boolean';
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
  } catch (err) {
    console.warn('Could not save todos:', err);
  }
}

function visibleTodos() {
  if (filter === 'active') return todos.filter((t) => !t.done);
  if (filter === 'done') return todos.filter((t) => t.done);
  return todos;
}

function addTodo(text) {
  const clean = text.trim();
  if (!clean) return;
  todos.unshift({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
    text: clean,
    done: false,
    createdAt: Date.now(),
  });
  save();
  render();
}

function toggleTodo(id) {
  const todo = todos.find((t) => t.id === id);
  if (!todo) return;
  todo.done = !todo.done;
  save();
  render();
}

function deleteTodo(id) {
  todos = todos.filter((t) => t.id !== id);
  save();
  render();
}

function renameTodo(id, text) {
  const clean = text.trim();
  if (clean) {
    const todo = todos.find((t) => t.id === id);
    if (todo) todo.text = clean;
  } else {
    todos = todos.filter((t) => t.id !== id);
  }
  save();
  render();
}

function clearCompleted() {
  todos = todos.filter((t) => !t.done);
  save();
  render();
}

function startEditing(li, todo) {
  const input = document.createElement('input');
  input.className = 'composer__input';
  input.value = todo.text;
  input.style.padding = '6px 10px';
  input.style.fontSize = '0.95rem';

  const finish = (commit) => {
    if (commit) renameTodo(todo.id, input.value);
    else render();
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));

  li.replaceChild(input, li.querySelector('.item__text'));
  input.focus();
  input.select();
}

function renderItem(todo) {
  const li = document.createElement('li');
  li.className = 'item' + (todo.done ? ' is-done' : '');
  li.dataset.id = todo.id;

  const check = document.createElement('input');
  check.type = 'checkbox';
  check.className = 'item__check';
  check.checked = todo.done;
  check.setAttribute('aria-label', todo.done ? 'Mark as not done' : 'Mark as done');
  check.addEventListener('change', () => toggleTodo(todo.id));

  const text = document.createElement('span');
  text.className = 'item__text';
  text.textContent = todo.text;
  text.title = 'Double-click to edit';
  text.addEventListener('dblclick', () => startEditing(li, todo));

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'item__delete';
  del.textContent = '\u00d7';
  del.setAttribute('aria-label', 'Delete todo');
  del.addEventListener('click', () => deleteTodo(todo.id));

  li.append(check, text, del);
  return li;
}

function render() {
  const items = visibleTodos();
  els.list.replaceChildren(...items.map(renderItem));

  const left = todos.filter((t) => !t.done).length;
  els.count.textContent = todos.length === 0
    ? '0 items'
    : left + (left === 1 ? ' left' : ' left') + ' \u00b7 ' + todos.length + ' total';

  els.empty.hidden = items.length > 0;
  if (items.length === 0 && todos.length > 0) {
    els.empty.textContent = filter === 'active'
      ? 'No active todos. Nice.'
      : 'Nothing completed yet.';
  } else if (todos.length === 0) {
    els.empty.textContent = 'Nothing here yet. Add your first todo above.';
  }

  els.clear.hidden = !todos.some((t) => t.done);
}

els.composer.addEventListener('submit', (e) => {
  e.preventDefault();
  addTodo(els.input.value);
  els.input.value = '';
  els.input.focus();
});

els.filters.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-filter]');
  if (!btn) return;
  filter = btn.dataset.filter;
  els.filters.querySelectorAll('.filters__btn').forEach((b) => {
    b.classList.toggle('is-active', b === btn);
  });
  render();
});

els.clear.addEventListener('click', clearCompleted);

els.today.textContent = new Date().toLocaleDateString(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

load();
render();
els.input.focus();
