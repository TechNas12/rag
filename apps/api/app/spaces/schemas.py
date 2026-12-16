import uuid
from typing import Annotated, Literal, Self, get_args

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    Field,
    StringConstraints,
    model_validator,
)

from app.text import ModelName, Name, no_nul, one_line, tidy

Role = Literal["chat", "helper", "embedding", "transcription", "vision"]

# Names that Tesseract, which reads scans, and Postgres, which finds keywords, know.
ScanLanguage = Literal[
    "eng", "hin", "mar", "guj", "ben", "tam", "tel", "kan", "fra", "deu", "spa", "por", "ita"
]
KeywordLanguage = Literal[
    "simple", "english", "hindi", "tamil", "french", "german", "spanish", "portuguese", "italian"
]
KEYWORD_LANGUAGES = get_args(KeywordLanguage)


class SearchSettings(BaseModel):
    mode: Literal["auto", "quick", "deep"] = "auto"
    # 0 searches only by meaning, 100 only by keyword.
    keyword_share: Annotated[int, Field(ge=0, le=100)] = 50
    passages: Annotated[int, Field(ge=1, le=30)] = 8
    rerank: bool = False
    min_relevance: Annotated[int, Field(ge=0, le=100)] = 0


class DeepSettings(BaseModel):
    max_steps: Annotated[int, Field(ge=1, le=20)] = 6
    time_limit: Annotated[int, Field(ge=10, le=300)] = 60  # seconds
    token_limit: Annotated[int, Field(ge=5_000, le=500_000)] = 60_000


class AnswerSettings(BaseModel):
    strict: bool = True
    style: Literal["short", "balanced", "detailed"] = "balanced"
    # Empty means the language of the question.
    language: Annotated[
        str, BeforeValidator(tidy), Field(max_length=40), AfterValidator(one_line)
    ] = ""
    instructions: Annotated[str, Field(max_length=4000), AfterValidator(no_nul)] = ""
    history: Annotated[int, Field(ge=0, le=50)] = 10  # earlier messages sent along


class DocumentSettings(BaseModel):
    strategy: Literal["auto", "tree", "section", "slide", "table", "transcript", "visual"] = "auto"
    chunk_tokens: Annotated[int, Field(ge=100, le=2000)] = 500
    chunk_overlap: Annotated[int, Field(ge=0, le=1000)] = 50
    scan_languages: Annotated[list[ScanLanguage], Field(min_length=1, max_length=5)] = ["eng"]
    keyword_language: KeywordLanguage = "english"

    @model_validator(mode="after")
    def check_overlap(self) -> Self:
        if self.chunk_overlap * 2 > self.chunk_tokens:
            raise ValueError("The overlap can be at most half the passage length.")
        return self


class MediaSettings(BaseModel):
    send_images: bool = False
    max_frames: Annotated[int, Field(ge=1, le=300)] = 60
    keep_originals: bool = True


class SpaceSettings(BaseModel):
    """Stored as JSON. Anything missing from an older space gets its default here."""

    search: SearchSettings = SearchSettings()
    deep: DeepSettings = DeepSettings()
    answers: AnswerSettings = AnswerSettings()
    documents: DocumentSettings = DocumentSettings()
    media: MediaSettings = MediaSettings()


class ModelChoice(BaseModel):
    connection_id: uuid.UUID
    model: Annotated[ModelName, BeforeValidator(tidy), StringConstraints(min_length=1)]


class SpaceModels(BaseModel):
    chat: ModelChoice | None = None
    helper: ModelChoice | None = None
    embedding: ModelChoice | None = None
    transcription: ModelChoice | None = None
    vision: ModelChoice | None = None


Description = Annotated[str, BeforeValidator(tidy), Field(max_length=500), AfterValidator(no_nul)]


class SpaceIn(BaseModel):
    name: Name
    description: Description = ""


class SpacePatch(BaseModel):
    """Only what is sent is changed. `settings` and `models` are each replaced as a whole."""

    name: Name = ""
    description: Description = ""
    settings: SpaceSettings = SpaceSettings()
    models: SpaceModels = SpaceModels()


class SpaceOut(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    settings: SpaceSettings
    models: SpaceModels
