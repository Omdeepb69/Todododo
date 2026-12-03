# Todo — FastAPI + Redis

A small todo app: a dependency-free frontend served by a FastAPI backend that
keeps everything in Redis.

```
.
├── backend/
│   ├── app/
│   │   ├── main.py      FastAPI routes + static mount
│   │   ├── store.py     Redis data-access layer
│   │   ├── schemas.py   Pydantic models
│   │   └── config.py    Environment config
│   ├── tests/test_api.py
│   ├── requirements.txt
│   └── requirements-dev.txt
├── frontend/            index.html, style.css, app.js
├── Dockerfile
├── docker-compose.yml
└── .github/workflows/ci.yml
```

## Features

- Add, rename (double-click), tick off, delete todos
- All / Active / Done filters, clear-completed, live item count
- Every change is written to Redis, so it survives restarts and is shared
  across browsers
- Atomic multi-key writes via Redis pipelines
- Inline error banner when the API or Redis is unreachable
- 19 integration tests against a real Redis instance, plus a CI workflow

## Run it locally

Redis must be running (`redis-server` or `docker run -p 6379:6379 redis:7-alpine`).

```bash
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements-dev.txt
.venv/bin/uvicorn app.main:app --app-dir backend --reload --port 8000
```

Open <http://localhost:8000>. Interactive API docs at `/docs`.

## Run with Docker

```bash
docker compose up --build
```

Serves on port 8000 with a persistent Redis volume.

## Tests

```bash
cd backend
../.venv/bin/python -m pytest -v
```

Tests use Redis database **15** and wipe it between cases, so your real data is
never touched. Override with `REDIS_URL` if needed.

## API

| Method   | Path                  | Purpose                     |
| -------- | --------------------- | --------------------------- |
| `GET`    | `/api/health`         | Liveness + Redis check      |
| `GET`    | `/api/todos`          | List todos in creation order|
| `POST`   | `/api/todos`          | Create (`{"title": "..."}`) |
| `GET`    | `/api/todos/{id}`     | Fetch one                   |
| `PATCH`  | `/api/todos/{id}`     | Update `title` and/or `done`|
| `DELETE` | `/api/todos/{id}`     | Delete one                  |
| `DELETE` | `/api/todos/completed`| Delete every done todo      |

### Redis layout

| Key          | Type       | Holds                                  |
| ------------ | ---------- | -------------------------------------- |
| `todos:seq`  | string     | id counter                             |
| `todos:ids`  | sorted set | every id, scored by id (creation order)|
| `todos:<id>` | string     | one todo as JSON                       |

## Configuration

| Variable          | Default                     | Meaning                     |
| ----------------- | --------------------------- | --------------------------- |
| `REDIS_URL`       | `redis://localhost:6379/0`  | Redis connection            |
| `ALLOWED_ORIGINS` | `*`                         | Comma-separated CORS origins|
