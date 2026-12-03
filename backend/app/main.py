"""FastAPI application serving the todo API and the static frontend."""

from __future__ import annotations

import logging
from pathlib import Path

import redis
from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import __version__
from .config import ALLOWED_ORIGINS, REDIS_URL
from .schemas import Todo, TodoCreate, TodoUpdate
from .store import TodoStore

logger = logging.getLogger("rahaat.todo")

FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"

_client: redis.Redis | None = None


def get_store() -> TodoStore:
    """FastAPI dependency handing out a store backed by the shared client."""
    global _client
    if _client is None:
        _client = redis.Redis.from_url(REDIS_URL, decode_responses=True)
    return TodoStore(_client)


def set_client(client: redis.Redis | None) -> None:
    """Swap the Redis client. The test suite uses this to point at a test db."""
    global _client
    _client = client


app = FastAPI(
    title="Rahaat Todo API",
    version=__version__,
    description="A small todo API backed by Redis.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", tags=["meta"])
def health(store: TodoStore = Depends(get_store)) -> dict:
    """Report whether the API can reach Redis."""
    try:
        store.ping()
    except redis.RedisError as exc:  # pragma: no cover - depends on environment
        logger.warning("redis unreachable: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="redis unavailable",
        ) from exc
    return {"status": "ok", "redis": "ok", "version": __version__}


@app.get("/api/todos", response_model=list[Todo], tags=["todos"])
def list_todos(store: TodoStore = Depends(get_store)) -> list[dict]:
    return store.list()


@app.post(
    "/api/todos",
    response_model=Todo,
    status_code=status.HTTP_201_CREATED,
    tags=["todos"],
)
def create_todo(payload: TodoCreate, store: TodoStore = Depends(get_store)) -> dict:
    return store.create(payload.title)


@app.get("/api/todos/{todo_id}", response_model=Todo, tags=["todos"])
def get_todo(todo_id: int, store: TodoStore = Depends(get_store)) -> dict:
    todo = store.get(todo_id)
    if todo is None:
        raise HTTPException(status_code=404, detail="todo not found")
    return todo


@app.patch("/api/todos/{todo_id}", response_model=Todo, tags=["todos"])
def update_todo(
    todo_id: int,
    payload: TodoUpdate,
    store: TodoStore = Depends(get_store),
) -> dict:
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=400, detail="no fields to update")
    todo = store.update(
        todo_id,
        title=changes.get("title"),
        done=changes.get("done"),
    )
    if todo is None:
        raise HTTPException(status_code=404, detail="todo not found")
    return todo


@app.delete(
    "/api/todos/completed",
    status_code=status.HTTP_200_OK,
    tags=["todos"],
)
def clear_completed(store: TodoStore = Depends(get_store)) -> dict:
    return {"deleted": store.clear_completed()}


@app.delete(
    "/api/todos/{todo_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["todos"],
)
def delete_todo(todo_id: int, store: TodoStore = Depends(get_store)) -> Response:
    if not store.delete(todo_id):
        raise HTTPException(status_code=404, detail="todo not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# The frontend is mounted last so it never shadows an /api route.
if FRONTEND_DIR.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
else:  # pragma: no cover - only when the frontend has not been built
    logger.warning("frontend directory not found at %s", FRONTEND_DIR)
