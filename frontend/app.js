// Todo frontend — talks to the FastAPI backend, which stores todos in Redis.

const API = '/api/todos';

const state = {
  todos: [],
  filter: 'all',
};

const el = {
  form: document.getElementById('composer'),
  input: document.getElementById('new-title'),
  list: document.getElementById('list'),
  empty: document.getElementById('empty'),
  count: document.getElementById('count'),
  clear: document.getElementById('clear-completed'),
  status: document.getElementById('status'),
  template: document.getElementById('todo-template'),
  filters: [...document.querySelectorAll('[data-filter]')],
};

// ---- networking ------------------------------------------------------------

async function request(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (typeof body.detail === 'string') detail = body.detail;
      else if (Array.isArray(body.detail)) detail = body.detail[0]?.msg ?? detail;
    } catch {
      /* response had no JSON body */
    }
    throw new Error(detail);
  }

  return response.status === 204 ? null : response.json();
}

function showError(message) {
  el.status.textContent = message;
  el.status.hidden = false;
}

function clearError() {
  el.status.hidden = true;
}

async function load() {
  try {
    state.todos = await request(API);
    clearError();
    render();
  } catch (error) {
    showError(`Could not load todos: ${error.message}`);
  }
}

// ---- mutations -------------------------------------------------------------

async function addTodo(title) {
  try {
    const todo = await request(API, {
      method: 'POST',
      body: JSON.stringify({ title }),
    });
    state.todos.push(todo);
    clearError();
    render();
  } catch (error) {
    showError(`Could not add: ${error.message}`);
  }
}

async function patchTodo(id, changes) {
  try {
    const updated = await request(`${API}/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(changes),
    });
    const index = state.todos.findIndex((todo) => todo.id === id);
    if (index !== -1) state.todos[index] = updated;
    clearError();
    render();
  } catch (error) {
    showError(`Could not save: ${error.message}`);
    render();
  }
}

async function deleteTodo(id) {
  try {
    await request(`${API}/${id}`, { method: 'DELETE' });
    state.todos = state.todos.filter((todo) => todo.id !== id);
    clearError();
    render();
  } catch (error) {
    showError(`Could not delete: ${error.message}`);
    render();
  }
}

async function clearCompleted() {
  try {
    const result = await request(`${API}/completed`, { method: 'DELETE' });
    state.todos = state.todos.filter((todo) => !todo.done);
    clearError();
    render();
    const deleted = result?.deleted ?? 0;
    if (deleted > 0) {
      el.status.textContent = `Removed ${deleted} done item${deleted === 1 ? '' : 's'}.`;
      el.status.hidden = false;
      setTimeout(clearError, 2500);
    }
  } catch (error) {
    showError(`Could not clear: ${error.message}`);
  }
}

// ---- rendering -------------------------------------------------------------

function visibleTodos() {
  if (state.filter === 'active') return state.todos.filter((todo) => !todo.done);
  if (state.filter === 'done') return state.todos.filter((todo) => todo.done);
  return state.todos;
}

function startEdit(node, todo) {
  const title = node.querySelector('.item__title');
  title.contentEditable = 'true';
  title.focus();
  document.execCommand?.('selectAll', false, null);

  const finish = (commit) => {
    title.contentEditable = 'false';
    const next = title.textContent.trim();
    if (commit && next && next !== todo.title) {
      patchTodo(todo.id, { title: next });
    } else {
      title.textContent = todo.title;
    }
  };

  title.addEventListener('blur', () => finish(true), { once: true });
  title.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        title.blur();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        title.textContent = todo.title;
        title.blur();
      }
    },
    { once: false },
  );
}

function render() {
  const todos = visibleTodos();
  el.list.replaceChildren();

  for (const todo of todos) {
    const node = el.template.content.firstElementChild.cloneNode(true);
    node.dataset.id = String(todo.id);
    node.classList.toggle('is-done', todo.done);

    const toggle = node.querySelector('.item__toggle');
    toggle.checked = todo.done;
    toggle.addEventListener('change', () => patchTodo(todo.id, { done: toggle.checked }));

    const title = node.querySelector('.item__title');
    title.textContent = todo.title;
    title.addEventListener('dblclick', () => startEdit(node, todo));

    node.querySelector('.item__delete').addEventListener('click', () => deleteTodo(todo.id));

    el.list.append(node);
  }

  const remaining = state.todos.filter((todo) => !todo.done).length;
  const done = state.todos.length - remaining;

  el.count.textContent = `${remaining} item${remaining === 1 ? '' : 's'} left`;
  el.empty.hidden = todos.length > 0;
  el.clear.disabled = done === 0;
}

// ---- wiring ----------------------------------------------------------------

el.form.addEventListener('submit', (event) => {
  event.preventDefault();
  const title = el.input.value.trim();
  if (!title) return;
  el.input.value = '';
  addTodo(title);
});

el.clear.addEventListener('click', clearCompleted);

for (const button of el.filters) {
  button.addEventListener('click', () => {
    state.filter = button.dataset.filter;
    for (const other of el.filters) other.classList.toggle('is-active', other === button);
    render();
  });
}

load();
