import json
import uuid
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import func

from app.auth.deps import CurrentUser
from app.chat import service
from app.chat.runs import Run, Runs
from app.chat.schemas import (
    ConversationOut,
    ConversationWithMessages,
    PassageOut,
    QuestionIn,
)
from app.db import Db
from app.services import Services

router = APIRouter(prefix="/api", tags=["chat"])


def get_services(request: Request) -> Services:
    state = request.app.state
    return Services(state.sessions, state.files, state.keys, state.provider_transport)


def get_runs(request: Request) -> Runs:
    return request.app.state.runs


ServicesDep = Annotated[Services, Depends(get_services)]
RunsDep = Annotated[Runs, Depends(get_runs)]


@router.get("/spaces/{space_id}/conversations")
async def list_conversations(
    space_id: uuid.UUID, user: CurrentUser, db: Db
) -> list[ConversationOut]:
    found = await service.all_conversations(db, user.id, space_id)
    return [ConversationOut.model_validate(conversation) for conversation in found]


@router.post("/spaces/{space_id}/conversations", status_code=201)
async def start_conversation(
    space_id: uuid.UUID,
    body: QuestionIn,
    user: CurrentUser,
    db: Db,
    services: ServicesDep,
    runs: RunsDep,
) -> ConversationWithMessages:
    conversation = await service.start_conversation(db, user.id, space_id, body.text)
    await service.ask(db, conversation, body.text, services, runs)
    return await service.read(db, user.id, conversation.id, runs)


@router.get("/conversations/{conversation_id}")
async def read_conversation(
    conversation_id: uuid.UUID, user: CurrentUser, db: Db, runs: RunsDep
) -> ConversationWithMessages:
    return await service.read(db, user.id, conversation_id, runs)


@router.post("/conversations/{conversation_id}/messages", status_code=201)
async def ask(
    conversation_id: uuid.UUID,
    body: QuestionIn,
    user: CurrentUser,
    db: Db,
    services: ServicesDep,
    runs: RunsDep,
) -> ConversationWithMessages:
    # Locked, so two questions at once can't both start an answer.
    conversation = await service.get_conversation(db, user.id, conversation_id, lock=True)
    await service.ask(db, conversation, body.text, services, runs)
    return await service.read(db, user.id, conversation_id, runs)


@router.delete("/conversations/{conversation_id}", status_code=204)
async def delete_conversation(
    conversation_id: uuid.UUID, user: CurrentUser, db: Db, runs: RunsDep
) -> None:
    """Hides it. Its contents stay in the database until the space is deleted."""
    conversation = await service.get_conversation(db, user.id, conversation_id)
    for message in await service.messages_of(db, conversation.id):
        await runs.stop(message.id)
    conversation.deleted_at = func.now()
    await db.commit()


@router.post("/messages/{message_id}/stop", status_code=204)
async def stop(message_id: uuid.UUID, user: CurrentUser, db: Db, runs: RunsDep) -> None:
    await service.get_message(db, user.id, message_id)
    await db.close()
    await runs.stop(message_id)


@router.get("/messages/{message_id}/events", response_class=StreamingResponse)
async def follow(
    message_id: uuid.UUID,
    user: CurrentUser,
    db: Db,
    runs: RunsDep,
    last_event_id: Annotated[int, Header(ge=0)] = 0,
) -> StreamingResponse:
    """The answer while it is written: `step` and `text` events, then `end`.

    After a lost connection the browser says what it saw last, and continues from there.
    """
    await service.get_message(db, user.id, message_id)
    await db.close()  # so that following an answer doesn't hold a database connection
    return StreamingResponse(
        events_of(runs.get(message_id), last_event_id),
        media_type="text/event-stream",
        # no-transform keeps proxies from collecting the events to compress them.
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


async def events_of(run: Run | None, start: int) -> AsyncIterator[str]:
    if run:
        async for event in run.follow(start):
            if event is None:
                yield ": still here\n\n"
            else:
                number, kind, data = event
                yield f"id: {number}\nevent: {kind}\ndata: {json.dumps(data)}\n\n"
    yield "event: end\ndata: null\n\n"


@router.get("/passages/{passage_id}")
async def read_passage(passage_id: uuid.UUID, user: CurrentUser, db: Db) -> PassageOut:
    return await service.get_passage(db, user.id, passage_id)
