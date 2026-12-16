"""Stands in for a model provider in the browser tests. Its one weakness: it can't see pictures."""

import json
import re
import time
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

KEY = "Bearer browser-test-key-1234"


def embedding(text: str, size: int) -> list[float]:
    """Texts with the same words get similar numbers, which is all that searching needs."""
    numbers = [0.001] * size
    for word in re.findall(r"\w{4,}", text.lower()):
        numbers[zlib.crc32(word.encode()) % size] += 1
    return numbers


def answer(messages: list[dict]) -> str:
    """Repeats the first passage, cites it, and cites one that doesn't exist."""
    passage = re.search(r"<passage[^>]*>\n(.*?)\n</passage>", messages[-1]["content"], re.DOTALL)
    words = passage[1].split("\n")[-1] if passage else "Nothing was sent."
    return f"The documents say: **{words}** [1] They say no more than that [99]."


class Provider(BaseHTTPRequestHandler):
    def reply(self, status: int, body: dict) -> None:
        raw = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def stream(self, text: str) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        for part in re.findall(r"\S+\s*", text):
            chunk = {"choices": [{"delta": {"content": part}}]}
            self.wfile.write(f"data: {json.dumps(chunk)}\n\n".encode())
            time.sleep(0.08)
        self.wfile.write(b"data: [DONE]\n\n")

    def allowed(self) -> bool:
        if self.headers["Authorization"] == KEY:
            return True
        self.reply(401, {"error": {"message": "Unknown key"}})
        return False

    def do_POST(self) -> None:
        raw = self.rfile.read(int(self.headers["Content-Length"]))
        if not self.allowed():
            return
        if self.path.endswith("/audio/transcriptions"):
            return self.reply(200, {"text": ""})
        body = json.loads(raw)
        if self.path.endswith("/embeddings"):
            if body["model"] == "small-chat":  # as OpenAI does for a model of another kind
                return self.reply(403, {"error": {"message": "Not an embedding model"}})
            texts = [body["input"]] if isinstance(body["input"], str) else body["input"]
            found = [
                {"index": place, "embedding": embedding(text, body["dimensions"])}
                for place, text in enumerate(texts)
            ]
            return self.reply(200, {"data": found})
        if body.get("stream"):
            return self.stream(answer(body["messages"]))
        message: dict = {"content": "ready"}
        if names := re.findall(r"^Name: (.*)$", str(body["messages"][-1]["content"]), re.MULTILINE):
            more = "They cover notice, pets and quiet hours, for everyone who lives there."
            message = {"content": f"Papers about a flat: {' and '.join(names)}. {more}"}
        if "tools" in body:
            call = {"name": "open_page", "arguments": '{"page": 7}'}
            message = {"content": None, "tool_calls": [{"function": call}]}
        self.reply(200, {"choices": [{"message": message}]})


ThreadingHTTPServer(("0.0.0.0", 9000), Provider).serve_forever()  # noqa: S104
