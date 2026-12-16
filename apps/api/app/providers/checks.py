"""Small real requests that show what a model can do."""

import base64
import io
import json
import struct
import wave
import zlib
from typing import Any, Literal

import httpx

from app.providers.client import ProviderClient, ProviderError

Check = Literal["chat", "tools", "embedding", "transcription", "vision"]

# Every stored passage has this many numbers, so one index serves all of them.
DIMENSIONS = 1024

OPEN_PAGE = {
    "type": "function",
    "function": {
        "name": "open_page",
        "description": "Open one page of the document.",
        "parameters": {
            "type": "object",
            "properties": {"page": {"type": "integer"}},
            "required": ["page"],
        },
    },
}


def red_square() -> bytes:
    """A small PNG picture."""

    def part(kind: bytes, data: bytes) -> bytes:
        checksum = zlib.crc32(kind + data)
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", checksum)

    size = 64
    rows = (b"\x00" + b"\xe0\x10\x10" * size) * size
    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    body = part(b"IHDR", header) + part(b"IDAT", zlib.compress(rows)) + part(b"IEND", b"")
    return b"\x89PNG\r\n\x1a\n" + body


def one_second_of_silence() -> bytes:
    rate = 16_000
    file = io.BytesIO()
    with wave.open(file, "wb") as recording:
        recording.setnchannels(1)
        recording.setsampwidth(2)
        recording.setframerate(rate)
        recording.writeframes(bytes(2 * rate))
    return file.getvalue()


def first(items: Any) -> dict[str, Any]:
    if isinstance(items, list) and items and isinstance(items[0], dict):
        return items[0]
    return {}


async def ask(client: ProviderClient, model: str, content: Any, **more: Any) -> dict[str, Any]:
    """Sends no length limit: providers disagree on its name, and these answers are short."""
    body = {"model": model, "messages": [{"role": "user", "content": content}], **more}
    message = first((await client.post_json("/chat/completions", body)).get("choices"))
    return message["message"] if isinstance(message.get("message"), dict) else {}


async def check_chat(client: ProviderClient, model: str) -> str:
    answer = (await ask(client, model, "Reply with the single word: ready")).get("content")
    if not isinstance(answer, str) or not answer.strip():
        raise ProviderError("The model answered with nothing.")
    return "Answers questions."


def opened_page_7(message: dict[str, Any]) -> bool:
    call = first(message.get("tool_calls")).get("function")
    try:
        return call["name"] == "open_page" and int(json.loads(call["arguments"])["page"]) == 7
    except (KeyError, TypeError, ValueError):
        return False


async def check_tools(client: ProviderClient, model: str) -> str:
    message = await ask(client, model, "Use the tool to open page 7.", tools=[OPEN_PAGE])
    if not opened_page_7(message):
        raise ProviderError("The model didn't use the tool it was given. Deep search needs this.")
    return "Can use tools, which Deep search needs."


async def check_embedding(client: ProviderClient, model: str) -> str:
    body = {"model": model, "input": ["A short test sentence."]}
    try:
        reply = await client.post_json("/embeddings", body | {"dimensions": DIMENSIONS})
    except ProviderError as error:
        if error.status not in (400, 422):
            raise
        # Models with one fixed size refuse to be asked for a size. Theirs may still be right.
        reply = await client.post_json("/embeddings", body)
    numbers = first(reply.get("data")).get("embedding")
    if not isinstance(numbers, list) or not numbers:
        raise ProviderError("The model returned no embedding.")
    if len(numbers) != DIMENSIONS:
        raise ProviderError(
            f"This model gives {len(numbers):,} numbers for each passage, and this app needs "
            f"{DIMENSIONS:,}. Choose another embedding model."
        )
    return f"Gives {DIMENSIONS:,} numbers for each passage, as needed."


async def transcribe(client: ProviderClient, model: str, recording: bytes) -> dict[str, Any]:
    path = "/audio/transcriptions"
    if httpx.URL(client.base_url).host == "openrouter.ai":
        audio = {"data": base64.b64encode(recording).decode(), "format": "wav"}
        return await client.post_json(path, {"model": model, "input_audio": audio})
    return await client.post_file(path, {"model": model}, ("test.wav", recording, "audio/wav"))


async def check_transcription(client: ProviderClient, model: str) -> str:
    reply = await transcribe(client, model, one_second_of_silence())
    if not isinstance(reply.get("text"), str):
        raise ProviderError("The provider took the recording but returned no text.")
    return "Accepts recordings."


async def check_vision(client: ProviderClient, model: str) -> str:
    picture = "data:image/png;base64," + base64.b64encode(red_square()).decode()
    question = [
        {"type": "text", "text": "What colour is this picture? Answer with one English word."},
        {"type": "image_url", "image_url": {"url": picture}},
    ]
    answer = (await ask(client, model, question)).get("content")
    if not isinstance(answer, str) or "red" not in answer.lower():
        raise ProviderError("The model couldn't say what is in a test picture.")
    return "Can see pictures."


CHECKS = {
    "chat": check_chat,
    "tools": check_tools,
    "embedding": check_embedding,
    "transcription": check_transcription,
    "vision": check_vision,
}


async def list_models(client: ProviderClient) -> list[str]:
    items = (await client.get_json("/models")).get("data")
    if not isinstance(items, list):
        return []
    ids = (item.get("id") for item in items if isinstance(item, dict))
    # Gemini writes "models/name" here and expects "name" everywhere else.
    return sorted({name.removeprefix("models/") for name in ids if isinstance(name, str)})
