import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field

from app.text import one_line, tidy

Status = Literal["uploading", "waiting", "working", "ready", "failed"]
Kind = Literal["pdf", "docx", "md", "txt", "html"]

KINDS: dict[str, Kind] = {
    "pdf": "pdf",
    "docx": "docx",
    "md": "md",
    "markdown": "md",
    "txt": "txt",
    "html": "html",
    "htm": "html",
}

FileName = Annotated[
    str, BeforeValidator(tidy), Field(min_length=1, max_length=255), AfterValidator(one_line)
]


class DocumentIn(BaseModel):
    name: FileName
    size: Annotated[int, Field(ge=1)]
    replaces_id: uuid.UUID | None = None


class UploadOut(BaseModel):
    id: uuid.UUID
    part_size: int
    received: int


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    kind: Kind
    size: int
    status: Status
    problem: str | None
    replaces_id: uuid.UUID | None
    passages_done: int
    passages_total: int
    # Whether questions can find it now. A document being rebuilt usually still can be.
    searchable: bool
    # Whether the space's settings have changed since it was prepared.
    outdated: bool
    created_at: datetime


class FinishedOut(BaseModel):
    document: DocumentOut
    already_there: bool
