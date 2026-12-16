"""Reads a file in a process of its own, so a broken file can't harm the worker."""

import asyncio
import json
import resource
import sys
from pathlib import Path

from app.ingestion.extract import BROKEN, Block, CannotRead, extract

TIME_LIMIT = 120.0
MEMORY_LIMIT = 512 * 1024 * 1024
APP_FOLDER = Path(__file__).parents[2]


async def read_safely(
    path: Path,
    kind: str,
    *,
    seconds: float = TIME_LIMIT,
    memory: int = MEMORY_LIMIT,
) -> list[Block]:
    process = await asyncio.create_subprocess_exec(
        sys.executable,
        "-m",
        "app.ingestion.reader",
        str(path),
        kind,
        str(memory),
        cwd=APP_FOLDER,
        env={"PYTHONDONTWRITEBYTECODE": "1"},  # none of our secrets
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
    )
    try:
        async with asyncio.timeout(seconds):
            output, _ = await process.communicate()
    except TimeoutError as error:
        raise CannotRead("This file took too long to read. Try a smaller one.") from error
    finally:
        if process.returncode is None:
            process.kill()
            await process.wait()
    if process.returncode != 0:
        raise CannotRead(BROKEN)
    reply = json.loads(output)
    if "problem" in reply:
        raise CannotRead(reply["problem"])
    return [Block(text, tuple(heading), page) for text, heading, page in reply["blocks"]]


def main() -> None:
    path, kind, memory = sys.argv[1:]
    resource.setrlimit(resource.RLIMIT_AS, (int(memory), int(memory)))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    try:
        blocks = extract(Path(path), kind)
        reply = {"blocks": [(block.text, block.heading, block.page) for block in blocks]}
    except CannotRead as error:
        reply = {"problem": str(error)}
    json.dump(reply, sys.stdout)


if __name__ == "__main__":
    main()
