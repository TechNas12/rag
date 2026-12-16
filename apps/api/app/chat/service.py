import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.chat.answer import Answer, Asked
from app.chat.models import Conversation, Message
from app.chat.runs import Run, Runs
from app.chat.schemas import ConversationWithMessages, MessageOut, PassageOut
from app.documents.index_models import Chunk, IndexVersion
from app.documents.models import Document
from app.errors import AppError
from app.services import Services
from app.spaces.models import Space
from app.spaces.schemas import SpaceSettings
from app.spaces.service import get_space, model_for

INTERRUPTED = "The server restarted before this answer was finished. Ask again."


async def get_conversation(
    db: AsyncSession, user_id: uuid.UUID, conversation_id: uuid.UUID, *, lock: bool = False
) -> Conversation:
    query = (
        select(Conversation)
        .join(Space, Space.id == Conversation.space_id)
        .where(
            Conversation.id == conversation_id,
            Conversation.deleted_at.is_(None),
            Space.user_id == user_id,
        )
    )
    if lock:
        query = query.with_for_update(of=Conversation)
    conversation = await db.scalar(query)
    if conversation is None:
        raise AppError("not_found", "This conversation doesn't exist.", 404)
    return conversation


async def get_message(db: AsyncSession, user_id: uuid.UUID, message_id: uuid.UUID) -> Message:
    message = await db.scalar(
        select(Message)
        .join(Conversation, Conversation.id == Message.conversation_id)
        .join(Space, Space.id == Conversation.space_id)
        .where(
            Message.id == message_id,
            Conversation.deleted_at.is_(None),
            Space.user_id == user_id,
        )
    )
    if message is None:
        raise AppError("not_found", "This message doesn't exist.", 404)
    return message


async def all_conversations(
    db: AsyncSession, user_id: uuid.UUID, space_id: uuid.UUID
) -> list[Conversation]:
    await get_space(db, user_id, space_id)
    query = select(Conversation).where(
        Conversation.space_id == space_id, Conversation.deleted_at.is_(None)
    )
    return list(await db.scalars(query.order_by(Conversation.created_at.desc()).limit(200)))


async def messages_of(db: AsyncSession, conversation_id: uuid.UUID) -> list[Message]:
    query = select(Message).where(Message.conversation_id == conversation_id)
    return list(await db.scalars(query.order_by(Message.order)))


async def read(
    db: AsyncSession, user_id: uuid.UUID, conversation_id: uuid.UUID, runs: Runs
) -> ConversationWithMessages:
    conversation = await get_conversation(db, user_id, conversation_id)
    messages = [
        MessageOut.model_validate(message) for message in await messages_of(db, conversation.id)
    ]
    cited = {one.document_id for message in messages for one in message.citations}
    still_here = set(await db.scalars(select(Document.id).where(Document.id.in_(cited))))
    for message in messages:
        if message.status == "writing" and runs.get(message.id) is None:
            # Asked again, because it may have finished a moment ago.
            again = await db.scalar(
                select(Message.status)
                .where(Message.id == message.id)
                .execution_options(populate_existing=True)
            )
            if again == "writing":
                message.status, message.problem = "failed", INTERRUPTED
        for one in message.citations:
            if one.document_id not in still_here:
                one.document_id = None
    return ConversationWithMessages(
        id=conversation.id,
        space_id=conversation.space_id,
        title=conversation.title,
        created_at=conversation.created_at,
        messages=messages,
    )


async def start_conversation(
    db: AsyncSession, user_id: uuid.UUID, space_id: uuid.UUID, question: str
) -> Conversation:
    await get_space(db, user_id, space_id)
    title = " ".join(question.split())
    short = title if len(title) <= 80 else f"{title[:79].rstrip()}…"
    conversation = Conversation(id=uuid.uuid4(), space_id=space_id, title=short)
    db.add(conversation)
    await db.flush()
    return conversation


async def ask(
    db: AsyncSession, conversation: Conversation, question: str, services: Services, runs: Runs
) -> None:
    """Saves the question and starts writing the answer."""
    space = await db.get_one(Space, conversation.space_id)
    settings = SpaceSettings.model_validate(space.settings)
    earlier = await messages_of(db, conversation.id)
    if earlier and runs.get(earlier[-1].id):
        raise AppError("still_writing", "Wait for the answer, or stop it first.", 409)

    async def model(role: Any) -> Any:
        return await model_for(db, space, role, services.keys, services.provider_transport)

    has_helper = any(use.role == "helper" for use in space.models)
    chat = await model("chat")
    answer = Message(
        id=uuid.uuid4(),
        conversation_id=conversation.id,
        role="assistant",
        text="",
        status="writing",
    )
    asked = Asked(
        message_id=answer.id,
        space_id=space.id,
        question=question,
        history=history_of(earlier, settings.answers.history),
        settings=settings,
        chat=chat,
        helper=await model("helper") if has_helper else chat,
        embedding=await model("embedding"),
    )
    db.add(Message(conversation_id=conversation.id, role="user", text=question, status="done"))
    await db.flush()  # the question first, so that it comes first
    db.add(answer)
    await db.commit()
    run = Run()
    runs.start(answer.id, run, Answer(services, run, asked).write())


def history_of(earlier: list[Message], most: int) -> list[tuple[str, str]]:
    """Earlier questions with their answers. Those that failed are left out."""
    pairs = []
    for question, answer in zip(earlier[::2], earlier[1::2], strict=False):
        if answer.text.strip() and answer.status != "failed":
            pairs += [("user", question.text), ("assistant", answer.text)]
    return pairs[-(most - most % 2) :] if most > 1 else []


async def get_passage(db: AsyncSession, user_id: uuid.UUID, passage_id: uuid.UUID) -> PassageOut:
    row = (
        await db.execute(
            select(Chunk, Document)
            .join(IndexVersion, IndexVersion.id == Chunk.index_id)
            .join(Document, Document.id == IndexVersion.document_id)
            .join(Space, Space.id == Document.space_id)
            .where(Chunk.id == passage_id, Space.user_id == user_id)
        )
    ).one_or_none()
    if row is None:
        raise AppError(
            "not_found", "This passage is gone. Its document was deleted or prepared again.", 404
        )
    chunk, document = row
    return PassageOut(
        document_id=document.id,
        document_name=document.name,
        document_kind=document.kind,
        heading=chunk.heading,
        page_from=chunk.page_from,
        page_to=chunk.page_to,
        text=chunk.text,
    )
