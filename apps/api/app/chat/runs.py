"""Answers being written now. They carry on when the person's connection drops."""

import asyncio
import uuid
from collections.abc import AsyncIterator, Coroutine
from typing import Any

QUIET = 15.0  # seconds without news before a sign of life is sent


class Run:
    def __init__(self) -> None:
        self.events: list[tuple[str, Any]] = []
        self.finished = False
        self.ending = False  # being saved, or told to stop: interrupting now would lose it
        self.task: asyncio.Task[None] | None = None
        self._news = asyncio.Event()

    def add(self, kind: str, data: Any) -> None:
        self.events.append((kind, data))
        self._wake()

    def finish(self) -> None:
        self.finished = True
        self._wake()

    def _wake(self) -> None:
        self._news.set()
        self._news = asyncio.Event()

    async def follow(self, start: int = 0) -> AsyncIterator[tuple[int, str, Any] | None]:
        """Everything from `start` on, then each new event. None means nothing new for a while."""
        place = start
        while True:
            while place < len(self.events):
                kind, data = self.events[place]
                place += 1
                yield place, kind, data
            if self.finished:
                return
            try:
                await asyncio.wait_for(self._news.wait(), QUIET)
            except TimeoutError:
                yield None


class Runs:
    def __init__(self) -> None:
        self._runs: dict[uuid.UUID, Run] = {}

    def get(self, message_id: uuid.UUID) -> Run | None:
        return self._runs.get(message_id)

    def start(self, message_id: uuid.UUID, run: Run, work: Coroutine[Any, Any, None]) -> None:
        self._runs[message_id] = run

        async def to_the_end() -> None:
            try:
                await work
            finally:
                del self._runs[message_id]
                run.finish()

        run.task = asyncio.create_task(to_the_end())

    async def stop(self, message_id: uuid.UUID) -> None:
        run = self._runs.get(message_id)
        if run and run.task:
            if not run.ending:
                run.ending = True
                run.task.cancel()
            await asyncio.wait([run.task])

    async def stop_all(self) -> None:
        for message_id in list(self._runs):
            await self.stop(message_id)
