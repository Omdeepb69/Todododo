"""Pydantic request and response models."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

MAX_TITLE = 500


class TodoCreate(BaseModel):
    """Payload for creating a todo."""

    title: str = Field(min_length=1, max_length=MAX_TITLE)

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("title must not be blank")
        return stripped


class TodoUpdate(BaseModel):
    """Payload for a partial update. Omitted fields are left untouched."""

    title: str | None = Field(default=None, min_length=1, max_length=MAX_TITLE)
    done: bool | None = None

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("title must not be blank")
        return stripped


class Todo(BaseModel):
    """A stored todo."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    done: bool
    created_at: datetime
