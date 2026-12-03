"""Integration tests for the todo API against a real Redis instance.

The suite uses database 15 (``REDIS_URL`` overrides this) and wipes it between
tests, so it never touches the data a developer is actually using.
"""

from __future__ import annotations

import os

import pytest
import redis
from fastapi.testclient import TestClient

from app import main as main_module
from app.main import app
from app.store import TodoStore

TEST_REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/15")


@pytest.fixture(scope="session")
def client() -> redis.Redis:
    try:
        connection = redis.Redis.from_url(TEST_REDIS_URL, decode_responses=True)
        connection.ping()
    except redis.RedisError as exc:  # pragma: no cover - environment dependent
        pytest.skip(f"redis not available at {TEST_REDIS_URL}: {exc}")
    return connection


@pytest.fixture()
def store(client: redis.Redis) -> TodoStore:
    todo_store = TodoStore(client)
    todo_store.wipe()
    main_module.set_client(client)
    yield todo_store
    todo_store.wipe()


@pytest.fixture()
def api(store: TodoStore) -> TestClient:
    with TestClient(app) as test_client:
        yield test_client


def test_health(api: TestClient) -> None:
    response = api.get("/api/health")
    assert response.status_code == 200
    assert response.json()["redis"] == "ok"


def test_list_starts_empty(api: TestClient) -> None:
    response = api.get("/api/todos")
    assert response.status_code == 200
    assert response.json() == []


def test_create_todo(api: TestClient) -> None:
    response = api.post("/api/todos", json={"title": "  buy milk  "})
    assert response.status_code == 201
    body = response.json()
    assert body["title"] == "buy milk"  # trimmed
    assert body["done"] is False
    assert body["id"] == 1
    assert body["created_at"]


def test_create_rejects_blank_title(api: TestClient) -> None:
    assert api.post("/api/todos", json={"title": "   "}).status_code == 422
    assert api.post("/api/todos", json={"title": ""}).status_code == 422
    assert api.post("/api/todos", json={}).status_code == 422


def test_create_rejects_overlong_title(api: TestClient) -> None:
    response = api.post("/api/todos", json={"title": "x" * 501})
    assert response.status_code == 422


def test_list_keeps_creation_order(api: TestClient) -> None:
    for title in ("one", "two", "three"):
        api.post("/api/todos", json={"title": title})
    titles = [todo["title"] for todo in api.get("/api/todos").json()]
    assert titles == ["one", "two", "three"]


def test_get_single_todo(api: TestClient) -> None:
    created = api.post("/api/todos", json={"title": "write tests"}).json()
    response = api.get(f"/api/todos/{created['id']}")
    assert response.status_code == 200
    assert response.json() == created


def test_get_missing_todo(api: TestClient) -> None:
    assert api.get("/api/todos/999").status_code == 404


def test_toggle_done(api: TestClient) -> None:
    created = api.post("/api/todos", json={"title": "toggle me"}).json()
    response = api.patch(f"/api/todos/{created['id']}", json={"done": True})
    assert response.status_code == 200
    assert response.json()["done"] is True
    assert response.json()["title"] == "toggle me"


def test_rename_todo(api: TestClient) -> None:
    created = api.post("/api/todos", json={"title": "old"}).json()
    response = api.patch(f"/api/todos/{created['id']}", json={"title": "new"})
    assert response.status_code == 200
    assert response.json()["title"] == "new"


def test_patch_requires_a_field(api: TestClient) -> None:
    created = api.post("/api/todos", json={"title": "noop"}).json()
    assert api.patch(f"/api/todos/{created['id']}", json={}).status_code == 400


def test_patch_missing_todo(api: TestClient) -> None:
    response = api.patch("/api/todos/999", json={"done": True})
    assert response.status_code == 404


def test_delete_todo(api: TestClient) -> None:
    created = api.post("/api/todos", json={"title": "delete me"}).json()
    assert api.delete(f"/api/todos/{created['id']}").status_code == 204
    assert api.get(f"/api/todos/{created['id']}").status_code == 404
    assert api.get("/api/todos").json() == []


def test_delete_missing_todo(api: TestClient) -> None:
    assert api.delete("/api/todos/999").status_code == 404


def test_clear_completed_only_removes_done(api: TestClient) -> None:
    first = api.post("/api/todos", json={"title": "done one"}).json()
    second = api.post("/api/todos", json={"title": "done two"}).json()
    api.post("/api/todos", json={"title": "still open"})
    api.patch(f"/api/todos/{first['id']}", json={"done": True})
    api.patch(f"/api/todos/{second['id']}", json={"done": True})

    response = api.delete("/api/todos/completed")
    assert response.status_code == 200
    assert response.json() == {"deleted": 2}
    remaining = [todo["title"] for todo in api.get("/api/todos").json()]
    assert remaining == ["still open"]


def test_clear_completed_when_none_done(api: TestClient) -> None:
    api.post("/api/todos", json={"title": "open"})
    assert api.delete("/api/todos/completed").json() == {"deleted": 0}


def test_ids_keep_increasing_after_delete(api: TestClient) -> None:
    first = api.post("/api/todos", json={"title": "a"}).json()
    api.delete(f"/api/todos/{first['id']}")
    second = api.post("/api/todos", json={"title": "b"}).json()
    assert second["id"] == first["id"] + 1


def test_data_persists_in_redis(api: TestClient, client: redis.Redis) -> None:
    created = api.post("/api/todos", json={"title": "durable"}).json()
    raw = client.get(f"todos:{created['id']}")
    assert raw is not None
    assert "durable" in raw


def test_frontend_is_served(api: TestClient) -> None:
    response = api.get("/")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
