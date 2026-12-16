"""Finds passages, has the model answer from them, and records each step as it happens."""

import asyncio
import logging
import time
import uuid
from contextlib import aclosing
from dataclasses import dataclass
from typing import Any

from sqlalchemy import update

from app.chat.citations import check_citations
from app.chat.models import Message
from app.chat.prompt import NOT_FOUND, answer_messages, rewrite_messages
from app.chat.runs import Run
from app.errors import AppError
from app.ingestion.chunk import count_tokens
from app.providers.client import ProviderClient, ProviderError
from app.retrieval.hybrid import Candidate, search
from app.services import Services
from app.spaces.schemas import SpaceSettings

log = logging.getLogger(__name__)

TIME_LIMIT = 600.0  # seconds for a whole answer


@dataclass
class Asked:
    """Everything an answer needs, so the database isn't held while it is written."""

    message_id: uuid.UUID
    space_id: uuid.UUID
    question: str
    history: list[tuple[str, str]]
    settings: SpaceSettings
    chat: tuple[ProviderClient, str]
    helper: tuple[ProviderClient, str]
    embedding: tuple[ProviderClient, str]


class Answer:
    def __init__(self, services: Services, run: Run, asked: Asked) -> None:
        self.services = services
        self.run = run
        self.asked = asked
        self.text = ""
        self.passages: list[Candidate] = []
        self.steps: list[dict[str, Any]] = []
        self.usage: dict[str, Any] | None = None
        self.cut_short = False
        self._since = time.monotonic()

    def record(self, kind: str, **detail: Any) -> None:
        now = time.monotonic()
        step = {"kind": kind, "took_ms": round((now - self._since) * 1000), "detail": detail}
        self._since = now
        self.steps.append(step)
        self.run.add("step", step)

    async def write(self) -> None:
        status, problem = "done", None
        try:
            async with asyncio.timeout(TIME_LIMIT):
                await self.find_and_answer()
            if self.cut_short:
                problem = "The model reached its length limit, so this answer isn't complete."
        except asyncio.CancelledError:
            status = "stopped"
        except TimeoutError:
            status, problem = "failed", "The answer took too long, so it was ended."
        except (AppError, ProviderError) as error:
            status, problem = "failed", str(error)
        except Exception:
            log.exception("Answer %s failed", self.asked.message_id)
            status, problem = "failed", "Something went wrong on the server. Ask again."
        self.run.ending = True
        await self.save(status, problem)

    async def find_and_answer(self) -> None:
        asked, settings = self.asked, self.asked.settings
        question = await self.understand()
        self.record("mode", chosen=settings.search.mode, used="quick")
        client, model = asked.embedding
        found = await search(
            self.services.sessions, client, model, asked.space_id, settings.search, question
        )
        self.passages = [one for one in found.candidates if one.outcome == "chosen"]
        self.record(
            "searched",
            meaning=found.meaning_count,
            keyword=found.keyword_count,
            merged=len(found.candidates),
        )
        self.record("considered", passages=considered(found.candidates))
        if not self.passages and settings.answers.strict:
            self.add_text(NOT_FOUND)
            return
        client, model = asked.chat
        messages = answer_messages(settings.answers, asked.history, self.passages, asked.question)
        self.record(
            "sent",
            passages=len(self.passages),
            tokens=round(sum(count_tokens(message["content"]) for message in messages)),
            model=model,
            host=client.host,
        )
        body = {
            "model": model,
            "messages": messages,
            "stream": True,
            "stream_options": {"include_usage": True},
        }
        async with aclosing(client.stream_json("/chat/completions", body)) as parts:
            async for part in parts:
                if isinstance(part.get("usage"), dict):
                    self.usage = part["usage"]
                self.add_text(text_of(part))
                self.cut_short |= first_choice(part).get("finish_reason") == "length"
        if not self.text.strip():
            raise ProviderError("The model answered with nothing. Ask again.")

    async def understand(self) -> str:
        """The question as it would be without the conversation before it."""
        asked = self.asked
        question, problem = asked.question, None
        if asked.history:
            client, model = asked.helper
            body = {"model": model, "messages": rewrite_messages(asked.history, question)}
            try:
                reply = await client.post_json("/chat/completions", body)
                rewritten = text_of(reply, "message").strip()
                if 0 < len(rewritten) <= 2000:
                    question = rewritten
            except ProviderError as error:  # the question as typed is still worth a search
                problem = str(error)
        self.record("understood", question=question, problem=problem)
        return question

    def add_text(self, text: str) -> None:
        if text:
            text = text.replace("\x00", "")
            self.text += text
            self.run.add("text", text)

    async def save(self, status: str, problem: str | None) -> None:
        text, cited, removed = check_citations(self.text, len(self.passages))
        self.record("checked", cited=cited, removed=removed, usage=self.usage)
        citations = [
            {
                "number": number,
                "document_id": str(one.document_id),
                "document_name": one.document_name,
                "document_kind": one.document_kind,
                "heading": one.heading,
                "page_from": one.page_from,
                "page_to": one.page_to,
                "quote": one.text,
            }
            for number in sorted(cited)
            for one in [self.passages[number - 1]]
        ]
        values = {
            "text": text,
            "status": status,
            "problem": problem,
            "steps": self.steps,
            "citations": citations,
        }
        async with self.services.sessions.begin() as db:
            mine = Message.id == self.asked.message_id
            await db.execute(update(Message).where(mine).values(**values))


def considered(candidates: list[Candidate]) -> list[dict[str, Any]]:
    number = 0
    rows = []
    for one in candidates:
        chosen = one.outcome == "chosen"
        number += chosen
        rows.append(
            {
                "passage_id": str(one.chunk_id),
                "number": number if chosen else None,
                "document_name": one.document_name,
                "heading": one.heading,
                "page_from": one.page_from,
                "page_to": one.page_to,
                "similarity": None if one.similarity is None else round(one.similarity, 3),
                "by_keyword": one.by_keyword,
                "outcome": one.outcome,
            }
        )
    return rows


def first_choice(reply: dict[str, Any]) -> dict[str, Any]:
    choices = reply.get("choices")
    first = choices[0] if isinstance(choices, list) and choices else None
    return first if isinstance(first, dict) else {}


def text_of(reply: dict[str, Any], holder: str = "delta") -> str:
    """The text in a reply, or in one part of a streamed one."""
    held = first_choice(reply).get(holder)
    text = held.get("content") if isinstance(held, dict) else None
    return text if isinstance(text, str) else ""
