"""Redis-backed persistence for todos.

Layout
------
``todos:seq``   counter used to hand out ids
``todos:ids``   sorted set of every id, scored by id (so creation order)
``todos:<id>``  JSON blob holding one todo

Reads and writes that touch more than one key go through a pipeline so a
half-written todo can never be observed.
"""

from __future__ import annotations

import json
import time
from datetime import datetime, timezone

import redis

SEQ_KEY = "todos:seq"
IDS_KEY = "todos:ids"


def _key(todo_id: int) -> str:
    return f"todos:{todo_id}"


def _encode(todo: dict) -> str:
    return json.dumps(todo, separators=(",", ":"))


def _decode(raw: str | bytes) -> dict:
    if isinstance(raw, bytes):
        raw = raw.decode("utf-8")
    return json.loads(raw)


class TodoStore:
    """Small data-access layer around a Redis connection."""

    def __init__(self, client: redis.Redis) -> None:
        self.redis = client

    # -- reads ---------------------------------------------------------
    def list(self) -> list[dict]:
        ids = self.redis.zrange(IDS_KEY, 0, -1)
        if not ids:
            return []
        keys = [_key(int(i)) for i in ids]
        blobs = self.redis.mget(keys)
        return [_decode(blob) for blob in blobs if blob is not None]

    def get(self, todo_id: int) -> dict | None:
        raw = self.redis.get(_key(todo_id))
        return None if raw is None else _decode(raw)

    # -- writes --------------------------------------------------------
    def create(self, title: str) -> dict:
        todo_id = int(self.redis.incr(SEQ_KEY))
        todo = {
            "id": todo_id,
            "title": title,
            "done": False,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        pipe = self.redis.pipeline(transaction=True)
        pipe.set(_key(todo_id), _encode(todo))
        pipe.zadd(IDS_KEY, {str(todo_id): float(todo_id)})
        pipe.execute()
        return todo

    def update(
        self,
        todo_id: int,
        *,
        title: str | None = None,
        done: bool | None = None,
    ) -> dict | None:
        todo = self.get(todo_id)
        if todo is None:
            return None
        if title is not None:
            todo["title"] = title
        if done is not None:
            todo["done"] = done
        todo["updated_at"] = datetime.now(timezone.utc).isoformat()
        self.redis.set(_key(todo_id), _encode(todo))
        return todo

    def delete(self, todo_id: int) -> bool:
        pipe = self.redis.pipeline(transaction=True)
        pipe.delete(_key(todo_id))
        pipe.zrem(IDS_KEY, str(todo_id))
        deleted, _ = pipe.execute()
        return bool(deleted)

    def clear_completed(self) -> int:
        completed = [todo["id"] for todo in self.list() if todo["done"]]
        if not completed:
            return 0
        pipe = self.redis.pipeline(transaction=True)
        for todo_id in completed:
            pipe.delete(_key(todo_id))
            pipe.zrem(IDS_KEY, str(todo_id))
        pipe.execute()
        return len(completed)

    # -- misc ----------------------------------------------------------
    def ping(self) -> bool:
        return bool(self.redis.ping())

    def wipe(self) -> None:
        """Delete every todo. Used by the test suite."""
        ids = self.redis.zrange(IDS_KEY, 0, -1)
        pipe = self.redis.pipeline(transaction=True)
        for raw_id in ids:
            pipe.delete(_key(int(raw_id)))
        pipe.delete(IDS_KEY, SEQ_KEY)
        pipe.execute()
