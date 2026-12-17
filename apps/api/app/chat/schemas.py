import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field

from app.text import no_nul, tidy


class QuestionIn(BaseModel):
    text: Annotated[
        str,
        BeforeValidator(tidy),
        Field(min_length=1, max_length=8000),
        AfterValidator(no_nul),
    ]


class Step(BaseModel):
    kind: Literal["understood", "mode", "searched", "considered", "sent", "checked"]
    took_ms: int
    detail: dict[str, Any]


class Citation(BaseModel):
    number: int
    document_id: uuid.UUID | None  # None once the document is deleted
    document_name: str
    document_kind: str
    heading: list[str]
    page_from: int | None
    page_to: int | None
    quote: str


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    role: Literal["user", "assistant"]
    text: str
    status: Literal["writing", "done", "stopped", "failed"]
    problem: str | None
    steps: list[Step]
    citations: list[Citation]
    created_at: datetime


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    space_id: uuid.UUID
    title: str
    created_at: datetime


class ConversationWithMessages(ConversationOut):
    messages: list[MessageOut]


class PassageOut(BaseModel):
    document_id: uuid.UUID
    document_name: str
    document_kind: str
    heading: list[str]
    page_from: int | None
    page_to: int | None
    text: str
